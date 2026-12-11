using System.Text.RegularExpressions;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace backend.Services;

/// <summary>Builds clean ATS-friendly Word (.docx) and PDF files from edited resume text.</summary>
public static class ResumeDocumentService
{
    private static readonly Regex SectionHeadingRegex = new(
        @"\b(CERTIFICATIONS\s*&\s*TRAINING|PROFESSIONAL EXPERIENCE|ORGANIZATIONAL EXPERIENCE|TECHNICAL SKILLS|WORK EXPERIENCE|HARD SKILLS|CERTIFICATIONS|EDUCATION|EXPERIENCE|PROJECTS|ACHIEVEMENTS|SUMMARY|PROFILE|SKILLS|AWARDS)\b",
        RegexOptions.Compiled);

    static ResumeDocumentService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
        QuestPDF.Settings.UseSystemFonts = true;
    }

    private static List<string> NormalizeExportLines(string resumeText)
    {
        var expanded = new List<string>();
        foreach (var rawLine in resumeText.Replace("\r\n", "\n").Split('\n'))
        {
            var trimmed = rawLine.Trim();
            if (string.IsNullOrWhiteSpace(trimmed))
            {
                if (expanded.Count > 0 && expanded[^1] != string.Empty)
                {
                    expanded.Add(string.Empty);
                }
                continue;
            }

            var withBreaks = SectionHeadingRegex.Replace(trimmed, "\n$1\n");
            withBreaks = Regex.Replace(withBreaks, @"\s+•\s+", "\n• ");

            foreach (var part in withBreaks.Split('\n'))
            {
                var clean = part.Trim();
                if (string.IsNullOrWhiteSpace(clean))
                {
                    continue;
                }

                var isSection = clean.Length <= 45 && SectionHeadingRegex.IsMatch(clean) && clean == clean.ToUpperInvariant();
                if (isSection && expanded.Count > 0 && expanded[^1] != string.Empty)
                {
                    expanded.Add(string.Empty);
                }
                expanded.Add(clean);
            }
        }

        return expanded;
    }

    private static bool IsSectionHeading(string line, int index) =>
        index > 0 &&
        line.Length <= 45 &&
        !line.StartsWith('-') &&
        !line.StartsWith('•') &&
        !line.Contains('|') &&
        !line.Contains('@') &&
        !line.Contains("http", StringComparison.OrdinalIgnoreCase) &&
        !line.EndsWith('.') &&
        !line.EndsWith(',');

    private static bool IsContactLine(string line, int index) =>
        index is >= 1 and <= 2 &&
        (line.Contains('|') || line.Contains('@') || line.Contains("http", StringComparison.OrdinalIgnoreCase));

    public static byte[] BuildDocx(string resumeText)
    {
        using var stream = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document, true))
        {
            var mainPart = doc.AddMainDocumentPart();
            mainPart.Document = new DocumentFormat.OpenXml.Wordprocessing.Document(new Body());
            var body = mainPart.Document.Body!;

            // Standard 0.6in ATS margins
            body.Append(new SectionProperties(
                new PageMargin { Top = 864, Right = 864, Bottom = 864, Left = 864 }));

            var lines = NormalizeExportLines(resumeText);
            for (var i = 0; i < lines.Count; i++)
            {
                var line = lines[i];
                if (string.IsNullOrWhiteSpace(line))
                {
                    continue;
                }

                var isFirstHeading = i == 0 && line.Length <= 80;
                var isContact = !isFirstHeading && IsContactLine(line, i);
                var isSection = !isFirstHeading && !isContact && IsSectionHeading(line, i);
                var isBullet = line.StartsWith('•') || line.StartsWith("- ") || line.StartsWith("* ");

                var pProps = new ParagraphProperties(
                    new SpacingBetweenLines
                    {
                        Before = isSection ? "160" : "0",
                        After = isFirstHeading ? "40" : isContact ? "100" : isSection ? "60" : "45",
                        Line = "264",
                        LineRule = LineSpacingRuleValues.Auto
                    });

                if (isFirstHeading || isContact)
                {
                    pProps.Append(new Justification { Val = JustificationValues.Center });
                }

                if (isSection)
                {
                    pProps.Append(new ParagraphBorders(
                        new BottomBorder
                        {
                            Val = BorderValues.Single,
                            Size = 6,
                            Space = 2,
                            Color = "4B5563"
                        }));
                }

                if (isBullet)
                {
                    pProps.Append(new Indentation { Left = "320", Hanging = "160" });
                }

                var runProps = new RunProperties(
                    new RunFonts { Ascii = "Calibri", HighAnsi = "Calibri" },
                    new DocumentFormat.OpenXml.Wordprocessing.Color { Val = isContact ? "374151" : "111827" },
                    new FontSize { Val = isFirstHeading ? "34" : isSection ? "23" : isContact ? "19" : "21" });
                if (isFirstHeading || isSection)
                {
                    runProps.Append(new Bold());
                }

                var displayText = isBullet
                    ? $"•  {line.TrimStart('•', '-', '*', ' ')}"
                    : line;

                body.Append(new Paragraph(
                    pProps,
                    new Run(runProps, new Text(displayText) { Space = SpaceProcessingModeValues.Preserve })));
            }

            mainPart.Document.Save();
        }

        return stream.ToArray();
    }

    public static byte[] BuildPdf(string resumeText)
    {
        var lines = NormalizeExportLines(resumeText);

        return QuestPDF.Fluent.Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(34);
                page.DefaultTextStyle(style =>
                    style.FontFamily("Calibri").FontSize(10f).LineHeight(1.32f).FontColor("#111827"));

                page.Content().Column(col =>
                {
                    col.Spacing(2.5f);
                    for (var i = 0; i < lines.Count; i++)
                    {
                        var line = lines[i];
                        if (string.IsNullOrWhiteSpace(line))
                        {
                            col.Item().Height(4);
                            continue;
                        }

                        var isFirstHeading = i == 0 && line.Length <= 80;
                        var isContact = !isFirstHeading && IsContactLine(line, i);
                        var isSection = !isFirstHeading && !isContact && IsSectionHeading(line, i);

                        if (isFirstHeading)
                        {
                            col.Item().AlignCenter().Text(line).FontSize(17.5f).Bold().FontColor("#111827");
                        }
                        else if (isContact)
                        {
                            col.Item().AlignCenter().PaddingBottom(4).Text(line).FontSize(9.2f).FontColor("#374151");
                        }
                        else if (isSection)
                        {
                            col.Item()
                                .PaddingTop(7)
                                .PaddingBottom(2)
                                .BorderBottom(0.8f)
                                .BorderColor("#4b5563")
                                .Text(line)
                                .FontSize(11.5f)
                                .Bold()
                                .FontColor("#111827");
                        }
                        else if (line.StartsWith('•') || line.StartsWith("- ") || line.StartsWith("* "))
                        {
                            var cleanBullet = line.TrimStart('•', '-', '*', ' ');
                            col.Item().PaddingLeft(10).Row(row =>
                            {
                                row.ConstantItem(10).Text("•");
                                row.RelativeItem().Text(cleanBullet);
                            });
                        }
                        else
                        {
                            col.Item().Text(line);
                        }
                    }
                });
            });
        }).GeneratePdf();
    }
}

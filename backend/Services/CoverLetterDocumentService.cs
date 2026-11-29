using System.Globalization;
using backend.Models;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace backend.Services;

public sealed class CoverLetterDocumentService : ICoverLetterDocumentService
{
    private const string FontFamily = "Times New Roman";

    private static readonly string[] CandidateHeaderLines =
    [
        "Joan Putra Feodora Lase",
        "Bekasi Regency, West Java, Indonesia - 17330",
        "082298039316 | joanlase10@gmail.com | https://www.linkedin.com/in/joan-putra-feodora-lase-64abb428a/ | https://github.com/JLs3103"
    ];

    static CoverLetterDocumentService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
        QuestPDF.Settings.UseSystemFonts = true;
    }

    public string BaseOutputDirectory { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        "Downloads",
        "Cover Letter");

    public SaveCoverLetterResponse SaveToFolder(ExportCoverLetterRequest request)
    {
        var safeCompany = SanitizeFilePart(request.CompanyName);
        var companyDir = Path.Combine(BaseOutputDirectory, safeCompany);
        Directory.CreateDirectory(companyDir);

        var format = request.Format.Trim().ToLowerInvariant();
        var savedFiles = new List<string>();

        if (format is "docx" or "both")
        {
            var docxPath = Path.Combine(
                companyDir,
                BuildFileName(request.CompanyName, request.JobTitle, "docx"));
            File.WriteAllBytes(docxPath, BuildDocx(request));
            savedFiles.Add(docxPath);
        }

        if (format is "pdf" or "both")
        {
            var pdfPath = Path.Combine(
                companyDir,
                BuildFileName(request.CompanyName, request.JobTitle, "pdf"));
            File.WriteAllBytes(pdfPath, BuildPdf(request));
            savedFiles.Add(pdfPath);
        }

        if (savedFiles.Count == 0)
        {
            throw new ArgumentException("Format simpan harus 'docx', 'pdf', atau 'both'.");
        }

        return new SaveCoverLetterResponse(companyDir, savedFiles);
    }

    public byte[] BuildDocx(ExportCoverLetterRequest request)
    {
        using var stream = new MemoryStream();
        using (var wordDoc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document, true))
        {
            var mainPart = wordDoc.AddMainDocumentPart();
            mainPart.Document = new DocumentFormat.OpenXml.Wordprocessing.Document(new Body());
            var body = mainPart.Document.Body!;

            var sectionProps = new SectionProperties(
                new DocumentFormat.OpenXml.Wordprocessing.PageSize { Width = 11906, Height = 16838 }, // A4: 210mm x 297mm
                new PageMargin { Top = 1440, Right = 1440, Bottom = 1440, Left = 1440 });

            foreach (var line in CandidateHeaderLines)
            {
                body.Append(CreateParagraph(line, JustificationValues.Left, spaceAfter: "40"));
            }

            body.Append(CreateParagraph(string.Empty, JustificationValues.Left, spaceAfter: "120"));
            body.Append(CreateParagraph(ResolveDateText(request), JustificationValues.Left, spaceAfter: "200"));
            body.Append(CreateParagraph("Hiring Manager", JustificationValues.Left, spaceAfter: "40"));
            body.Append(CreateParagraph(request.CompanyName.Trim(), JustificationValues.Left, spaceAfter: "40"));
            if (!string.IsNullOrWhiteSpace(request.Location))
            {
                body.Append(CreateParagraph(request.Location.Trim(), JustificationValues.Left, spaceAfter: "200"));
            }
            else
            {
                body.Append(CreateParagraph(string.Empty, JustificationValues.Left, spaceAfter: "120"));
            }

            body.Append(CreateParagraph(request.Salutation.Trim(), JustificationValues.Left, spaceAfter: "160"));

            foreach (var paragraphText in request.Paragraphs.Where(p => !string.IsNullOrWhiteSpace(p)))
            {
                body.Append(CreateParagraph(paragraphText.Trim(), JustificationValues.Both, spaceAfter: "160"));
            }

            body.Append(CreateParagraph(request.Closing.Trim(), JustificationValues.Left, spaceAfter: "480"));
            body.Append(CreateParagraph("Joan Putra Feodora Lase", JustificationValues.Left, spaceAfter: "0"));
            body.Append(sectionProps);
            mainPart.Document.Save();
        }

        return stream.ToArray();
    }

    public byte[] BuildPdf(ExportCoverLetterRequest request)
    {
        var dateText = ResolveDateText(request);
        var paragraphs = request.Paragraphs
            .Where(p => !string.IsNullOrWhiteSpace(p))
            .Select(p => p.Trim())
            .ToArray();

        return QuestPDF.Fluent.Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(2.54f, Unit.Centimetre);
                page.DefaultTextStyle(style => style
                    .FontFamily(FontFamily)
                    .FontSize(12)
                    .LineHeight(1.5f)
                    .FontColor(Colors.Black));

                page.Content().Column(col =>
                {
                    foreach (var line in CandidateHeaderLines)
                    {
                        col.Item().Text(line);
                    }

                    col.Item().PaddingTop(14).Text(dateText);
                    col.Item().PaddingTop(14).Text("Hiring Manager");
                    col.Item().Text(request.CompanyName.Trim());
                    if (!string.IsNullOrWhiteSpace(request.Location))
                    {
                        col.Item().Text(request.Location.Trim());
                    }

                    col.Item().PaddingTop(14).Text(request.Salutation.Trim());

                    foreach (var paragraph in paragraphs)
                    {
                        col.Item().PaddingTop(10).Text(paragraph).Justify();
                    }

                    col.Item().PaddingTop(18).Text(request.Closing.Trim());
                    col.Item().PaddingTop(28).Text("Joan Putra Feodora Lase");
                });
            });
        }).GeneratePdf();
    }

    public string BuildFileName(string companyName, string jobTitle, string extension)
    {
        var safeCompany = SanitizeFilePart(companyName);
        var safeTitle = SanitizeFilePart(jobTitle);
        var cleanExt = extension.TrimStart('.').ToLowerInvariant();
        return $"Cover Letter_Joan Putra Feodora Lase_{safeCompany}_{safeTitle}.{cleanExt}";
    }

    private static Paragraph CreateParagraph(
        string text,
        JustificationValues alignment,
        string spaceAfter)
    {
        var runProps = new RunProperties(
            new RunFonts { Ascii = FontFamily, HighAnsi = FontFamily, ComplexScript = FontFamily },
            new FontSize { Val = "24" }); // 12pt = 24 half-points

        var paraProps = new ParagraphProperties(
            new Justification { Val = alignment },
            new SpacingBetweenLines
            {
                After = spaceAfter,
                Line = "360",
                LineRule = LineSpacingRuleValues.Auto
            });

        return new Paragraph(paraProps, new Run(runProps, new Text(text)
        {
            Space = SpaceProcessingModeValues.Preserve
        }));
    }

    private static string ResolveDateText(ExportCoverLetterRequest request)
    {
        if (!string.IsNullOrWhiteSpace(request.DateText))
        {
            return request.DateText.Trim();
        }

        return DateTimeOffset.Now.ToString("dd MMMM yyyy", CultureInfo.InvariantCulture);
    }

    private static string SanitizeFilePart(string value)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var cleaned = new string(value
            .Trim()
            .Select(ch => invalid.Contains(ch) ? '_' : ch)
            .ToArray());
        return string.IsNullOrWhiteSpace(cleaned) ? "Position" : cleaned;
    }
}

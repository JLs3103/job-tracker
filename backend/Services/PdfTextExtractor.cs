using System.Text;
using System.Text.RegularExpressions;
using backend.Models;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;

namespace backend.Services;

public static class PdfTextExtractor
{
    private const int MaxExtractedCharacters = 20000;
    private static readonly byte[] PdfHeader = "%PDF-"u8.ToArray();

    public static string ExtractText(Stream pdfStream) =>
        ExtractTextAndAudit(pdfStream).Text;

    public static (string Text, ResumePdfLayoutAudit Audit) ExtractTextAndAudit(Stream pdfStream)
    {
        ArgumentNullException.ThrowIfNull(pdfStream);

        using var buffer = new MemoryStream();
        pdfStream.CopyTo(buffer);
        var bytes = buffer.ToArray();

        if (bytes.Length < PdfHeader.Length ||
            !bytes.AsSpan(0, PdfHeader.Length).SequenceEqual(PdfHeader))
        {
            throw new ArgumentException("File yang diunggah bukan berkas PDF yang valid.");
        }

        using var memoryStream = new MemoryStream(bytes, writable: false);
        using var document = PdfDocument.Open(memoryStream);
        var builder = new StringBuilder();
        var warnings = new List<string>();
        var multiColumnPages = new List<int>();
        var tinyFontCount = 0;
        var totalLetterCount = 0;
        var minFontPt = double.MaxValue;

        foreach (var page in document.GetPages())
        {
            var pageText = page.Text?.Trim();
            if (!string.IsNullOrWhiteSpace(pageText))
            {
                if (builder.Length > 0)
                {
                    builder.AppendLine();
                }

                builder.Append(pageText);
            }

            // Font size audit (ignore tiny symbols/whitespace)
            foreach (var letter in page.Letters)
            {
                if (string.IsNullOrWhiteSpace(letter.Value) || letter.PointSize <= 1)
                {
                    continue;
                }

                totalLetterCount++;
                if (letter.PointSize < minFontPt)
                {
                    minFontPt = letter.PointSize;
                }

                if (letter.PointSize < 8.5)
                {
                    tinyFontCount++;
                }
            }

            // Multi-column / table layout detection via horizontal gap analysis per visual line
            if (HasMultiColumnLayout(page))
            {
                multiColumnPages.Add(page.Number);
            }
        }

        var extracted = builder.ToString().Trim();
        if (string.IsNullOrWhiteSpace(extracted))
        {
            throw new CvTextUnavailableException(
                "PDF tidak berisi teks yang dapat dibaca (kemungkinan hasil scan gambar). Gunakan PDF berbasis teks atau isi profil secara manual.");
        }

        var singleColumnPass = multiColumnPages.Count == 0;
        if (!singleColumnPass)
        {
            warnings.Add(
                $"Terdeteksi indikasi layout multi-kolom atau tabel pada halaman {string.Join(", ", multiColumnPages)} yang berisiko terbaca acak oleh parser ATS.");
        }

        var readableFontSizePass = totalLetterCount == 0 || (double)tinyFontCount / totalLetterCount <= 0.12;
        var normalizedMinFont = minFontPt == double.MaxValue ? 10.0 : Math.Round(minFontPt, 1);
        if (!readableFontSizePass)
        {
            warnings.Add(
                $"Sebagian teks menggunakan ukuran font terlalu kecil (minimum {normalizedMinFont:0.0} pt; disarankan minimal 9.5 pt untuk ATS).");
        }

        var pageCount = document.NumberOfPages;
        var pageCountPass = pageCount <= 2;
        if (!pageCountPass)
        {
            warnings.Add(
                $"Jumlah halaman PDF ({pageCount} halaman) melebihi standar ATS ideal (1-2 halaman).");
        }

        var finalText = extracted.Length <= MaxExtractedCharacters
            ? extracted
            : extracted[..MaxExtractedCharacters];

        var audit = new ResumePdfLayoutAudit(
            pageCount,
            singleColumnPass,
            readableFontSizePass,
            normalizedMinFont,
            pageCountPass,
            warnings);

        return (finalText, audit);
    }

    private static bool HasMultiColumnLayout(Page page)
    {
        var words = page.GetWords().ToList();
        if (words.Count < 20 || page.Width <= 0)
        {
            return false;
        }

        var gapThreshold = page.Width * 0.16;
        var splitLineCount = 0;

        var lines = words
            .GroupBy(w => (int)Math.Round(w.BoundingBox.Bottom / 6.0));

        foreach (var line in lines)
        {
            var ordered = line.OrderBy(w => w.BoundingBox.Left).ToList();
            if (ordered.Count < 4)
            {
                continue;
            }

            for (var i = 0; i < ordered.Count - 1; i++)
            {
                var gap = ordered[i + 1].BoundingBox.Left - ordered[i].BoundingBox.Right;
                if (gap <= gapThreshold)
                {
                    continue;
                }

                var leftCount = i + 1;
                var rightWords = ordered.Skip(i + 1).Select(w => w.Text).ToList();
                var rightText = string.Join(" ", rightWords);

                // Allow standard single-column right-aligned dates/locations (short right side with years/months)
                var looksLikeRightDate = rightWords.Count <= 4 &&
                    Regex.IsMatch(rightText, @"(?:19|20)\d{2}|present|sekarang", RegexOptions.IgnoreCase);

                if (leftCount >= 2 && rightWords.Count >= 2 && !looksLikeRightDate)
                {
                    splitLineCount++;
                    break;
                }
            }
        }

        return splitLineCount >= 4;
    }
}

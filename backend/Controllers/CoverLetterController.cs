using System.ComponentModel.DataAnnotations;
using System.Diagnostics;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

/// <summary>Generates tailored cover letters and exports them as in-memory Word/PDF files.</summary>
[ApiController]
[Route("api/cover-letter")]
public sealed class CoverLetterController(
    IAiExtractorService aiExtractor,
    ICoverLetterDocumentService documentService) : ControllerBase
{
    private const int MaxImages = 5;
    private const long MaxImageBytes = 5 * 1024 * 1024;
    private const long MaxTotalUploadBytes = 25 * 1024 * 1024;

    private static readonly IReadOnlyDictionary<string, string> AllowedImageExtensions =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".png"] = "image/png",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".webp"] = "image/webp"
        };

    public sealed class GenerateCoverLetterFormRequest
    {
        [Required, MaxLength(300)]
        public string CompanyName { get; set; } = string.Empty;

        [Required, MaxLength(300)]
        public string JobTitle { get; set; } = string.Empty;

        [MaxLength(300)]
        public string? Location { get; set; }

        [MaxLength(25000)]
        public string? JobDescription { get; set; }

        [MaxLength(40)]
        public string Language { get; set; } = "Auto";

        [MaxLength(20)]
        public string Tone { get; set; } = "Formal";

        [MaxLength(20)]
        public string Length { get; set; } = "Short";

        public List<IFormFile>? Images { get; set; }
    }

    [HttpPost("generate")]
    [RequestSizeLimit(MaxTotalUploadBytes)]
    [ProducesResponseType(typeof(GenerateCoverLetterResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<GenerateCoverLetterResponse>> Generate(
        [FromForm] GenerateCoverLetterFormRequest form,
        CancellationToken cancellationToken)
    {
        var files = form.Images?.Where(f => f.Length > 0).ToList() ?? [];
        if (string.IsNullOrWhiteSpace(form.JobDescription) && files.Count == 0)
        {
            throw new ArgumentException(
                "Isi teks Job Description atau lampirkan minimal 1 screenshot.");
        }

        if (files.Count > MaxImages)
        {
            throw new ArgumentException($"Maksimal {MaxImages} gambar screenshot.");
        }

        var images = new List<CoverLetterImage>(files.Count);
        foreach (var file in files)
        {
            if (file.Length > MaxImageBytes)
            {
                throw new ArgumentException("Ukuran setiap gambar maksimal 5 MB.");
            }

            var mimeType = ResolveMimeType(file);
            await using var ms = new MemoryStream();
            await file.CopyToAsync(ms, cancellationToken);
            images.Add(new CoverLetterImage(mimeType, ms.ToArray()));
        }

        var request = new GenerateCoverLetterRequest
        {
            CompanyName = form.CompanyName,
            JobTitle = form.JobTitle,
            Location = form.Location,
            JobDescription = form.JobDescription,
            Language = form.Language,
            Tone = form.Tone,
            Length = form.Length,
            Images = images
        };

        var result = await aiExtractor.GenerateCoverLetterAsync(request, cancellationToken);
        return Ok(result);
    }

    [HttpPost("export")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public IActionResult Export([FromBody] ExportCoverLetterRequest request)
    {
        var format = request.Format.Trim().ToLowerInvariant();
        if (format == "pdf")
        {
            var pdfBytes = documentService.BuildPdf(request);
            var pdfName = documentService.BuildFileName(
                request.CompanyName,
                request.JobTitle,
                "pdf");
            return File(pdfBytes, "application/pdf", pdfName);
        }

        if (format == "docx")
        {
            var docxBytes = documentService.BuildDocx(request);
            var docxName = documentService.BuildFileName(
                request.CompanyName,
                request.JobTitle,
                "docx");
            return File(
                docxBytes,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                docxName);
        }

        throw new ArgumentException("Format ekspor harus 'docx' atau 'pdf'.");
    }

    [HttpPost("save")]
    [ProducesResponseType(typeof(SaveCoverLetterResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public ActionResult<SaveCoverLetterResponse> SaveToFolder(
        [FromBody] ExportCoverLetterRequest request)
    {
        return Ok(documentService.SaveToFolder(request));
    }

    [HttpPost("open-folder")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public IActionResult OpenFolder([FromBody] OpenCoverLetterFolderRequest request)
    {
        var baseFullPath = Path.GetFullPath(documentService.BaseOutputDirectory)
            .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
            + Path.DirectorySeparatorChar;
        var targetFullPath = Path.GetFullPath(request.FolderPath);

        if (!targetFullPath.StartsWith(baseFullPath, StringComparison.OrdinalIgnoreCase) &&
            !targetFullPath.Equals(
                baseFullPath.TrimEnd(Path.DirectorySeparatorChar),
                StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Folder tujuan tidak valid.");
        }

        if (!Directory.Exists(targetFullPath))
        {
            throw new ArgumentException("Folder belum tersedia.");
        }

        if (OperatingSystem.IsWindows())
        {
            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{targetFullPath}\"")
            {
                UseShellExecute = true
            });
        }

        return NoContent();
    }

    private static string ResolveMimeType(IFormFile file)
    {
        if (!string.IsNullOrWhiteSpace(file.ContentType) &&
            AllowedImageExtensions.Values.Contains(
                file.ContentType,
                StringComparer.OrdinalIgnoreCase))
        {
            return file.ContentType;
        }

        var ext = Path.GetExtension(file.FileName);
        if (AllowedImageExtensions.TryGetValue(ext, out var mapped))
        {
            return mapped;
        }

        throw new ArgumentException("Format gambar harus PNG, JPG, atau WEBP.");
    }
}

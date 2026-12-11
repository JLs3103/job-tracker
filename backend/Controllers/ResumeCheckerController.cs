using System.ComponentModel.DataAnnotations;
using System.Text;
using System.Text.Json;
using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers;

/// <summary>Analyzes uploaded PDF resumes against target job descriptions and manages scan history.</summary>
[ApiController]
[Route("api/resume-checker")]
[Produces("application/json")]
public sealed class ResumeCheckerController(
    AppDbContext dbContext,
    IAiExtractorService aiExtractorService,
    TimeProvider timeProvider) : ControllerBase
{
    private const long MaxCvBytes = 5 * 1024 * 1024;
    private const int MaxImages = 5;
    private const long MaxImageBytes = 5 * 1024 * 1024;
    private const long MaxTotalBytes = 30 * 1024 * 1024;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static readonly IReadOnlyDictionary<string, string> AllowedImageExtensions =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".png"] = "image/png",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".webp"] = "image/webp"
        };

    public sealed class ScanResumeFormRequest
    {
        public IFormFile? CvFile { get; set; }

        [MaxLength(30000)]
        public string? ResumeText { get; set; }

        public int? JobPostingId { get; set; }

        public int? JobApplicationId { get; set; }

        public int? OnGoingJobId { get; set; }

        [MaxLength(15000)]
        public string? CustomJobDescription { get; set; }

        [MaxLength(300)]
        public string? TargetLabel { get; set; }

        [MaxLength(30)]
        public string? Language { get; set; }

        public List<IFormFile>? Images { get; set; }
    }

    [HttpPost("scan")]
    [RequestSizeLimit(MaxTotalBytes)]
    [ProducesResponseType(typeof(ResumeScanResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<ResumeScanResponse>> ScanResume(
        [FromForm] ScanResumeFormRequest form,
        CancellationToken cancellationToken)
    {
        string resumeText;
        string fileName;
        ResumePdfLayoutAudit? pdfLayoutAudit = null;

        if (form.CvFile is { Length: > 0 })
        {
            if (form.CvFile.Length > MaxCvBytes)
            {
                throw new ArgumentException("Ukuran file CV maksimal 5 MB.");
            }
            if (!Path.GetExtension(form.CvFile.FileName).Equals(".pdf", StringComparison.OrdinalIgnoreCase))
            {
                throw new ArgumentException("Format file CV harus PDF (.pdf).");
            }

            await using var stream = form.CvFile.OpenReadStream();
            (resumeText, pdfLayoutAudit) = PdfTextExtractor.ExtractTextAndAudit(stream);
            fileName = Path.GetFileName(form.CvFile.FileName);
        }
        else if (!string.IsNullOrWhiteSpace(form.ResumeText))
        {
            resumeText = form.ResumeText.Trim();
            fileName = "Pasted Resume";
        }
        else
        {
            throw new ArgumentException("Upload file CV PDF atau tempel teks resume terlebih dahulu.");
        }

        var files = form.Images?.Where(f => f.Length > 0).ToList() ?? [];
        var hasTarget = form.JobPostingId is not null ||
            form.JobApplicationId is not null ||
            form.OnGoingJobId is not null;

        if (!hasTarget &&
            string.IsNullOrWhiteSpace(form.CustomJobDescription) &&
            files.Count == 0)
        {
            throw new ArgumentException(
                "Pilih target lowongan/lamaran, isi deskripsi lowongan, atau lampirkan screenshot JD terlebih dahulu.");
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

            var extension = Path.GetExtension(file.FileName);
            if (!AllowedImageExtensions.TryGetValue(extension, out var mimeType))
            {
                throw new ArgumentException("Format gambar harus PNG, JPG, JPEG, atau WEBP.");
            }

            await using var ms = new MemoryStream();
            await file.CopyToAsync(ms, cancellationToken);
            images.Add(new CoverLetterImage(mimeType, ms.ToArray()));
        }

        var (jobContextBlock, resolvedLabel) = await BuildTargetContextAsync(form, cancellationToken);
        var targetLabel = !string.IsNullOrWhiteSpace(form.TargetLabel)
            ? form.TargetLabel.Trim()
            : resolvedLabel ?? "Posisi Kustom";

        var (report, providerUsed) = await aiExtractorService.AnalyzeResumeAsync(
            resumeText,
            jobContextBlock,
            form.CustomJobDescription,
            images,
            form.Language,
            cancellationToken);

        if (pdfLayoutAudit is not null)
        {
            var warningCount = pdfLayoutAudit.Warnings.Count;
            var adjustedFormatScore = warningCount > 0
                ? Math.Max(45, report.FormatScore.Score - warningCount * 8)
                : report.FormatScore.Score;
            report = report with
            {
                PdfLayoutAudit = pdfLayoutAudit,
                FormatScore = report.FormatScore with
                {
                    Score = adjustedFormatScore,
                    SuggestionCount = report.FormatScore.SuggestionCount + warningCount
                },
                TotalSuggestions = report.TotalSuggestions + warningCount
            };
        }

        var entity = new ResumeScan
        {
            TargetLabel = targetLabel,
            FileName = fileName,
            MatchScore = report.MatchScore,
            TotalSuggestions = report.TotalSuggestions,
            ProviderUsed = providerUsed,
            ReportJson = JsonSerializer.Serialize(report, JsonOptions),
            ResumeText = resumeText,
            CreatedAt = timeProvider.GetUtcNow()
        };

        dbContext.ResumeScans.Add(entity);
        await dbContext.SaveChangesAsync(cancellationToken);

        return Ok(new ResumeScanResponse(
            entity.Id,
            entity.TargetLabel,
            entity.FileName,
            entity.ProviderUsed,
            entity.CreatedAt,
            report,
            entity.ResumeText));
    }

    [HttpGet("history")]
    [ProducesResponseType(typeof(IReadOnlyList<ResumeScanSummaryResponse>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<ResumeScanSummaryResponse>>> GetHistory(
        CancellationToken cancellationToken)
    {
        var items = await dbContext.ResumeScans
            .AsNoTracking()
            .OrderByDescending(item => item.CreatedAt)
            .ThenByDescending(item => item.Id)
            .Take(30)
            .Select(item => new ResumeScanSummaryResponse(
                item.Id,
                item.TargetLabel,
                item.FileName,
                item.MatchScore,
                item.TotalSuggestions,
                item.ProviderUsed,
                item.CreatedAt))
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

    [HttpGet("history/{id:int}")]
    [ProducesResponseType(typeof(ResumeScanResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ResumeScanResponse>> GetScanById(
        [FromRoute] int id,
        CancellationToken cancellationToken)
    {
        var item = await dbContext.ResumeScans
            .AsNoTracking()
            .FirstOrDefaultAsync(scan => scan.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Resume scan with ID {id} was not found.");

        var report = JsonSerializer.Deserialize<ResumeScanReport>(item.ReportJson, JsonOptions)
            ?? throw new InvalidOperationException("Saved resume scan report could not be parsed.");

        return Ok(new ResumeScanResponse(
            item.Id,
            item.TargetLabel,
            item.FileName,
            item.ProviderUsed,
            item.CreatedAt,
            report,
            item.ResumeText));
    }

    [HttpPut("history/{id:int}/resume")]
    [ProducesResponseType(typeof(ResumeScanResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ResumeScanResponse>> UpdateResumeText(
        [FromRoute] int id,
        [FromBody] UpdateResumeTextRequest request,
        CancellationToken cancellationToken)
    {
        var item = await dbContext.ResumeScans
            .FirstOrDefaultAsync(scan => scan.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Resume scan with ID {id} was not found.");

        item.ResumeText = request.ResumeText.Trim();
        await dbContext.SaveChangesAsync(cancellationToken);

        var report = JsonSerializer.Deserialize<ResumeScanReport>(item.ReportJson, JsonOptions)
            ?? throw new InvalidOperationException("Saved resume scan report could not be parsed.");

        return Ok(new ResumeScanResponse(
            item.Id,
            item.TargetLabel,
            item.FileName,
            item.ProviderUsed,
            item.CreatedAt,
            report,
            item.ResumeText));
    }

    [HttpPost("export/docx")]
    [Produces("application/vnd.openxmlformats-officedocument.wordprocessingml.document")]
    public IActionResult ExportDocx([FromBody] ExportResumeDocumentRequest request)
    {
        var bytes = ResumeDocumentService.BuildDocx(request.ResumeText);
        var prefix = string.IsNullOrWhiteSpace(request.FileNamePrefix)
            ? "Resume-Updated"
            : request.FileNamePrefix.Trim().Replace(' ', '-');
        return File(
            bytes,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            $"{prefix}.docx");
    }

    [HttpPost("export/pdf")]
    [Produces("application/pdf")]
    public IActionResult ExportPdf([FromBody] ExportResumeDocumentRequest request)
    {
        var bytes = ResumeDocumentService.BuildPdf(request.ResumeText);
        var prefix = string.IsNullOrWhiteSpace(request.FileNamePrefix)
            ? "Resume-Updated"
            : request.FileNamePrefix.Trim().Replace(' ', '-');
        return File(bytes, "application/pdf", $"{prefix}.pdf");
    }

    [HttpDelete("history/{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteScan(
        [FromRoute] int id,
        CancellationToken cancellationToken)
    {
        var item = await dbContext.ResumeScans
            .FirstOrDefaultAsync(scan => scan.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Resume scan with ID {id} was not found.");

        dbContext.ResumeScans.Remove(item);
        await dbContext.SaveChangesAsync(cancellationToken);
        return NoContent();
    }

    private async Task<(string ContextBlock, string? ContextLabel)> BuildTargetContextAsync(
        ScanResumeFormRequest form,
        CancellationToken cancellationToken)
    {
        var sb = new StringBuilder();
        string? label = null;

        if (form.JobPostingId is int postingId)
        {
            var job = await dbContext.JobPostings
                .AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == postingId, cancellationToken)
                ?? throw new KeyNotFoundException($"Job posting with ID {postingId} was not found.");

            label = $"{job.JobTitle} / {job.CompanyName}";
            sb.AppendLine("## TARGET JOB POSTING");
            sb.AppendLine($"- Company: {job.CompanyName}");
            sb.AppendLine($"- Job Title: {job.JobTitle}");
            if (!string.IsNullOrWhiteSpace(job.Location)) sb.AppendLine($"- Location: {job.Location}");
            if (job.TargetRoles.Length > 0) sb.AppendLine($"- Target Roles: {string.Join(", ", job.TargetRoles)}");
            if (job.TechnicalSkills.Length > 0) sb.AppendLine($"- Required Technical Skills: {string.Join(", ", job.TechnicalSkills)}");
            if (job.Qualifications.Length > 0)
            {
                sb.AppendLine("- Qualifications:");
                foreach (var q in job.Qualifications) sb.AppendLine($"  - {q}");
            }
        }
        else if (form.JobApplicationId is int appId)
        {
            var app = await dbContext.JobApplications
                .AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == appId, cancellationToken)
                ?? throw new KeyNotFoundException($"Job application with ID {appId} was not found.");

            label = $"{app.JobTitle} / {app.Company}";
            sb.AppendLine("## TARGET JOB APPLICATION");
            sb.AppendLine($"- Company: {app.Company}");
            sb.AppendLine($"- Job Title: {app.JobTitle}");
            if (!string.IsNullOrWhiteSpace(app.Notes)) sb.AppendLine($"- Notes: {app.Notes}");
        }
        else if (form.OnGoingJobId is int onGoingId)
        {
            var ongoing = await dbContext.OnGoingJobs
                .AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == onGoingId, cancellationToken)
                ?? throw new KeyNotFoundException($"On-going job with ID {onGoingId} was not found.");

            label = $"{ongoing.JobTitle} / {ongoing.Company}";
            sb.AppendLine("## TARGET ON-GOING JOB");
            sb.AppendLine($"- Company: {ongoing.Company}");
            sb.AppendLine($"- Job Title: {ongoing.JobTitle}");
            if (!string.IsNullOrWhiteSpace(ongoing.Notes)) sb.AppendLine($"- Notes: {ongoing.Notes}");
        }

        return (sb.ToString(), label);
    }
}

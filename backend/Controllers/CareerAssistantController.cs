using System.ComponentModel.DataAnnotations;
using System.Text;
using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace backend.Controllers;

/// <summary>Context-aware AI Career and Interview Copilot grounded in user profile and tracker data.</summary>
[ApiController]
[Route("api/assistant")]
[Produces("application/json")]
public sealed class CareerAssistantController(
    AppDbContext dbContext,
    IAiExtractorService aiExtractorService,
    IOptions<AiOptions> aiOptions,
    IHttpClientFactory httpClientFactory) : ControllerBase
{
    [HttpGet("status")]
    [ProducesResponseType(typeof(AiProviderStatusResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<AiProviderStatusResponse>> GetAiStatus(
        CancellationToken cancellationToken)
    {
        var opts = aiOptions.Value;
        var geminiConfigured = !string.IsNullOrWhiteSpace(opts.GeminiApiKey);
        var ollamaReachable = false;

        try
        {
            var baseUrl = opts.OllamaBaseUrl.TrimEnd('/');
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeoutCts.CancelAfter(TimeSpan.FromMilliseconds(1500));
            var client = httpClientFactory.CreateClient("Ollama");
            using var response = await client.GetAsync($"{baseUrl}/api/tags", timeoutCts.Token);
            ollamaReachable = response.IsSuccessStatusCode;
        }
        catch
        {
            ollamaReachable = false;
        }

        var activeMode = (geminiConfigured, ollamaReachable) switch
        {
            (true, true) => "Gemini + Ollama Fallback",
            (true, false) => "Gemini",
            (false, true) => "Ollama Lokal",
            _ => "Belum Terkonfigurasi"
        };

        return Ok(new AiProviderStatusResponse(
            geminiConfigured,
            opts.GeminiModel,
            ollamaReachable,
            opts.OllamaModel,
            activeMode));
    }
    [HttpGet("contexts")]
    [ProducesResponseType(typeof(IReadOnlyList<AssistantContextOption>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<AssistantContextOption>>> GetContexts(
        CancellationToken cancellationToken)
    {
        var applications = await dbContext.JobApplications
            .AsNoTracking()
            .OrderByDescending(item => item.LastUpdated)
            .Take(25)
            .Select(item => new AssistantContextOption(
                $"application:{item.Id}",
                "application",
                item.Id,
                $"[Job Applied] {item.Company} — {item.JobTitle}",
                $"{item.Status} ({item.Result}) • via {item.AppliedVia}"))
            .ToListAsync(cancellationToken);

        var onGoing = await dbContext.OnGoingJobs
            .AsNoTracking()
            .OrderByDescending(item => item.CreatedAt)
            .Take(25)
            .Select(item => new AssistantContextOption(
                $"ongoing:{item.Id}",
                "ongoing",
                item.Id,
                $"[On Going] {item.Company} — {item.JobTitle}",
                item.Notes ?? item.Link))
            .ToListAsync(cancellationToken);

        var postings = await dbContext.JobPostings
            .AsNoTracking()
            .Where(item => item.Status == JobStatus.SAVED || item.Status == JobStatus.NEW)
            .OrderByDescending(item => item.MatchScore ?? -1)
            .ThenByDescending(item => item.PublishedAt)
            .Take(25)
            .Select(item => new AssistantContextOption(
                $"posting:{item.Id}",
                "posting",
                item.Id,
                $"[Lowongan {item.Status}] {item.CompanyName} — {item.JobTitle}",
                item.Location ?? item.Source.ToString()))
            .ToListAsync(cancellationToken);

        return Ok(applications.Concat(onGoing).Concat(postings).ToArray());
    }

    [HttpPost("chat")]
    [ProducesResponseType(typeof(CareerChatResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<CareerChatResponse>> Chat(
        [FromBody] CareerChatRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Message))
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Pesan kosong",
                Detail = "Masukkan pertanyaan atau instruksi untuk AI Assistant."
            });
        }

        var (contextBlock, contextLabel) = await BuildContextAsync(request, cancellationToken);
        var response = await aiExtractorService.ChatCareerAssistantAsync(
            request,
            contextBlock,
            contextLabel,
            cancellationToken);

        return Ok(response);
    }

    private const int MaxPrepImages = 5;
    private const long MaxPrepImageBytes = 5 * 1024 * 1024;
    private const long MaxPrepTotalBytes = 25 * 1024 * 1024;

    private static readonly IReadOnlyDictionary<string, string> AllowedPrepImageExtensions =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".png"] = "image/png",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".webp"] = "image/webp"
        };

    public sealed class InterviewPrepFormRequest
    {
        public int? JobPostingId { get; set; }

        public int? JobApplicationId { get; set; }

        public int? OnGoingJobId { get; set; }

        [MaxLength(4000)]
        public string? CustomJobDescription { get; set; }

        [MaxLength(30)]
        public string? Language { get; set; }

        public List<IFormFile>? Images { get; set; }
    }

    [HttpPost("interview-prep")]
    [RequestSizeLimit(MaxPrepTotalBytes)]
    [ProducesResponseType(typeof(InterviewPrepResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status502BadGateway)]
    public async Task<ActionResult<InterviewPrepResponse>> GenerateInterviewPrep(
        [FromForm] InterviewPrepFormRequest form,
        CancellationToken cancellationToken)
    {
        var files = form.Images?.Where(f => f.Length > 0).ToList() ?? [];
        var hasTarget = form.JobPostingId is not null ||
            form.JobApplicationId is not null ||
            form.OnGoingJobId is not null;

        if (!hasTarget &&
            string.IsNullOrWhiteSpace(form.CustomJobDescription) &&
            files.Count == 0)
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Target posisi belum dipilih",
                Detail = "Pilih konteks lowongan/lamaran, masukkan deskripsi posisi, atau lampirkan screenshot terlebih dahulu."
            });
        }

        if (files.Count > MaxPrepImages)
        {
            throw new ArgumentException($"Maksimal {MaxPrepImages} gambar screenshot.");
        }

        var images = new List<CoverLetterImage>(files.Count);
        foreach (var file in files)
        {
            if (file.Length > MaxPrepImageBytes)
            {
                throw new ArgumentException("Ukuran setiap gambar maksimal 5 MB.");
            }

            var extension = Path.GetExtension(file.FileName);
            if (!AllowedPrepImageExtensions.TryGetValue(extension, out var mimeType))
            {
                throw new ArgumentException("Format gambar harus PNG, JPG, JPEG, atau WEBP.");
            }

            await using var ms = new MemoryStream();
            await file.CopyToAsync(ms, cancellationToken);
            images.Add(new CoverLetterImage(mimeType, ms.ToArray()));
        }

        var request = new InterviewPrepRequest
        {
            JobPostingId = form.JobPostingId,
            JobApplicationId = form.JobApplicationId,
            OnGoingJobId = form.OnGoingJobId,
            CustomJobDescription = form.CustomJobDescription,
            Language = form.Language,
            Images = images
        };

        var (contextBlock, contextLabel) = await BuildContextAsync(
            new CareerChatRequest
            {
                Message = "Interview Prep",
                JobPostingId = request.JobPostingId,
                JobApplicationId = request.JobApplicationId,
                OnGoingJobId = request.OnGoingJobId,
                IncludeTrackerSummary = false,
                Language = request.Language
            },
            cancellationToken);

        var result = await aiExtractorService.GenerateInterviewPrepAsync(
            request,
            contextBlock,
            contextLabel ?? "Posisi Kustom",
            cancellationToken);

        return Ok(result);
    }

    private async Task<(string ContextBlock, string? ContextLabel)> BuildContextAsync(
        CareerChatRequest request,
        CancellationToken cancellationToken)
    {
        var sb = new StringBuilder();
        string? contextLabel = null;

        if (request.JobPostingId is int postingId)
        {
            var job = await dbContext.JobPostings
                .AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == postingId, cancellationToken)
                ?? throw new KeyNotFoundException($"Job posting with ID {postingId} was not found.");

            contextLabel = $"{job.CompanyName} — {job.JobTitle}";
            sb.AppendLine("## FOCUSED JOB POSTING (ACTIVE CONTEXT)");
            sb.AppendLine($"- Company: {job.CompanyName}");
            sb.AppendLine($"- Job Title: {job.JobTitle}");
            sb.AppendLine($"- Location: {job.Location ?? "Not specified"}");
            sb.AppendLine($"- Source: {job.Source} ({job.ExternalUrl})");
            if (job.MatchScore.HasValue)
            {
                sb.AppendLine($"- Match Score: {job.MatchScore.Value}% ({job.MatchReason ?? "N/A"})");
            }
            if (job.TargetRoles.Length > 0)
            {
                sb.AppendLine($"- Target Roles: {string.Join(", ", job.TargetRoles)}");
            }
            if (job.TechnicalSkills.Length > 0)
            {
                sb.AppendLine($"- Technical Skills: {string.Join(", ", job.TechnicalSkills)}");
            }
            if (job.Qualifications.Length > 0)
            {
                sb.AppendLine("- Qualifications:");
                foreach (var qual in job.Qualifications)
                {
                    sb.AppendLine($"  - {qual}");
                }
            }
            sb.AppendLine();
        }
        else if (request.JobApplicationId is int applicationId)
        {
            var app = await dbContext.JobApplications
                .AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == applicationId, cancellationToken)
                ?? throw new KeyNotFoundException($"Job application with ID {applicationId} was not found.");

            contextLabel = $"{app.Company} — {app.JobTitle}";
            sb.AppendLine("## FOCUSED JOB APPLICATION (Job Applied)");
            sb.AppendLine($"- Company: {app.Company}");
            sb.AppendLine($"- Job Title: {app.JobTitle}");
            sb.AppendLine($"- Applied Via: {app.AppliedVia}");
            sb.AppendLine($"- Applied Date: {app.AppliedDate:yyyy-MM-dd HH:mm}");
            sb.AppendLine($"- Current Status: {app.Status}");
            sb.AppendLine($"- Result: {app.Result}");
            if (!string.IsNullOrWhiteSpace(app.AppliedLink))
            {
                sb.AppendLine($"- Link: {app.AppliedLink}");
            }
            sb.AppendLine();
        }
        else if (request.OnGoingJobId is int onGoingId)
        {
            var ongoing = await dbContext.OnGoingJobs
                .AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == onGoingId, cancellationToken)
                ?? throw new KeyNotFoundException($"On-going job with ID {onGoingId} was not found.");

            contextLabel = $"{ongoing.Company} — {ongoing.JobTitle}";
            sb.AppendLine("## FOCUSED ON-GOING JOB (Target Lamaran)");
            sb.AppendLine($"- Company: {ongoing.Company}");
            sb.AppendLine($"- Job Title: {ongoing.JobTitle}");
            sb.AppendLine($"- Link: {ongoing.Link}");
            if (!string.IsNullOrWhiteSpace(ongoing.Notes))
            {
                sb.AppendLine($"- Notes: {ongoing.Notes}");
            }
            sb.AppendLine();
        }

        if (request.IncludeTrackerSummary)
        {
            var apps = await dbContext.JobApplications
                .AsNoTracking()
                .OrderByDescending(item => item.LastUpdated)
                .ToListAsync(cancellationToken);

            var inProgress = apps.Count(a => a.Result == ApplicationResult.InProgress);
            var accepted = apps.Count(a => a.Result == ApplicationResult.Accepted);
            var rejected = apps.Count(a => a.Result == ApplicationResult.Rejected);
            var onGoingCount = await dbContext.OnGoingJobs.AsNoTracking().CountAsync(cancellationToken);

            sb.AppendLine("## CAREER TRACKER SUMMARY");
            sb.AppendLine($"- Total Applications: {apps.Count} (InProgress: {inProgress}, Accepted: {accepted}, Rejected: {rejected})");
            sb.AppendLine($"- On-Going Bookmarks: {onGoingCount}");

            if (apps.Count > 0)
            {
                var topPlatforms = apps
                    .GroupBy(a => a.AppliedVia)
                    .OrderByDescending(g => g.Count())
                    .Take(5)
                    .Select(g => $"{g.Key} ({g.Count()})");
                sb.AppendLine($"- Top Applied Channels: {string.Join(", ", topPlatforms)}");
                sb.AppendLine("- Recent Applications (latest 8):");
                foreach (var item in apps.Take(8))
                {
                    sb.AppendLine($"  - {item.Company} | {item.JobTitle} | {item.Status} | {item.Result} | {item.AppliedVia} | {item.AppliedDate:yyyy-MM-dd}");
                }
            }
        }

        return (sb.ToString(), contextLabel);
    }
}

using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace backend.Models;

public sealed record CareerChatMessageDto
{
    [Required, MaxLength(20)]
    public required string Role { get; init; }

    [Required, MaxLength(8000)]
    public required string Content { get; init; }
}

public sealed record CareerChatRequest
{
    [Required, MaxLength(4000)]
    public required string Message { get; init; }

    public IReadOnlyList<CareerChatMessageDto>? History { get; init; }

    public int? JobPostingId { get; init; }

    public int? JobApplicationId { get; init; }

    public int? OnGoingJobId { get; init; }

    public bool IncludeTrackerSummary { get; init; } = true;

    [MaxLength(30)]
    public string? Language { get; init; }

    [JsonIgnore]
    public IReadOnlyList<CoverLetterImage>? Images { get; init; }
}

public sealed record CareerChatResponse(
    string Reply,
    string ProviderUsed,
    string? ContextLabel);

public sealed record AssistantContextOption(
    string Key,
    string Kind,
    int Id,
    string Label,
    string Subtitle);

public sealed record InterviewPrepRequest
{
    public int? JobPostingId { get; init; }

    public int? JobApplicationId { get; init; }

    public int? OnGoingJobId { get; init; }

    [MaxLength(4000)]
    public string? CustomJobDescription { get; init; }

    [MaxLength(30)]
    public string? Language { get; init; }

    [JsonIgnore]
    public IReadOnlyList<CoverLetterImage>? Images { get; init; }
}

public sealed record InterviewPrepQuestion(
    string Category,
    string Question,
    string FocusTip,
    string SampleOutline);

public sealed record InterviewPrepResponse(
    int FitScore,
    string FitSummary,
    IReadOnlyList<string> Strengths,
    IReadOnlyList<string> Gaps,
    IReadOnlyList<InterviewPrepQuestion> Questions,
    string ProviderUsed,
    string? ContextLabel);

public sealed record AiProviderStatusResponse(
    bool GeminiConfigured,
    string GeminiModel,
    bool OllamaReachable,
    string OllamaModel,
    string ActiveMode);

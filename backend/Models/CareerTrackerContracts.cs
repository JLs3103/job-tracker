using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public sealed record JobApplicationHistoryResponse(
    int Id,
    int JobApplicationId,
    string EventType,
    string Status,
    ApplicationResult Result,
    string? Note,
    DateTimeOffset OccurredAt);

public sealed record JobApplicationResponse(
    int Id,
    string Company,
    string JobTitle,
    string AppliedVia,
    string? AppliedLink,
    DateTimeOffset AppliedDate,
    DateTimeOffset LastUpdated,
    string Status,
    ApplicationResult Result,
    int? SourceJobPostingId,
    string? Notes,
    DateTimeOffset? NextInterviewAt,
    IReadOnlyList<JobApplicationHistoryResponse> History);

public sealed record RecordFollowUpRequest
{
    [MaxLength(500)]
    public string? Note { get; init; }
}

public sealed record CreateJobApplicationRequest
{
    [Required, MaxLength(300)]
    public required string Company { get; init; }

    [Required, MaxLength(300)]
    public required string JobTitle { get; init; }

    [MaxLength(120)]
    public string AppliedVia { get; init; } = "Career Site";

    [MaxLength(2048)]
    public string? AppliedLink { get; init; }

    public DateTimeOffset? AppliedDate { get; init; }

    public DateTimeOffset? LastUpdated { get; init; }

    [MaxLength(120)]
    public string Status { get; init; } = "Applied";

    public ApplicationResult Result { get; init; } = ApplicationResult.InProgress;

    [MaxLength(1000)]
    public string? Notes { get; init; }

    public DateTimeOffset? NextInterviewAt { get; init; }
}

public sealed record UpdateJobApplicationRequest
{
    [MaxLength(300)]
    public string? Company { get; init; }

    [MaxLength(300)]
    public string? JobTitle { get; init; }

    [MaxLength(120)]
    public string? AppliedVia { get; init; }

    [MaxLength(2048)]
    public string? AppliedLink { get; init; }

    public DateTimeOffset? AppliedDate { get; init; }

    public DateTimeOffset? LastUpdated { get; init; }

    [MaxLength(120)]
    public string? Status { get; init; }

    public ApplicationResult? Result { get; init; }

    [MaxLength(1000)]
    public string? Notes { get; init; }

    public DateTimeOffset? NextInterviewAt { get; init; }

    public bool ClearNextInterviewAt { get; init; }
}

public sealed record OnGoingJobResponse(
    int Id,
    string Company,
    string JobTitle,
    string Link,
    string? Notes,
    DateTimeOffset CreatedAt);

public sealed record CreateOnGoingJobRequest
{
    [Required, MaxLength(300)]
    public required string Company { get; init; }

    [Required, MaxLength(300)]
    public required string JobTitle { get; init; }

    [Required, MaxLength(2048)]
    public required string Link { get; init; }

    [MaxLength(500)]
    public string? Notes { get; init; }
}

public sealed record UpdateOnGoingJobRequest
{
    [MaxLength(300)]
    public string? Company { get; init; }

    [MaxLength(300)]
    public string? JobTitle { get; init; }

    [MaxLength(2048)]
    public string? Link { get; init; }

    [MaxLength(500)]
    public string? Notes { get; init; }
}

public sealed record MoveOnGoingToAppliedRequest
{
    [MaxLength(120)]
    public string? AppliedVia { get; init; }
}

public sealed record CareerSiteResponse(
    int Id,
    string Name,
    string Url,
    string? LastJobUpdated,
    DateTimeOffset? LastCheckedAt);

public sealed record CreateCareerSiteRequest
{
    [Required, MaxLength(300)]
    public required string Name { get; init; }

    [Required, MaxLength(2048)]
    public required string Url { get; init; }

    [MaxLength(500)]
    public string? LastJobUpdated { get; init; }
}

public sealed record UpdateCareerSiteRequest
{
    [MaxLength(300)]
    public string? Name { get; init; }

    [MaxLength(2048)]
    public string? Url { get; init; }

    [MaxLength(500)]
    public string? LastJobUpdated { get; init; }
}

public sealed record ReorderCareerSitesRequest
{
    [Required]
    public required IReadOnlyList<int> OrderedIds { get; init; }
}

public sealed record CareerBackupPayload(
    int Version,
    DateTimeOffset ExportedAt,
    CandidateProfile? Profile,
    IReadOnlyList<JobApplicationResponse> Applications,
    IReadOnlyList<OnGoingJobResponse> OnGoingJobs,
    IReadOnlyList<CareerSiteResponse> CareerSites);

public sealed record CareerRestoreRequest
{
    [MaxLength(20)]
    public string Mode { get; init; } = "Merge";

    [Required]
    public required CareerBackupPayload Backup { get; init; }
}

public sealed record CareerRestoreResponse(
    int ApplicationsRestored,
    int OnGoingRestored,
    int CareerSitesRestored,
    bool ProfileRestored);

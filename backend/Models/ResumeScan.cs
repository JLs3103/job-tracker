using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public sealed class ResumeScan
{
    public int Id { get; set; }

    [Required, MaxLength(300)]
    public required string TargetLabel { get; set; }

    [Required, MaxLength(260)]
    public required string FileName { get; set; }

    public int MatchScore { get; set; }

    public int TotalSuggestions { get; set; }

    [Required, MaxLength(40)]
    public required string ProviderUsed { get; set; }

    [Required]
    public required string ReportJson { get; set; }

    [Required]
    public required string ResumeText { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

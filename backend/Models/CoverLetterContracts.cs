using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public sealed record CoverLetterImage(string MimeType, byte[] Data);

public sealed record GenerateCoverLetterRequest
{
    [Required, MaxLength(300)]
    public required string CompanyName { get; init; }

    [Required, MaxLength(300)]
    public required string JobTitle { get; init; }

    [MaxLength(300)]
    public string? Location { get; init; }

    [MaxLength(25000)]
    public string? JobDescription { get; init; }

    [MaxLength(40)]
    public string Language { get; init; } = "Auto";

    [MaxLength(20)]
    public string Tone { get; init; } = "Formal";

    [MaxLength(20)]
    public string Length { get; init; } = "Short";

    public IReadOnlyList<CoverLetterImage>? Images { get; init; }
}

public sealed record GenerateCoverLetterResponse(
    string CompanyName,
    string JobTitle,
    string? Location,
    string Language,
    string ProviderUsed,
    IReadOnlyList<string> HeaderLines,
    string Salutation,
    IReadOnlyList<string> Paragraphs,
    string Closing,
    string ShortIntroMessage,
    string ExpectedSalary,
    string ExpectedSalaryRange,
    string SalaryJustification);

public sealed record ExportCoverLetterRequest
{
    [Required, MaxLength(300)]
    public required string CompanyName { get; init; }

    [Required, MaxLength(300)]
    public required string JobTitle { get; init; }

    [MaxLength(300)]
    public string? Location { get; init; }

    [Required, MaxLength(200)]
    public required string Salutation { get; init; }

    [Required]
    public required IReadOnlyList<string> Paragraphs { get; init; }

    [Required, MaxLength(200)]
    public required string Closing { get; init; }

    [Required, MaxLength(10)]
    public string Format { get; init; } = "docx";

    [MaxLength(100)]
    public string? DateText { get; init; }
}

public sealed record SaveCoverLetterResponse(
    string FolderPath,
    IReadOnlyList<string> SavedFiles);

public sealed record OpenCoverLetterFolderRequest
{
    [Required, MaxLength(500)]
    public required string FolderPath { get; init; }
}

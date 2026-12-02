using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public sealed class JobTargetPreset
{
    public int Id { get; set; }

    [Required, MaxLength(120)]
    public required string Name { get; set; }

    [Required, MaxLength(80)]
    public required string Category { get; set; }

    public string[] Keywords { get; set; } = [];

    public bool IsSelected { get; set; }

    public bool IsCustom { get; set; }
}

public sealed class JobMajorPreset
{
    public int Id { get; set; }

    [Required, MaxLength(120)]
    public required string Name { get; set; }

    public string[] Aliases { get; set; } = [];

    public bool IsSelected { get; set; }

    public bool IsCustom { get; set; }
}

public sealed class JobSearchPreference
{
    public const int SingletonId = 1;

    public int Id { get; set; }

    public string[] EducationLevels { get; set; } = [];
}

public sealed record JobTargetPresetDto(
    int Id,
    string Name,
    string Category,
    IReadOnlyList<string> Keywords,
    bool IsSelected,
    bool IsCustom);

public sealed record JobMajorPresetDto(
    int Id,
    string Name,
    IReadOnlyList<string> Aliases,
    bool IsSelected,
    bool IsCustom);

public sealed record JobTargetPreferencesResponse(
    IReadOnlyList<JobTargetPresetDto> Targets,
    IReadOnlyList<JobMajorPresetDto> Majors,
    IReadOnlyList<string> EducationLevels);

public sealed record UpdateJobTargetSelectionRequest
{
    [Required]
    public required IReadOnlyList<int> SelectedTargetIds { get; init; }

    [Required]
    public required IReadOnlyList<int> SelectedMajorIds { get; init; }

    [Required]
    public required IReadOnlyList<string> EducationLevels { get; init; }
}

public sealed record CreateCustomTargetRequest
{
    [Required, MaxLength(120)]
    public required string Name { get; init; }

    [MaxLength(80)]
    public string? Category { get; init; }

    [Required]
    public required IReadOnlyList<string> Keywords { get; init; }

    public bool SelectImmediately { get; init; } = true;
}

public sealed record CreateCustomMajorRequest
{
    [Required, MaxLength(120)]
    public required string Name { get; init; }

    public IReadOnlyList<string>? Aliases { get; init; }

    public bool SelectImmediately { get; init; } = true;
}

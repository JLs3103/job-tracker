namespace backend.Models;

public sealed record ResumeCategoryScore(
    int Score,
    int SuggestionCount);

public sealed record ResumeSkillMatchItem(
    string Skill,
    bool Required,
    int JobCount,
    int ResumeCount);

public sealed record ResumeDateCheckItem(
    string Section,
    bool ReverseChronological,
    bool IncludesMonthYear,
    bool AvoidsExactDay,
    bool AtsFormat);

public sealed record ResumeSectionCheckItem(
    string Name,
    string Preview,
    bool Present);

public sealed record ResumePdfLayoutAudit(
    int PageCount,
    bool SingleColumnPass,
    bool ReadableFontSizePass,
    double MinFontSizePt,
    bool PageCountPass,
    IReadOnlyList<string> Warnings);

public sealed record ResumeEditorSuggestion(
    string Id,
    string Category,
    string Title,
    string Description,
    int Points,
    string? TargetExcerpt,
    string SuggestedReplacement);

public sealed record ResumeScanReport(
    int MatchScore,
    int TotalSuggestions,
    string OverviewSummary,
    IReadOnlyList<string> Highlights,
    IReadOnlyList<string> Improvements,
    ResumeCategoryScore ContentScore,
    ResumeCategoryScore SkillsScore,
    ResumeCategoryScore FormatScore,
    ResumeCategoryScore SectionsScore,
    ResumeCategoryScore StyleScore,
    IReadOnlyList<string> MeasurableResultSuggestions,
    bool SpellingGrammarPass,
    string SpellingGrammarNote,
    IReadOnlyList<ResumeSkillMatchItem> HardSkills,
    IReadOnlyList<ResumeSkillMatchItem> SoftSkills,
    IReadOnlyList<ResumeDateCheckItem> DateChecks,
    bool ResumeLengthPass,
    string ResumeLengthNote,
    IReadOnlyList<string> BulletPointSuggestions,
    IReadOnlyList<ResumeSectionCheckItem> SectionChecks,
    bool VoicePass,
    string VoiceNote,
    IReadOnlyList<string> ToneTags,
    bool BuzzwordsPass,
    string BuzzwordsNote,
    IReadOnlyList<ResumeEditorSuggestion>? EditorSuggestions = null,
    ResumePdfLayoutAudit? PdfLayoutAudit = null);

public sealed record ResumeScanResponse(
    int Id,
    string TargetLabel,
    string FileName,
    string ProviderUsed,
    DateTimeOffset CreatedAt,
    ResumeScanReport Report,
    string? ResumeText = null);

public sealed record UpdateResumeTextRequest
{
    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.MaxLength(35000)]
    public required string ResumeText { get; init; }
}

public sealed record ExportResumeDocumentRequest
{
    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.MaxLength(35000)]
    public required string ResumeText { get; init; }

    [System.ComponentModel.DataAnnotations.MaxLength(200)]
    public string? FileNamePrefix { get; init; }
}

public sealed record ResumeScanSummaryResponse(
    int Id,
    string TargetLabel,
    string FileName,
    int MatchScore,
    int TotalSuggestions,
    string ProviderUsed,
    DateTimeOffset CreatedAt);

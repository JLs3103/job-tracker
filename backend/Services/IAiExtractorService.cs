using backend.Models;

namespace backend.Services;

public interface IAiExtractorService
{
    Task<JobExtraction> ExtractAsync(
        JobArticle article,
        CancellationToken cancellationToken,
        IReadOnlyList<string>? targetFocusNames = null);

    Task<CandidateProfile> ExtractProfileFromCvAsync(
        string cvText,
        CancellationToken cancellationToken);

    Task<GenerateCoverLetterResponse> GenerateCoverLetterAsync(
        GenerateCoverLetterRequest request,
        CancellationToken cancellationToken);

    Task<CareerChatResponse> ChatCareerAssistantAsync(
        CareerChatRequest request,
        string contextBlock,
        string? contextLabel,
        CancellationToken cancellationToken);

    Task<InterviewPrepResponse> GenerateInterviewPrepAsync(
        InterviewPrepRequest request,
        string contextBlock,
        string? contextLabel,
        CancellationToken cancellationToken);
}

using backend.Models;

namespace backend.Services;

public interface IAiExtractorService
{
    Task<JobExtraction> ExtractAsync(
        JobArticle article,
        CancellationToken cancellationToken);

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
}

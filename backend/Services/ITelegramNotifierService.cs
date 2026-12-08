using backend.Models;

namespace backend.Services;

public interface ITelegramNotifierService
{
    Task SendTestMessageAsync(
        string botToken,
        string chatId,
        CancellationToken cancellationToken);

    Task SendNewJobsAsync(
        string botToken,
        string chatId,
        IReadOnlyList<JobPostingResponse> newJobs,
        CancellationToken cancellationToken);

    Task SendStatusMessageAsync(
        string botToken,
        string chatId,
        string title,
        string detail,
        CancellationToken cancellationToken);
}

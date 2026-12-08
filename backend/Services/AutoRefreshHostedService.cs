using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

public sealed class AutoRefreshHostedService(
    IServiceScopeFactory scopeFactory,
    TimeProvider timeProvider,
    ILogger<AutoRefreshHostedService> logger) : BackgroundService
{
    private static readonly TimeSpan PollInterval = TimeSpan.FromMinutes(1);
    private readonly SemaphoreSlim _runLock = new(1, 1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(PollInterval);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await TryRunIfDueAsync(forceRun: false, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown
        }
    }

    public async Task<NotificationActionResponse> TryRunIfDueAsync(
        bool forceRun,
        CancellationToken cancellationToken)
    {
        if (!await _runLock.WaitAsync(0, cancellationToken))
        {
            return new NotificationActionResponse(false, "Auto-refresh sedang berjalan.");
        }

        try
        {
            await using var scope = scopeFactory.CreateAsyncScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var jobService = scope.ServiceProvider.GetRequiredService<IJobService>();
            var telegramNotifier = scope.ServiceProvider.GetRequiredService<ITelegramNotifierService>();

            var setting = await dbContext.NotificationSettings
                .FirstOrDefaultAsync(item => item.Id == 1, cancellationToken);
            if (setting is null)
            {
                return new NotificationActionResponse(false, "Pengaturan Auto-Refresh belum disimpan.");
            }

            if (!forceRun && !setting.AutoRefreshEnabled)
            {
                return new NotificationActionResponse(false, "Auto-Refresh nonaktif.");
            }

            var now = timeProvider.GetUtcNow();
            var interval = TimeSpan.FromMinutes(Math.Clamp(setting.IntervalMinutes, 15, 1440));
            if (!forceRun &&
                setting.LastAutoRefreshAt is not null &&
                now - setting.LastAutoRefreshAt.Value < interval)
            {
                return new NotificationActionResponse(false, "Belum waktunya auto-refresh.");
            }

            try
            {
                var runStartedAt = timeProvider.GetUtcNow();
                var refreshResult = await jobService.RefreshAsync(cancellationToken);

                JobPostingResponse[] matchedJobs = [];
                if (refreshResult.NewJobsCount > 0)
                {
                    var recentJobs = await dbContext.JobPostings
                        .AsNoTracking()
                        .Where(job => job.CreatedAt >= runStartedAt)
                        .OrderByDescending(job => job.MatchScore ?? -1)
                        .ThenByDescending(job => job.PublishedAt)
                        .ToListAsync(cancellationToken);

                    matchedJobs = recentJobs
                        .Where(job => setting.MinMatchScore <= 0 || (job.MatchScore ?? 0) >= setting.MinMatchScore)
                        .Select(job => new JobPostingResponse(
                            job.Id,
                            job.ExternalUrl,
                            job.Source,
                            job.CompanyName,
                            job.JobTitle,
                            job.Qualifications,
                            job.TargetRoles,
                            job.TechnicalSkills,
                            job.Location,
                            job.MatchScore,
                            job.MatchReason,
                            job.Status,
                            job.PublishedAt,
                            job.CreatedAt,
                            JobExtractionFallback.IsFallback(job.CompanyName, job.Qualifications)))
                        .ToArray();
                }

                var sentCount = 0;
                var canNotifyTelegram = setting.TelegramEnabled &&
                    !string.IsNullOrWhiteSpace(setting.TelegramBotToken) &&
                    !string.IsNullOrWhiteSpace(setting.TelegramChatId);

                if (canNotifyTelegram)
                {
                    if (matchedJobs.Length > 0)
                    {
                        await telegramNotifier.SendNewJobsAsync(
                            setting.TelegramBotToken!,
                            setting.TelegramChatId!,
                            matchedJobs,
                            cancellationToken);
                        sentCount = matchedJobs.Length;
                    }
                    else
                    {
                        var emptyDetail = refreshResult.NewJobsCount > 0 && setting.MinMatchScore > 0
                            ? $"Ditemukan {refreshResult.NewJobsCount} loker baru, namun belum ada yang mencapai skor minimal {setting.MinMatchScore}%."
                            : refreshResult.Message;
                        await telegramNotifier.SendStatusMessageAsync(
                            setting.TelegramBotToken!,
                            setting.TelegramChatId!,
                            "Kerja IT — Refresh Otomatis",
                            emptyDetail,
                            cancellationToken);
                    }
                }

                var summary = refreshResult.NewJobsCount == 0
                    ? "Refresh otomatis selesai: belum ada loker baru."
                    : sentCount > 0
                        ? $"Refresh otomatis selesai: {refreshResult.NewJobsCount} loker baru ({sentCount} dikirim ke Telegram)."
                        : $"Refresh otomatis selesai: {refreshResult.NewJobsCount} loker baru.";

                setting.LastAutoRefreshAt = timeProvider.GetUtcNow();
                setting.LastStatusMessage = summary;
                await dbContext.SaveChangesAsync(cancellationToken);
                return new NotificationActionResponse(true, summary);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Scheduled auto-refresh run failed.");
                var errorMessage = $"Gagal auto-refresh: {ex.Message}";
                setting.LastAutoRefreshAt = timeProvider.GetUtcNow();
                setting.LastStatusMessage = errorMessage.Length > 500
                    ? errorMessage[..500]
                    : errorMessage;
                await dbContext.SaveChangesAsync(cancellationToken);
                return new NotificationActionResponse(false, setting.LastStatusMessage);
            }
        }
        finally
        {
            _runLock.Release();
        }
    }
}

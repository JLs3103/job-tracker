using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers;

/// <summary>Configures scheduled auto-refresh and Telegram notifications.</summary>
[ApiController]
[Route("api/notifications")]
[Produces("application/json")]
public sealed class NotificationsController(
    AppDbContext dbContext,
    ITelegramNotifierService telegramNotifier,
    AutoRefreshHostedService autoRefreshService) : ControllerBase
{
    [HttpGet("telegram")]
    [ProducesResponseType(typeof(TelegramNotificationSettingsResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<TelegramNotificationSettingsResponse>> GetSettings(
        CancellationToken cancellationToken)
    {
        var setting = await dbContext.NotificationSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == 1, cancellationToken);

        return Ok(ToResponse(setting));
    }

    [HttpPut("telegram")]
    [ProducesResponseType(typeof(TelegramNotificationSettingsResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<TelegramNotificationSettingsResponse>> UpdateSettings(
        [FromBody] UpdateTelegramNotificationSettingsRequest request,
        CancellationToken cancellationToken)
    {
        var setting = await dbContext.NotificationSettings
            .FirstOrDefaultAsync(item => item.Id == 1, cancellationToken);
        if (setting is null)
        {
            setting = new NotificationSetting { Id = 1 };
            dbContext.NotificationSettings.Add(setting);
        }

        setting.AutoRefreshEnabled = request.AutoRefreshEnabled;
        setting.IntervalMinutes = Math.Clamp(request.IntervalMinutes, 15, 1440);
        setting.TelegramEnabled = request.TelegramEnabled;
        setting.MinMatchScore = Math.Clamp(request.MinMatchScore, 0, 100);
        setting.TelegramChatId = string.IsNullOrWhiteSpace(request.TelegramChatId)
            ? null
            : request.TelegramChatId.Trim();

        if (request.ClearBotToken)
        {
            setting.TelegramBotToken = null;
        }
        else if (!string.IsNullOrWhiteSpace(request.TelegramBotToken))
        {
            setting.TelegramBotToken = request.TelegramBotToken.Trim();
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(ToResponse(setting));
    }

    [HttpPost("telegram/test")]
    [ProducesResponseType(typeof(NotificationActionResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<NotificationActionResponse>> SendTestMessage(
        [FromBody] TestTelegramNotificationRequest? request,
        CancellationToken cancellationToken)
    {
        var saved = await dbContext.NotificationSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == 1, cancellationToken);

        var token = !string.IsNullOrWhiteSpace(request?.TelegramBotToken)
            ? request.TelegramBotToken.Trim()
            : saved?.TelegramBotToken;
        var chatId = !string.IsNullOrWhiteSpace(request?.TelegramChatId)
            ? request.TelegramChatId.Trim()
            : saved?.TelegramChatId;

        if (string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(chatId))
        {
            throw new ArgumentException("Isi Bot Token dan Chat ID Telegram terlebih dahulu.");
        }

        await telegramNotifier.SendTestMessageAsync(token, chatId, cancellationToken);
        return Ok(new NotificationActionResponse(true, "Pesan uji coba berhasil dikirim ke Telegram."));
    }

    [HttpPost("auto-refresh/run")]
    [ProducesResponseType(typeof(NotificationActionResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<NotificationActionResponse>> RunAutoRefreshNow(
        CancellationToken cancellationToken)
    {
        var result = await autoRefreshService.TryRunIfDueAsync(forceRun: true, cancellationToken);
        return Ok(result);
    }

    private static TelegramNotificationSettingsResponse ToResponse(NotificationSetting? setting)
    {
        if (setting is null)
        {
            return new TelegramNotificationSettingsResponse(
                false,
                120,
                false,
                false,
                null,
                null,
                0,
                null,
                null);
        }

        var token = setting.TelegramBotToken;
        var hasToken = !string.IsNullOrWhiteSpace(token);
        var masked = hasToken && token!.Length > 10
            ? $"{token[..6]}...{token[^4..]}"
            : hasToken ? "****" : null;

        return new TelegramNotificationSettingsResponse(
            setting.AutoRefreshEnabled,
            setting.IntervalMinutes,
            setting.TelegramEnabled,
            hasToken,
            masked,
            setting.TelegramChatId,
            setting.MinMatchScore,
            setting.LastAutoRefreshAt,
            setting.LastStatusMessage);
    }
}

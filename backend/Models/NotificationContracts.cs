using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public sealed record TelegramNotificationSettingsResponse(
    bool AutoRefreshEnabled,
    int IntervalMinutes,
    bool TelegramEnabled,
    bool HasBotToken,
    string? MaskedBotToken,
    string? TelegramChatId,
    int MinMatchScore,
    DateTimeOffset? LastAutoRefreshAt,
    string? LastStatusMessage);

public sealed record UpdateTelegramNotificationSettingsRequest
{
    public bool AutoRefreshEnabled { get; init; }

    [Range(15, 1440)]
    public int IntervalMinutes { get; init; } = 120;

    public bool TelegramEnabled { get; init; }

    [MaxLength(200)]
    public string? TelegramBotToken { get; init; }

    public bool ClearBotToken { get; init; }

    [MaxLength(64)]
    public string? TelegramChatId { get; init; }

    [Range(0, 100)]
    public int MinMatchScore { get; init; }
}

public sealed record TestTelegramNotificationRequest
{
    [MaxLength(200)]
    public string? TelegramBotToken { get; init; }

    [MaxLength(64)]
    public string? TelegramChatId { get; init; }
}

public sealed record NotificationActionResponse(
    bool Success,
    string Message);

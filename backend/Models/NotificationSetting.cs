using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public sealed class NotificationSetting
{
    public int Id { get; set; } = 1;

    public bool AutoRefreshEnabled { get; set; }

    public int IntervalMinutes { get; set; } = 120;

    public bool TelegramEnabled { get; set; }

    [MaxLength(200)]
    public string? TelegramBotToken { get; set; }

    [MaxLength(64)]
    public string? TelegramChatId { get; set; }

    public int MinMatchScore { get; set; }

    public DateTimeOffset? LastAutoRefreshAt { get; set; }

    [MaxLength(500)]
    public string? LastStatusMessage { get; set; }
}

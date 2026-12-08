using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using backend.Models;

namespace backend.Services;

public sealed class TelegramNotifierService(
    IHttpClientFactory httpClientFactory) : ITelegramNotifierService
{
    public const string HttpClientName = "Telegram";
    private const int MaxJobsPerMessage = 8;

    public Task SendTestMessageAsync(
        string botToken,
        string chatId,
        CancellationToken cancellationToken)
    {
        var text =
            "<b>Kerja IT — Tes Notifikasi Berhasil</b>\n" +
            "Bot Telegram Anda sudah terhubung. Lowongan baru hasil Auto-Refresh akan dikirim ke chat ini.";

        return SendHtmlMessageAsync(botToken, chatId, text, cancellationToken);
    }

    public Task SendNewJobsAsync(
        string botToken,
        string chatId,
        IReadOnlyList<JobPostingResponse> newJobs,
        CancellationToken cancellationToken)
    {
        if (newJobs.Count == 0)
        {
            return Task.CompletedTask;
        }

        var message = FormatNewJobsMessage(newJobs);
        return SendHtmlMessageAsync(botToken, chatId, message, cancellationToken);
    }

    public Task SendStatusMessageAsync(
        string botToken,
        string chatId,
        string title,
        string detail,
        CancellationToken cancellationToken)
    {
        var text = $"<b>{WebUtility.HtmlEncode(title)}</b>\n{WebUtility.HtmlEncode(detail)}";
        return SendHtmlMessageAsync(botToken, chatId, text, cancellationToken);
    }

    public static string FormatNewJobsMessage(IReadOnlyList<JobPostingResponse> newJobs)
    {
        var sb = new StringBuilder();
        sb.Append("<b>Kerja IT — ")
          .Append(newJobs.Count)
          .AppendLine(" Lowongan Baru</b>")
          .AppendLine();

        foreach (var job in newJobs.Take(MaxJobsPerMessage))
        {
            var title = WebUtility.HtmlEncode(job.JobTitle);
            var company = WebUtility.HtmlEncode(job.CompanyName);
            var source = WebUtility.HtmlEncode(job.Source.ToString());
            var url = WebUtility.HtmlEncode(job.ExternalUrl);

            sb.Append("• <b>").Append(title).Append("</b> — ").AppendLine(company);
            sb.Append("  Sumber: ").Append(source);
            if (!string.IsNullOrWhiteSpace(job.Location))
            {
                sb.Append(" • ").Append(WebUtility.HtmlEncode(job.Location));
            }
            if (job.MatchScore is not null)
            {
                sb.Append(" • Cocok ").Append(job.MatchScore.Value).Append('%');
            }
            sb.AppendLine();
            sb.Append("  <a href=\"").Append(url).AppendLine("\">Buka Lowongan</a>");
        }

        if (newJobs.Count > MaxJobsPerMessage)
        {
            sb.AppendLine()
              .Append("<i>...dan ")
              .Append(newJobs.Count - MaxJobsPerMessage)
              .Append(" lowongan lainnya di aplikasi Kerja IT.</i>");
        }

        return sb.ToString().Trim();
    }

    private async Task SendHtmlMessageAsync(
        string botToken,
        string chatId,
        string htmlText,
        CancellationToken cancellationToken)
    {
        var trimmedToken = botToken.Trim();
        var trimmedChatId = chatId.Trim();
        if (string.IsNullOrWhiteSpace(trimmedToken) || string.IsNullOrWhiteSpace(trimmedChatId))
        {
            throw new ArgumentException("Bot Token dan Chat ID Telegram wajib diisi.");
        }

        var client = httpClientFactory.CreateClient(HttpClientName);
        var endpoint = $"https://api.telegram.org/bot{Uri.EscapeDataString(trimmedToken)}/sendMessage";

        using var response = await client.PostAsJsonAsync(
            endpoint,
            new
            {
                chat_id = trimmedChatId,
                text = htmlText,
                parse_mode = "HTML",
                disable_web_page_preview = true
            },
            cancellationToken);

        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var detail = TryExtractTelegramDescription(body) ?? $"HTTP {(int)response.StatusCode}";
            throw new InvalidOperationException($"Gagal mengirim pesan Telegram: {detail}");
        }
    }

    private static string? TryExtractTelegramDescription(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.TryGetProperty("description", out var desc) &&
                desc.ValueKind == JsonValueKind.String)
            {
                return desc.GetString();
            }
        }
        catch (JsonException)
        {
            // ignore non-JSON body
        }

        return null;
    }
}

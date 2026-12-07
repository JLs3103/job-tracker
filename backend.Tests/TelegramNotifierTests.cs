using backend.Models;
using backend.Services;

namespace backend.Tests;

public sealed class TelegramNotifierTests
{
    [Fact]
    public void FormatNewJobsMessage_EscapesHtmlAndLimitsItems()
    {
        var jobs = Enumerable.Range(1, 10)
            .Select(i => new JobPostingResponse(
                i,
                $"https://example.com/jobs/{i}",
                JobSource.Disnakerja,
                $"PT <Tech> #{i}",
                $"Full-Stack & Backend #{i}",
                ["C#"],
                ["Backend Developer"],
                ["C#", ".NET"],
                "Jakarta",
                80 + i,
                "Match",
                JobStatus.NEW,
                DateTimeOffset.UtcNow,
                DateTimeOffset.UtcNow,
                false))
            .ToArray();

        var message = TelegramNotifierService.FormatNewJobsMessage(jobs);

        Assert.Contains("10 Lowongan Baru", message);
        Assert.Contains("PT &lt;Tech&gt; #1", message);
        Assert.Contains("Full-Stack &amp; Backend #1", message);
        Assert.Contains("Cocok 81%", message);
        Assert.Contains("...dan 2 lowongan lainnya", message);
        Assert.DoesNotContain("PT &lt;Tech&gt; #9", message);
    }
}

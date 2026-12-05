using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace backend.Tests;

public sealed class CareerTrackerFollowUpTests
{
    private sealed class MutableTimeProvider(DateTimeOffset initialUtc) : TimeProvider
    {
        public DateTimeOffset CurrentUtc { get; set; } = initialUtc;

        public override DateTimeOffset GetUtcNow() => CurrentUtc;
    }

    private static (AppDbContext Db, SqliteConnection Connection) CreateSqliteDb()
    {
        var connection = new SqliteConnection("DataSource=:memory:");
        connection.Open();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;
        var db = new AppDbContext(options);
        db.Database.EnsureCreated();
        return (db, connection);
    }

    [Fact]
    public async Task CreateUpdateAndFollowUp_TracksTimelineHistoryAndUpdatesLastUpdated()
    {
        var (db, connection) = CreateSqliteDb();
        await using var _ = db;
        await using var __ = connection;

        var time = new MutableTimeProvider(new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero));
        var service = new CareerTrackerService(db, time);

        var created = await service.CreateApplicationAsync(
            new CreateJobApplicationRequest
            {
                Company = "PT Contoh Teknologi",
                JobTitle = "Backend Engineer",
                AppliedVia = "LinkedIn",
                Status = "Applied",
                Result = ApplicationResult.InProgress
            },
            CancellationToken.None);

        Assert.Single(created.History);
        Assert.Equal("Created", created.History[0].EventType);
        Assert.Equal("Applied", created.History[0].Status);

        time.CurrentUtc = time.CurrentUtc.AddDays(3);
        var updated = await service.UpdateApplicationAsync(
            created.Id,
            new UpdateJobApplicationRequest { Status = "HR Interview" },
            CancellationToken.None);

        Assert.Equal(2, updated.History.Count);
        Assert.Equal("StageChanged", updated.History[0].EventType);
        Assert.Equal("HR Interview", updated.History[0].Status);
        Assert.Equal(time.CurrentUtc, updated.LastUpdated);

        time.CurrentUtc = time.CurrentUtc.AddDays(8);
        var followedUp = await service.RecordFollowUpAsync(
            created.Id,
            new RecordFollowUpRequest { Note = "Kirim email follow-up ke HR" },
            CancellationToken.None);

        Assert.Equal(3, followedUp.History.Count);
        Assert.Equal("FollowUp", followedUp.History[0].EventType);
        Assert.Equal("Kirim email follow-up ke HR", followedUp.History[0].Note);
        Assert.Equal(time.CurrentUtc, followedUp.LastUpdated);
    }
}

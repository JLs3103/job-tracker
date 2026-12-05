using backend.Data;
using backend.Models;
using backend.Services;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace backend.Tests;

public sealed class CareerTrackerBackupTests
{
    private sealed class FixedTimeProvider(DateTimeOffset utcNow) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => utcNow;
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
    public async Task ExportAndRestoreBackup_SupportsMergeWithoutDuplicatesAndReplace()
    {
        var (sourceDb, sourceConn) = CreateSqliteDb();
        await using var _ = sourceDb;
        await using var __ = sourceConn;

        var time = new FixedTimeProvider(new DateTimeOffset(2026, 12, 5, 10, 0, 0, TimeSpan.Zero));
        var sourceService = new CareerTrackerService(sourceDb, time);

        var createdApp = await sourceService.CreateApplicationAsync(
            new CreateJobApplicationRequest
            {
                Company = "PT Maju, Tbk",
                JobTitle = "Full-Stack \"Lead\" Engineer",
                AppliedVia = "LinkedIn",
                Status = "Applied"
            },
            CancellationToken.None);
        await sourceService.RecordFollowUpAsync(
            createdApp.Id,
            new RecordFollowUpRequest { Note = "Follow-up 1" },
            CancellationToken.None);
        await sourceService.CreateOnGoingAsync(
            new CreateOnGoingJobRequest
            {
                Company = "PT Bookmark",
                JobTitle = "Backend Engineer",
                Link = "https://example.com/jobs/1"
            },
            CancellationToken.None);
        await sourceService.CreateCareerSiteAsync(
            new CreateCareerSiteRequest
            {
                Name = "Example Careers",
                Url = "https://example.com/careers"
            },
            CancellationToken.None);

        var backup = await sourceService.ExportBackupAsync(CancellationToken.None);
        Assert.Single(backup.Applications);
        Assert.Equal(2, backup.Applications[0].History.Count);

        var csv = await sourceService.ExportApplicationsCsvAsync(CancellationToken.None);
        Assert.Contains("\"PT Maju, Tbk\"", csv);
        Assert.Contains("\"Full-Stack \"\"Lead\"\" Engineer\"", csv);

        var xlsxBytes = await sourceService.ExportApplicationsXlsxAsync(CancellationToken.None);
        Assert.NotEmpty(xlsxBytes);
        using (var xlsxStream = new MemoryStream(xlsxBytes))
        using (var spreadsheet = SpreadsheetDocument.Open(xlsxStream, false))
        {
            var sheets = spreadsheet.WorkbookPart!.Workbook.Sheets!.Elements<Sheet>().ToList();
            Assert.Equal(2, sheets.Count);
            Assert.Equal("Job Applied", sheets[0].Name);
            Assert.Equal("Ringkasan", sheets[1].Name);
        }

        var (targetDb, targetConn) = CreateSqliteDb();
        await using var ___ = targetDb;
        await using var ____ = targetConn;

        var targetService = new CareerTrackerService(targetDb, time);
        var firstMerge = await targetService.RestoreBackupAsync(
            new CareerRestoreRequest { Mode = "Merge", Backup = backup },
            CancellationToken.None);
        Assert.Equal(1, firstMerge.ApplicationsRestored);
        Assert.Equal(1, firstMerge.OnGoingRestored);
        Assert.Equal(1, firstMerge.CareerSitesRestored);

        var duplicateMerge = await targetService.RestoreBackupAsync(
            new CareerRestoreRequest { Mode = "Merge", Backup = backup },
            CancellationToken.None);
        Assert.Equal(0, duplicateMerge.ApplicationsRestored);
        Assert.Equal(0, duplicateMerge.OnGoingRestored);
        Assert.Equal(0, duplicateMerge.CareerSitesRestored);

        var replace = await targetService.RestoreBackupAsync(
            new CareerRestoreRequest { Mode = "Replace", Backup = backup },
            CancellationToken.None);
        Assert.Equal(1, replace.ApplicationsRestored);
        var restoredApps = await targetService.GetApplicationsAsync(null, null, CancellationToken.None);
        Assert.Single(restoredApps);
        Assert.Equal(2, restoredApps[0].History.Count);
    }
}

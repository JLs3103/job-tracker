using System.Text.Json;
using backend.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace backend.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options)
    : DbContext(options)
{
    public DbSet<JobPosting> JobPostings => Set<JobPosting>();

    public DbSet<JobRefreshState> JobRefreshStates => Set<JobRefreshState>();

    public DbSet<JobApplication> JobApplications => Set<JobApplication>();

    public DbSet<JobApplicationHistory> JobApplicationHistories => Set<JobApplicationHistory>();

    public DbSet<OnGoingJob> OnGoingJobs => Set<OnGoingJob>();

    public DbSet<CareerSite> CareerSites => Set<CareerSite>();

    public DbSet<JobTargetPreset> JobTargetPresets => Set<JobTargetPreset>();

    public DbSet<JobMajorPreset> JobMajorPresets => Set<JobMajorPreset>();

    public DbSet<JobSearchPreference> JobSearchPreferences => Set<JobSearchPreference>();

    public DbSet<NotificationSetting> NotificationSettings => Set<NotificationSetting>();

    public DbSet<ResumeScan> ResumeScans => Set<ResumeScan>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var entity = modelBuilder.Entity<JobPosting>();

        entity.HasKey(job => job.Id);
        entity.HasIndex(job => job.ExternalUrl).IsUnique();
        entity.HasIndex(job => new { job.Status, job.PublishedAt });

        entity.Property(job => job.ExternalUrl).HasMaxLength(2048).IsRequired();
        entity.Property(job => job.Source).HasConversion<string>().IsRequired();
        entity.Property(job => job.CompanyName).HasMaxLength(300).IsRequired();
        entity.Property(job => job.JobTitle).HasMaxLength(300).IsRequired();
        entity.Property(job => job.Location).HasMaxLength(300);
        entity.Property(job => job.MatchReason).HasMaxLength(500);
        entity.Property(job => job.Status).HasConversion<string>().IsRequired();
        ConfigureStringArray(entity.Property(job => job.Qualifications));
        ConfigureStringArray(entity.Property(job => job.TargetRoles));
        ConfigureStringArray(entity.Property(job => job.TechnicalSkills));
        entity.Property(job => job.PublishedAt)
            .HasConversion(
                value => value.ToUnixTimeMilliseconds(),
                value => DateTimeOffset.FromUnixTimeMilliseconds(value))
            .IsRequired();
        entity.Property(job => job.CreatedAt)
            .HasConversion(
                value => value.ToUnixTimeMilliseconds(),
                value => DateTimeOffset.FromUnixTimeMilliseconds(value))
            .IsRequired();

        var refreshState = modelBuilder.Entity<JobRefreshState>();
        refreshState.HasKey(state => state.Id);
        refreshState.Property(state => state.LastSuccessfulRefreshAt)
            .HasConversion(
                value => value.ToUnixTimeMilliseconds(),
                value => DateTimeOffset.FromUnixTimeMilliseconds(value))
            .IsRequired();

        var application = modelBuilder.Entity<JobApplication>();
        application.HasKey(item => item.Id);
        application.HasIndex(item => item.AppliedDate);
        application.HasIndex(item => item.SourceJobPostingId);
        application.Property(item => item.Company).HasMaxLength(300).IsRequired();
        application.Property(item => item.JobTitle).HasMaxLength(300).IsRequired();
        application.Property(item => item.AppliedVia).HasMaxLength(120).IsRequired();
        application.Property(item => item.AppliedLink).HasMaxLength(2048);
        application.Property(item => item.Status).HasMaxLength(120).IsRequired();
        application.Property(item => item.Result).HasConversion<string>().IsRequired();
        application.Property(item => item.Notes).HasMaxLength(1000);
        application.Property(item => item.NextInterviewAt)
            .HasConversion(
                value => value.HasValue ? value.Value.ToUnixTimeMilliseconds() : (long?)null,
                value => value.HasValue ? DateTimeOffset.FromUnixTimeMilliseconds(value.Value) : null);
        ConfigureUnixTimestamp(application.Property(item => item.AppliedDate));
        ConfigureUnixTimestamp(application.Property(item => item.LastUpdated));

        var applicationHistory = modelBuilder.Entity<JobApplicationHistory>();
        applicationHistory.HasKey(item => item.Id);
        applicationHistory.HasIndex(item => new { item.JobApplicationId, item.OccurredAt });
        applicationHistory.Property(item => item.EventType).HasMaxLength(40).IsRequired();
        applicationHistory.Property(item => item.Status).HasMaxLength(120).IsRequired();
        applicationHistory.Property(item => item.Result).HasConversion<string>().IsRequired();
        applicationHistory.Property(item => item.Note).HasMaxLength(500);
        ConfigureUnixTimestamp(applicationHistory.Property(item => item.OccurredAt));
        applicationHistory
            .HasOne(item => item.JobApplication)
            .WithMany(app => app.History)
            .HasForeignKey(item => item.JobApplicationId)
            .OnDelete(DeleteBehavior.Cascade);

        var onGoing = modelBuilder.Entity<OnGoingJob>();
        onGoing.HasKey(item => item.Id);
        onGoing.HasIndex(item => item.CreatedAt);
        onGoing.Property(item => item.Company).HasMaxLength(300).IsRequired();
        onGoing.Property(item => item.JobTitle).HasMaxLength(300).IsRequired();
        onGoing.Property(item => item.Link).HasMaxLength(2048).IsRequired();
        onGoing.Property(item => item.Notes).HasMaxLength(500);
        ConfigureUnixTimestamp(onGoing.Property(item => item.CreatedAt));

        var careerSite = modelBuilder.Entity<CareerSite>();
        careerSite.HasKey(item => item.Id);
        careerSite.Property(item => item.Name).HasMaxLength(300).IsRequired();
        careerSite.Property(item => item.Url).HasMaxLength(2048).IsRequired();
        careerSite.Property(item => item.LastJobUpdated).HasMaxLength(500);
        careerSite.Property(item => item.LastCheckedAt)
            .HasConversion(
                value => value.HasValue ? value.Value.ToUnixTimeMilliseconds() : (long?)null,
                value => value.HasValue ? DateTimeOffset.FromUnixTimeMilliseconds(value.Value) : null);

        var targetPreset = modelBuilder.Entity<JobTargetPreset>();
        targetPreset.HasKey(item => item.Id);
        targetPreset.HasIndex(item => item.Name).IsUnique();
        targetPreset.Property(item => item.Name).HasMaxLength(120).IsRequired();
        targetPreset.Property(item => item.Category).HasMaxLength(80).IsRequired();
        ConfigureStringArray(targetPreset.Property(item => item.Keywords));

        var majorPreset = modelBuilder.Entity<JobMajorPreset>();
        majorPreset.HasKey(item => item.Id);
        majorPreset.HasIndex(item => item.Name).IsUnique();
        majorPreset.Property(item => item.Name).HasMaxLength(120).IsRequired();
        ConfigureStringArray(majorPreset.Property(item => item.Aliases));

        var searchPref = modelBuilder.Entity<JobSearchPreference>();
        searchPref.HasKey(item => item.Id);
        ConfigureStringArray(searchPref.Property(item => item.EducationLevels));

        var notificationSetting = modelBuilder.Entity<NotificationSetting>();
        notificationSetting.HasKey(item => item.Id);
        notificationSetting.Property(item => item.TelegramBotToken).HasMaxLength(200);
        notificationSetting.Property(item => item.TelegramChatId).HasMaxLength(64);
        notificationSetting.Property(item => item.LastStatusMessage).HasMaxLength(500);
        notificationSetting.Property(item => item.LastAutoRefreshAt)
            .HasConversion(
                value => value.HasValue ? value.Value.ToUnixTimeMilliseconds() : (long?)null,
                value => value.HasValue ? DateTimeOffset.FromUnixTimeMilliseconds(value.Value) : null);

        var resumeScan = modelBuilder.Entity<ResumeScan>();
        resumeScan.HasKey(item => item.Id);
        resumeScan.HasIndex(item => item.CreatedAt);
        resumeScan.Property(item => item.TargetLabel).HasMaxLength(300).IsRequired();
        resumeScan.Property(item => item.FileName).HasMaxLength(260).IsRequired();
        resumeScan.Property(item => item.ProviderUsed).HasMaxLength(40).IsRequired();
        resumeScan.Property(item => item.ReportJson).IsRequired();
        resumeScan.Property(item => item.ResumeText).IsRequired();
        ConfigureUnixTimestamp(resumeScan.Property(item => item.CreatedAt));
    }

    private static void ConfigureUnixTimestamp(PropertyBuilder<DateTimeOffset> property)
    {
        property
            .HasConversion(
                value => value.ToUnixTimeMilliseconds(),
                value => DateTimeOffset.FromUnixTimeMilliseconds(value))
            .IsRequired();
    }

    private static void ConfigureStringArray(PropertyBuilder<string[]> property)
    {
        property
            .HasConversion(
                items => JsonSerializer.Serialize(items),
                json => string.IsNullOrWhiteSpace(json)
                    ? Array.Empty<string>()
                    : JsonSerializer.Deserialize<string[]>(json) ?? Array.Empty<string>())
            .Metadata.SetValueComparer(
                new ValueComparer<string[]>(
                    (left, right) => left.SequenceEqual(right),
                    value => value.Aggregate(
                        0,
                        (hash, item) => HashCode.Combine(hash, item.GetHashCode())),
                    value => value.ToArray()));
        property.IsRequired();
    }
}

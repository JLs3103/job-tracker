using System.Globalization;
using System.Text;
using backend.Data;
using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Services;

public sealed class CareerTrackerService(
    AppDbContext dbContext,
    TimeProvider timeProvider,
    IProfileService? profileService = null) : ICareerTrackerService
{
    public async Task<IReadOnlyList<JobApplicationResponse>> GetApplicationsAsync(
        ApplicationResult? result,
        string? search,
        CancellationToken cancellationToken)
    {
        var query = dbContext.JobApplications
            .AsNoTracking()
            .Include(item => item.History)
            .AsQueryable();
        if (result is not null)
        {
            query = query.Where(item => item.Result == result.Value);
        }

        var items = await query
            .OrderByDescending(item => item.AppliedDate)
            .ThenByDescending(item => item.Id)
            .ToListAsync(cancellationToken);

        var normalizedSearch = search?.Trim();
        if (!string.IsNullOrEmpty(normalizedSearch))
        {
            items = items
                .Where(item =>
                    item.Company.Contains(normalizedSearch, StringComparison.OrdinalIgnoreCase) ||
                    item.JobTitle.Contains(normalizedSearch, StringComparison.OrdinalIgnoreCase) ||
                    item.AppliedVia.Contains(normalizedSearch, StringComparison.OrdinalIgnoreCase) ||
                    item.Status.Contains(normalizedSearch, StringComparison.OrdinalIgnoreCase) ||
                    (item.Notes?.Contains(normalizedSearch, StringComparison.OrdinalIgnoreCase) ?? false))
                .ToList();
        }

        return items.Select(ToResponse).ToArray();
    }

    public async Task<JobApplicationResponse> CreateApplicationAsync(
        CreateJobApplicationRequest request,
        CancellationToken cancellationToken)
    {
        var appliedDate = request.AppliedDate ?? timeProvider.GetUtcNow();
        var lastUpdated = request.LastUpdated ?? appliedDate;

        var entity = new JobApplication
        {
            Company = request.Company.Trim(),
            JobTitle = request.JobTitle.Trim(),
            AppliedVia = string.IsNullOrWhiteSpace(request.AppliedVia)
                ? "Career Site"
                : request.AppliedVia.Trim(),
            AppliedLink = NormalizeOptional(request.AppliedLink),
            AppliedDate = appliedDate,
            LastUpdated = lastUpdated,
            Status = string.IsNullOrWhiteSpace(request.Status)
                ? "Applied"
                : request.Status.Trim(),
            Result = request.Result,
            Notes = NormalizeOptional(request.Notes),
            NextInterviewAt = request.NextInterviewAt
        };

        dbContext.JobApplications.Add(entity);
        entity.History.Add(new JobApplicationHistory
        {
            EventType = "Created",
            Status = entity.Status,
            Result = entity.Result,
            Note = null,
            OccurredAt = appliedDate
        });
        await dbContext.SaveChangesAsync(cancellationToken);
        return ToResponse(entity);
    }

    public async Task<JobApplicationResponse> UpdateApplicationAsync(
        int id,
        UpdateJobApplicationRequest request,
        CancellationToken cancellationToken)
    {
        var entity = await dbContext.JobApplications
            .Include(item => item.History)
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Job application with ID {id} was not found.");

        if (!string.IsNullOrWhiteSpace(request.Company))
            entity.Company = request.Company.Trim();
        if (!string.IsNullOrWhiteSpace(request.JobTitle))
            entity.JobTitle = request.JobTitle.Trim();
        if (!string.IsNullOrWhiteSpace(request.AppliedVia))
            entity.AppliedVia = request.AppliedVia.Trim();
        if (request.AppliedLink is not null)
            entity.AppliedLink = NormalizeOptional(request.AppliedLink);
        if (request.AppliedDate is not null)
            entity.AppliedDate = request.AppliedDate.Value;
        if (request.Notes is not null)
            entity.Notes = NormalizeOptional(request.Notes);
        if (request.ClearNextInterviewAt)
            entity.NextInterviewAt = null;
        else if (request.NextInterviewAt is not null)
            entity.NextInterviewAt = request.NextInterviewAt.Value;

        var changedStatus = false;
        if (!string.IsNullOrWhiteSpace(request.Status) &&
            !entity.Status.Equals(request.Status.Trim(), StringComparison.Ordinal))
        {
            entity.Status = request.Status.Trim();
            changedStatus = true;
        }

        var changedResult = false;
        if (request.Result is not null && entity.Result != request.Result.Value)
        {
            entity.Result = request.Result.Value;
            changedResult = true;
        }
        else if (changedStatus &&
            request.Result is null &&
            entity.Result == ApplicationResult.Rejected)
        {
            entity.Result = ApplicationResult.InProgress;
            changedResult = true;
        }

        var changedProgress = changedStatus || changedResult;

        if (request.LastUpdated is not null)
        {
            entity.LastUpdated = request.LastUpdated.Value;
        }
        else if (changedProgress)
        {
            entity.LastUpdated = timeProvider.GetUtcNow();
        }

        if (changedStatus || changedResult)
        {
            if (!entity.History.Any(entry => entry.EventType == "Created"))
            {
                entity.History.Add(new JobApplicationHistory
                {
                    EventType = "Created",
                    Status = "Applied",
                    Result = ApplicationResult.InProgress,
                    Note = null,
                    OccurredAt = entity.AppliedDate
                });
            }
        }

        if (changedStatus)
        {
            entity.History.Add(new JobApplicationHistory
            {
                EventType = "StageChanged",
                Status = entity.Status,
                Result = entity.Result,
                Note = null,
                OccurredAt = entity.LastUpdated
            });
        }

        if (changedResult)
        {
            entity.History.Add(new JobApplicationHistory
            {
                EventType = "ResultChanged",
                Status = entity.Status,
                Result = entity.Result,
                Note = null,
                OccurredAt = entity.LastUpdated
            });
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        return ToResponse(entity);
    }

    public async Task<JobApplicationResponse> RecordFollowUpAsync(
        int id,
        RecordFollowUpRequest? request,
        CancellationToken cancellationToken)
    {
        var entity = await dbContext.JobApplications
            .Include(item => item.History)
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Job application with ID {id} was not found.");

        var now = timeProvider.GetUtcNow();
        entity.LastUpdated = now;
        if (!entity.History.Any(entry => entry.EventType == "Created"))
        {
            entity.History.Add(new JobApplicationHistory
            {
                EventType = "Created",
                Status = "Applied",
                Result = ApplicationResult.InProgress,
                Note = null,
                OccurredAt = entity.AppliedDate
            });
        }
        entity.History.Add(new JobApplicationHistory
        {
            EventType = "FollowUp",
            Status = entity.Status,
            Result = entity.Result,
            Note = NormalizeOptional(request?.Note) ?? "Follow-up dikirim",
            OccurredAt = now
        });

        await dbContext.SaveChangesAsync(cancellationToken);
        return ToResponse(entity);
    }

    public async Task DeleteApplicationAsync(int id, CancellationToken cancellationToken)
    {
        var entity = await dbContext.JobApplications
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Job application with ID {id} was not found.");

        dbContext.JobApplications.Remove(entity);
        await dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<OnGoingJobResponse>> GetOnGoingAsync(
        string? search,
        CancellationToken cancellationToken)
    {
        var items = await dbContext.OnGoingJobs
            .AsNoTracking()
            .OrderByDescending(item => item.CreatedAt)
            .ThenByDescending(item => item.Id)
            .ToListAsync(cancellationToken);

        var normalizedSearch = search?.Trim();
        if (!string.IsNullOrEmpty(normalizedSearch))
        {
            items = items
                .Where(item =>
                    item.Company.Contains(normalizedSearch, StringComparison.OrdinalIgnoreCase) ||
                    item.JobTitle.Contains(normalizedSearch, StringComparison.OrdinalIgnoreCase) ||
                    (item.Notes?.Contains(normalizedSearch, StringComparison.OrdinalIgnoreCase) ?? false))
                .ToList();
        }

        return items.Select(ToResponse).ToArray();
    }

    public async Task<OnGoingJobResponse> CreateOnGoingAsync(
        CreateOnGoingJobRequest request,
        CancellationToken cancellationToken)
    {
        var link = request.Link.Trim();
        var entity = new OnGoingJob
        {
            Company = request.Company.Trim(),
            JobTitle = request.JobTitle.Trim(),
            Link = link,
            Notes = NormalizeOptional(request.Notes) ?? InferSiteName(link),
            CreatedAt = timeProvider.GetUtcNow()
        };

        dbContext.OnGoingJobs.Add(entity);
        await dbContext.SaveChangesAsync(cancellationToken);
        return ToResponse(entity);
    }

    public async Task<OnGoingJobResponse> UpdateOnGoingAsync(
        int id,
        UpdateOnGoingJobRequest request,
        CancellationToken cancellationToken)
    {
        var entity = await dbContext.OnGoingJobs
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"On-going job with ID {id} was not found.");

        if (!string.IsNullOrWhiteSpace(request.Company))
            entity.Company = request.Company.Trim();
        if (!string.IsNullOrWhiteSpace(request.JobTitle))
            entity.JobTitle = request.JobTitle.Trim();
        if (!string.IsNullOrWhiteSpace(request.Link))
            entity.Link = request.Link.Trim();
        if (request.Notes is not null)
            entity.Notes = NormalizeOptional(request.Notes);

        await dbContext.SaveChangesAsync(cancellationToken);
        return ToResponse(entity);
    }

    public async Task<JobApplicationResponse> MoveOnGoingToAppliedAsync(
        int id,
        string? appliedVia,
        CancellationToken cancellationToken)
    {
        var item = await dbContext.OnGoingJobs
            .FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"On-going job with ID {id} was not found.");

        var now = timeProvider.GetUtcNow();
        var application = new JobApplication
        {
            Company = item.Company,
            JobTitle = item.JobTitle,
            AppliedVia = string.IsNullOrWhiteSpace(appliedVia)
                ? InferAppliedVia(item.Link, item.Notes)
                : appliedVia.Trim(),
            AppliedLink = item.Link,
            AppliedDate = now,
            LastUpdated = now,
            Status = "Applied",
            Result = ApplicationResult.InProgress
        };

        dbContext.JobApplications.Add(application);
        application.History.Add(new JobApplicationHistory
        {
            EventType = "Created",
            Status = application.Status,
            Result = application.Result,
            Note = "Dipindahkan dari On Going",
            OccurredAt = now
        });
        dbContext.OnGoingJobs.Remove(item);
        await dbContext.SaveChangesAsync(cancellationToken);
        return ToResponse(application);
    }

    public async Task DeleteOnGoingAsync(int id, CancellationToken cancellationToken)
    {
        var entity = await dbContext.OnGoingJobs
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"On-going job with ID {id} was not found.");

        dbContext.OnGoingJobs.Remove(entity);
        await dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<CareerSiteResponse>> GetCareerSitesAsync(
        CancellationToken cancellationToken)
    {
        var items = await dbContext.CareerSites
            .AsNoTracking()
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Id)
            .ToListAsync(cancellationToken);

        return items.Select(ToResponse).ToArray();
    }

    public async Task<CareerSiteResponse> CreateCareerSiteAsync(
        CreateCareerSiteRequest request,
        CancellationToken cancellationToken)
    {
        var lastJobUpdated = NormalizeOptional(request.LastJobUpdated);
        var nextSortOrder = (await dbContext.CareerSites
            .MaxAsync(item => (int?)item.SortOrder, cancellationToken) ?? 0) + 1;
        var entity = new CareerSite
        {
            Name = request.Name.Trim(),
            Url = request.Url.Trim(),
            LastJobUpdated = lastJobUpdated,
            LastCheckedAt = lastJobUpdated is not null ? timeProvider.GetUtcNow() : null,
            SortOrder = nextSortOrder
        };

        dbContext.CareerSites.Add(entity);
        await dbContext.SaveChangesAsync(cancellationToken);
        return ToResponse(entity);
    }

    public async Task<CareerSiteResponse> UpdateCareerSiteAsync(
        int id,
        UpdateCareerSiteRequest request,
        CancellationToken cancellationToken)
    {
        var entity = await dbContext.CareerSites
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Career site with ID {id} was not found.");

        if (!string.IsNullOrWhiteSpace(request.Name))
            entity.Name = request.Name.Trim();
        if (!string.IsNullOrWhiteSpace(request.Url))
            entity.Url = request.Url.Trim();
        if (request.LastJobUpdated is not null)
        {
            entity.LastJobUpdated = NormalizeOptional(request.LastJobUpdated);
            entity.LastCheckedAt = timeProvider.GetUtcNow();
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        return ToResponse(entity);
    }

    public async Task DeleteCareerSiteAsync(int id, CancellationToken cancellationToken)
    {
        var entity = await dbContext.CareerSites
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Career site with ID {id} was not found.");

        dbContext.CareerSites.Remove(entity);
        await dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<CareerSiteResponse>> ReorderCareerSitesAsync(
        IReadOnlyList<int> orderedIds,
        CancellationToken cancellationToken)
    {
        var items = await dbContext.CareerSites
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Id)
            .ToListAsync(cancellationToken);

        var orderLookup = new Dictionary<int, int>();
        for (var i = 0; i < orderedIds.Count; i++)
        {
            orderLookup.TryAdd(orderedIds[i], i + 1);
        }

        var fallbackOrder = orderLookup.Count + 1;
        foreach (var item in items)
        {
            item.SortOrder = orderLookup.TryGetValue(item.Id, out var position)
                ? position
                : fallbackOrder++;
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        return items
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Id)
            .Select(ToResponse)
            .ToArray();
    }

    private static string InferAppliedVia(string link, string? notes)
    {
        if (!string.IsNullOrWhiteSpace(notes))
            return notes.Trim();
        return InferSiteName(link) ?? "Career Site";
    }

    private static string? InferSiteName(string link)
    {
        if (!Uri.TryCreate(link, UriKind.Absolute, out var uri) ||
            string.IsNullOrWhiteSpace(uri.Host))
        {
            return null;
        }

        var host = uri.Host.ToLowerInvariant();
        if (host.Contains("disnakerja.com")) return "Disnakerja";
        if (host.Contains("bukajobs.com")) return "Bukajobs";
        if (host.Contains("browseloker.")) return "BrowseLoker";
        if (host.Contains("lokerblog.com")) return "Loker Blog";
        if (host.Contains("lokerbumn.com")) return "LokerBUMN";
        if (host.Contains("bersamabumn.com")) return "BersamaBUMN";
        if (host.Contains("openkerja.id")) return "OpenKerja";
        if (host.Contains("okejobs.com")) return "OkeJobs";
        if (host.Contains("infolokerkarawang123.com")) return "Info Loker Karawang";
        if (host.Contains("instagram.com")) return "Instagram";
        if (host.Contains("linkedin.com") || host.Contains("lnkd.in")) return "LinkedIn";
        if (host.Contains("indeed.com")) return "Indeed";
        if (host.Contains("glints.com")) return "Glints";
        if (host.Contains("kalibrr.com")) return "Kalibrr";
        if (host.Contains("dealls.com")) return "Dealls";
        if (host.Contains("jobstreet.")) return "JobStreet";
        if (host.Contains("glassdoor.")) return "Glassdoor";
        if (host.Contains("pintarnya.com")) return "Pintarnya";
        if (host.Contains("cake.me") || host.Contains("cakeresume.com")) return "Cake";
        if (host.Contains("techinasia.com")) return "Tech in Asia";

        return FormatHostBrand(host);
    }

    private static string FormatHostBrand(string host)
    {
        var parts = host
            .Split('.', StringSplitOptions.RemoveEmptyEntries)
            .ToList();

        string[] prefixes = ["www", "karir", "career", "careers", "jobs", "job", "rekrutmen", "recruitment", "join", "m"];
        while (parts.Count > 2 && prefixes.Contains(parts[0]))
        {
            parts.RemoveAt(0);
        }

        var brand = parts[0];
        if (brand.Length <= 3)
        {
            return brand.ToUpperInvariant();
        }

        return char.ToUpperInvariant(brand[0]) + brand[1..];
    }

    private static string? NormalizeOptional(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static JobApplicationResponse ToResponse(JobApplication item) => new(
        item.Id,
        item.Company,
        item.JobTitle,
        item.AppliedVia,
        item.AppliedLink,
        item.AppliedDate,
        item.LastUpdated,
        item.Status,
        item.Result,
        item.SourceJobPostingId,
        item.Notes,
        item.NextInterviewAt,
        item.History
            .OrderByDescending(entry => entry.OccurredAt)
            .ThenByDescending(entry => entry.Id)
            .Select(entry => new JobApplicationHistoryResponse(
                entry.Id,
                entry.JobApplicationId,
                entry.EventType,
                entry.Status,
                entry.Result,
                entry.Note,
                entry.OccurredAt))
            .ToArray());

    private static OnGoingJobResponse ToResponse(OnGoingJob item) => new(
        item.Id,
        item.Company,
        item.JobTitle,
        item.Link,
        item.Notes,
        item.CreatedAt);

    private static CareerSiteResponse ToResponse(CareerSite item) => new(
        item.Id,
        item.Name,
        item.Url,
        item.LastJobUpdated,
        item.LastCheckedAt);

    public async Task<CareerBackupPayload> ExportBackupAsync(
        CancellationToken cancellationToken)
    {
        var applications = await GetApplicationsAsync(null, null, cancellationToken);
        var onGoingJobs = await GetOnGoingAsync(null, cancellationToken);
        var careerSites = await GetCareerSitesAsync(cancellationToken);
        var profile = profileService is not null
            ? await profileService.GetProfileAsync(cancellationToken)
            : null;

        return new CareerBackupPayload(
            1,
            timeProvider.GetUtcNow(),
            profile,
            applications,
            onGoingJobs,
            careerSites);
    }

    public async Task<CareerRestoreResponse> RestoreBackupAsync(
        CareerRestoreRequest request,
        CancellationToken cancellationToken)
    {
        var backup = request.Backup ?? throw new ArgumentException("Backup payload is required.");
        var isReplace = string.Equals(request.Mode?.Trim(), "Replace", StringComparison.OrdinalIgnoreCase);

        if (isReplace)
        {
            dbContext.JobApplications.RemoveRange(await dbContext.JobApplications.ToListAsync(cancellationToken));
            dbContext.OnGoingJobs.RemoveRange(await dbContext.OnGoingJobs.ToListAsync(cancellationToken));
            dbContext.CareerSites.RemoveRange(await dbContext.CareerSites.ToListAsync(cancellationToken));
            await dbContext.SaveChangesAsync(cancellationToken);
        }

        var existingApplications = await dbContext.JobApplications
            .AsNoTracking()
            .Select(item => new { item.Company, item.JobTitle, item.AppliedDate })
            .ToListAsync(cancellationToken);
        var existingAppKeys = new HashSet<string>(
            existingApplications.Select(item =>
                $"{item.Company.Trim().ToLowerInvariant()}|{item.JobTitle.Trim().ToLowerInvariant()}|{item.AppliedDate.ToUnixTimeMilliseconds()}"),
            StringComparer.Ordinal);

        var applicationsRestored = 0;
        foreach (var app in backup.Applications ?? [])
        {
            if (string.IsNullOrWhiteSpace(app.Company) || string.IsNullOrWhiteSpace(app.JobTitle))
                continue;

            var key = $"{app.Company.Trim().ToLowerInvariant()}|{app.JobTitle.Trim().ToLowerInvariant()}|{app.AppliedDate.ToUnixTimeMilliseconds()}";
            if (!isReplace && !existingAppKeys.Add(key))
                continue;

            var entity = new JobApplication
            {
                Company = app.Company.Trim(),
                JobTitle = app.JobTitle.Trim(),
                AppliedVia = string.IsNullOrWhiteSpace(app.AppliedVia) ? "Career Site" : app.AppliedVia.Trim(),
                AppliedLink = NormalizeOptional(app.AppliedLink),
                AppliedDate = app.AppliedDate,
                LastUpdated = app.LastUpdated,
                Status = string.IsNullOrWhiteSpace(app.Status) ? "Applied" : app.Status.Trim(),
                Result = app.Result,
                SourceJobPostingId = app.SourceJobPostingId,
                Notes = NormalizeOptional(app.Notes),
                NextInterviewAt = app.NextInterviewAt
            };

            var historyEntries = app.History ?? [];
            if (historyEntries.Count > 0)
            {
                foreach (var entry in historyEntries)
                {
                    entity.History.Add(new JobApplicationHistory
                    {
                        EventType = string.IsNullOrWhiteSpace(entry.EventType) ? "Created" : entry.EventType.Trim(),
                        Status = string.IsNullOrWhiteSpace(entry.Status) ? entity.Status : entry.Status.Trim(),
                        Result = entry.Result,
                        Note = NormalizeOptional(entry.Note),
                        OccurredAt = entry.OccurredAt
                    });
                }
            }
            else
            {
                entity.History.Add(new JobApplicationHistory
                {
                    EventType = "Created",
                    Status = entity.Status,
                    Result = entity.Result,
                    Note = "Dipulihkan dari backup",
                    OccurredAt = entity.AppliedDate
                });
            }

            dbContext.JobApplications.Add(entity);
            applicationsRestored++;
        }

        var existingOnGoing = await dbContext.OnGoingJobs
            .AsNoTracking()
            .Select(item => new { item.JobTitle, item.Link })
            .ToListAsync(cancellationToken);
        var existingOnGoingKeys = new HashSet<string>(
            existingOnGoing.Select(item =>
                $"{item.JobTitle.Trim().ToLowerInvariant()}|{item.Link.Trim().ToLowerInvariant()}"),
            StringComparer.Ordinal);

        var onGoingRestored = 0;
        foreach (var og in backup.OnGoingJobs ?? [])
        {
            if (string.IsNullOrWhiteSpace(og.Company) || string.IsNullOrWhiteSpace(og.JobTitle) || string.IsNullOrWhiteSpace(og.Link))
                continue;

            var key = $"{og.JobTitle.Trim().ToLowerInvariant()}|{og.Link.Trim().ToLowerInvariant()}";
            if (!isReplace && !existingOnGoingKeys.Add(key))
                continue;

            dbContext.OnGoingJobs.Add(new OnGoingJob
            {
                Company = og.Company.Trim(),
                JobTitle = og.JobTitle.Trim(),
                Link = og.Link.Trim(),
                Notes = NormalizeOptional(og.Notes),
                CreatedAt = og.CreatedAt
            });
            onGoingRestored++;
        }

        var existingSites = await dbContext.CareerSites
            .AsNoTracking()
            .Select(item => new { item.Url, item.SortOrder })
            .ToListAsync(cancellationToken);
        var existingSiteUrls = new HashSet<string>(
            existingSites.Select(item => item.Url.Trim().ToLowerInvariant()),
            StringComparer.Ordinal);
        var nextSortOrder = (existingSites.Count > 0 ? existingSites.Max(item => item.SortOrder) : 0) + 1;

        var careerSitesRestored = 0;
        foreach (var site in backup.CareerSites ?? [])
        {
            if (string.IsNullOrWhiteSpace(site.Name) || string.IsNullOrWhiteSpace(site.Url))
                continue;

            var urlKey = site.Url.Trim().ToLowerInvariant();
            if (!isReplace && !existingSiteUrls.Add(urlKey))
                continue;

            dbContext.CareerSites.Add(new CareerSite
            {
                Name = site.Name.Trim(),
                Url = site.Url.Trim(),
                LastJobUpdated = NormalizeOptional(site.LastJobUpdated),
                LastCheckedAt = site.LastCheckedAt,
                SortOrder = nextSortOrder++
            });
            careerSitesRestored++;
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        var profileRestored = false;
        if (profileService is not null && backup.Profile is not null)
        {
            await profileService.UpdateProfileAsync(backup.Profile, cancellationToken);
            profileRestored = true;
        }

        return new CareerRestoreResponse(
            applicationsRestored,
            onGoingRestored,
            careerSitesRestored,
            profileRestored);
    }

    public async Task<byte[]> ExportApplicationsXlsxAsync(
        CancellationToken cancellationToken)
    {
        var items = await GetApplicationsAsync(null, null, cancellationToken);
        return CareerExcelExporter.BuildApplicationsWorkbook(items);
    }

    public async Task<string> ExportApplicationsCsvAsync(
        CancellationToken cancellationToken)
    {
        var items = await GetApplicationsAsync(null, null, cancellationToken);
        var sb = new StringBuilder();
        sb.AppendLine("ID,Company,JobTitle,AppliedVia,AppliedLink,AppliedDate,LastUpdated,Status,Result");

        foreach (var item in items)
        {
            sb.Append(item.Id.ToString(CultureInfo.InvariantCulture)).Append(',')
              .Append(EscapeCsv(item.Company)).Append(',')
              .Append(EscapeCsv(item.JobTitle)).Append(',')
              .Append(EscapeCsv(item.AppliedVia)).Append(',')
              .Append(EscapeCsv(item.AppliedLink ?? string.Empty)).Append(',')
              .Append(EscapeCsv(item.AppliedDate.ToString("O", CultureInfo.InvariantCulture))).Append(',')
              .Append(EscapeCsv(item.LastUpdated.ToString("O", CultureInfo.InvariantCulture))).Append(',')
              .Append(EscapeCsv(item.Status)).Append(',')
              .Append(EscapeCsv(item.Result.ToString()))
              .AppendLine();
        }

        return sb.ToString();
    }

    private static string EscapeCsv(string value)
    {
        if (value.Contains('"') || value.Contains(',') || value.Contains('\n') || value.Contains('\r'))
        {
            return $"\"{value.Replace("\"", "\"\"")}\"";
        }
        return value;
    }
}

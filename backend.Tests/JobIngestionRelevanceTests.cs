using System.Net;
using System.Text;
using backend.Data;
using backend.Models;
using backend.Services;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace backend.Tests;

public sealed class JobIngestionRelevanceTests
{
    [Fact]
    public async Task AiExtractor_ReturnsNonItWithoutExtraGeminiCall_WhenOllamaMarksIsItJobFalse()
    {
        var handler = new StubHttpMessageHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    """
                    {
                      "message": {
                        "content": "{\"isItJob\":false,\"companyName\":\"PT Niaga\",\"jobTitle\":\"Bisnis Digital\",\"qualifications\":[],\"location\":\"\"}"
                      }
                    }
                    """,
                    Encoding.UTF8,
                    "application/json")
            });

        var factory = new StubHttpClientFactory(new HttpClient(handler));
        var extractor = new AiExtractorService(
            factory,
            new StubProfileService(DefaultTestProfile()),
            Options.Create(new AiOptions { GeminiApiKey = "test-key" }),
            NullLogger<AiExtractorService>.Instance);

        var extraction = await extractor.ExtractAsync(
            new JobArticle(
                JobSource.Disnakerja,
                "Bisnis Digital",
                "Mengelola strategi pemasaran dan operasional bisnis digital.",
                "https://example.com/bisnis-digital",
                DateTimeOffset.UtcNow),
            CancellationToken.None);

        Assert.False(extraction.IsItJob);
        Assert.Equal(1, handler.CallCount);
    }

    [Fact]
    public async Task RefreshAsync_SkipsNonItExtraction_AndPreservesExistingDatabaseRows()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var dbContext = new AppDbContext(options);
        await dbContext.Database.EnsureCreatedAsync();
        dbContext.JobPostings.Add(new JobPosting
        {
            ExternalUrl = "https://example.com/existing-old-job",
            Source = JobSource.LokerBlog,
            CompanyName = "PT Lama",
            JobTitle = "Old Entry",
            Qualifications = ["Existing qualification"],
            Status = JobStatus.SAVED,
            PublishedAt = DateTimeOffset.UtcNow.AddDays(-2),
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-2)
        });
        await dbContext.SaveChangesAsync();

        var now = DateTimeOffset.UtcNow;
        var fetcher = new StubJobFetcherService(new JobFetchResult(
            [
                new JobArticle(
                    JobSource.Disnakerja,
                    "IT Support",
                    "Troubleshooting hardware, jaringan, dan helpdesk.",
                    "https://example.com/it-support",
                    now.AddMinutes(-5)),
                new JobArticle(
                    JobSource.Bukajobs,
                    "Software QA Engineer",
                    "Menyusun test case dan automated testing.",
                    "https://example.com/false-positive-qa",
                    now.AddMinutes(-4))
            ],
            []));

        var extractor = new StubAiExtractorService(article =>
            article.ExternalUrl.EndsWith("it-support", StringComparison.Ordinal)
                ? new JobExtraction(
                    "PT Tech",
                    "IT Support",
                    ["Helpdesk & jaringan"],
                    "Jakarta",
                    IsItJob: true,
                    MatchScore: 88,
                    MatchReason: "Cocok dengan target IT Support dan skill jaringan.",
                    TargetRoles: ["IT Support"],
                    TechnicalSkills: ["Helpdesk", "Jaringan"])
                : new JobExtraction(string.Empty, string.Empty, [], null, IsItJob: false));

        var service = new JobService(
            dbContext,
            fetcher,
            extractor,
            TimeProvider.System,
            NullLogger<JobService>.Instance);

        var refresh = await service.RefreshAsync(CancellationToken.None);

        Assert.Equal(1, refresh.NewJobsCount);
        var savedJobs = await dbContext.JobPostings.OrderBy(j => j.Id).ToListAsync();
        Assert.Equal(2, savedJobs.Count);
        Assert.Contains(savedJobs, j => j.ExternalUrl == "https://example.com/existing-old-job");
        var itJob = savedJobs.Single(j => j.ExternalUrl == "https://example.com/it-support");
        Assert.Equal(88, itJob.MatchScore);
        Assert.Equal("Cocok dengan target IT Support dan skill jaringan.", itJob.MatchReason);
        Assert.Equal(["IT Support"], itJob.TargetRoles);
        Assert.Equal(["Helpdesk", "Jaringan"], itJob.TechnicalSkills);
        Assert.DoesNotContain(savedJobs, j => j.ExternalUrl == "https://example.com/false-positive-qa");

        var refreshState = await service.GetRefreshStateAsync(CancellationToken.None);
        Assert.NotNull(refreshState.LastSuccessfulRefreshAt);
    }

    [Fact]
    public async Task AiExtractor_IncludesProfileAndExtractsMatchScoreAndReason()
    {
        string? capturedBody = null;
        var handler = new StubHttpMessageHandler(request =>
        {
            capturedBody = request.Content?.ReadAsStringAsync().GetAwaiter().GetResult();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    """
                    {
                      "message": {
                        "content": "{\"isItJob\":true,\"companyName\":\"PT Web\",\"jobTitle\":\"Frontend Developer\",\"qualifications\":[\"React\",\"TypeScript\"],\"location\":\"Jakarta\",\"matchScore\":92,\"matchReason\":\"Sangat cocok dengan skill React dan TypeScript.\",\"targetRoles\":[\"Frontend Developer\"],\"technicalSkills\":[\"React\",\"TypeScript\"]}"
                      }
                    }
                    """,
                    Encoding.UTF8,
                    "application/json")
            };
        });

        var factory = new StubHttpClientFactory(new HttpClient(handler));
        var extractor = new AiExtractorService(
            factory,
            new StubProfileService(DefaultTestProfile()),
            Options.Create(new AiOptions()),
            NullLogger<AiExtractorService>.Instance);

        var extraction = await extractor.ExtractAsync(
            new JobArticle(
                JobSource.Disnakerja,
                "Frontend Developer",
                "Menguasai React dan TypeScript untuk aplikasi web.",
                "https://example.com/frontend",
                DateTimeOffset.UtcNow),
            CancellationToken.None);

        Assert.True(extraction.IsItJob);
        Assert.Equal(92, extraction.MatchScore);
        Assert.Equal("Sangat cocok dengan skill React dan TypeScript.", extraction.MatchReason);
        Assert.Equal(["Frontend Developer"], extraction.TargetRoles);
        Assert.Equal(["React", "TypeScript"], extraction.TechnicalSkills);
        Assert.NotNull(capturedBody);
        Assert.Contains("React", capturedBody);
        Assert.Contains("Fresh Graduate", capturedBody);
        Assert.Equal(1, handler.CallCount);
    }

    [Fact]
    public async Task AiExtractor_ExtractProfileFromCvAsync_ParsesStructuredProfile()
    {
        var handler = new StubHttpMessageHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    """
                    {
                      "message": {
                        "content": "{\"targetRoles\":[\"Backend Developer\",\"DevOps Engineer\"],\"technicalSkills\":[\"C#\",\".NET\",\"Docker\"],\"experienceLevel\":\"Junior\",\"summary\":\"Pengembang backend .NET dengan pengalaman Docker.\"}"
                      }
                    }
                    """,
                    Encoding.UTF8,
                    "application/json")
            });

        var factory = new StubHttpClientFactory(new HttpClient(handler));
        var extractor = new AiExtractorService(
            factory,
            new StubProfileService(DefaultTestProfile()),
            Options.Create(new AiOptions()),
            NullLogger<AiExtractorService>.Instance);

        var profile = await extractor.ExtractProfileFromCvAsync(
            "CV Kandidat: Menguasai C#, .NET Core, dan Docker.",
            CancellationToken.None);

        Assert.Equal(["Backend Developer", "DevOps Engineer"], profile.TargetRoles);
        Assert.Equal(["C#", ".NET", "Docker"], profile.TechnicalSkills);
        Assert.Equal("Junior", profile.ExperienceLevel);
        Assert.Equal("Pengembang backend .NET dengan pengalaman Docker.", profile.Summary);
    }

    [Fact]
    public void PdfTextExtractor_RejectsNonPdfStream()
    {
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes("not a pdf"));
        Assert.Throws<ArgumentException>(() => PdfTextExtractor.ExtractText(stream));
    }

    [Fact]
    public async Task JobFetcher_FetchesAllSevenSources_AndIsolatesSingleSourceFailure()
    {
        var published = DateTimeOffset.UtcNow.AddHours(-1).ToString("O");
        var handler = new StubHttpMessageHandler(request =>
        {
            var host = request.RequestUri?.Host ?? string.Empty;
            if (host.Contains("openkerja.id", StringComparison.OrdinalIgnoreCase))
            {
                return new HttpResponseMessage(HttpStatusCode.InternalServerError);
            }

            if (host.Contains("okejobs.com", StringComparison.OrdinalIgnoreCase))
            {
                return CreateOkeJobsRssResponse(published);
            }

            if (host.Contains("lokerblog.com", StringComparison.OrdinalIgnoreCase) ||
                host.Contains("infolokerkarawang123.com", StringComparison.OrdinalIgnoreCase))
            {
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(
                        $$"""
                        {
                          "feed": {
                            "entry": [
                              {
                                "title": { "$t": "IT Support" },
                                "content": { "$t": "<p>Helpdesk</p>" },
                                "published": { "$t": "{{published}}" },
                                "link": [{ "rel": "alternate", "href": "https://{{host}}/it-support" }]
                              }
                            ]
                          }
                        }
                        """,
                        Encoding.UTF8,
                        "application/json")
                };
            }

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    $$"""
                    [
                      {
                        "title": { "rendered": "Backend Developer" },
                        "content": { "rendered": "<p>C# .NET</p>" },
                        "date_gmt": "{{published}}",
                        "link": "https://{{host}}/backend-dev"
                      }
                    ]
                    """,
                    Encoding.UTF8,
                    "application/json")
            };
        });

        var fetcher = new JobFetcherService(
            new HttpClient(handler),
            NullLogger<JobFetcherService>.Instance);

        var result = await fetcher.FetchAsync(CancellationToken.None);

        Assert.Equal(["OpenKerja"], result.FailedSources);
        Assert.Equal(8, result.Articles.Count);
        Assert.Contains(result.Articles, a => a.Source == JobSource.LokerBUMN);
        Assert.Contains(result.Articles, a => a.Source == JobSource.BersamaBUMN);
        Assert.Contains(result.Articles, a => a.Source == JobSource.Disnakerja);
        Assert.Contains(result.Articles, a => a.Source == JobSource.OkeJobs);
        Assert.Contains(result.Articles, a => a.Source == JobSource.InfoLokerKarawang);
    }

    [Fact]
    public async Task JobFetcher_IsolatesStreamIOException_FromOtherSources()
    {
        var published = DateTimeOffset.UtcNow.AddHours(-1).ToString("O");
        var handler = new StubHttpMessageHandler(request =>
        {
            var host = request.RequestUri?.Host ?? string.Empty;
            if (host.Contains("bukajobs.com", StringComparison.OrdinalIgnoreCase))
            {
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new ThrowingStreamContent(new IOException("Connection reset by peer"))
                };
            }

            if (host.Contains("okejobs.com", StringComparison.OrdinalIgnoreCase))
            {
                return CreateOkeJobsRssResponse(published);
            }

            if (host.Contains("lokerblog.com", StringComparison.OrdinalIgnoreCase) ||
                host.Contains("infolokerkarawang123.com", StringComparison.OrdinalIgnoreCase))
            {
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(
                        $$"""
                        {
                          "feed": {
                            "entry": [
                              {
                                "title": { "$t": "IT Support" },
                                "content": { "$t": "<p>Helpdesk</p>" },
                                "published": { "$t": "{{published}}" },
                                "link": [{ "rel": "alternate", "href": "https://{{host}}/it-support" }]
                              }
                            ]
                          }
                        }
                        """,
                        Encoding.UTF8,
                        "application/json")
                };
            }

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    $$"""
                    [
                      {
                        "title": { "rendered": "Backend Developer" },
                        "content": { "rendered": "<p>C# .NET</p>" },
                        "date_gmt": "{{published}}",
                        "link": "https://{{host}}/backend-dev"
                      }
                    ]
                    """,
                    Encoding.UTF8,
                    "application/json")
            };
        });

        var fetcher = new JobFetcherService(
            new HttpClient(handler),
            NullLogger<JobFetcherService>.Instance);

        var result = await fetcher.FetchAsync(CancellationToken.None);

        Assert.Equal(["Bukajobs"], result.FailedSources);
        Assert.Equal(8, result.Articles.Count);
    }

    private static HttpResponseMessage CreateOkeJobsRssResponse(string publishedIso)
    {
        var rfcDate = DateTimeOffset.Parse(publishedIso).ToString("R");
        return new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(
                $"""
                <?xml version="1.0" encoding="UTF-8"?>
                <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
                  <channel>
                    <item>
                      <title>Software Engineer</title>
                      <link>https://okejobs.com/lowongan/software-engineer/</link>
                      <pubDate>{rfcDate}</pubDate>
                      <content:encoded><![CDATA[<p>C# .NET Core</p>]]></content:encoded>
                    </item>
                  </channel>
                </rss>
                """,
                Encoding.UTF8,
                "application/rss+xml")
        };
    }

    [Fact]
    public async Task JobService_UpdateStatusApplied_SyncsToCareerApplications_AndMovesOnGoing()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var dbContext = new AppDbContext(options);
        await dbContext.Database.EnsureCreatedAsync();

        var job = new JobPosting
        {
            ExternalUrl = "https://example.com/job-1",
            Source = JobSource.Disnakerja,
            CompanyName = "PT Maju Teknologi",
            JobTitle = "Frontend Developer",
            Qualifications = ["React"],
            Status = JobStatus.NEW,
            PublishedAt = DateTimeOffset.UtcNow,
            CreatedAt = DateTimeOffset.UtcNow
        };
        dbContext.JobPostings.Add(job);
        await dbContext.SaveChangesAsync();

        var jobService = new JobService(
            dbContext,
            new StubJobFetcherService(new JobFetchResult([], [])),
            new StubAiExtractorService(_ => new JobExtraction(string.Empty, string.Empty, [], null)),
            TimeProvider.System,
            NullLogger<JobService>.Instance);

        await jobService.UpdateStatusAsync(job.Id, JobStatus.APPLIED, CancellationToken.None);

        var careerService = new CareerTrackerService(dbContext, TimeProvider.System);
        var apps = await careerService.GetApplicationsAsync(null, null, CancellationToken.None);
        Assert.Single(apps);
        Assert.Equal("Lowongan IT (Disnakerja)", apps[0].AppliedVia);
        Assert.Equal("Applied", apps[0].Status);
        Assert.Equal(ApplicationResult.InProgress, apps[0].Result);

        var onGoing = await careerService.CreateOnGoingAsync(
            new CreateOnGoingJobRequest
            {
                Company = "PT Instagram",
                JobTitle = "Fullstack",
                Link = "https://www.instagram.com/p/abc/"
            },
            CancellationToken.None);

        var moved = await careerService.MoveOnGoingToAppliedAsync(onGoing.Id, null, CancellationToken.None);
        Assert.Equal("Instagram", moved.AppliedVia);
        Assert.Empty(await careerService.GetOnGoingAsync(null, CancellationToken.None));
        Assert.Equal(2, (await careerService.GetApplicationsAsync(null, null, CancellationToken.None)).Count);
    }

    private sealed class ThrowingStreamContent(Exception exception) : HttpContent
    {
        protected override Task SerializeToStreamAsync(
            Stream stream,
            TransportContext? context) => Task.FromException(exception);

        protected override Task<Stream> CreateContentReadStreamAsync() =>
            Task.FromException<Stream>(exception);

        protected override bool TryComputeLength(out long length)
        {
            length = 0;
            return false;
        }
    }

    private static CandidateProfile DefaultTestProfile() => new()
    {
        TargetRoles = ["Full Stack Developer", "Frontend Developer", "IT Security"],
        TechnicalSkills = ["React", "TypeScript", "C#", ".NET", "Linux"],
        ExperienceLevel = "Fresh Graduate",
        Summary = "Fresh graduate IT."
    };

    private sealed class StubProfileService(CandidateProfile profile) : IProfileService
    {
        public Task<CandidateProfile> GetProfileAsync(CancellationToken cancellationToken) =>
            Task.FromResult(profile);

        public Task<CandidateProfile> UpdateProfileAsync(
            CandidateProfile updated,
            CancellationToken cancellationToken) => Task.FromResult(updated);
    }

    private sealed class StubJobFetcherService(JobFetchResult result) : IJobFetcherService
    {
        public Task<JobFetchResult> FetchAsync(
            CancellationToken cancellationToken,
            DateTimeOffset? publishedSince = null,
            JobSource? source = null) => Task.FromResult(result);
    }

    private sealed class StubAiExtractorService(Func<JobArticle, JobExtraction> extract)
        : IAiExtractorService
    {
        public Task<JobExtraction> ExtractAsync(
            JobArticle article,
            CancellationToken cancellationToken,
            IReadOnlyList<string>? targetFocusNames = null) => Task.FromResult(extract(article));

        public Task<CandidateProfile> ExtractProfileFromCvAsync(
            string cvText,
            CancellationToken cancellationToken) =>
            Task.FromResult(DefaultTestProfile());

        public Task<GenerateCoverLetterResponse> GenerateCoverLetterAsync(
            GenerateCoverLetterRequest request,
            CancellationToken cancellationToken) =>
            Task.FromResult(new GenerateCoverLetterResponse(
                request.CompanyName,
                request.JobTitle,
                request.Location,
                "English",
                "Stub",
                ["Joan Putra Feodora Lase"],
                "Dear Hiring Manager,",
                ["P1", "P2", "P3", "P4"],
                "Sincerely,",
                "Intro",
                "Rp 8.000.000",
                "Rp 8.000.000 – Rp 9.000.000",
                "Standard."));

        public Task<CareerChatResponse> ChatCareerAssistantAsync(
            CareerChatRequest request,
            string contextBlock,
            string? contextLabel,
            CancellationToken cancellationToken) =>
            Task.FromResult(new CareerChatResponse(
                "Stub assistant reply.",
                "Stub",
                contextLabel));

        public Task<InterviewPrepResponse> GenerateInterviewPrepAsync(
            InterviewPrepRequest request,
            string contextBlock,
            string? contextLabel,
            CancellationToken cancellationToken) =>
            Task.FromResult(new InterviewPrepResponse(
                80,
                "Stub fit summary.",
                ["C#"],
                ["None"],
                [new InterviewPrepQuestion("HR", "Why this role?", "Tip", "Outline")],
                "Stub",
                contextLabel));

        public Task<(ResumeScanReport Report, string ProviderUsed)> AnalyzeResumeAsync(
            string resumeText,
            string jobContextBlock,
            string? customJobDescription,
            IReadOnlyList<CoverLetterImage>? images,
            string? language,
            CancellationToken cancellationToken) =>
            Task.FromResult((
                new ResumeScanReport(
                    85,
                    2,
                    "Stub summary",
                    ["Strong C#"],
                    ["Add metrics"],
                    new ResumeCategoryScore(80, 1),
                    new ResumeCategoryScore(85, 1),
                    new ResumeCategoryScore(90, 0),
                    new ResumeCategoryScore(100, 0),
                    new ResumeCategoryScore(95, 0),
                    ["Built web app"],
                    true,
                    "Pass",
                    [new ResumeSkillMatchItem("C#", true, 2, 3)],
                    [new ResumeSkillMatchItem("Communication", true, 1, 1)],
                    [new ResumeDateCheckItem("Work Experience", true, true, true, true)],
                    true,
                    "1 page",
                    [],
                    [new ResumeSectionCheckItem("Summary", "Developer", true)],
                    true,
                    "Good tone",
                    ["#Professional"],
                    true,
                    "No cliches"),
                "Stub"));
    }

    [Fact]
    public void CoverLetterDocumentService_BuildsValidDocxAndPdfInMemory()
    {
        var docService = new CoverLetterDocumentService();
        var request = new ExportCoverLetterRequest
        {
            CompanyName = "PT Astra Honda Motor",
            JobTitle = "Full Stack Developer",
            Location = "Jakarta",
            Salutation = "Dear Hiring Manager,",
            Paragraphs =
            [
                "Paragraph 1 opening.",
                "Paragraph 2 technical match.",
                "Paragraph 3 AI orchestration.",
                "Paragraph 4 security mindset."
            ],
            Closing = "Sincerely,",
            Format = "docx"
        };

        var docxBytes = docService.BuildDocx(request);
        var pdfBytes = docService.BuildPdf(request);

        Assert.True(docxBytes.Length > 1000);
        Assert.Equal((byte)'P', docxBytes[0]);
        Assert.Equal((byte)'K', docxBytes[1]);
        Assert.True(pdfBytes.Length > 1000);
        Assert.Equal("%PDF-"u8.ToArray(), pdfBytes[..5]);
        Assert.Equal(
            "Cover Letter_Joan Putra Feodora Lase_PT Astra Honda Motor_Full Stack Developer.pdf",
            docService.BuildFileName(request.CompanyName, request.JobTitle, "pdf"));
    }

    private sealed class StubHttpClientFactory(HttpClient client) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => client;
    }

    private sealed class StubHttpMessageHandler(
        Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        public int CallCount { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            CallCount++;
            return Task.FromResult(responder(request));
        }
    }
}

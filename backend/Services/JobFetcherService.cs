using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using backend.Models;

namespace backend.Services;

public sealed class JobFetcherService(
    HttpClient httpClient,
    ILogger<JobFetcherService> logger) : IJobFetcherService
{
    private const int FeedPageSize = 100;
    private const string BloggerFeedHost = "www.blogger.com";

    private static readonly IReadOnlyDictionary<JobSource, string> SourceUrls =
        new Dictionary<JobSource, string>
        {
            [JobSource.LokerBlog] =
                $"https://www.lokerblog.com/feeds/posts/default?alt=json&max-results={FeedPageSize}",
            [JobSource.Bukajobs] =
                $"https://bukajobs.com/wp-json/wp/v2/posts?per_page={FeedPageSize}",
            [JobSource.BrowseLoker] =
                $"https://browseloker.lowongankerjacareer.com/wp-json/wp/v2/posts?per_page={FeedPageSize}",
            [JobSource.Disnakerja] =
                $"https://www.disnakerja.com/wp-json/wp/v2/posts?per_page={FeedPageSize}",
            [JobSource.LokerBUMN] =
                $"https://lokerbumn.com/wp-json/wp/v2/posts?per_page={FeedPageSize}",
            [JobSource.BersamaBUMN] =
                $"https://www.bersamabumn.com/wp-json/wp/v2/lowongan?per_page={FeedPageSize}",
            [JobSource.OpenKerja] =
                $"https://www.openkerja.id/wp-json/wp/v2/lowongan?per_page={FeedPageSize}",
            [JobSource.OkeJobs] =
                "https://okejobs.com/lowongan/feed",
            [JobSource.InfoLokerKarawang] =
                $"https://www.infolokerkarawang123.com/feeds/posts/default?alt=json&max-results={FeedPageSize}"
        };

    private static bool IsBloggerSource(JobSource source) =>
        source is JobSource.LokerBlog or JobSource.InfoLokerKarawang;

    private static readonly Regex ScriptAndStylePattern = new(
        @"<(script|style)\b[^>]*>[\s\S]*?</\1\s*>",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex HtmlTagPattern = new(
        @"<[^>]+>",
        RegexOptions.Compiled);

    private static readonly Regex WhitespacePattern = new(
        @"\s+",
        RegexOptions.Compiled);

    public async Task<JobFetchResult> FetchAsync(
        CancellationToken cancellationToken,
        DateTimeOffset? publishedSince = null,
        JobSource? source = null)
    {
        using var concurrencyGate = new SemaphoreSlim(3, 3);
        var fetchTasks = SourceUrls
            .Where(pair => source is null || pair.Key == source)
            .Select(async pair =>
            {
                await concurrencyGate.WaitAsync(cancellationToken);
                try
                {
                    return await FetchSourceAsync(
                        pair.Key,
                        pair.Value,
                        publishedSince,
                        cancellationToken);
                }
                finally
                {
                    concurrencyGate.Release();
                }
            });
        var results = await Task.WhenAll(fetchTasks);
        var failedSources = results
            .Where(result => result.Failure is not null)
            .Select(result => result.Source.ToString())
            .ToArray();
        var articles = results
            .SelectMany(result => result.Articles)
            .ToArray();

        if (results.Length > 0 && failedSources.Length == results.Length)
        {
            throw new JobSourcesUnavailableException(
                $"All job sources failed: {string.Join(", ", failedSources)}.");
        }

        return new JobFetchResult(articles, failedSources);
    }

    private async Task<SourceFetchResult> FetchSourceAsync(
        JobSource source,
        string url,
        DateTimeOffset? publishedSince,
        CancellationToken cancellationToken)
    {
        var articles = new List<JobArticle>();
        var seenArticleUrls = new HashSet<string>(
            StringComparer.OrdinalIgnoreCase);
        var requestedUrls = new HashSet<string>(
            StringComparer.OrdinalIgnoreCase);
        string? currentUrl = url;
        var page = 1;
        int? totalPages = null;

        try
        {
            while (currentUrl is not null && requestedUrls.Add(currentUrl))
            {
                var (pageArticles, bloggerNextUrl, totalPagesFromHeader) =
                    await FetchPageWithRetryAsync(source, currentUrl, cancellationToken);
                if (totalPagesFromHeader is not null)
                {
                    totalPages = totalPagesFromHeader;
                }

                var newPageArticles = pageArticles
                    .Where(article => seenArticleUrls.Add(article.ExternalUrl))
                    .ToArray();
                if (newPageArticles.Length == 0)
                {
                    break;
                }

                articles.AddRange(newPageArticles.Where(article =>
                    publishedSince is null ||
                    article.PublishedAt >= publishedSince.Value));

                if (publishedSince is not null &&
                    newPageArticles.All(article =>
                        article.PublishedAt < publishedSince.Value))
                {
                    break;
                }

                if (source == JobSource.OkeJobs)
                {
                    currentUrl = null;
                }
                else if (IsBloggerSource(source))
                {
                    currentUrl = bloggerNextUrl;
                }
                else if (totalPages is not null
                    ? page >= totalPages.Value
                    : pageArticles.Count < FeedPageSize)
                {
                    currentUrl = null;
                }
                else
                {
                    page++;
                    currentUrl = $"{url}&page={page}";
                }
            }

            return new SourceFetchResult(source, articles, null);
        }
        catch (Exception exception)
            when (exception is HttpRequestException or IOException)
        {
            logger.LogWarning(
                exception,
                "Unable to fetch job postings from {JobSource}",
                source);
            return new SourceFetchResult(source, articles, exception);
        }
        catch (Exception exception)
            when (exception is JsonException or XmlException)
        {
            logger.LogWarning(
                exception,
                "Invalid feed payload received from {JobSource}",
                source);
            return new SourceFetchResult(source, articles, exception);
        }
        catch (OperationCanceledException exception)
            when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning(
                exception,
                "Timed out while fetching job postings from {JobSource}",
                source);
            return new SourceFetchResult(source, articles, exception);
        }
    }

    private async Task<(IReadOnlyList<JobArticle> Articles, string? BloggerNextUrl, int? TotalPages)>
        FetchPageWithRetryAsync(
            JobSource source,
            string requestUrl,
            CancellationToken cancellationToken)
    {
        for (var attempt = 0; attempt < 2; attempt++)
        {
            try
            {
                using var response = await httpClient.GetAsync(
                    requestUrl,
                    HttpCompletionOption.ResponseHeadersRead,
                    cancellationToken);
                response.EnsureSuccessStatusCode();

                int? totalPages = !IsBloggerSource(source) && source != JobSource.OkeJobs
                    ? ReadWordPressTotalPages(response)
                    : null;

                await using var stream =
                    await response.Content.ReadAsStreamAsync(cancellationToken);

                if (source == JobSource.OkeJobs)
                {
                    var rssArticles = await ParseRssFeedAsync(
                        stream,
                        source,
                        cancellationToken);
                    return (rssArticles, null, totalPages);
                }

                using var document = await JsonDocument.ParseAsync(
                    stream,
                    cancellationToken: cancellationToken);
                var jsonArticles = IsBloggerSource(source)
                    ? ParseBloggerFeed(document.RootElement, source)
                    : ParseWordPressFeed(document.RootElement, source);
                var nextUrl = IsBloggerSource(source)
                    ? ReadBloggerNextUrl(document.RootElement)
                    : null;

                return (jsonArticles, nextUrl, totalPages);
            }
            catch (Exception ex) when (
                attempt == 0 &&
                (ex is HttpRequestException || ex is IOException) &&
                !cancellationToken.IsCancellationRequested)
            {
                await Task.Delay(350, cancellationToken);
            }
        }

        throw new InvalidOperationException("Unreachable retry state.");
    }

    private static async Task<IReadOnlyList<JobArticle>> ParseRssFeedAsync(
        Stream stream,
        JobSource source,
        CancellationToken cancellationToken)
    {
        var document = await XDocument.LoadAsync(
            stream,
            LoadOptions.None,
            cancellationToken);
        var channel = document.Root?.Element("channel");
        if (channel is null)
        {
            throw new XmlException($"The {source} RSS channel element is missing.");
        }

        XNamespace contentNs = "http://purl.org/rss/1.0/modules/content/";
        var articles = new List<JobArticle>();

        foreach (var item in channel.Elements("item"))
        {
            var title = item.Element("title")?.Value;
            var link = item.Element("link")?.Value;
            var content = item.Element(contentNs + "encoded")?.Value
                ?? item.Element("description")?.Value
                ?? string.Empty;
            var pubDate = ParseDate(item.Element("pubDate")?.Value);

            if (string.IsNullOrWhiteSpace(title) ||
                string.IsNullOrWhiteSpace(link) ||
                pubDate is null)
            {
                continue;
            }

            articles.Add(new JobArticle(
                source,
                CleanText(title),
                CleanText(content),
                ValidateUrl(link.Trim()),
                pubDate.Value));
        }

        return articles;
    }

    private static IReadOnlyList<JobArticle> ParseBloggerFeed(
        JsonElement root,
        JobSource source)
    {
        if (!root.TryGetProperty("feed", out var feed) ||
            feed.ValueKind != JsonValueKind.Object)
        {
            throw new JsonException("The Blogger feed object is missing.");
        }

        if (!feed.TryGetProperty("entry", out var entries) ||
            entries.ValueKind == JsonValueKind.Null)
        {
            return [];
        }

        if (entries.ValueKind != JsonValueKind.Array)
        {
            throw new JsonException("The Blogger entry list is invalid.");
        }

        var articles = new List<JobArticle>();
        foreach (var entry in entries.EnumerateArray())
        {
            var title = BloggerText(entry, "title");
            var content = BloggerText(entry, "content") ?? string.Empty;
            var externalUrl = ReadBloggerUrl(entry);
            if (string.IsNullOrWhiteSpace(title) || externalUrl is null)
            {
                throw new JsonException("A Blogger entry is missing its title or URL.");
            }

            articles.Add(new JobArticle(
                source,
                CleanText(title),
                CleanText(content),
                ValidateUrl(externalUrl),
                ParseDate(BloggerText(entry, "published")) ??
                throw new JsonException(
                    "A Blogger entry has an invalid publication date.")));
        }

        return articles;
    }

    private static IReadOnlyList<JobArticle> ParseWordPressFeed(
        JsonElement root,
        JobSource source)
    {
        if (root.ValueKind != JsonValueKind.Array)
        {
            throw new JsonException("The WordPress post list is invalid.");
        }

        var articles = new List<JobArticle>();
        foreach (var post in root.EnumerateArray())
        {
            var title = ReadNestedString(post, "title", "rendered");
            var content = ReadNestedString(post, "content", "rendered") ??
                string.Empty;
            var externalUrl = ReadString(post, "link");

            if (string.IsNullOrWhiteSpace(title) ||
                string.IsNullOrWhiteSpace(externalUrl))
            {
                throw new JsonException(
                    $"A {source} post is missing its title or URL.");
            }

            articles.Add(new JobArticle(
                source,
                CleanText(title),
                CleanText(content),
                ValidateUrl(externalUrl),
                ParseDate(ReadString(post, "date_gmt")) ??
                ParseDate(ReadString(post, "date")) ??
                throw new JsonException(
                    $"A {source} post has an invalid publication date.")));
        }

        return articles;
    }

    private static string? ReadBloggerNextUrl(JsonElement root)
    {
        if (!root.TryGetProperty("feed", out var feed) ||
            feed.ValueKind != JsonValueKind.Object ||
            !feed.TryGetProperty("link", out var links) ||
            links.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        foreach (var link in links.EnumerateArray())
        {
            if (ReadString(link, "rel") != "next")
            {
                continue;
            }

            var href = ReadString(link, "href");
            if (!Uri.TryCreate(href, UriKind.Absolute, out var nextUri) ||
                nextUri.Scheme != Uri.UriSchemeHttps ||
                !nextUri.Host.Equals(
                    BloggerFeedHost,
                    StringComparison.OrdinalIgnoreCase))
            {
                throw new JsonException(
                    "The Blogger feed returned an invalid next-page URL.");
            }

            return nextUri.ToString();
        }

        return null;
    }

    private static int? ReadWordPressTotalPages(HttpResponseMessage response)
    {
        return response.Headers.TryGetValues(
                "X-WP-TotalPages",
                out var values) &&
            int.TryParse(
                values.FirstOrDefault(),
                NumberStyles.None,
                CultureInfo.InvariantCulture,
                out var totalPages) &&
            totalPages > 0
                ? totalPages
                : null;
    }

    private static string? BloggerText(JsonElement entry, string propertyName)
    {
        if (!entry.TryGetProperty(propertyName, out var property) ||
            property.ValueKind != JsonValueKind.Object ||
            !property.TryGetProperty("$t", out var text) ||
            text.ValueKind != JsonValueKind.String)
        {
            return null;
        }

        return text.GetString();
    }

    private static string? ReadBloggerUrl(JsonElement entry)
    {
        if (!entry.TryGetProperty("link", out var links) ||
            links.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        foreach (var link in links.EnumerateArray())
        {
            if (ReadString(link, "rel") == "alternate")
            {
                return ReadString(link, "href");
            }
        }

        return null;
    }

    private static string? ReadNestedString(
        JsonElement element,
        string parentProperty,
        string childProperty)
    {
        if (!element.TryGetProperty(parentProperty, out var parent) ||
            parent.ValueKind != JsonValueKind.Object)
        {
            return null;
        }

        return ReadString(parent, childProperty);
    }

    private static string? ReadString(JsonElement element, string propertyName)
    {
        return element.ValueKind == JsonValueKind.Object &&
            element.TryGetProperty(propertyName, out var property) &&
            property.ValueKind == JsonValueKind.String
                ? property.GetString()
                : null;
    }

    private static string CleanText(string value)
    {
        var withoutScriptAndStyle = ScriptAndStylePattern.Replace(value, " ");
        var withoutTags = HtmlTagPattern.Replace(withoutScriptAndStyle, " ");
        var decoded = WebUtility.HtmlDecode(withoutTags);
        return WhitespacePattern.Replace(decoded, " ").Trim();
    }

    private static string ValidateUrl(string value)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
        {
            throw new JsonException("A job source returned an invalid URL.");
        }

        return uri.ToString();
    }

    private static DateTimeOffset? ParseDate(string? value)
    {
        return DateTimeOffset.TryParse(
            value,
            CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal,
            out var parsed)
                ? parsed
                : null;
    }

    private sealed record SourceFetchResult(
        JobSource Source,
        IReadOnlyList<JobArticle> Articles,
        Exception? Failure);
}

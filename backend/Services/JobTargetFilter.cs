using System.Text.RegularExpressions;
using backend.Models;

namespace backend.Services;

public static partial class JobTargetFilter
{
    [GeneratedRegex(
        @"(?<![\p{L}\p{N}])(?:SMA|SMK|SLTA|D3|D4|S1|S2|Sarjana|Diploma|Magister)(?![\p{L}\p{N}])",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex EducationMentionPattern();

    [GeneratedRegex(
        @"(?<![\p{L}\p{N}])(?:semua\s+jurusan|all\s+majors|segala\s+jurusan)(?![\p{L}\p{N}])",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex AllMajorsPattern();

    [GeneratedRegex(
        @"(?<![\p{L}\p{N}])(?:jurusan|program\s+studi|prodi|lulusan)\s+[\p{L}\s,/&-]{3,50}",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ExplicitMajorClausePattern();

    public static bool IsRelevant(
        string title,
        string cleanContent,
        IReadOnlyList<JobTargetPreset> selectedTargets,
        IReadOnlyList<JobMajorPreset> selectedMajors,
        IReadOnlyList<string> educationLevels)
    {
        var normalizedTitle = title ?? string.Empty;
        var normalizedContent = cleanContent ?? string.Empty;
        var combined = $"{normalizedTitle}\n{normalizedContent}";

        if (selectedTargets.Count == 0)
        {
            return ItJobFilter.IsRelevant(normalizedTitle, normalizedContent);
        }

        var matchesTarget = MatchesAnyTarget(normalizedTitle, normalizedContent, selectedTargets);
        if (!matchesTarget)
        {
            return false;
        }

        if (educationLevels.Count > 0 && !MatchesEducationPreference(combined, educationLevels))
        {
            return false;
        }

        if (selectedMajors.Count > 0 && !MatchesMajorPreference(combined, selectedMajors))
        {
            return false;
        }

        return true;
    }

    private static bool MatchesAnyTarget(
        string title,
        string content,
        IReadOnlyList<JobTargetPreset> selectedTargets)
    {
        var allItOnly = selectedTargets.All(t =>
            string.Equals(t.Category, "IT & Tech", StringComparison.OrdinalIgnoreCase) && !t.IsCustom);
        if (allItOnly && selectedTargets.Count >= 6 && ItJobFilter.IsRelevant(title, content))
        {
            return true;
        }

        foreach (var target in selectedTargets)
        {
            var keywords = target.Keywords
                .Where(k => !string.IsNullOrWhiteSpace(k))
                .Select(k => k.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToArray();

            if (keywords.Length == 0)
            {
                if (ContainsWholePhrase(title, target.Name))
                {
                    return true;
                }
                continue;
            }

            if (ContainsWholePhrase(title, target.Name) ||
                keywords.Any(kw => ContainsWholePhrase(title, kw)))
            {
                return true;
            }

            var contentMatches = keywords.Count(kw => ContainsWholePhrase(content, kw));
            var requiredMatches = keywords.Length <= 2 ? 1 : 2;
            if (contentMatches >= requiredMatches)
            {
                return true;
            }
        }

        return false;
    }

    private static bool MatchesEducationPreference(
        string combined,
        IReadOnlyList<string> educationLevels)
    {
        if (!EducationMentionPattern().IsMatch(combined))
        {
            return true;
        }

        foreach (var level in educationLevels)
        {
            if (level.Equals("SMA/SMK", StringComparison.OrdinalIgnoreCase) &&
                (ContainsWholePhrase(combined, "SMA") || ContainsWholePhrase(combined, "SMK") || ContainsWholePhrase(combined, "SLTA")))
            {
                return true;
            }

            if (level.Equals("D3", StringComparison.OrdinalIgnoreCase) &&
                (ContainsWholePhrase(combined, "D3") || ContainsWholePhrase(combined, "Diploma")))
            {
                return true;
            }

            if (level.Equals("D4/S1", StringComparison.OrdinalIgnoreCase) &&
                (ContainsWholePhrase(combined, "S1") || ContainsWholePhrase(combined, "D4") || ContainsWholePhrase(combined, "Sarjana")))
            {
                return true;
            }

            if (level.Equals("S2", StringComparison.OrdinalIgnoreCase) &&
                (ContainsWholePhrase(combined, "S2") || ContainsWholePhrase(combined, "Magister")))
            {
                return true;
            }
        }

        return false;
    }

    private static bool MatchesMajorPreference(
        string combined,
        IReadOnlyList<JobMajorPreset> selectedMajors)
    {
        if (AllMajorsPattern().IsMatch(combined))
        {
            return true;
        }

        foreach (var major in selectedMajors)
        {
            if (ContainsWholePhrase(combined, major.Name) ||
                major.Aliases.Any(alias => ContainsWholePhrase(combined, alias)))
            {
                return true;
            }
        }

        return !ExplicitMajorClausePattern().IsMatch(combined);
    }

    private static bool ContainsWholePhrase(string text, string phrase)
    {
        if (string.IsNullOrWhiteSpace(text) || string.IsNullOrWhiteSpace(phrase))
        {
            return false;
        }

        var escaped = Regex.Escape(phrase.Trim()).Replace("\\ ", "\\s+");
        return Regex.IsMatch(
            text,
            $@"(?<![\p{{L}}\p{{N}}]){escaped}(?![\p{{L}}\p{{N}}])",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }
}

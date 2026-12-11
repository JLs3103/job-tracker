using backend.Services;

namespace backend.Tests;

public sealed class ResumeCheckerTests
{
    [Fact]
    public void TryParseResumeScanReport_ComputesSuggestionCountsAndClampsScores()
    {
        const string json = """
            {
              "matchScore": 87,
              "overviewSummary": "Strong full-stack fit with minor framework gaps.",
              "highlights": ["Built Flask/MySQL system"],
              "improvements": ["Add Laravel examples"],
              "categoryScores": {
                "content": 82,
                "skills": 78,
                "format": 74,
                "sections": 100,
                "style": 96
              },
              "measurableResultSuggestions": [
                "Developed AI repair analysis feature.",
                "Migrated Android app to web."
              ],
              "spellingGrammarPass": true,
              "spellingGrammarNote": "No errors found.",
              "hardSkills": [
                { "skill": "Laravel", "required": true, "jobCount": 3, "resumeCount": 0 },
                { "skill": "MySQL", "required": true, "jobCount": 3, "resumeCount": 7 }
              ],
              "softSkills": [
                { "skill": "Adaptability", "required": true, "jobCount": 1, "resumeCount": 0 }
              ],
              "dateChecks": [
                { "section": "Education", "reverseChronological": true, "includesMonthYear": false, "avoidsExactDay": true, "atsFormat": true }
              ],
              "resumeLengthPass": true,
              "resumeLengthNote": "1 page",
              "bulletPointSuggestions": [],
              "sectionChecks": [
                { "name": "Name", "preview": "Joan", "present": true },
                { "name": "Summary", "preview": "Informatics graduate", "present": true }
              ],
              "voicePass": true,
              "voiceNote": "Matches ideal tone.",
              "toneTags": ["#Professional", "#Agile"],
              "buzzwordsPass": true,
              "buzzwordsNote": "No cliches."
            }
            """;

        var ok = AiExtractorService.TryParseResumeScanReport(json, out var report);

        Assert.True(ok);
        Assert.Equal(87, report.MatchScore);
        Assert.Equal(2, report.ContentScore.SuggestionCount);
        Assert.Equal(2, report.SkillsScore.SuggestionCount);
        Assert.Equal(1, report.FormatScore.SuggestionCount);
        Assert.Equal(0, report.SectionsScore.SuggestionCount);
        Assert.Equal(0, report.StyleScore.SuggestionCount);
        Assert.Equal(5, report.TotalSuggestions);
        Assert.Equal(2, report.ToneTags.Count);
    }
}

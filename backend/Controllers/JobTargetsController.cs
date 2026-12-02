using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers;

/// <summary>Manages customizable job targets, academic majors, and education level filters.</summary>
[ApiController]
[Route("api/targets")]
[Produces("application/json")]
public sealed class JobTargetsController(AppDbContext dbContext) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType(typeof(JobTargetPreferencesResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<JobTargetPreferencesResponse>> GetPreferences(
        CancellationToken cancellationToken)
    {
        return Ok(await BuildResponseAsync(cancellationToken));
    }

    [HttpPut("selection")]
    [ProducesResponseType(typeof(JobTargetPreferencesResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<JobTargetPreferencesResponse>> UpdateSelection(
        [FromBody] UpdateJobTargetSelectionRequest request,
        CancellationToken cancellationToken)
    {
        var selectedTargets = new HashSet<int>(request.SelectedTargetIds);
        var targets = await dbContext.JobTargetPresets.ToListAsync(cancellationToken);
        foreach (var target in targets)
        {
            target.IsSelected = selectedTargets.Contains(target.Id);
        }

        var selectedMajors = new HashSet<int>(request.SelectedMajorIds);
        var majors = await dbContext.JobMajorPresets.ToListAsync(cancellationToken);
        foreach (var major in majors)
        {
            major.IsSelected = selectedMajors.Contains(major.Id);
        }

        var allowedEdu = new HashSet<string>(
            JobTaxonomySeed.AllowedEducationLevels,
            StringComparer.OrdinalIgnoreCase);
        var normalizedEdu = request.EducationLevels
            .Where(item => !string.IsNullOrWhiteSpace(item) && allowedEdu.Contains(item.Trim()))
            .Select(item => JobTaxonomySeed.AllowedEducationLevels.First(
                allowed => allowed.Equals(item.Trim(), StringComparison.OrdinalIgnoreCase)))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

        var pref = await dbContext.JobSearchPreferences
            .FirstOrDefaultAsync(item => item.Id == JobSearchPreference.SingletonId, cancellationToken);
        if (pref is null)
        {
            dbContext.JobSearchPreferences.Add(new JobSearchPreference
            {
                Id = JobSearchPreference.SingletonId,
                EducationLevels = normalizedEdu
            });
        }
        else
        {
            pref.EducationLevels = normalizedEdu;
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(await BuildResponseAsync(cancellationToken));
    }

    [HttpPost("custom")]
    [ProducesResponseType(typeof(JobTargetPreferencesResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<JobTargetPreferencesResponse>> CreateCustomTarget(
        [FromBody] CreateCustomTargetRequest request,
        CancellationToken cancellationToken)
    {
        var name = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Nama target kosong",
                Detail = "Masukkan nama target pekerjaan."
            });
        }

        var exists = await dbContext.JobTargetPresets
            .AnyAsync(item => item.Name.ToLower() == name.ToLower(), cancellationToken);
        if (exists)
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Target sudah ada",
                Detail = $"Target pekerjaan \"{name}\" sudah tersedia di daftar."
            });
        }

        var keywords = request.Keywords
            .Where(k => !string.IsNullOrWhiteSpace(k))
            .Select(k => k.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
        if (keywords.Length == 0)
        {
            keywords = [name.ToLowerInvariant()];
        }

        dbContext.JobTargetPresets.Add(new JobTargetPreset
        {
            Name = name,
            Category = string.IsNullOrWhiteSpace(request.Category) ? "Custom" : request.Category.Trim(),
            Keywords = keywords,
            IsSelected = request.SelectImmediately,
            IsCustom = true
        });
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(await BuildResponseAsync(cancellationToken));
    }

    [HttpDelete("custom/{id:int}")]
    [ProducesResponseType(typeof(JobTargetPreferencesResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<JobTargetPreferencesResponse>> DeleteCustomTarget(
        [FromRoute] int id,
        CancellationToken cancellationToken)
    {
        var entity = await dbContext.JobTargetPresets
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Target preset with ID {id} was not found.");

        if (!entity.IsCustom)
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Tidak dapat dihapus",
                Detail = "Preset bawaan tidak dapat dihapus, cukup nonaktifkan centangnya."
            });
        }

        dbContext.JobTargetPresets.Remove(entity);
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(await BuildResponseAsync(cancellationToken));
    }

    [HttpPost("majors/custom")]
    [ProducesResponseType(typeof(JobTargetPreferencesResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<JobTargetPreferencesResponse>> CreateCustomMajor(
        [FromBody] CreateCustomMajorRequest request,
        CancellationToken cancellationToken)
    {
        var name = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Nama jurusan kosong",
                Detail = "Masukkan nama jurusan atau program studi."
            });
        }

        var exists = await dbContext.JobMajorPresets
            .AnyAsync(item => item.Name.ToLower() == name.ToLower(), cancellationToken);
        if (exists)
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Jurusan sudah ada",
                Detail = $"Jurusan \"{name}\" sudah tersedia di daftar."
            });
        }

        var aliases = (request.Aliases ?? [])
            .Where(a => !string.IsNullOrWhiteSpace(a))
            .Select(a => a.Trim())
            .Append(name.ToLowerInvariant())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

        dbContext.JobMajorPresets.Add(new JobMajorPreset
        {
            Name = name,
            Aliases = aliases,
            IsSelected = request.SelectImmediately,
            IsCustom = true
        });
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(await BuildResponseAsync(cancellationToken));
    }

    [HttpDelete("majors/custom/{id:int}")]
    [ProducesResponseType(typeof(JobTargetPreferencesResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<JobTargetPreferencesResponse>> DeleteCustomMajor(
        [FromRoute] int id,
        CancellationToken cancellationToken)
    {
        var entity = await dbContext.JobMajorPresets
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException($"Major preset with ID {id} was not found.");

        if (!entity.IsCustom)
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Tidak dapat dihapus",
                Detail = "Jurusan bawaan tidak dapat dihapus, cukup nonaktifkan centangnya."
            });
        }

        dbContext.JobMajorPresets.Remove(entity);
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(await BuildResponseAsync(cancellationToken));
    }

    private async Task<JobTargetPreferencesResponse> BuildResponseAsync(
        CancellationToken cancellationToken)
    {
        var targets = await dbContext.JobTargetPresets
            .AsNoTracking()
            .OrderBy(item => item.IsCustom)
            .ThenBy(item => item.Category)
            .ThenBy(item => item.Name)
            .Select(item => new JobTargetPresetDto(
                item.Id,
                item.Name,
                item.Category,
                item.Keywords,
                item.IsSelected,
                item.IsCustom))
            .ToListAsync(cancellationToken);

        var majors = await dbContext.JobMajorPresets
            .AsNoTracking()
            .OrderBy(item => item.IsCustom)
            .ThenBy(item => item.Name)
            .Select(item => new JobMajorPresetDto(
                item.Id,
                item.Name,
                item.Aliases,
                item.IsSelected,
                item.IsCustom))
            .ToListAsync(cancellationToken);

        var pref = await dbContext.JobSearchPreferences
            .AsNoTracking()
            .FirstOrDefaultAsync(
                item => item.Id == JobSearchPreference.SingletonId,
                cancellationToken);

        return new JobTargetPreferencesResponse(
            targets,
            majors,
            pref?.EducationLevels ?? []);
    }
}

using System.ComponentModel.DataAnnotations;

namespace backend.Models;

public sealed class JobApplicationHistory
{
    public int Id { get; set; }

    public int JobApplicationId { get; set; }

    public JobApplication JobApplication { get; set; } = null!;

    [Required, MaxLength(40)]
    public required string EventType { get; set; }

    [Required, MaxLength(120)]
    public required string Status { get; set; }

    public ApplicationResult Result { get; set; }

    [MaxLength(500)]
    public string? Note { get; set; }

    public DateTimeOffset OccurredAt { get; set; }
}

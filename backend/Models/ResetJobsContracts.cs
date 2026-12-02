namespace backend.Models;

public sealed record ResetJobsRequest
{
    public JobStatus[]? Statuses { get; init; }

    public bool ResetRefreshState { get; init; }
}

public sealed record ResetJobsResponse(
    int DeletedJobsCount,
    bool RefreshStateReset);

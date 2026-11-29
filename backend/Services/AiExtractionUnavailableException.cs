namespace backend.Services;

public sealed class AiExtractionUnavailableException : Exception
{
    public AiExtractionUnavailableException()
    {
    }

    public AiExtractionUnavailableException(string message)
        : base(message)
    {
        HasCustomMessage = !string.IsNullOrWhiteSpace(message);
    }

    public bool HasCustomMessage { get; }
}

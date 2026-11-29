using backend.Models;

namespace backend.Services;

public interface ICoverLetterDocumentService
{
    string BaseOutputDirectory { get; }

    byte[] BuildDocx(ExportCoverLetterRequest request);

    byte[] BuildPdf(ExportCoverLetterRequest request);

    string BuildFileName(string companyName, string jobTitle, string extension);

    SaveCoverLetterResponse SaveToFolder(ExportCoverLetterRequest request);
}

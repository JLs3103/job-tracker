using System.Globalization;
using backend.Models;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;

namespace backend.Services;

/// <summary>Builds a formatted Excel (.xlsx) workbook for tracked job applications.</summary>
public static class CareerExcelExporter
{
    private static readonly CultureInfo IndonesianCulture = CultureInfo.GetCultureInfo("id-ID");

    private const uint StyleDefault = 0;
    private const uint StyleHeader = 1;
    private const uint StyleCenter = 2;
    private const uint StyleZebra = 3;
    private const uint StyleZebraCenter = 4;
    private const uint StyleResultInProgress = 5;
    private const uint StyleResultAccepted = 6;
    private const uint StyleResultRejected = 7;
    private const uint StyleHyperlink = 8;
    private const uint StyleZebraHyperlink = 9;
    private const uint StyleSectionTitle = 10;

    public static byte[] BuildApplicationsWorkbook(IReadOnlyList<JobApplicationResponse> applications)
    {
        using var stream = new MemoryStream();
        using (var document = SpreadsheetDocument.Create(stream, SpreadsheetDocumentType.Workbook, true))
        {
            var workbookPart = document.AddWorkbookPart();
            workbookPart.Workbook = new Workbook();

            var stylesPart = workbookPart.AddNewPart<WorkbookStylesPart>();
            stylesPart.Stylesheet = CreateStylesheet();
            stylesPart.Stylesheet.Save();

            var sheets = workbookPart.Workbook.AppendChild(new Sheets());

            var appsSheetPart = workbookPart.AddNewPart<WorksheetPart>();
            PopulateApplicationsSheet(appsSheetPart, applications);
            sheets.Append(new Sheet
            {
                Id = workbookPart.GetIdOfPart(appsSheetPart),
                SheetId = 1,
                Name = "Job Applied"
            });

            var summarySheetPart = workbookPart.AddNewPart<WorksheetPart>();
            PopulateSummarySheet(summarySheetPart, applications);
            sheets.Append(new Sheet
            {
                Id = workbookPart.GetIdOfPart(summarySheetPart),
                SheetId = 2,
                Name = "Ringkasan"
            });

            workbookPart.Workbook.Save();
        }

        return stream.ToArray();
    }

    private static void PopulateApplicationsSheet(
        WorksheetPart worksheetPart,
        IReadOnlyList<JobApplicationResponse> applications)
    {
        var worksheet = new Worksheet();

        var sheetViews = new SheetViews(
            new SheetView(
                new Pane
                {
                    VerticalSplit = 1D,
                    TopLeftCell = "A2",
                    ActivePane = PaneValues.BottomLeft,
                    State = PaneStateValues.Frozen
                })
            {
                WorkbookViewId = 0U
            });
        worksheet.Append(sheetViews);

        var columns = new Columns(
            CreateColumn(1, 6),
            CreateColumn(2, 28),
            CreateColumn(3, 34),
            CreateColumn(4, 16),
            CreateColumn(5, 18),
            CreateColumn(6, 15),
            CreateColumn(7, 20),
            CreateColumn(8, 20),
            CreateColumn(9, 44));
        worksheet.Append(columns);

        var sheetData = new SheetData();
        var hyperlinks = new Hyperlinks();

        var headerRow = new Row { RowIndex = 1U, Height = 26D, CustomHeight = true };
        string[] headers =
        [
            "No",
            "Perusahaan",
            "Posisi",
            "Channel",
            "Status Tahap",
            "Hasil",
            "Tanggal Dilamar",
            "Terakhir Diperbarui",
            "Link Lowongan"
        ];
        for (var col = 0; col < headers.Length; col++)
        {
            headerRow.Append(CreateTextCell(GetCellRef(col + 1, 1U), headers[col], StyleHeader));
        }
        sheetData.Append(headerRow);

        for (var i = 0; i < applications.Count; i++)
        {
            var rowIndex = (uint)(i + 2);
            var item = applications[i];
            var isZebra = i % 2 == 1;
            var textStyle = isZebra ? StyleZebra : StyleDefault;
            var centerStyle = isZebra ? StyleZebraCenter : StyleCenter;
            var resultStyle = item.Result switch
            {
                ApplicationResult.Accepted => StyleResultAccepted,
                ApplicationResult.Rejected => StyleResultRejected,
                _ => StyleResultInProgress
            };
            var resultText = item.Result switch
            {
                ApplicationResult.Accepted => "Accepted",
                ApplicationResult.Rejected => "Rejected",
                _ => "In Progress"
            };

            var row = new Row { RowIndex = rowIndex, Height = 22D, CustomHeight = true };
            row.Append(CreateNumberCell(GetCellRef(1, rowIndex), i + 1, centerStyle));
            row.Append(CreateTextCell(GetCellRef(2, rowIndex), item.Company, textStyle));
            row.Append(CreateTextCell(GetCellRef(3, rowIndex), item.JobTitle, textStyle));
            row.Append(CreateTextCell(GetCellRef(4, rowIndex), item.AppliedVia, centerStyle));
            row.Append(CreateTextCell(GetCellRef(5, rowIndex), item.Status, centerStyle));
            row.Append(CreateTextCell(GetCellRef(6, rowIndex), resultText, resultStyle));
            row.Append(CreateTextCell(GetCellRef(7, rowIndex), FormatDateTime(item.AppliedDate), centerStyle));
            row.Append(CreateTextCell(GetCellRef(8, rowIndex), FormatDateTime(item.LastUpdated), centerStyle));

            var linkCellRef = GetCellRef(9, rowIndex);
            if (!string.IsNullOrWhiteSpace(item.AppliedLink) &&
                Uri.TryCreate(item.AppliedLink.Trim(), UriKind.Absolute, out var uri) &&
                (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            {
                var rel = worksheetPart.AddHyperlinkRelationship(uri, true);
                hyperlinks.Append(new Hyperlink
                {
                    Reference = linkCellRef,
                    Id = rel.Id
                });
                row.Append(CreateTextCell(
                    linkCellRef,
                    item.AppliedLink.Trim(),
                    isZebra ? StyleZebraHyperlink : StyleHyperlink));
            }
            else
            {
                row.Append(CreateTextCell(linkCellRef, item.AppliedLink ?? "-", textStyle));
            }

            sheetData.Append(row);
        }

        worksheet.Append(sheetData);

        var lastRow = Math.Max(1, applications.Count + 1);
        worksheet.Append(new AutoFilter { Reference = $"A1:I{lastRow}" });

        if (hyperlinks.HasChildren)
        {
            worksheet.Append(hyperlinks);
        }

        worksheetPart.Worksheet = worksheet;
        worksheetPart.Worksheet.Save();
    }

    private static void PopulateSummarySheet(
        WorksheetPart worksheetPart,
        IReadOnlyList<JobApplicationResponse> applications)
    {
        var worksheet = new Worksheet();
        var columns = new Columns(
            CreateColumn(1, 28),
            CreateColumn(2, 16));
        worksheet.Append(columns);

        var sheetData = new SheetData();
        uint rowIndex = 1;

        var titleRow = new Row { RowIndex = rowIndex, Height = 24D, CustomHeight = true };
        titleRow.Append(CreateTextCell("A1", "Ringkasan Lamaran Kerja IT", StyleSectionTitle));
        sheetData.Append(titleRow);
        rowIndex += 2;

        var summaryHeader = new Row { RowIndex = rowIndex, Height = 24D, CustomHeight = true };
        summaryHeader.Append(CreateTextCell($"A{rowIndex}", "Metrik", StyleHeader));
        summaryHeader.Append(CreateTextCell($"B{rowIndex}", "Jumlah", StyleHeader));
        sheetData.Append(summaryHeader);
        rowIndex++;

        var total = applications.Count;
        var inProgress = applications.Count(item => item.Result == ApplicationResult.InProgress);
        var accepted = applications.Count(item => item.Result == ApplicationResult.Accepted);
        var rejected = applications.Count(item => item.Result == ApplicationResult.Rejected);

        (string Label, int Count)[] metrics =
        [
            ("Total Lamaran", total),
            ("In Progress", inProgress),
            ("Accepted", accepted),
            ("Rejected", rejected)
        ];

        for (var i = 0; i < metrics.Length; i++)
        {
            var isZebra = i % 2 == 1;
            var row = new Row { RowIndex = rowIndex, Height = 21D, CustomHeight = true };
            row.Append(CreateTextCell($"A{rowIndex}", metrics[i].Label, isZebra ? StyleZebra : StyleDefault));
            row.Append(CreateNumberCell($"B{rowIndex}", metrics[i].Count, isZebra ? StyleZebraCenter : StyleCenter));
            sheetData.Append(row);
            rowIndex++;
        }

        rowIndex++;
        var channelHeader = new Row { RowIndex = rowIndex, Height = 24D, CustomHeight = true };
        channelHeader.Append(CreateTextCell($"A{rowIndex}", "Channel Lamaran", StyleHeader));
        channelHeader.Append(CreateTextCell($"B{rowIndex}", "Total", StyleHeader));
        sheetData.Append(channelHeader);
        rowIndex++;

        var channels = applications
            .GroupBy(item => string.IsNullOrWhiteSpace(item.AppliedVia) ? "Lainnya" : item.AppliedVia.Trim())
            .Select(group => (Channel: group.Key, Count: group.Count()))
            .OrderByDescending(entry => entry.Count)
            .ThenBy(entry => entry.Channel, StringComparer.OrdinalIgnoreCase)
            .ToList();

        for (var i = 0; i < channels.Count; i++)
        {
            var isZebra = i % 2 == 1;
            var row = new Row { RowIndex = rowIndex, Height = 21D, CustomHeight = true };
            row.Append(CreateTextCell($"A{rowIndex}", channels[i].Channel, isZebra ? StyleZebra : StyleDefault));
            row.Append(CreateNumberCell($"B{rowIndex}", channels[i].Count, isZebra ? StyleZebraCenter : StyleCenter));
            sheetData.Append(row);
            rowIndex++;
        }

        worksheet.Append(sheetData);
        worksheetPart.Worksheet = worksheet;
        worksheetPart.Worksheet.Save();
    }

    private static string FormatDateTime(DateTimeOffset value)
    {
        var localOffset = TimeZoneInfo.Local.GetUtcOffset(value);
        return value.ToOffset(localOffset).ToString("dd MMM yyyy HH:mm", IndonesianCulture);
    }

    private static Column CreateColumn(uint index, double width) => new()
    {
        Min = index,
        Max = index,
        Width = width,
        CustomWidth = true
    };

    private static Cell CreateTextCell(string reference, string text, uint styleIndex) => new()
    {
        CellReference = reference,
        DataType = CellValues.String,
        StyleIndex = styleIndex,
        CellValue = new CellValue(text)
    };

    private static Cell CreateNumberCell(string reference, int value, uint styleIndex) => new()
    {
        CellReference = reference,
        DataType = CellValues.Number,
        StyleIndex = styleIndex,
        CellValue = new CellValue(value.ToString(CultureInfo.InvariantCulture))
    };

    private static string GetCellRef(int columnIndex, uint rowIndex)
    {
        var dividend = columnIndex;
        var columnName = string.Empty;
        while (dividend > 0)
        {
            var modulo = (dividend - 1) % 26;
            columnName = Convert.ToChar('A' + modulo) + columnName;
            dividend = (dividend - modulo) / 26;
        }
        return $"{columnName}{rowIndex}";
    }

    private static Stylesheet CreateStylesheet()
    {
        var fonts = new Fonts(
            new Font(new FontSize { Val = 10.5D }, new FontName { Val = "Calibri" }), // 0: default
            new Font(new Bold(), new Color { Rgb = "FFFFFFFF" }, new FontSize { Val = 10.5D }, new FontName { Val = "Calibri" }), // 1: header
            new Font(new Bold(), new Color { Rgb = "FF1D4ED8" }, new FontSize { Val = 10D }, new FontName { Val = "Calibri" }), // 2: InProgress
            new Font(new Bold(), new Color { Rgb = "FF15803D" }, new FontSize { Val = 10D }, new FontName { Val = "Calibri" }), // 3: Accepted
            new Font(new Bold(), new Color { Rgb = "FF9F1239" }, new FontSize { Val = 10D }, new FontName { Val = "Calibri" }), // 4: Rejected
            new Font(new Underline(), new Color { Rgb = "FF0F766E" }, new FontSize { Val = 10D }, new FontName { Val = "Calibri" }), // 5: Hyperlink
            new Font(new Bold(), new Color { Rgb = "FF17594A" }, new FontSize { Val = 13D }, new FontName { Val = "Calibri" }) // 6: Section title
        );

        var fills = new Fills(
            new Fill(new PatternFill { PatternType = PatternValues.None }), // 0: none
            new Fill(new PatternFill { PatternType = PatternValues.Gray125 }), // 1: gray125 (required by Excel)
            new Fill(new PatternFill(new ForegroundColor { Rgb = "FF17594A" }) { PatternType = PatternValues.Solid }), // 2: header green
            new Fill(new PatternFill(new ForegroundColor { Rgb = "FFF7FAF8" }) { PatternType = PatternValues.Solid }), // 3: zebra tint
            new Fill(new PatternFill(new ForegroundColor { Rgb = "FFEFF6FF" }) { PatternType = PatternValues.Solid }), // 4: InProgress fill
            new Fill(new PatternFill(new ForegroundColor { Rgb = "FFF0FDF4" }) { PatternType = PatternValues.Solid }), // 5: Accepted fill
            new Fill(new PatternFill(new ForegroundColor { Rgb = "FFFDF2F2" }) { PatternType = PatternValues.Solid }) // 6: Rejected fill
        );

        var borders = new Borders(
            new Border(), // 0: none
            new Border( // 1: thin grid border
                new LeftBorder(new Color { Rgb = "FFD9E2DC" }) { Style = BorderStyleValues.Thin },
                new RightBorder(new Color { Rgb = "FFD9E2DC" }) { Style = BorderStyleValues.Thin },
                new TopBorder(new Color { Rgb = "FFD9E2DC" }) { Style = BorderStyleValues.Thin },
                new BottomBorder(new Color { Rgb = "FFD9E2DC" }) { Style = BorderStyleValues.Thin })
        );

        var cellFormats = new CellFormats(
            // 0: StyleDefault
            new CellFormat(new Alignment { Vertical = VerticalAlignmentValues.Center, WrapText = true })
            { FontId = 0, FillId = 0, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 1: StyleHeader
            new CellFormat(new Alignment { Horizontal = HorizontalAlignmentValues.Center, Vertical = VerticalAlignmentValues.Center, WrapText = true })
            { FontId = 1, FillId = 2, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 2: StyleCenter
            new CellFormat(new Alignment { Horizontal = HorizontalAlignmentValues.Center, Vertical = VerticalAlignmentValues.Center, WrapText = true })
            { FontId = 0, FillId = 0, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 3: StyleZebra
            new CellFormat(new Alignment { Vertical = VerticalAlignmentValues.Center, WrapText = true })
            { FontId = 0, FillId = 3, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 4: StyleZebraCenter
            new CellFormat(new Alignment { Horizontal = HorizontalAlignmentValues.Center, Vertical = VerticalAlignmentValues.Center, WrapText = true })
            { FontId = 0, FillId = 3, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 5: StyleResultInProgress
            new CellFormat(new Alignment { Horizontal = HorizontalAlignmentValues.Center, Vertical = VerticalAlignmentValues.Center })
            { FontId = 2, FillId = 4, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 6: StyleResultAccepted
            new CellFormat(new Alignment { Horizontal = HorizontalAlignmentValues.Center, Vertical = VerticalAlignmentValues.Center })
            { FontId = 3, FillId = 5, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 7: StyleResultRejected
            new CellFormat(new Alignment { Horizontal = HorizontalAlignmentValues.Center, Vertical = VerticalAlignmentValues.Center })
            { FontId = 4, FillId = 6, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 8: StyleHyperlink
            new CellFormat(new Alignment { Vertical = VerticalAlignmentValues.Center, WrapText = true })
            { FontId = 5, FillId = 0, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 9: StyleZebraHyperlink
            new CellFormat(new Alignment { Vertical = VerticalAlignmentValues.Center, WrapText = true })
            { FontId = 5, FillId = 3, BorderId = 1, ApplyFont = true, ApplyFill = true, ApplyBorder = true, ApplyAlignment = true },
            // 10: StyleSectionTitle
            new CellFormat(new Alignment { Vertical = VerticalAlignmentValues.Center })
            { FontId = 6, FillId = 0, BorderId = 0, ApplyFont = true, ApplyAlignment = true }
        );

        return new Stylesheet(fonts, fills, borders, cellFormats);
    }
}

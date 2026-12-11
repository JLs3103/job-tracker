using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddResumeScans : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ResumeScans",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    TargetLabel = table.Column<string>(type: "TEXT", maxLength: 300, nullable: false),
                    FileName = table.Column<string>(type: "TEXT", maxLength: 260, nullable: false),
                    MatchScore = table.Column<int>(type: "INTEGER", nullable: false),
                    TotalSuggestions = table.Column<int>(type: "INTEGER", nullable: false),
                    ProviderUsed = table.Column<string>(type: "TEXT", maxLength: 40, nullable: false),
                    ReportJson = table.Column<string>(type: "TEXT", nullable: false),
                    ResumeText = table.Column<string>(type: "TEXT", nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ResumeScans", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ResumeScans_CreatedAt",
                table: "ResumeScans",
                column: "CreatedAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ResumeScans");
        }
    }
}

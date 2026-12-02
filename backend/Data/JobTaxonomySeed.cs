using backend.Models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public static class JobTaxonomySeed
{
    public static readonly string[] AllowedEducationLevels =
    [
        "SMA/SMK",
        "D3",
        "D4/S1",
        "S2"
    ];

    private static readonly (string Name, string Category, bool DefaultSelected, string[] Keywords)[] DefaultTargets =
    [
        (
            "Software & Web Development",
            "IT & Tech",
            true,
            [
                "software engineer", "software developer", "full stack", "fullstack",
                "front end", "frontend", "back end", "backend", "web developer",
                "web designer", "programmer", "computer programmer", "computer scientist",
                "application developer", "app developer", "sql developer",
                "react", "next.js", "vue", "angular", "typescript", "javascript",
                "node.js", "python", "django", "fastapi", "golang", "php", "laravel",
                "java", "spring boot", "c#", ".net", "asp.net", "rest api", "graphql"
            ]
        ),
        (
            "Mobile App Development",
            "IT & Tech",
            true,
            [
                "mobile developer", "mobile engineer", "android developer", "ios developer",
                "flutter", "react native", "kotlin", "swift", "dart"
            ]
        ),
        (
            "Cyber Security & InfoSec",
            "IT & Tech",
            true,
            [
                "cyber security", "cybersecurity", "security engineer", "security analyst",
                "information security", "information security analyst", "infosec",
                "soc analyst", "penetration tester", "pentester", "blue team", "red team",
                "ethical hacking", "owasp", "siem", "wazuh", "vulnerability"
            ]
        ),
        (
            "Data, BI & AI Engineering",
            "IT & Tech",
            true,
            [
                "data analyst", "data engineer", "data scientist", "business intelligence",
                "bi analyst", "machine learning", "ai engineer", "artificial intelligence engineer",
                "ml engineer", "database administrator", "dba", "sql", "postgresql", "mysql",
                "power bi", "tableau", "researcher", "research assistant", "biostatistician",
                "market researcher", "medical researcher"
            ]
        ),
        (
            "DevOps, Cloud & Infrastructure",
            "IT & Tech",
            true,
            [
                "devops", "devops engineer", "devsecops", "site reliability", "sre",
                "cloud engineer", "cloud architect", "platform engineer",
                "infrastructure engineer", "docker", "kubernetes",
                "aws", "azure", "gcp", "terraform", "ci/cd", "linux server"
            ]
        ),
        (
            "QA & Software Testing",
            "IT & Tech",
            true,
            [
                "qa engineer", "software tester", "automation tester", "manual tester",
                "quality assurance engineer", "software quality assurance",
                "selenium", "playwright", "cypress", "appium", "postman", "jmeter", "katalon"
            ]
        ),
        (
            "UI/UX & Product Design",
            "IT & Tech",
            true,
            [
                "ui/ux", "ui designer", "ux designer", "ux developer", "ux researcher",
                "product designer", "figma", "wireframe", "design system"
            ]
        ),
        (
            "IT Support, Network & SysAdmin",
            "IT & Tech",
            true,
            [
                "it support", "it professional", "it manager", "technical specialist",
                "helpdesk", "help desk", "help desk worker", "desktop support",
                "staff it", "admin it", "it technician", "it officer",
                "system administrator", "sysadmin", "network engineer", "network administrator",
                "mikrotik", "cisco", "active directory"
            ]
        ),
        (
            "Product & Project Management",
            "Business & Operations",
            false,
            [
                "product manager", "product owner", "project manager", "program manager",
                "program administrator", "it project manager", "scrum master",
                "business analyst", "management consultant", "team leader",
                "tech lead", "technical lead"
            ]
        ),
        (
            "Finance, Accounting & Tax",
            "Business & Operations",
            false,
            [
                "accounting", "akuntansi", "accountant", "accounting analyst", "accounting director",
                "auditing clerk", "bookkeeper", "accounts payable", "accounts receivable",
                "finance", "keuangan", "finance manager", "finance director", "financial analyst",
                "financial planner", "financial services representative", "budget analyst",
                "controller", "economist", "payroll manager", "payroll clerk",
                "credit authorizer", "credit counselor", "commercial loan officer", "bank teller",
                "benefits manager", "actuary", "tax", "pajak", "auditor", "internal audit",
                "brevet", "sap", "accurate"
            ]
        ),
        (
            "HR, People & General Affair",
            "Business & Operations",
            false,
            [
                "hrd", "human resources", "chief human resources officer", "chro",
                "chief people officer", "talent acquisition", "recruiter", "recruitment",
                "people operations", "hrga", "general affair", "industrial relation"
            ]
        ),
        (
            "Digital Marketing & Creative",
            "Marketing & Sales",
            false,
            [
                "digital marketing", "digital marketing manager", "marketing specialist",
                "marketing manager", "marketing director", "marketing coordinator",
                "marketing research analyst", "marketing communications manager",
                "marketing consultant", "ecommerce marketing specialist", "vp of marketing",
                "performance marketing", "brand manager", "brand strategist",
                "public relations", "media buyer", "media relations coordinator",
                "social media", "social media assistant", "social media specialist",
                "seo", "seo manager", "sem", "content creator", "content marketing manager",
                "copywriter", "graphic designer", "desain grafis", "video editor"
            ]
        ),
        (
            "Sales & Business Development",
            "Marketing & Sales",
            false,
            [
                "business development", "account executive", "account manager",
                "sales associate", "sales representative", "sales manager", "sales analyst",
                "sales engineer", "sales executive", "b2b sales", "b2b sales specialist",
                "area sales manager", "direct salesperson", "director of inside sales",
                "outside sales manager", "market development manager", "merchandising associate",
                "retail worker", "store manager", "real estate broker", "cashier", "partnership"
            ]
        ),
        (
            "Operations, Supply Chain & PPIC",
            "Business & Operations",
            false,
            [
                "operations manager", "operations assistant", "operations coordinator",
                "operations analyst", "operations director", "vp of operations",
                "operations professional", "continuous improvement lead",
                "continuous improvement consultant", "supply chain", "ppic",
                "procurement", "purchasing", "logistics", "logistik",
                "warehouse", "warehouse worker", "gudang", "inventory",
                "shipping and receiving", "shelf stocker", "export import"
            ]
        ),
        (
            "Administration & Back Office",
            "Business & Operations",
            false,
            [
                "administrasi", "administrative assistant", "administrative manager",
                "administrative specialist", "administrative analyst", "admin staff",
                "staff admin", "back office", "office manager", "office assistant",
                "office clerk", "file clerk", "receptionist", "branch manager",
                "business manager", "account collector", "executive assistant",
                "personal assistant", "document control", "data entry",
                "secretary", "sekretaris", "archivist", "library assistant", "librarian"
            ]
        ),
        (
            "Engineering & Manufacturing",
            "Engineering",
            false,
            [
                "engineer", "industrial engineer", "teknik industri", "mechanical engineer",
                "civil engineer", "electrical engineer", "chemical engineer", "chief engineer",
                "assistant engineer", "drafter", "engineering technician",
                "geological engineer", "biological engineer", "maintenance engineer",
                "mining engineer", "nuclear engineer", "petroleum engineer",
                "plant engineer", "production engineer", "quality engineer", "safety engineer",
                "quality control", "quality control coordinator", "qc inspector",
                "hse", "k3", "supervisor produksi", "manufacturing engineer",
                "manufacturing assembler", "machinery operator", "architect",
                "hvac technician", "mechanic"
            ]
        ),
        (
            "Management Trainee & Fresh Graduate",
            "Early Career",
            false,
            [
                "management trainee", "officer development program", "odp",
                "graduate development program", "fresh graduate program", "internship", "magang"
            ]
        ),
        (
            "Executive, C-Level & Leadership",
            "Leadership & Management",
            false,
            [
                "ceo", "chief executive officer", "coo", "chief operating officer",
                "cfo", "chief financial officer", "cio", "chief information officer",
                "cto", "chief technology officer", "cmo", "chief marketing officer",
                "cdo", "chief data officer", "cpo", "chief product officer",
                "cco", "chief customer officer", "director", "assistant manager",
                "executive", "supervisor", "superintendent", "coordinator",
                "administrator", "head", "overseer", "chief", "foreman",
                "principal", "president", "founder", "proprietor", "owner",
                "managing partner", "managing member", "entrepreneur"
            ]
        ),
        (
            "Customer Service & Call Center",
            "Customer Service",
            false,
            [
                "customer service", "customer support", "customer service manager",
                "technical support specialist", "account representative",
                "client service specialist", "customer care associate", "concierge",
                "virtual assistant", "call center representative", "telemarketer",
                "telephone operator", "phone survey conductor", "dispatcher",
                "customer support representative", "over the phone interpreter",
                "phone sales specialist", "mortgage loan processor"
            ]
        ),
        (
            "Writing, Media & Translation",
            "Marketing & Sales",
            false,
            [
                "journalist", "copy editor", "editor", "proofreader", "speechwriter",
                "communications director", "screenwriter", "technical writer",
                "columnist", "public relations specialist", "proposal writer",
                "content strategist", "grant writer", "video game writer",
                "translator", "film critic", "travel writer", "ghostwriter", "novelist"
            ]
        ),
        (
            "Design, Art & Audio-Visual",
            "Marketing & Sales",
            false,
            [
                "artist", "interior designer", "video or film producer", "playwright",
                "musician", "computer animator", "photographer", "camera operator",
                "sound engineer", "motion picture director", "actor",
                "music producer", "director of photography"
            ]
        ),
        (
            "Education & Teaching",
            "Education & Social",
            false,
            [
                "teacher", "mentor", "tutor", "online tutor", "teaching assistant",
                "substitute teacher", "preschool teacher", "test scorer",
                "online esl instructor", "professor", "assistant professor"
            ]
        ),
        (
            "Legal & Compliance",
            "Business & Operations",
            false,
            [
                "attorney", "paralegal", "legal", "lawyer", "compliance"
            ]
        ),
        (
            "Construction & Skilled Trades",
            "Trades & Field",
            false,
            [
                "construction worker", "taper", "plumber", "heavy equipment operator",
                "vehicle or equipment cleaner", "carpenter", "electrician",
                "painter", "welder", "welding", "handyman", "boilermaker",
                "crane operator", "building inspector", "pipefitter",
                "sheet metal worker", "iron worker", "mason", "roofer",
                "solar photovoltaic installer", "well driller", "locksmith",
                "landscaping worker", "landscaping assistant", "mover"
            ]
        ),
        (
            "Healthcare & Medical",
            "Healthcare & Science",
            false,
            [
                "nurse", "travel nurse", "nurse practitioner", "doctor", "caregiver",
                "cna", "nursing assistant", "physical therapist", "physical therapy assistant",
                "pharmacist", "pharmacy assistant", "medical administrator",
                "medical assistant", "medical laboratory tech", "massage therapy",
                "dental hygienist", "orderly", "personal trainer", "phlebotomist",
                "medical transcriptionist", "telework nurse", "reiki practitioner"
            ]
        ),
        (
            "Science & Laboratory",
            "Healthcare & Science",
            false,
            [
                "political scientist", "chemist", "conservation scientist",
                "sociologist", "biologist", "geologist", "physicist",
                "astronomer", "atmospheric scientist", "molecular scientist", "mathematician"
            ]
        ),
        (
            "Hospitality, Travel & Food Service",
            "Hospitality & Service",
            false,
            [
                "housekeeper", "flight attendant", "travel agent", "bellhop",
                "cruise director", "entertainment specialist", "hotel manager",
                "front desk associate", "front desk manager", "hotel receptionist",
                "event planner", "events manager", "meeting planner", "porter",
                "spa manager", "wedding coordinator", "cruise ship attendant",
                "casino host", "reservationist", "lodging manager", "valet",
                "waiter", "waitress", "server", "chef", "fast food worker",
                "barista", "line cook", "cafeteria worker", "restaurant manager",
                "wait staff manager", "bus person", "restaurant chain executive"
            ]
        ),
        (
            "Counseling, Fitness & Personal Care",
            "Services & Care",
            false,
            [
                "counselor", "mental health counselor", "addiction counselor",
                "school counselor", "speech pathologist", "guidance counselor",
                "social worker", "therapist", "life coach", "couples counselor",
                "beautician", "hair stylist", "nail technician", "cosmetologist",
                "salon manager", "makeup artist", "esthetician", "skin care specialist",
                "manicurist", "barber", "yoga instructor", "assistant golf professional",
                "funeral attendant"
            ]
        ),
        (
            "Driving, Logistics & Delivery",
            "Trades & Field",
            false,
            [
                "delivery driver", "school bus driver", "truck driver",
                "tow truck operator", "ups driver", "mail carrier",
                "recyclables collector", "courier", "bus driver", "cab driver",
                "parking attendant"
            ]
        ),
        (
            "Veterinary, Animal Care & Volunteer",
            "Other & Community",
            false,
            [
                "animal breeder", "veterinary assistant", "farm worker",
                "animal shelter worker", "dog walker", "pet sitter", "zoologist",
                "animal trainer", "dog trainer", "service dog trainer",
                "animal shelter manager", "animal control officer",
                "volunteer", "emergency relief worker", "caretaker", "house sitter",
                "security guard"
            ]
        )
    ];

    private static readonly (string Name, string[] Aliases)[] DefaultMajors =
    [
        ("Teknik Informatika", ["teknik informatika", "informatika", "informatics"]),
        ("Sistem Informasi", ["sistem informasi", "information systems"]),
        ("Ilmu Komputer", ["ilmu komputer", "computer science"]),
        ("Teknologi Informasi", ["teknologi informasi", "information technology"]),
        ("Rekayasa Perangkat Lunak", ["rekayasa perangkat lunak", "software engineering", "rpl"]),
        ("Teknik Komputer", ["teknik komputer", "computer engineering", "tkj"]),
        ("Keamanan Siber", ["keamanan siber", "cyber security", "cybersecurity"]),
        ("Data Science & Statistika", ["data science", "statistika", "statistics"]),
        ("Teknik Elektro", ["teknik elektro", "electrical engineering"]),
        ("Teknik Industri", ["teknik industri", "industrial engineering"]),
        ("Teknik Mesin", ["teknik mesin", "mechanical engineering"]),
        ("Matematika", ["matematika", "mathematics"]),
        ("Manajemen", ["manajemen", "management"]),
        ("Akuntansi", ["akuntansi", "accounting"]),
        ("Ekonomi & Bisnis", ["ekonomi", "ilmu ekonomi", "bisnis digital"]),
        ("Psikologi", ["psikologi", "psychology"]),
        ("Ilmu Komunikasi", ["ilmu komunikasi", "communication"]),
        ("Desain Komunikasi Visual (DKV)", ["desain komunikasi visual", "dkv", "graphic design"]),
        ("Hukum", ["hukum", "ilmu hukum", "law"]),
        ("Semua Jurusan", ["semua jurusan", "all majors", "segala jurusan"])
    ];

    public static async Task EnsureSeededAsync(
        AppDbContext dbContext,
        CancellationToken cancellationToken = default)
    {
        var existingTargets = await dbContext.JobTargetPresets
            .ToDictionaryAsync(item => item.Name, StringComparer.OrdinalIgnoreCase, cancellationToken);

        foreach (var (name, category, defaultSelected, keywords) in DefaultTargets)
        {
            var dedupedKeywords = keywords
                .Where(k => !string.IsNullOrWhiteSpace(k))
                .Select(k => k.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToArray();

            if (!existingTargets.TryGetValue(name, out var existing))
            {
                dbContext.JobTargetPresets.Add(new JobTargetPreset
                {
                    Name = name,
                    Category = category,
                    Keywords = dedupedKeywords,
                    IsSelected = defaultSelected,
                    IsCustom = false
                });
            }
            else if (!existing.IsCustom)
            {
                var merged = existing.Keywords
                    .Concat(dedupedKeywords)
                    .Where(k => !string.IsNullOrWhiteSpace(k))
                    .Select(k => k.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToArray();

                if (!merged.SequenceEqual(existing.Keywords, StringComparer.OrdinalIgnoreCase))
                {
                    existing.Keywords = merged;
                }
            }
        }

        var existingMajors = await dbContext.JobMajorPresets
            .Select(item => item.Name)
            .ToListAsync(cancellationToken);
        var existingMajorSet = new HashSet<string>(existingMajors, StringComparer.OrdinalIgnoreCase);

        foreach (var (name, aliases) in DefaultMajors)
        {
            if (!existingMajorSet.Contains(name))
            {
                dbContext.JobMajorPresets.Add(new JobMajorPreset
                {
                    Name = name,
                    Aliases = aliases,
                    IsSelected = false,
                    IsCustom = false
                });
            }
        }

        var prefExists = await dbContext.JobSearchPreferences
            .AnyAsync(item => item.Id == JobSearchPreference.SingletonId, cancellationToken);
        if (!prefExists)
        {
            dbContext.JobSearchPreferences.Add(new JobSearchPreference
            {
                Id = JobSearchPreference.SingletonId,
                EducationLevels = []
            });
        }

        await dbContext.SaveChangesAsync(cancellationToken);
    }
}

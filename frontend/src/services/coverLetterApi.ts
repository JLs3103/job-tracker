import type {
  ExportCoverLetterRequest,
  GenerateCoverLetterRequest,
  GenerateCoverLetterResponse,
  SaveCoverLetterResponse,
} from '../types/coverLetter'
import { isMockApi } from './jobApi'

const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? 'http://localhost:5227' : '')

async function readErrorMessage(response: Response): Promise<string> {
  const body = await response.text()
  let detail = body || response.statusText
  if (body && response.headers.get('content-type')?.includes('json')) {
    const problem = JSON.parse(body) as { detail?: unknown; title?: unknown }
    if (typeof problem.detail === 'string') detail = problem.detail
    else if (typeof problem.title === 'string') detail = problem.title
  }
  return `Backend error (${response.status}): ${detail}`
}

export async function generateCoverLetter(
  request: GenerateCoverLetterRequest,
): Promise<GenerateCoverLetterResponse> {
  if (isMockApi) {
    return {
      companyName: request.companyName,
      jobTitle: request.jobTitle,
      location: request.location ?? null,
      language: request.language === 'Indonesian' ? 'Indonesian' : 'English',
      providerUsed: 'Demo',
      headerLines: [
        'Joan Putra Feodora Lase',
        'Bekasi Regency, West Java, Indonesia - 17330',
        '082298039316 | joanlase10@gmail.com | https://www.linkedin.com/in/joan-putra-feodora-lase-64abb428a/ | https://github.com/JLs3103',
      ],
      salutation: 'Dear Hiring Manager,',
      paragraphs: [
        `I am writing to express my interest in the ${request.jobTitle} position at ${request.companyName}.`,
        'During my internship at PT Astra Honda Motor (AHM), I modernized legacy systems into responsive full-stack web applications.',
        'I leverage AI-augmented workflows to accelerate unit testing, debugging, and clean feature delivery.',
        'You can explore my portfolio at https://joanlase.vercel.app/ and GitHub at https://github.com/JLs3103.',
      ],
      closing: 'Sincerely,',
      shortIntroMessage: `Dear Hiring Team at ${request.companyName},\n\nPlease find attached my CV and Cover Letter for the ${request.jobTitle} position.`,
      expectedSalary: 'Rp 8.000.000',
      expectedSalaryRange: 'Rp 8.000.000 – Rp 9.000.000',
      salaryJustification:
        'Sesuai dengan standar lulusan baru S1 Informatika dengan pengalaman magang industri dan proyek arsitektur sistem.',
    }
  }

  const formData = new FormData()
  formData.append('companyName', request.companyName)
  formData.append('jobTitle', request.jobTitle)
  if (request.location) {
    formData.append('location', request.location)
  }
  formData.append('language', request.language)
  if (request.tone) {
    formData.append('tone', request.tone)
  }
  if (request.length) {
    formData.append('length', request.length)
  }
  if (request.jobDescription) {
    formData.append('jobDescription', request.jobDescription)
  }
  for (const image of request.images ?? []) {
    formData.append('images', image)
  }

  const response = await fetch(`${apiBaseUrl}/api/cover-letter/generate`, {
    method: 'POST',
    body: formData,
  })
  if (!response.ok) {
    throw new Error(await readErrorMessage(response))
  }
  return (await response.json()) as GenerateCoverLetterResponse
}

export async function exportCoverLetterFile(
  request: ExportCoverLetterRequest,
): Promise<void> {
  if (isMockApi) {
    throw new Error('Ekspor Word/PDF membutuhkan backend aktif.')
  }

  const response = await fetch(`${apiBaseUrl}/api/cover-letter/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (!response.ok) {
    throw new Error(await readErrorMessage(response))
  }

  const blob = await response.blob()
  const disposition = response.headers.get('content-disposition') ?? ''
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i)
  const fileName = match?.[1]
    ? decodeURIComponent(match[1])
    : `Cover Letter_Joan Putra Feodora Lase_${request.companyName}_${request.jobTitle}.${request.format}`

  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(objectUrl)
}

export async function saveCoverLetterToFolder(
  request: ExportCoverLetterRequest,
): Promise<SaveCoverLetterResponse> {
  if (isMockApi) {
    throw new Error('Simpan otomatis ke folder membutuhkan backend aktif.')
  }

  const response = await fetch(`${apiBaseUrl}/api/cover-letter/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (!response.ok) {
    throw new Error(await readErrorMessage(response))
  }
  return (await response.json()) as SaveCoverLetterResponse
}

export async function openCoverLetterFolder(folderPath: string): Promise<void> {
  if (isMockApi) return

  const response = await fetch(`${apiBaseUrl}/api/cover-letter/open-folder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderPath }),
  })
  if (!response.ok) {
    throw new Error(await readErrorMessage(response))
  }
}

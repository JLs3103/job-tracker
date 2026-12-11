import type {
  ResumeScanResponse,
  ResumeScanSummary,
  ScanResumeRequest,
} from '../types/resumeChecker'
import { isMockApi } from './jobApi'

const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? 'http://localhost:5227' : '')

async function readResumeCheckerResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.text()
    let detail = body || response.statusText
    if (body && response.headers.get('content-type')?.includes('json')) {
      const problem = JSON.parse(body) as { detail?: unknown; title?: unknown }
      if (typeof problem.detail === 'string') detail = problem.detail
      else if (typeof problem.title === 'string') detail = problem.title
    }
    throw new Error(detail)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export async function scanResume(
  request: ScanResumeRequest,
): Promise<ResumeScanResponse> {
  if (isMockApi) {
    return {
      id: Date.now(),
      targetLabel: request.targetLabel || 'Demo Position',
      fileName: request.cvFile?.name ?? 'resume.pdf',
      providerUsed: 'Mock',
      createdAt: new Date().toISOString(),
      report: {
        matchScore: 84,
        totalSuggestions: 3,
        overviewSummary:
          'Mode demo aktif. Profil Anda selaras dengan kebutuhan utama posisi ini, dengan beberapa peluang penambahan metrik dampak.',
        highlights: ['Pengalaman web full-stack relevan', 'Pendidikan linear'],
        improvements: ['Tambahkan metrik dampak terukur pada bullet experience'],
        contentScore: { score: 80, suggestionCount: 1 },
        skillsScore: { score: 82, suggestionCount: 1 },
        formatScore: { score: 86, suggestionCount: 1 },
        sectionsScore: { score: 100, suggestionCount: 0 },
        styleScore: { score: 95, suggestionCount: 0 },
        measurableResultSuggestions: [
          'Built responsive web application using React and .NET.',
        ],
        spellingGrammarPass: true,
        spellingGrammarNote: 'Your resume is free of spelling and grammar errors.',
        hardSkills: [
          { skill: 'React & TypeScript', required: true, jobCount: 2, resumeCount: 3 },
          { skill: 'Docker', required: true, jobCount: 1, resumeCount: 0 },
        ],
        softSkills: [
          { skill: 'Problem Solving', required: true, jobCount: 1, resumeCount: 2 },
        ],
        dateChecks: [
          {
            section: 'Work Experience',
            reverseChronological: true,
            includesMonthYear: true,
            avoidsExactDay: true,
            atsFormat: true,
          },
        ],
        resumeLengthPass: true,
        resumeLengthNote: 'Your resume fits concisely on 1 page.',
        bulletPointSuggestions: [],
        sectionChecks: [
          { name: 'Name', preview: 'Demo Candidate', present: true },
          { name: 'Summary', preview: 'Full Stack Developer', present: true },
        ],
        voicePass: true,
        voiceNote: 'Your resume matches the ideal tone for this job.',
        toneTags: ['#Professional', '#Agile'],
        buzzwordsPass: true,
        buzzwordsNote: 'Your resume is free from generic buzzwords and cliches.',
      },
    }
  }

  const formData = new FormData()
  if (request.cvFile) {
    formData.append('cvFile', request.cvFile)
  }
  if (request.resumeText?.trim()) {
    formData.append('resumeText', request.resumeText.trim())
  }
  if (request.jobPostingId !== undefined) {
    formData.append('jobPostingId', String(request.jobPostingId))
  }
  if (request.jobApplicationId !== undefined) {
    formData.append('jobApplicationId', String(request.jobApplicationId))
  }
  if (request.onGoingJobId !== undefined) {
    formData.append('onGoingJobId', String(request.onGoingJobId))
  }
  if (request.customJobDescription?.trim()) {
    formData.append('customJobDescription', request.customJobDescription.trim())
  }
  if (request.targetLabel?.trim()) {
    formData.append('targetLabel', request.targetLabel.trim())
  }
  if (request.language) {
    formData.append('language', request.language)
  }
  for (const file of request.images ?? []) {
    formData.append('images', file)
  }

  const response = await fetch(`${apiBaseUrl}/api/resume-checker/scan`, {
    method: 'POST',
    body: formData,
  })
  return readResumeCheckerResponse<ResumeScanResponse>(response)
}

export async function getResumeScanHistory(): Promise<ResumeScanSummary[]> {
  if (isMockApi) return []

  const response = await fetch(`${apiBaseUrl}/api/resume-checker/history`)
  return readResumeCheckerResponse<ResumeScanSummary[]>(response)
}

export async function getResumeScanById(
  id: number,
): Promise<ResumeScanResponse> {
  const response = await fetch(`${apiBaseUrl}/api/resume-checker/history/${id}`)
  return readResumeCheckerResponse<ResumeScanResponse>(response)
}

export async function deleteResumeScan(id: number): Promise<void> {
  if (isMockApi) return

  const response = await fetch(
    `${apiBaseUrl}/api/resume-checker/history/${id}`,
    { method: 'DELETE' },
  )
  await readResumeCheckerResponse<void>(response)
}

export async function updateResumeScanText(
  id: number,
  resumeText: string,
): Promise<ResumeScanResponse> {
  const response = await fetch(
    `${apiBaseUrl}/api/resume-checker/history/${id}/resume`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resumeText }),
    },
  )
  return readResumeCheckerResponse<ResumeScanResponse>(response)
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export async function downloadResumeDocx(
  resumeText: string,
  fileNamePrefix?: string,
): Promise<void> {
  const response = await fetch(
    `${apiBaseUrl}/api/resume-checker/export/docx`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resumeText, fileNamePrefix }),
    },
  )
  if (!response.ok) {
    throw new Error(`Gagal mengunduh Word (${response.status}).`)
  }
  const blob = await response.blob()
  triggerDownload(blob, `${fileNamePrefix || 'Resume-Updated'}.docx`)
}

export async function downloadResumePdf(
  resumeText: string,
  fileNamePrefix?: string,
): Promise<void> {
  const response = await fetch(`${apiBaseUrl}/api/resume-checker/export/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resumeText, fileNamePrefix }),
  })
  if (!response.ok) {
    throw new Error(`Gagal mengunduh PDF (${response.status}).`)
  }
  const blob = await response.blob()
  triggerDownload(blob, `${fileNamePrefix || 'Resume-Updated'}.pdf`)
}

import type {
  ApplicationResult,
  CareerBackupPayload,
  CareerRestoreMode,
  CareerRestoreResponse,
  CareerSite,
  CreateCareerSiteRequest,
  CreateJobApplicationRequest,
  CreateOnGoingJobRequest,
  JobApplication,
  OnGoingJob,
  UpdateCareerSiteRequest,
  UpdateJobApplicationRequest,
} from '../types/career'
import { isMockApi } from './jobApi'

const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? 'http://localhost:5227' : '')

const mockApplications: JobApplication[] = []
const mockOnGoing: OnGoingJob[] = []
const mockSites: CareerSite[] = []

async function readCareerResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.text()
    let detail = body || response.statusText
    if (body && response.headers.get('content-type')?.includes('json')) {
      const problem = JSON.parse(body) as { detail?: unknown; title?: unknown }
      if (typeof problem.detail === 'string') detail = problem.detail
      else if (typeof problem.title === 'string') detail = problem.title
    }
    throw new Error(`Backend error (${response.status}): ${detail}`)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export async function getApplications(filters?: {
  result?: ApplicationResult | 'ALL'
  search?: string
}): Promise<JobApplication[]> {
  if (isMockApi) return [...mockApplications]

  const params = new URLSearchParams()
  if (filters?.result && filters.result !== 'ALL') {
    params.set('result', filters.result)
  }
  if (filters?.search?.trim()) {
    params.set('search', filters.search.trim())
  }

  const query = params.toString()
  const response = await fetch(
    `${apiBaseUrl}/api/career/applications${query ? `?${query}` : ''}`,
  )
  return readCareerResponse<JobApplication[]>(response)
}

export async function createApplication(
  request: CreateJobApplicationRequest,
): Promise<JobApplication> {
  if (isMockApi) {
    const now = new Date().toISOString()
    const appliedDate = request.appliedDate ?? now
    const status = request.status ?? 'Applied'
    const result = request.result ?? 'InProgress'
    const item: JobApplication = {
      id: Date.now(),
      company: request.company,
      jobTitle: request.jobTitle,
      appliedVia: request.appliedVia,
      appliedLink: request.appliedLink ?? null,
      appliedDate,
      lastUpdated: request.lastUpdated ?? appliedDate,
      status,
      result,
      sourceJobPostingId: null,
      history: [
        {
          id: Date.now() + 1,
          jobApplicationId: Date.now(),
          eventType: 'Created',
          status,
          result,
          note: 'Lamaran dicatat',
          occurredAt: appliedDate,
        },
      ],
    }
    mockApplications.unshift(item)
    return item
  }

  const response = await fetch(`${apiBaseUrl}/api/career/applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readCareerResponse<JobApplication>(response)
}

export async function updateApplication(
  id: number,
  request: UpdateJobApplicationRequest,
): Promise<JobApplication> {
  if (isMockApi) {
    const index = mockApplications.findIndex((item) => item.id === id)
    if (index === -1) throw new Error('Lamaran tidak ditemukan.')
    const updated: JobApplication = {
      ...mockApplications[index],
      ...request,
      lastUpdated: request.lastUpdated ?? new Date().toISOString(),
    }
    mockApplications[index] = updated
    return updated
  }

  const response = await fetch(`${apiBaseUrl}/api/career/applications/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readCareerResponse<JobApplication>(response)
}

export async function recordApplicationFollowUp(
  id: number,
  note?: string,
): Promise<JobApplication> {
  if (isMockApi) {
    const index = mockApplications.findIndex((item) => item.id === id)
    if (index === -1) throw new Error('Lamaran tidak ditemukan.')
    const now = new Date().toISOString()
    const existing = mockApplications[index]
    const updated: JobApplication = {
      ...existing,
      lastUpdated: now,
      history: [
        {
          id: Date.now(),
          jobApplicationId: existing.id,
          eventType: 'FollowUp',
          status: existing.status,
          result: existing.result,
          note: note?.trim() || 'Follow-up dikirim',
          occurredAt: now,
        },
        ...(existing.history ?? []),
      ],
    }
    mockApplications[index] = updated
    return updated
  }

  const response = await fetch(
    `${apiBaseUrl}/api/career/applications/${id}/follow-up`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: note?.trim() || null }),
    },
  )
  return readCareerResponse<JobApplication>(response)
}

export async function deleteApplication(id: number): Promise<void> {
  if (isMockApi) {
    const index = mockApplications.findIndex((item) => item.id === id)
    if (index !== -1) mockApplications.splice(index, 1)
    return
  }

  const response = await fetch(`${apiBaseUrl}/api/career/applications/${id}`, {
    method: 'DELETE',
  })
  await readCareerResponse<void>(response)
}

export async function getOnGoingJobs(search?: string): Promise<OnGoingJob[]> {
  if (isMockApi) return [...mockOnGoing]

  const params = new URLSearchParams()
  if (search?.trim()) params.set('search', search.trim())
  const query = params.toString()
  const response = await fetch(
    `${apiBaseUrl}/api/career/ongoing${query ? `?${query}` : ''}`,
  )
  return readCareerResponse<OnGoingJob[]>(response)
}

export async function createOnGoingJob(
  request: CreateOnGoingJobRequest,
): Promise<OnGoingJob> {
  if (isMockApi) {
    const item: OnGoingJob = {
      id: Date.now(),
      company: request.company,
      jobTitle: request.jobTitle,
      link: request.link,
      notes: request.notes ?? null,
      createdAt: new Date().toISOString(),
    }
    mockOnGoing.unshift(item)
    return item
  }

  const response = await fetch(`${apiBaseUrl}/api/career/ongoing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readCareerResponse<OnGoingJob>(response)
}

export async function moveOnGoingToApplied(
  id: number,
  appliedVia?: string,
): Promise<JobApplication> {
  if (isMockApi) {
    const index = mockOnGoing.findIndex((item) => item.id === id)
    if (index === -1) throw new Error('Item On Going tidak ditemukan.')
    const [removed] = mockOnGoing.splice(index, 1)
    return createApplication({
      company: removed.company,
      jobTitle: removed.jobTitle,
      appliedVia: appliedVia ?? removed.notes ?? 'Career Site',
      appliedLink: removed.link,
    })
  }

  const response = await fetch(`${apiBaseUrl}/api/career/ongoing/${id}/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appliedVia: appliedVia ?? null }),
  })
  return readCareerResponse<JobApplication>(response)
}

export async function deleteOnGoingJob(id: number): Promise<void> {
  if (isMockApi) {
    const index = mockOnGoing.findIndex((item) => item.id === id)
    if (index !== -1) mockOnGoing.splice(index, 1)
    return
  }

  const response = await fetch(`${apiBaseUrl}/api/career/ongoing/${id}`, {
    method: 'DELETE',
  })
  await readCareerResponse<void>(response)
}

export async function getCareerSites(): Promise<CareerSite[]> {
  if (isMockApi) return [...mockSites]

  const response = await fetch(`${apiBaseUrl}/api/career/sites`)
  return readCareerResponse<CareerSite[]>(response)
}

export async function createCareerSite(
  request: CreateCareerSiteRequest,
): Promise<CareerSite> {
  if (isMockApi) {
    const item: CareerSite = {
      id: Date.now(),
      name: request.name,
      url: request.url,
      lastJobUpdated: request.lastJobUpdated ?? null,
      lastCheckedAt: request.lastJobUpdated ? new Date().toISOString() : null,
    }
    mockSites.push(item)
    return item
  }

  const response = await fetch(`${apiBaseUrl}/api/career/sites`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readCareerResponse<CareerSite>(response)
}

export async function updateCareerSite(
  id: number,
  request: UpdateCareerSiteRequest,
): Promise<CareerSite> {
  if (isMockApi) {
    const index = mockSites.findIndex((item) => item.id === id)
    if (index === -1) throw new Error('Career site tidak ditemukan.')
    const updated: CareerSite = {
      ...mockSites[index],
      ...request,
      lastCheckedAt: new Date().toISOString(),
    }
    mockSites[index] = updated
    return updated
  }

  const response = await fetch(`${apiBaseUrl}/api/career/sites/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readCareerResponse<CareerSite>(response)
}

export async function deleteCareerSite(id: number): Promise<void> {
  if (isMockApi) {
    const index = mockSites.findIndex((item) => item.id === id)
    if (index !== -1) mockSites.splice(index, 1)
    return
  }

  const response = await fetch(`${apiBaseUrl}/api/career/sites/${id}`, {
    method: 'DELETE',
  })
  await readCareerResponse<void>(response)
}

export async function reorderCareerSites(
  orderedIds: number[],
): Promise<CareerSite[]> {
  if (isMockApi) {
    const orderMap = new Map(orderedIds.map((id, index) => [id, index]))
    mockSites.sort(
      (a, b) => (orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    )
    return [...mockSites]
  }

  const response = await fetch(`${apiBaseUrl}/api/career/sites/reorder`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderedIds }),
  })
  return readCareerResponse<CareerSite[]>(response)
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export async function exportCareerBackup(): Promise<CareerBackupPayload> {
  let payload: CareerBackupPayload
  if (isMockApi) {
    payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: null,
      applications: [...mockApplications],
      onGoingJobs: [...mockOnGoing],
      careerSites: [...mockSites],
    }
  } else {
    const response = await fetch(`${apiBaseUrl}/api/career/backup`)
    payload = await readCareerResponse<CareerBackupPayload>(response)
  }

  const dateSlug = new Date().toISOString().slice(0, 10)
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  triggerFileDownload(blob, `kerja-it-backup-${dateSlug}.json`)
  return payload
}

export async function restoreCareerBackup(
  backup: CareerBackupPayload,
  mode: CareerRestoreMode,
): Promise<CareerRestoreResponse> {
  if (isMockApi) {
    if (mode === 'Replace') {
      mockApplications.splice(0, mockApplications.length, ...(backup.applications ?? []))
      mockOnGoing.splice(0, mockOnGoing.length, ...(backup.onGoingJobs ?? []))
      mockSites.splice(0, mockSites.length, ...(backup.careerSites ?? []))
    } else {
      mockApplications.push(...(backup.applications ?? []))
      mockOnGoing.push(...(backup.onGoingJobs ?? []))
      mockSites.push(...(backup.careerSites ?? []))
    }
    return {
      applicationsRestored: backup.applications?.length ?? 0,
      onGoingRestored: backup.onGoingJobs?.length ?? 0,
      careerSitesRestored: backup.careerSites?.length ?? 0,
      profileRestored: backup.profile !== null,
    }
  }

  const response = await fetch(`${apiBaseUrl}/api/career/backup/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, backup }),
  })
  return readCareerResponse<CareerRestoreResponse>(response)
}

export async function downloadApplicationsCsv(): Promise<void> {
  const dateSlug = new Date().toISOString().slice(0, 10)
  if (isMockApi) {
    const header =
      'ID,Company,JobTitle,AppliedVia,AppliedLink,AppliedDate,LastUpdated,Status,Result\n'
    const rows = mockApplications
      .map((item) =>
        [
          item.id,
          item.company,
          item.jobTitle,
          item.appliedVia,
          item.appliedLink ?? '',
          item.appliedDate,
          item.lastUpdated,
          item.status,
          item.result,
        ]
          .map((value) => `"${String(value).replaceAll('"', '""')}"`)
          .join(','),
      )
      .join('\n')
    const blob = new Blob([`\uFEFF${header}${rows}`], {
      type: 'text/csv;charset=utf-8',
    })
    triggerFileDownload(blob, `kerja-it-lamaran-${dateSlug}.csv`)
    return
  }

  const response = await fetch(
    `${apiBaseUrl}/api/career/export/applications.csv`,
  )
  if (!response.ok) {
    const body = await response.text()
    throw new Error(body || `Gagal mengunduh CSV (${response.status}).`)
  }
  const blob = await response.blob()
  triggerFileDownload(blob, `kerja-it-lamaran-${dateSlug}.csv`)
}

export async function downloadApplicationsXlsx(): Promise<void> {
  if (isMockApi) {
    await downloadApplicationsCsv()
    return
  }

  const dateSlug = new Date().toISOString().slice(0, 10)
  const response = await fetch(
    `${apiBaseUrl}/api/career/export/applications.xlsx`,
  )
  if (!response.ok) {
    const body = await response.text()
    throw new Error(body || `Gagal mengunduh Excel (${response.status}).`)
  }
  const blob = await response.blob()
  triggerFileDownload(blob, `kerja-it-lamaran-${dateSlug}.xlsx`)
}

import type {
  CreateCustomMajorRequest,
  CreateCustomTargetRequest,
  JobTargetPreferences,
  UpdateJobTargetSelectionRequest,
} from '../types/targets'
import { isMockApi } from './jobApi'

const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? 'http://localhost:5227' : '')

const mockPreferences: JobTargetPreferences = {
  targets: [
    {
      id: 1,
      name: 'Software & Web Development',
      category: 'IT & Tech',
      keywords: ['software engineer', 'full stack', 'frontend', 'backend', 'react', '.net'],
      isSelected: true,
      isCustom: false,
    },
    {
      id: 2,
      name: 'Cyber Security & InfoSec',
      category: 'IT & Tech',
      keywords: ['cyber security', 'soc analyst', 'pentester', 'owasp'],
      isSelected: true,
      isCustom: false,
    },
  ],
  majors: [
    {
      id: 1,
      name: 'Teknik Informatika',
      aliases: ['teknik informatika', 'informatika'],
      isSelected: false,
      isCustom: false,
    },
    {
      id: 2,
      name: 'Sistem Informasi',
      aliases: ['sistem informasi', 'information systems'],
      isSelected: false,
      isCustom: false,
    },
  ],
  educationLevels: [],
}

async function readTargetResponse<T>(response: Response): Promise<T> {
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

  return (await response.json()) as T
}

export async function getJobTargetPreferences(): Promise<JobTargetPreferences> {
  if (isMockApi) return structuredClone(mockPreferences)

  const response = await fetch(`${apiBaseUrl}/api/targets`)
  return readTargetResponse<JobTargetPreferences>(response)
}

export async function updateJobTargetSelection(
  request: UpdateJobTargetSelectionRequest,
): Promise<JobTargetPreferences> {
  if (isMockApi) {
    const targetIds = new Set(request.selectedTargetIds)
    const majorIds = new Set(request.selectedMajorIds)
    mockPreferences.targets.forEach((t) => {
      t.isSelected = targetIds.has(t.id)
    })
    mockPreferences.majors.forEach((m) => {
      m.isSelected = majorIds.has(m.id)
    })
    mockPreferences.educationLevels = [...request.educationLevels]
    return structuredClone(mockPreferences)
  }

  const response = await fetch(`${apiBaseUrl}/api/targets/selection`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readTargetResponse<JobTargetPreferences>(response)
}

export async function createCustomTarget(
  request: CreateCustomTargetRequest,
): Promise<JobTargetPreferences> {
  if (isMockApi) {
    mockPreferences.targets.push({
      id: Date.now(),
      name: request.name,
      category: request.category || 'Custom',
      keywords: request.keywords,
      isSelected: request.selectImmediately ?? true,
      isCustom: true,
    })
    return structuredClone(mockPreferences)
  }

  const response = await fetch(`${apiBaseUrl}/api/targets/custom`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readTargetResponse<JobTargetPreferences>(response)
}

export async function deleteCustomTarget(
  id: number,
): Promise<JobTargetPreferences> {
  if (isMockApi) {
    mockPreferences.targets = mockPreferences.targets.filter((t) => t.id !== id)
    return structuredClone(mockPreferences)
  }

  const response = await fetch(`${apiBaseUrl}/api/targets/custom/${id}`, {
    method: 'DELETE',
  })
  return readTargetResponse<JobTargetPreferences>(response)
}

export async function createCustomMajor(
  request: CreateCustomMajorRequest,
): Promise<JobTargetPreferences> {
  if (isMockApi) {
    mockPreferences.majors.push({
      id: Date.now(),
      name: request.name,
      aliases: request.aliases ?? [request.name.toLowerCase()],
      isSelected: request.selectImmediately ?? true,
      isCustom: true,
    })
    return structuredClone(mockPreferences)
  }

  const response = await fetch(`${apiBaseUrl}/api/targets/majors/custom`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readTargetResponse<JobTargetPreferences>(response)
}

export async function deleteCustomMajor(
  id: number,
): Promise<JobTargetPreferences> {
  if (isMockApi) {
    mockPreferences.majors = mockPreferences.majors.filter((m) => m.id !== id)
    return structuredClone(mockPreferences)
  }

  const response = await fetch(`${apiBaseUrl}/api/targets/majors/custom/${id}`, {
    method: 'DELETE',
  })
  return readTargetResponse<JobTargetPreferences>(response)
}

import type {
  AiProviderStatus,
  AssistantContextOption,
  CareerChatRequest,
  CareerChatResponse,
  InterviewPrepRequest,
  InterviewPrepResponse,
} from '../types/assistant'
import { isMockApi } from './jobApi'

const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? 'http://localhost:5227' : '')

async function readAssistantResponse<T>(response: Response): Promise<T> {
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

export async function getAiStatus(): Promise<AiProviderStatus> {
  if (isMockApi) {
    return {
      geminiConfigured: false,
      geminiModel: 'gemini-2.5-flash',
      ollamaReachable: false,
      ollamaModel: 'qwen3.5:9b',
      activeMode: 'Mode Demo',
    }
  }

  const response = await fetch(`${apiBaseUrl}/api/assistant/status`)
  return readAssistantResponse<AiProviderStatus>(response)
}

export async function getAssistantContexts(): Promise<AssistantContextOption[]> {
  if (isMockApi) return []

  const response = await fetch(`${apiBaseUrl}/api/assistant/contexts`)
  return readAssistantResponse<AssistantContextOption[]>(response)
}

export async function sendCareerChat(
  request: CareerChatRequest,
): Promise<CareerChatResponse> {
  if (isMockApi) {
    return {
      reply:
        'Mode demo aktif. Sambungkan backend agar AI Assistant dapat membaca profil dan data tracker Anda.',
      providerUsed: 'Mock',
      contextLabel: null,
    }
  }

  const response = await fetch(`${apiBaseUrl}/api/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readAssistantResponse<CareerChatResponse>(response)
}

export async function generateInterviewPrep(
  request: InterviewPrepRequest,
): Promise<InterviewPrepResponse> {
  if (isMockApi) {
    return {
      fitScore: 78,
      fitSummary:
        'Mode demo aktif. Profil Anda cukup relevan dengan posisi yang dipilih.',
      strengths: [
        'Pengalaman pengembangan full-stack web sesuai kebutuhan posisi.',
      ],
      gaps: ['Siapkan contoh metrik dampak proyek yang pernah dikerjakan.'],
      questions: [
        {
          category: 'HR',
          question:
            'Ceritakan pengalaman proyek teknis paling menantang yang pernah Anda kerjakan.',
          focusTip: 'Gunakan metode STAR (Situation, Task, Action, Result).',
          sampleOutline:
            'Jelaskan konteks proyek, peran Anda, solusi teknis yang diambil, dan hasil akhirnya.',
        },
      ],
      providerUsed: 'Mock',
      contextLabel: 'Demo',
    }
  }

  const formData = new FormData()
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
  if (request.language) {
    formData.append('language', request.language)
  }
  for (const file of request.images ?? []) {
    formData.append('images', file)
  }

  const response = await fetch(`${apiBaseUrl}/api/assistant/interview-prep`, {
    method: 'POST',
    body: formData,
  })
  return readAssistantResponse<InterviewPrepResponse>(response)
}

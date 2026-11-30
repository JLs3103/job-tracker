import type {
  AssistantContextOption,
  CareerChatRequest,
  CareerChatResponse,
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

import type {
  NotificationActionResponse,
  TelegramNotificationSettings,
  UpdateTelegramNotificationSettingsRequest,
} from '../types/notification'
import { isMockApi } from './jobApi'

const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? 'http://localhost:5227' : '')

async function readNotificationResponse<T>(response: Response): Promise<T> {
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

  return (await response.json()) as T
}

export async function getTelegramSettings(): Promise<TelegramNotificationSettings> {
  if (isMockApi) {
    return {
      autoRefreshEnabled: false,
      intervalMinutes: 120,
      telegramEnabled: false,
      hasBotToken: false,
      maskedBotToken: null,
      telegramChatId: null,
      minMatchScore: 0,
      lastAutoRefreshAt: null,
      lastStatusMessage: null,
    }
  }

  const response = await fetch(`${apiBaseUrl}/api/notifications/telegram`)
  return readNotificationResponse<TelegramNotificationSettings>(response)
}

export async function updateTelegramSettings(
  request: UpdateTelegramNotificationSettingsRequest,
): Promise<TelegramNotificationSettings> {
  if (isMockApi) {
    return {
      autoRefreshEnabled: request.autoRefreshEnabled,
      intervalMinutes: request.intervalMinutes,
      telegramEnabled: request.telegramEnabled,
      hasBotToken: Boolean(request.telegramBotToken),
      maskedBotToken: request.telegramBotToken ? '****' : null,
      telegramChatId: request.telegramChatId ?? null,
      minMatchScore: request.minMatchScore,
      lastAutoRefreshAt: null,
      lastStatusMessage: 'Mode demo',
    }
  }

  const response = await fetch(`${apiBaseUrl}/api/notifications/telegram`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return readNotificationResponse<TelegramNotificationSettings>(response)
}

export async function sendTestTelegramMessage(request?: {
  telegramBotToken?: string | null
  telegramChatId?: string | null
}): Promise<NotificationActionResponse> {
  if (isMockApi) {
    return { success: true, message: 'Mode demo: tes Telegram berhasil.' }
  }

  const response = await fetch(
    `${apiBaseUrl}/api/notifications/telegram/test`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request ?? {}),
    },
  )
  return readNotificationResponse<NotificationActionResponse>(response)
}

export async function runAutoRefreshNow(): Promise<NotificationActionResponse> {
  if (isMockApi) {
    return { success: true, message: 'Mode demo: auto-refresh selesai.' }
  }

  const response = await fetch(
    `${apiBaseUrl}/api/notifications/auto-refresh/run`,
    { method: 'POST' },
  )
  return readNotificationResponse<NotificationActionResponse>(response)
}

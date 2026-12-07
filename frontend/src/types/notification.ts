export interface TelegramNotificationSettings {
  autoRefreshEnabled: boolean
  intervalMinutes: number
  telegramEnabled: boolean
  hasBotToken: boolean
  maskedBotToken: string | null
  telegramChatId: string | null
  minMatchScore: number
  lastAutoRefreshAt: string | null
  lastStatusMessage: string | null
}

export interface UpdateTelegramNotificationSettingsRequest {
  autoRefreshEnabled: boolean
  intervalMinutes: number
  telegramEnabled: boolean
  telegramBotToken?: string | null
  clearBotToken?: boolean
  telegramChatId?: string | null
  minMatchScore: number
}

export interface NotificationActionResponse {
  success: boolean
  message: string
}

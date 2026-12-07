import { useEffect, useState, type FormEvent } from 'react'
import {
  getTelegramSettings,
  runAutoRefreshNow,
  sendTestTelegramMessage,
  updateTelegramSettings,
} from '../services/notificationApi'
import type { TelegramNotificationSettings } from '../types/notification'

interface TelegramSettingsModalProps {
  onClose: () => void
  onRefreshCompleted?: () => void
}

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function TelegramSettingsModal({
  onClose,
  onRefreshCompleted,
}: TelegramSettingsModalProps) {
  const [settings, setSettings] = useState<TelegramNotificationSettings | null>(
    null,
  )
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(false)
  const [intervalMinutes, setIntervalMinutes] = useState(120)
  const [telegramEnabled, setTelegramEnabled] = useState(false)
  const [botTokenInput, setBotTokenInput] = useState('')
  const [chatIdInput, setChatIdInput] = useState('')
  const [minMatchScore, setMinMatchScore] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [isRunningNow, setIsRunningNow] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getTelegramSettings()
      .then((data) => {
        if (!active) return
        setSettings(data)
        setAutoRefreshEnabled(data.autoRefreshEnabled)
        setIntervalMinutes(data.intervalMinutes)
        setTelegramEnabled(data.telegramEnabled)
        setChatIdInput(data.telegramChatId ?? '')
        setMinMatchScore(data.minMatchScore)
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Gagal memuat pengaturan Telegram.',
          )
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSaving(true)
    setErrorMessage(null)
    setStatusMessage(null)
    try {
      const updated = await updateTelegramSettings({
        autoRefreshEnabled,
        intervalMinutes,
        telegramEnabled,
        telegramBotToken: botTokenInput.trim() || null,
        telegramChatId: chatIdInput.trim() || null,
        minMatchScore,
      })
      setSettings(updated)
      setBotTokenInput('')
      setStatusMessage('Pengaturan Auto-Refresh & Telegram berhasil disimpan.')
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan pengaturan Telegram.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleTestTelegram = async () => {
    setIsTesting(true)
    setErrorMessage(null)
    setStatusMessage(null)
    try {
      const res = await sendTestTelegramMessage({
        telegramBotToken: botTokenInput.trim() || null,
        telegramChatId: chatIdInput.trim() || null,
      })
      setStatusMessage(res.message)
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal mengirim pesan uji coba Telegram.',
      )
    } finally {
      setIsTesting(false)
    }
  }

  const handleRunNow = async () => {
    setIsRunningNow(true)
    setErrorMessage(null)
    setStatusMessage(null)
    try {
      const res = await runAutoRefreshNow()
      setStatusMessage(res.message)
      const latest = await getTelegramSettings()
      setSettings(latest)
      onRefreshCompleted?.()
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal menjalankan auto-refresh.',
      )
    } finally {
      setIsRunningNow(false)
    }
  }

  const isBusy = isSaving || isTesting || isRunningNow

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="telegram-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isBusy) {
          onClose()
        }
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <p className="eyebrow">OTOMATISASI &amp; NOTIFIKASI</p>
            <h2 id="telegram-modal-title">Auto-Refresh &amp; Telegram</h2>
          </div>
          <button
            type="button"
            className="button button-quiet"
            disabled={isBusy}
            onClick={onClose}
          >
            Tutup
          </button>
        </div>

        {isLoading ? (
          <div className="modal-body">
            <p className="dashboard-empty-note">Memuat pengaturan...</p>
          </div>
        ) : (
          <form className="modal-body telegram-modal-form" onSubmit={handleSave}>
            <label className="assistant-toggle">
              <input
                type="checkbox"
                checked={autoRefreshEnabled}
                disabled={isBusy}
                onChange={(e) => setAutoRefreshEnabled(e.target.checked)}
              />
              <span>
                Aktifkan Auto-Refresh Loker di background (selama aplikasi
                menyala)
              </span>
            </label>

            <div className="career-form-grid">
              <label className="profile-field">
                <span className="field-label">Interval Pengecekan</span>
                <select
                  value={intervalMinutes}
                  disabled={isBusy}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                >
                  <option value={30}>Setiap 30 menit</option>
                  <option value={60}>Setiap 1 jam</option>
                  <option value={120}>Setiap 2 jam</option>
                  <option value={240}>Setiap 4 jam</option>
                  <option value={360}>Setiap 6 jam</option>
                </select>
              </label>

              <label className="profile-field">
                <span className="field-label">
                  Minimal Skor Kecocokan CV untuk Notif (%)
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={minMatchScore}
                  disabled={isBusy}
                  onChange={(e) =>
                    setMinMatchScore(
                      Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    )
                  }
                />
              </label>
            </div>

            <label className="assistant-toggle">
              <input
                type="checkbox"
                checked={telegramEnabled}
                disabled={isBusy}
                onChange={(e) => setTelegramEnabled(e.target.checked)}
              />
              <span>Kirim notifikasi Telegram saat ada loker baru</span>
            </label>

            <div className="career-form-grid">
              <label className="profile-field">
                <span className="field-label">
                  Telegram Bot Token{' '}
                  {settings?.hasBotToken && settings.maskedBotToken
                    ? `(Tersimpan: ${settings.maskedBotToken})`
                    : ''}
                </span>
                <input
                  type="password"
                  value={botTokenInput}
                  disabled={isBusy}
                  placeholder={
                    settings?.hasBotToken
                      ? 'Kosongkan jika tetap pakai token tersimpan'
                      : 'Tempel Bot Token dari @BotFather'
                  }
                  onChange={(e) => setBotTokenInput(e.target.value)}
                />
              </label>

              <label className="profile-field">
                <span className="field-label">Telegram Chat ID</span>
                <input
                  type="text"
                  value={chatIdInput}
                  disabled={isBusy}
                  placeholder="Contoh: 1275559749"
                  onChange={(e) => setChatIdInput(e.target.value)}
                />
              </label>
            </div>

            {settings?.lastAutoRefreshAt && (
              <p className="dashboard-empty-note">
                Terakhir dijalankan:{' '}
                {dateFormatter.format(new Date(settings.lastAutoRefreshAt))}
                {settings.lastStatusMessage
                  ? ` — ${settings.lastStatusMessage}`
                  : ''}
              </p>
            )}

            {errorMessage && (
              <p className="assistant-error" role="alert">
                {errorMessage}
              </p>
            )}
            {statusMessage && (
              <p className="career-notice" role="status">
                {statusMessage}
              </p>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={isBusy}
                onClick={handleTestTelegram}
              >
                {isTesting ? 'Mengirim...' : 'Test Kirim Telegram'}
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={isBusy}
                onClick={handleRunNow}
              >
                {isRunningNow ? 'Memeriksa...' : 'Jalankan Sekarang'}
              </button>
              <button
                type="submit"
                className="button button-primary"
                disabled={isBusy}
              >
                {isSaving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

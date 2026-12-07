import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  downloadApplicationsXlsx,
  exportCareerBackup,
  getApplications,
  getCareerSites,
  getOnGoingJobs,
  recordApplicationFollowUp,
  restoreCareerBackup,
} from '../services/careerApi'
import type { AssistantContextRef } from '../types/assistant'
import type {
  CareerBackupPayload,
  CareerRestoreMode,
  CareerSite,
  JobApplication,
  OnGoingJob,
} from '../types/career'
import type { JobPosting } from '../types/job'
import {
  computeDashboardMetrics,
  FOLLOW_UP_THRESHOLD_DAYS,
} from '../utils/dashboardMetrics'
import { ConfirmDialog } from './ConfirmDialog'
import { TelegramSettingsModal } from './TelegramSettingsModal'

interface DashboardProps {
  jobs: JobPosting[]
  onOpenCareerTracker: () => void
  onAskAssistant: (context: AssistantContextRef) => void
}

const CHANNELS_PER_PAGE = 5
const FOLLOW_UPS_PER_PAGE = 5

const interviewDateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

interface DashboardPagerProps {
  currentPage: number
  totalPages: number
  totalItems: number
  itemLabel: string
  onPageChange: (page: number) => void
}

function DashboardPager({
  currentPage,
  totalPages,
  totalItems,
  itemLabel,
  onPageChange,
}: DashboardPagerProps) {
  if (totalPages <= 1) {
    return null
  }

  return (
    <div className="dashboard-pager">
      <span className="dashboard-pager-info">
        Halaman {currentPage} dari {totalPages} ({totalItems} {itemLabel})
      </span>
      <div className="dashboard-pager-controls">
        <button
          type="button"
          className="button button-secondary"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          Sebelumnya
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          Berikutnya
        </button>
      </div>
    </div>
  )
}

export function Dashboard({
  jobs,
  onOpenCareerTracker,
  onAskAssistant,
}: DashboardProps) {
  const [applications, setApplications] = useState<JobApplication[]>([])
  const [onGoingJobs, setOnGoingJobs] = useState<OnGoingJob[]>([])
  const [careerSites, setCareerSites] = useState<CareerSite[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [channelPage, setChannelPage] = useState(1)
  const [followUpPage, setFollowUpPage] = useState(1)
  const [followUpSearch, setFollowUpSearch] = useState('')
  const [activeFollowUpId, setActiveFollowUpId] = useState<number | null>(null)
  const [followUpNote, setFollowUpNote] = useState('')
  const [savingFollowUpId, setSavingFollowUpId] = useState<number | null>(null)
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isRestoring, setIsRestoring] = useState(false)
  const [restoreMode, setRestoreMode] = useState<CareerRestoreMode>('Merge')
  const [pendingReplaceBackup, setPendingReplaceBackup] =
    useState<CareerBackupPayload | null>(null)
  const [isTelegramOpen, setIsTelegramOpen] = useState(false)
  const [nowMs] = useState(() => Date.now())
  const restoreInputRef = useRef<HTMLInputElement | null>(null)

  const reloadDashboardData = async () => {
    const [apps, ongoing, sites] = await Promise.all([
      getApplications(),
      getOnGoingJobs(),
      getCareerSites(),
    ])
    setApplications(apps)
    setOnGoingJobs(ongoing)
    setCareerSites(sites)
  }

  const handleExportJson = async () => {
    setIsExporting(true)
    setErrorMessage(null)
    setNoticeMessage(null)
    try {
      await exportCareerBackup()
      setNoticeMessage('Backup JSON berhasil diunduh.')
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal membuat backup JSON.',
      )
    } finally {
      setIsExporting(false)
    }
  }

  const handleExportExcel = async () => {
    setIsExporting(true)
    setErrorMessage(null)
    setNoticeMessage(null)
    try {
      await downloadApplicationsXlsx()
      setNoticeMessage('File Excel (.xlsx) daftar lamaran berhasil diunduh.')
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal mengunduh file Excel.',
      )
    } finally {
      setIsExporting(false)
    }
  }

  const executeRestore = async (
    backup: CareerBackupPayload,
    mode: CareerRestoreMode,
  ) => {
    setIsRestoring(true)
    setErrorMessage(null)
    setNoticeMessage(null)
    try {
      const result = await restoreCareerBackup(backup, mode)
      await reloadDashboardData()
      const parts = [
        `${result.applicationsRestored} lamaran`,
        `${result.onGoingRestored} On Going`,
        `${result.careerSitesRestored} Career Site`,
      ]
      if (result.profileRestored) {
        parts.push('Profil CV')
      }
      setNoticeMessage(`Restore (${mode}) selesai: ${parts.join(', ')}.`)
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal memulihkan backup.',
      )
    } finally {
      setIsRestoring(false)
      setPendingReplaceBackup(null)
    }
  }

  const handleSelectBackupFile = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setErrorMessage(null)
    setNoticeMessage(null)
    try {
      const rawText = await file.text()
      const parsed = JSON.parse(rawText) as Partial<CareerBackupPayload>
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        (!Array.isArray(parsed.applications) &&
          !Array.isArray(parsed.onGoingJobs) &&
          !Array.isArray(parsed.careerSites))
      ) {
        throw new Error('Format file backup JSON tidak valid.')
      }

      const normalizedBackup: CareerBackupPayload = {
        version: typeof parsed.version === 'number' ? parsed.version : 1,
        exportedAt:
          typeof parsed.exportedAt === 'string'
            ? parsed.exportedAt
            : new Date().toISOString(),
        profile: parsed.profile ?? null,
        applications: Array.isArray(parsed.applications)
          ? parsed.applications
          : [],
        onGoingJobs: Array.isArray(parsed.onGoingJobs)
          ? parsed.onGoingJobs
          : [],
        careerSites: Array.isArray(parsed.careerSites)
          ? parsed.careerSites
          : [],
      }

      if (restoreMode === 'Replace') {
        setPendingReplaceBackup(normalizedBackup)
        return
      }

      await executeRestore(normalizedBackup, 'Merge')
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal membaca file backup.',
      )
    }
  }

  const handleConfirmFollowUp = async (id: number) => {
    setSavingFollowUpId(id)
    setErrorMessage(null)
    try {
      const updated = await recordApplicationFollowUp(id, followUpNote)
      setApplications((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
      setActiveFollowUpId(null)
      setFollowUpNote('')
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal mencatat follow-up.',
      )
    } finally {
      setSavingFollowUpId(null)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([getApplications(), getOnGoingJobs(), getCareerSites()])
      .then(([apps, ongoing, sites]) => {
        if (!active) return
        setApplications(apps)
        setOnGoingJobs(ongoing)
        setCareerSites(sites)
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Gagal memuat data dashboard.',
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

  const metrics = useMemo(
    () => computeDashboardMetrics(applications),
    [applications],
  )

  const newJobsCount = jobs.filter((job) => job.status === 'NEW').length
  const savedJobsCount = jobs.filter((job) => job.status === 'SAVED').length
  const maxChannelCount = Math.max(
    1,
    ...metrics.channels.map((item) => item.total),
  )
  const maxMonthlyCount = Math.max(
    1,
    ...metrics.monthlyActivity.map((item) => item.count),
  )

  const channelPageCount = Math.max(
    1,
    Math.ceil(metrics.channels.length / CHANNELS_PER_PAGE),
  )
  const displayedChannelPage = Math.min(channelPage, channelPageCount)
  const visibleChannels = useMemo(
    () =>
      metrics.channels.slice(
        (displayedChannelPage - 1) * CHANNELS_PER_PAGE,
        displayedChannelPage * CHANNELS_PER_PAGE,
      ),
    [displayedChannelPage, metrics.channels],
  )

  const filteredFollowUps = useMemo(() => {
    const query = followUpSearch.trim().toLowerCase()
    if (!query) {
      return metrics.followUps
    }

    return metrics.followUps.filter(({ application }) =>
      [
        application.jobTitle,
        application.company,
        application.status,
        application.appliedVia,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query),
    )
  }, [followUpSearch, metrics.followUps])

  const followUpPageCount = Math.max(
    1,
    Math.ceil(filteredFollowUps.length / FOLLOW_UPS_PER_PAGE),
  )
  const displayedFollowUpPage = Math.min(followUpPage, followUpPageCount)
  const visibleFollowUps = useMemo(
    () =>
      filteredFollowUps.slice(
        (displayedFollowUpPage - 1) * FOLLOW_UPS_PER_PAGE,
        displayedFollowUpPage * FOLLOW_UPS_PER_PAGE,
      ),
    [displayedFollowUpPage, filteredFollowUps],
  )

  const upcomingInterviews = useMemo(() => {
    const cutoff = nowMs - 2 * 60 * 60 * 1000
    return applications
      .filter((item) => {
        if (item.result !== 'InProgress' || !item.nextInterviewAt) {
          return false
        }
        const ts = Date.parse(item.nextInterviewAt)
        return Number.isFinite(ts) && ts >= cutoff
      })
      .sort(
        (a, b) =>
          Date.parse(a.nextInterviewAt!) - Date.parse(b.nextInterviewAt!),
      )
  }, [applications, nowMs])

  return (
    <section className="dashboard-workspace" aria-labelledby="dashboard-title">
      <div className="page-intro">
        <div>
          <p className="eyebrow">RINGKASAN &amp; ANALITIK</p>
          <h1 id="dashboard-title">Dashboard</h1>
          <p className="page-description">
            Pantau efektivitas channel lamaran, progres wawancara, dan daftar
            lamaran yang perlu di-follow-up.
          </p>
        </div>
        <div className="career-right-controls">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setIsTelegramOpen(true)}
          >
            Auto-Refresh &amp; Telegram
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={onOpenCareerTracker}
          >
            Buka Career Tracker
          </button>
        </div>
      </div>

      {errorMessage && (
        <p className="assistant-error" role="alert">
          {errorMessage}
        </p>
      )}
      {noticeMessage && (
        <p className="career-notice" role="status">
          {noticeMessage}
        </p>
      )}

      {isLoading ? (
        <section className="loading-state" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <p>Memuat analitik dashboard...</p>
        </section>
      ) : (
        <>
          <div className="dashboard-kpi-grid">
            <article className="dashboard-kpi-card">
              <span className="dashboard-kpi-label">Total Lamaran</span>
              <strong className="dashboard-kpi-value">
                {metrics.totalApplications}
              </strong>
              <small className="dashboard-kpi-sub">
                {metrics.inProgressCount} In Progress • {metrics.acceptedCount}{' '}
                Accepted • {metrics.rejectedCount} Rejected
              </small>
            </article>

            <article className="dashboard-kpi-card">
              <span className="dashboard-kpi-label">Tahap Lanjut</span>
              <strong className="dashboard-kpi-value">
                {metrics.progressedCount}
              </strong>
              <small className="dashboard-kpi-sub">
                {metrics.progressRatePercent}% dari total lamaran lolos dari
                tahap Applied
              </small>
            </article>

            <article
              className={`dashboard-kpi-card${
                metrics.followUps.length > 0 ? ' is-attention' : ''
              }`}
            >
              <span className="dashboard-kpi-label">
                Perlu Follow-Up (&ge;{FOLLOW_UP_THRESHOLD_DAYS} Hari)
              </span>
              <strong className="dashboard-kpi-value">
                {metrics.followUps.length}
              </strong>
              <small className="dashboard-kpi-sub">
                Lamaran In Progress yang belum berubah status
              </small>
            </article>

            <article className="dashboard-kpi-card">
              <span className="dashboard-kpi-label">Pipeline &amp; Sumber</span>
              <strong className="dashboard-kpi-value">
                {newJobsCount + onGoingJobs.length}
              </strong>
              <small className="dashboard-kpi-sub">
                {newJobsCount} Loker Baru • {savedJobsCount} Disimpan •{' '}
                {onGoingJobs.length} On Going • {careerSites.length} Career Site
              </small>
            </article>
          </div>

          <div className="dashboard-charts-grid">
            <section className="dashboard-panel">
              <h2>Channel Lamaran</h2>
              {metrics.channels.length === 0 ? (
                <p className="dashboard-empty-note">
                  Belum ada data lamaran di Job Applied.
                </p>
              ) : (
                <>
                  <div className="dashboard-bar-list">
                    {visibleChannels.map((item) => (
                      <div className="dashboard-bar-row" key={item.channel}>
                        <div className="dashboard-bar-meta">
                          <strong>{item.channel}</strong>
                          <span>
                            {item.total} lamaran
                            {item.progressed > 0
                              ? ` (${item.progressed} lanjut)`
                              : ''}
                          </span>
                        </div>
                        <div className="dashboard-bar-track">
                          <div
                            className="dashboard-bar-fill"
                            style={{
                              width: `${Math.round(
                                (item.total / maxChannelCount) * 100,
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <DashboardPager
                    currentPage={displayedChannelPage}
                    totalPages={channelPageCount}
                    totalItems={metrics.channels.length}
                    itemLabel="channel"
                    onPageChange={setChannelPage}
                  />
                </>
              )}
            </section>

            <section className="dashboard-panel">
              <h2>Aktivitas Bulanan (6 Bulan Terakhir)</h2>
              {metrics.monthlyActivity.length === 0 ? (
                <p className="dashboard-empty-note">
                  Belum ada riwayat tanggal lamaran.
                </p>
              ) : (
                <div className="dashboard-bar-list">
                  {metrics.monthlyActivity.map((item) => (
                    <div className="dashboard-bar-row" key={item.monthKey}>
                      <div className="dashboard-bar-meta">
                        <strong>{item.label}</strong>
                        <span>{item.count} lamaran</span>
                      </div>
                      <div className="dashboard-bar-track">
                        <div
                          className="dashboard-bar-fill is-secondary"
                          style={{
                            width: `${Math.round(
                              (item.count / maxMonthlyCount) * 100,
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {upcomingInterviews.length > 0 && (
            <section className="dashboard-panel">
              <div className="dashboard-panel-header">
                <div>
                  <h2>Interview Mendatang ({upcomingInterviews.length})</h2>
                  <p className="dashboard-empty-note">
                    Jadwal interview aktif yang sudah Anda catat di Career
                    Tracker.
                  </p>
                </div>
              </div>
              <div className="dashboard-followup-list">
                {upcomingInterviews.map((application) => (
                  <article
                    className="dashboard-followup-item"
                    key={`iv-${application.id}`}
                  >
                    <div className="dashboard-followup-row">
                      <div>
                        <strong>
                          {application.jobTitle} — {application.company}
                        </strong>
                        <p className="company-name">
                          Jadwal:{' '}
                          {interviewDateFormatter.format(
                            new Date(application.nextInterviewAt!),
                          )}{' '}
                          • Status: {application.status}
                        </p>
                        {application.notes && (
                          <p className="career-card-notes">
                            Catatan: {application.notes}
                          </p>
                        )}
                      </div>
                      <div className="career-right-controls">
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() =>
                            onAskAssistant({
                              jobApplicationId: application.id,
                              label: `${application.company} — ${application.jobTitle}`,
                            })
                          }
                        >
                          Persiapan di AI Assistant
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className="dashboard-panel">
            <div className="dashboard-panel-header">
              <div>
                <h2>Perlu Follow-Up (&ge;{FOLLOW_UP_THRESHOLD_DAYS} Hari)</h2>
                <p className="dashboard-empty-note">
                  Lamaran berstatus In Progress yang terakhir diperbarui minimal{' '}
                  {FOLLOW_UP_THRESHOLD_DAYS} hari lalu.
                </p>
              </div>
              {metrics.followUps.length > 0 && (
                <div className="search-field dashboard-followup-search">
                  <label className="field-label" htmlFor="followup-search">
                    Cari follow-up
                  </label>
                  <input
                    id="followup-search"
                    type="search"
                    value={followUpSearch}
                    onChange={(event) => {
                      setFollowUpSearch(event.target.value)
                      setFollowUpPage(1)
                    }}
                    placeholder="Posisi, perusahaan, atau channel..."
                  />
                </div>
              )}
            </div>

            {metrics.followUps.length === 0 ? (
              <p className="dashboard-empty-note">
                Semua lamaran In Progress masih aktif diperbarui dalam{' '}
                {FOLLOW_UP_THRESHOLD_DAYS} hari terakhir.
              </p>
            ) : filteredFollowUps.length === 0 ? (
              <p className="dashboard-empty-note">
                Tidak ada lamaran follow-up yang cocok dengan pencarian &ldquo;
                {followUpSearch}&rdquo;.
              </p>
            ) : (
              <>
                <div className="dashboard-followup-list">
                  {visibleFollowUps.map(({ application, daysSinceUpdate }) => (
                    <article
                      className="dashboard-followup-item"
                      key={application.id}
                    >
                      <div className="dashboard-followup-row">
                        <div>
                          <strong>
                            {application.jobTitle} — {application.company}
                          </strong>
                          <p className="company-name">
                            Status: {application.status} • via{' '}
                            {application.appliedVia} • {daysSinceUpdate} hari
                            lalu
                          </p>
                        </div>
                        <div className="career-right-controls">
                          <button
                            type="button"
                            className="button button-primary"
                            disabled={savingFollowUpId === application.id}
                            onClick={() => {
                              setActiveFollowUpId((prev) =>
                                prev === application.id ? null : application.id,
                              )
                              setFollowUpNote('')
                            }}
                          >
                            Sudah Follow-Up
                          </button>
                          <button
                            type="button"
                            className="button button-secondary"
                            onClick={() =>
                              onAskAssistant({
                                jobApplicationId: application.id,
                                label: `${application.company} — ${application.jobTitle}`,
                              })
                            }
                          >
                            Tanya AI (Follow-Up)
                          </button>
                        </div>
                      </div>

                      {activeFollowUpId === application.id && (
                        <form
                          className="dashboard-followup-form"
                          onSubmit={(event) => {
                            event.preventDefault()
                            void handleConfirmFollowUp(application.id)
                          }}
                        >
                          <input
                            type="text"
                            maxLength={500}
                            value={followUpNote}
                            onChange={(event) =>
                              setFollowUpNote(event.target.value)
                            }
                            placeholder="Catatan follow-up (opsional), mis. Kirim email ke HR"
                            disabled={savingFollowUpId === application.id}
                          />
                          <button
                            type="submit"
                            className="button button-primary"
                            disabled={savingFollowUpId === application.id}
                          >
                            {savingFollowUpId === application.id
                              ? 'Menyimpan...'
                              : 'Simpan'}
                          </button>
                          <button
                            type="button"
                            className="button button-quiet"
                            disabled={savingFollowUpId === application.id}
                            onClick={() => {
                              setActiveFollowUpId(null)
                              setFollowUpNote('')
                            }}
                          >
                            Batal
                          </button>
                        </form>
                      )}
                    </article>
                  ))}
                </div>
                <DashboardPager
                  currentPage={displayedFollowUpPage}
                  totalPages={followUpPageCount}
                  totalItems={filteredFollowUps.length}
                  itemLabel="lamaran"
                  onPageChange={setFollowUpPage}
                />
              </>
            )}
          </section>

          <section className="dashboard-panel">
            <div className="dashboard-panel-header">
              <div>
                <h2>Backup &amp; Export Data</h2>
                <p className="dashboard-empty-note">
                  Unduh backup lengkap (JSON), export daftar lamaran ke
                  Excel/CSV, atau pulihkan data dari file backup JSON.
                </p>
              </div>
            </div>
            <div className="dashboard-backup-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={isExporting || isRestoring}
                onClick={handleExportJson}
              >
                Export Backup (JSON)
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={isExporting || isRestoring}
                onClick={handleExportExcel}
              >
                Export Lamaran (Excel .xlsx)
              </button>
              <div className="dashboard-restore-controls">
                <label className="dashboard-restore-mode">
                  <span className="field-label">Mode Restore</span>
                  <select
                    value={restoreMode}
                    disabled={isRestoring}
                    onChange={(event) =>
                      setRestoreMode(event.target.value as CareerRestoreMode)
                    }
                  >
                    <option value="Merge">Gabungkan (Merge)</option>
                    <option value="Replace">Ganti Semua (Replace)</option>
                  </select>
                </label>
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="visually-hidden"
                  onChange={handleSelectBackupFile}
                />
                <button
                  type="button"
                  className="button button-primary"
                  disabled={isExporting || isRestoring}
                  onClick={() => restoreInputRef.current?.click()}
                >
                  {isRestoring ? 'Memulihkan...' : 'Import Backup (JSON)'}
                </button>
              </div>
            </div>
          </section>

          {pendingReplaceBackup !== null && (
            <ConfirmDialog
              title="Ganti Semua Data dari Backup?"
              message="Mode Replace akan menghapus seluruh data Job Applied, On Going, dan Career Site saat ini lalu menggantinya dengan isi file backup."
              confirmLabel={isRestoring ? 'Memulihkan...' : 'Ya, Ganti Semua'}
              tone="danger"
              onCancel={() => setPendingReplaceBackup(null)}
              onConfirm={() => {
                void executeRestore(pendingReplaceBackup, 'Replace')
              }}
            />
          )}
        </>
      )}

      {isTelegramOpen && (
        <TelegramSettingsModal
          onClose={() => setIsTelegramOpen(false)}
          onRefreshCompleted={() => {
            void reloadDashboardData()
          }}
        />
      )}
    </section>
  )
}

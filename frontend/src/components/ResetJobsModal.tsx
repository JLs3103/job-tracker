import { useState, type FormEvent } from 'react'
import { jobStatuses, type JobStatus, type ResetJobsRequest } from '../types/job'

interface ResetJobsModalProps {
  counts: Record<JobStatus, number>
  lastRefresh: string | null
  isResetting: boolean
  errorMessage: string | null
  onClose: () => void
  onConfirm: (request: ResetJobsRequest) => Promise<void>
}

const statusMeta: Record<JobStatus, { label: string; description: string }> = {
  NEW: { label: 'Baru (NEW)', description: 'Lowongan yang baru ditarik dan belum dibuka' },
  VIEWED: { label: 'Dilihat (VIEWED)', description: 'Lowongan yang sudah pernah dibuka' },
  SAVED: { label: 'Disimpan (SAVED)', description: 'Lowongan yang ditandai simpan' },
  APPLIED: { label: 'Dilamar (APPLIED)', description: 'Lowongan yang sudah ditandai dilamar' },
  IGNORED: { label: 'Diabaikan (IGNORED)', description: 'Lowongan yang diabaikan' },
}

export function ResetJobsModal({
  counts,
  lastRefresh,
  isResetting,
  errorMessage,
  onClose,
  onConfirm,
}: ResetJobsModalProps) {
  const [selectedStatuses, setSelectedStatuses] = useState<JobStatus[]>(['VIEWED'])
  const [resetRefreshState, setResetRefreshState] = useState(false)

  const toggleStatus = (status: JobStatus) => {
    setSelectedStatuses((prev) =>
      prev.includes(status)
        ? prev.filter((item) => item !== status)
        : [...prev, status],
    )
  }

  const allSelected = selectedStatuses.length === jobStatuses.length

  const totalSelectedJobs = selectedStatuses.reduce(
    (sum, status) => sum + (counts[status] ?? 0),
    0,
  )

  const canSubmit = selectedStatuses.length > 0 || resetRefreshState

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit || isResetting) return
    await onConfirm({
      statuses: selectedStatuses,
      resetRefreshState,
    })
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isResetting) {
          onClose()
        }
      }}
    >
      <section
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">CUSTOM RESET</p>
            <h2 id="reset-modal-title">Reset Lowongan &amp; Waktu</h2>
          </div>
          <button
            type="button"
            className="button button-quiet"
            disabled={isResetting}
            onClick={onClose}
          >
            Tutup
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <p className="modal-subtitle">
            Pilih status lowongan di <strong>Lowongan IT</strong> yang ingin
            dihapus dan/atau reset checkpoint waktu pembaruan. Data di{' '}
            <strong>Career Tracker</strong> tidak ikut terhapus.
          </p>

          <div className="reset-quick-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={isResetting}
              onClick={() =>
                setSelectedStatuses(allSelected ? [] : [...jobStatuses])
              }
            >
              {allSelected ? 'Kosongkan Status' : 'Pilih Semua Status'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={isResetting}
              onClick={() => {
                setSelectedStatuses([...jobStatuses])
                setResetRefreshState(true)
              }}
            >
              Reset Total
            </button>
          </div>

          <div className="reset-options-list">
            {jobStatuses.map((status) => (
              <label className="reset-option-row" key={status}>
                <input
                  type="checkbox"
                  checked={selectedStatuses.includes(status)}
                  disabled={isResetting}
                  onChange={() => toggleStatus(status)}
                />
                <span className="reset-option-copy">
                  <strong>{statusMeta[status].label}</strong>
                  <small>{statusMeta[status].description}</small>
                </span>
                <span className="status-count">{counts[status] ?? 0}</span>
              </label>
            ))}

            <label className="reset-option-row is-time-option">
              <input
                type="checkbox"
                checked={resetRefreshState}
                disabled={isResetting}
                onChange={(e) => setResetRefreshState(e.target.checked)}
              />
              <span className="reset-option-copy">
                <strong>Reset Checkpoint Waktu (Terakhir Diperbarui)</strong>
                <small>
                  {lastRefresh
                    ? 'Menghapus catatan waktu refresh agar penarikan berikutnya kembali ke jendela 7 hari terakhir.'
                    : 'Checkpoint waktu saat ini sudah kosong.'}
                </small>
              </span>
            </label>
          </div>

          {errorMessage && (
            <p className="assistant-error" role="alert">
              {errorMessage}
            </p>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={isResetting}
              onClick={onClose}
            >
              Batal
            </button>
            <button
              type="submit"
              className="button button-primary"
              disabled={!canSubmit || isResetting}
            >
              {isResetting
                ? 'Mereset...'
                : `Jalankan Reset (${totalSelectedJobs} lowongan${
                    resetRefreshState ? ' + waktu' : ''
                  })`}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

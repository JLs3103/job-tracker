import type { MouseEvent } from 'react'

export type AppPage =
  | 'dashboard'
  | 'jobs'
  | 'career'
  | 'cover-letter'
  | 'resume-checker'
  | 'assistant'

const navItems: Array<{ page: AppPage; label: string; href: string }> = [
  { page: 'dashboard', label: 'Dashboard', href: '/' },
  { page: 'jobs', label: 'Lowongan IT', href: '/jobs' },
  { page: 'career', label: 'Career Tracker', href: '/career/applied' },
  { page: 'cover-letter', label: 'Cover Letter', href: '/cover-letter' },
  { page: 'resume-checker', label: 'Resume Checker', href: '/resume-checker' },
  { page: 'assistant', label: 'AI Assistant', href: '/assistant' },
]

interface HeaderProps {
  activePage: AppPage
  onPageChange: (page: AppPage) => void
  lastRefresh: string | null
  isRefreshing: boolean
  refreshCooldownSeconds: number
  onRefresh: () => void
  onOpenProfile: () => void
  onOpenTargets: () => void
  onOpenReset: () => void
}

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function Header({
  activePage,
  onPageChange,
  lastRefresh,
  isRefreshing,
  refreshCooldownSeconds,
  onRefresh,
  onOpenProfile,
  onOpenTargets,
  onOpenReset,
}: HeaderProps) {
  const refreshLabel = lastRefresh
    ? `Terakhir diperbarui ${dateFormatter.format(new Date(lastRefresh))}`
    : 'Belum pernah diperbarui'
  const isRefreshDisabled = isRefreshing || refreshCooldownSeconds > 0
  const refreshButtonText = isRefreshing
    ? 'Memeriksa...'
    : refreshCooldownSeconds > 0
      ? `Refresh Loker (${refreshCooldownSeconds}s)`
      : 'Refresh Loker'

  return (
    <header className="app-header">
      <div className="header-top">
        <a
          className="brand"
          href="/"
          aria-label="Kerja IT, beranda"
          onClick={(event) => {
            event.preventDefault()
            onPageChange('dashboard')
          }}
        >
          <img
            className="brand-icon"
            src="/favicon.svg"
            width="40"
            height="40"
            alt=""
            aria-hidden="true"
          />
          <span>
            <strong>Kerja IT</strong>
            <small>Personal job tracker</small>
          </span>
        </a>
        <div className="header-actions">
          <p className="last-refresh" aria-live="polite">{refreshLabel}</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={onOpenProfile}
          >
            Profil CV
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={onOpenTargets}
          >
            Target Kerja
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={onOpenReset}
          >
            Reset
          </button>
          <button
            className="button button-primary refresh-button"
            type="button"
            onClick={onRefresh}
            disabled={isRefreshDisabled}
          >
            {isRefreshing && <span className="spinner" aria-hidden="true" />}
            {refreshButtonText}
          </button>
        </div>
      </div>
      <nav className="primary-nav" aria-label="Menu utama">
        {navItems.map((item) => (
          <a
            key={item.page}
            href={item.href}
            className={`primary-nav-item${activePage === item.page ? ' is-active' : ''}`}
            aria-current={activePage === item.page ? 'page' : undefined}
            onClick={(event: MouseEvent<HTMLAnchorElement>) => {
              if (
                event.button === 0 &&
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
              ) {
                event.preventDefault()
                onPageChange(item.page)
              }
            }}
          >
            {item.label}
          </a>
        ))}
      </nav>
    </header>
  )
}

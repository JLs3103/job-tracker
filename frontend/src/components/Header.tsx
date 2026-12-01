import type { MouseEvent } from 'react'

export type AppPage = 'jobs' | 'career' | 'cover-letter' | 'assistant'

const navItems: Array<{ page: AppPage; label: string; href: string }> = [
  { page: 'jobs', label: 'Lowongan IT', href: '/' },
  { page: 'career', label: 'Career Tracker', href: '/career/applied' },
  { page: 'cover-letter', label: 'Cover Letter', href: '/cover-letter' },
  { page: 'assistant', label: 'AI Assistant', href: '/assistant' },
]

interface HeaderProps {
  activePage: AppPage
  onPageChange: (page: AppPage) => void
  lastRefresh: string | null
  isRefreshing: boolean
  onRefresh: () => void
  onOpenProfile: () => void
}

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
})

export function Header({
  activePage,
  onPageChange,
  lastRefresh,
  isRefreshing,
  onRefresh,
  onOpenProfile,
}: HeaderProps) {
  const refreshLabel = lastRefresh
    ? `Terakhir diperbarui pukul ${dateFormatter.format(new Date(lastRefresh))}`
    : 'Belum pernah diperbarui'

  return (
    <header className="app-header">
      <div className="header-left">
        <a
          className="brand"
          href="/"
          aria-label="Kerja IT, beranda"
          onClick={(event) => {
            event.preventDefault()
            onPageChange('jobs')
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
      </div>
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
          className="button button-primary refresh-button"
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
        >
          {isRefreshing && <span className="spinner" aria-hidden="true" />}
          {isRefreshing ? 'Memeriksa...' : 'Refresh Loker'}
        </button>
      </div>
    </header>
  )
}

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react'
import { CareerAssistant } from './components/CareerAssistant'
import { ResumeChecker } from './components/ResumeChecker'
import { CareerTracker, type CareerTab } from './components/CareerTracker'
import { ConfirmDialog } from './components/ConfirmDialog'
import { CoverLetterGenerator } from './components/CoverLetterGenerator'
import { Dashboard } from './components/Dashboard'
import { EmptyState } from './components/EmptyState'
import { Header, type AppPage } from './components/Header'
import { JobCard } from './components/JobCard'
import { JobFilters } from './components/JobFilters'
import { JobTargetsModal } from './components/JobTargetsModal'
import { ProfileModal } from './components/ProfileModal'
import { RefreshBanner } from './components/RefreshBanner'
import { ResetJobsModal } from './components/ResetJobsModal'
import { StatusTabs } from './components/StatusTabs'
import {
  ApiError,
  getJobs,
  getProfile,
  getRefreshState,
  isMockApi,
  refreshJobs,
  resetJobs,
  retryJobExtraction,
  updateJobStatus,
  updateProfile,
} from './services/jobApi'
import {
  jobStatuses,
  type CandidateProfile,
  type JobPosting,
  type JobSortOrder,
  type JobSource,
  type JobStatus,
  type RefreshResponse,
  type ResetJobsRequest,
} from './types/job'
import {
  createCustomMajor,
  createCustomTarget,
  deleteCustomMajor,
  deleteCustomTarget,
  getJobTargetPreferences,
  updateJobTargetSelection,
} from './services/targetApi'
import type { AssistantContextRef } from './types/assistant'
import type { CoverLetterPrefill } from './types/coverLetter'
import type { JobTargetPreferences } from './types/targets'
import './App.css'

const JOBS_PER_PAGE = 20
const REFRESH_COOLDOWN_MS = 60_000
const REFRESH_COOLDOWN_STORAGE_KEY = 'job_tracker_refresh_cooldown_until'

function readStoredCooldownUntil(): number {
  try {
    const raw = window.sessionStorage.getItem(REFRESH_COOLDOWN_STORAGE_KEY)
    const parsed = raw ? Number.parseInt(raw, 10) : 0
    return Number.isFinite(parsed) && parsed > Date.now() ? parsed : 0
  } catch {
    return 0
  }
}

type PaginationItem = number | 'ellipsis'

function getPaginationItems(
  currentPage: number,
  pageCount: number,
): PaginationItem[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1)
  }

  const firstMiddlePage = Math.max(2, currentPage - 1)
  const lastMiddlePage = Math.min(pageCount - 1, currentPage + 1)
  const pages: PaginationItem[] = [1]

  if (firstMiddlePage > 2) {
    pages.push('ellipsis')
  }

  for (let page = firstMiddlePage; page <= lastMiddlePage; page += 1) {
    pages.push(page)
  }

  if (lastMiddlePage < pageCount - 1) {
    pages.push('ellipsis')
  }

  pages.push(pageCount)
  return pages
}

function parseRoute(pathname: string): {
  page: AppPage
  careerTab: CareerTab
} {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase() || '/'
  if (normalized === '/jobs') {
    return { page: 'jobs', careerTab: 'applied' }
  }
  if (normalized === '/career' || normalized === '/career/applied') {
    return { page: 'career', careerTab: 'applied' }
  }
  if (normalized === '/career/ongoing') {
    return { page: 'career', careerTab: 'ongoing' }
  }
  if (normalized === '/career/sites') {
    return { page: 'career', careerTab: 'sites' }
  }
  if (normalized === '/cover-letter') {
    return { page: 'cover-letter', careerTab: 'applied' }
  }
  if (normalized === '/resume-checker') {
    return { page: 'resume-checker', careerTab: 'applied' }
  }
  if (normalized === '/assistant') {
    return { page: 'assistant', careerTab: 'applied' }
  }
  return { page: 'dashboard', careerTab: 'applied' }
}

function toRoutePath(page: AppPage, careerTab: CareerTab): string {
  if (page === 'jobs') {
    return '/jobs'
  }
  if (page === 'career') {
    return `/career/${careerTab}`
  }
  if (page === 'cover-letter') {
    return '/cover-letter'
  }
  if (page === 'resume-checker') {
    return '/resume-checker'
  }
  if (page === 'assistant') {
    return '/assistant'
  }
  return '/'
}

function App() {
  const initialRoute = useMemo(() => parseRoute(window.location.pathname), [])
  const [activePage, setActivePage] = useState<AppPage>(initialRoute.page)
  const [careerTab, setCareerTab] = useState<CareerTab>(initialRoute.careerTab)
  const [coverLetterPrefill, setCoverLetterPrefill] =
    useState<CoverLetterPrefill | null>(null)
  const [coverLetterKey, setCoverLetterKey] = useState(0)
  const [assistantContext, setAssistantContext] =
    useState<AssistantContextRef | null>(null)
  const [assistantKey, setAssistantKey] = useState(0)
  const [jobs, setJobs] = useState<JobPosting[]>([])
  const [activeStatus, setActiveStatus] = useState<JobStatus>('NEW')
  const [source, setSource] = useState<JobSource | 'ALL'>('ALL')
  const [sortOrder, setSortOrder] = useState<JobSortOrder>('newest')
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageInput, setPageInput] = useState<string | null>(null)
  const [lastRefresh, setLastRefresh] = useState<string | null>(null)
  const [refreshResult, setRefreshResult] = useState<RefreshResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [refreshCooldownUntil, setRefreshCooldownUntil] = useState<number>(() =>
    readStoredCooldownUntil(),
  )
  const [refreshCooldownSeconds, setRefreshCooldownSeconds] = useState<number>(() =>
    Math.max(0, Math.ceil((readStoredCooldownUntil() - Date.now()) / 1000)),
  )
  const [updatingIds, setUpdatingIds] = useState<number[]>([])
  const [retryingExtractionIds, setRetryingExtractionIds] = useState<number[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [profile, setProfile] = useState<CandidateProfile | null>(null)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileNotice, setProfileNotice] = useState<string | null>(null)
  const [isResetOpen, setIsResetOpen] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)
  const [targetPrefs, setTargetPrefs] = useState<JobTargetPreferences | null>(null)
  const [isTargetsOpen, setIsTargetsOpen] = useState(false)
  const [isSavingTargets, setIsSavingTargets] = useState(false)
  const [targetsError, setTargetsError] = useState<string | null>(null)

  const loadJobs = useCallback(async () => {
    const result = await getJobs()
    setJobs(result)
  }, [])

  useEffect(() => {
    let active = true

    Promise.all([getJobs(), getRefreshState(), getProfile(), getJobTargetPreferences()])
      .then(([result, refreshState, loadedProfile, loadedTargets]) => {
        if (active) {
          setJobs(result)
          setLastRefresh(refreshState.lastSuccessfulRefreshAt)
          setProfile(loadedProfile)
          setTargetPrefs(loadedTargets)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Gagal memuat lowongan.',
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

  const counts = useMemo(
    () =>
      Object.fromEntries(
        jobStatuses.map((status) => [
          status,
          jobs.filter((job) => job.status === status).length,
        ]),
      ) as Record<JobStatus, number>,
    [jobs],
  )

  const visibleJobs = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase()

    return jobs
      .filter((job) => job.status === activeStatus)
      .filter((job) => source === 'ALL' || job.source === source)
      .filter((job) => {
        if (!normalizedSearch) return true

        return [
          job.companyName,
          job.jobTitle,
          job.location ?? '',
          ...job.targetRoles,
          ...job.technicalSkills,
          ...job.qualifications,
        ]
          .join(' ')
          .toLocaleLowerCase()
          .includes(normalizedSearch)
      })
      .sort((first, second) => {
        if (sortOrder === 'match') {
          const scoreDifference =
            (second.matchScore ?? -1) - (first.matchScore ?? -1)
          if (scoreDifference !== 0) return scoreDifference
        }

        const dateDifference =
          new Date(first.publishedAt).getTime() -
          new Date(second.publishedAt).getTime()

        if (dateDifference === 0) return first.id - second.id
        return sortOrder === 'oldest' ? dateDifference : -dateDifference
      })
  }, [activeStatus, jobs, search, sortOrder, source])

  const pageCount = Math.max(1, Math.ceil(visibleJobs.length / JOBS_PER_PAGE))
  const displayedPage = Math.min(currentPage, pageCount)
  const paginationItems = getPaginationItems(displayedPage, pageCount)
  const pageJobs = useMemo(
    () =>
      visibleJobs.slice(
        (displayedPage - 1) * JOBS_PER_PAGE,
        displayedPage * JOBS_PER_PAGE,
      ),
    [displayedPage, visibleJobs],
  )

  const changePage = (page: number) => {
    setCurrentPage(page)
    setPageInput(null)
  }

  useEffect(() => {
    if (refreshCooldownUntil === 0) {
      return
    }

    const timer = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((refreshCooldownUntil - Date.now()) / 1000),
      )
      setRefreshCooldownSeconds(remaining)
      if (remaining === 0) {
        setRefreshCooldownUntil(0)
        try {
          window.sessionStorage.removeItem(REFRESH_COOLDOWN_STORAGE_KEY)
        } catch {
          // ignore storage errors
        }
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [refreshCooldownUntil])

  const handleRefresh = async () => {
    if (isRefreshing || refreshCooldownSeconds > 0) return

    setIsRefreshing(true)
    setErrorMessage(null)

    try {
      const result = await refreshJobs()
      await loadJobs()
      changePage(1)
      setRefreshResult(result)
      setLastRefresh(result.checkedAt)
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setProfileNotice(
          'Permintaan Refresh Loker masih dalam masa jeda 60 detik. Silakan tunggu hitungan mundur selesai.',
        )
      } else {
        setErrorMessage(
          error instanceof Error ? error.message : 'Gagal memperbarui lowongan.',
        )
      }
    } finally {
      const nextCooldownUntil = Date.now() + REFRESH_COOLDOWN_MS
      setRefreshCooldownUntil(nextCooldownUntil)
      setRefreshCooldownSeconds(Math.ceil(REFRESH_COOLDOWN_MS / 1000))
      try {
        window.sessionStorage.setItem(
          REFRESH_COOLDOWN_STORAGE_KEY,
          String(nextCooldownUntil),
        )
      } catch {
        // ignore storage errors
      }
      setIsRefreshing(false)
    }
  }

  const handleStatusChange = async (id: number, status: JobStatus) => {
    setErrorMessage(null)
    setUpdatingIds((current) => [...current, id])

    try {
      const updatedJob = await updateJobStatus(id, status)
      setJobs((current) =>
        current.map((job) => (job.id === id ? updatedJob : job)),
      )
      setPageInput(null)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Status lowongan gagal diperbarui.',
      )
    } finally {
      setUpdatingIds((current) => current.filter((item) => item !== id))
    }
  }

  const handleRetryExtraction = async (id: number) => {
    setErrorMessage(null)
    setRetryingExtractionIds((current) => [...current, id])

    try {
      const updatedJob = await retryJobExtraction(id)
      setJobs((current) =>
        current.map((job) => (job.id === id ? updatedJob : job)),
      )
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Ekstraksi ulang lowongan gagal.',
      )
    } finally {
      setRetryingExtractionIds((current) =>
        current.filter((item) => item !== id),
      )
    }
  }

  const handlePageJump = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const requestedPage = Number(pageInput ?? displayedPage)

    if (
      !Number.isInteger(requestedPage) ||
      requestedPage < 1 ||
      requestedPage > pageCount
    ) {
      setPageInput(null)
      return
    }

    changePage(requestedPage)
  }

  const handleOpenProfile = async () => {
    setProfileError(null)
    setProfileNotice(null)
    if (!profile) {
      try {
        const loaded = await getProfile()
        setProfile(loaded)
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Gagal memuat profil CV.',
        )
        return
      }
    }
    setIsProfileOpen(true)
  }

  const handleSaveProfile = async (updatedProfile: CandidateProfile) => {
    setIsSavingProfile(true)
    setProfileError(null)
    try {
      const saved = await updateProfile(updatedProfile)
      setProfile(saved)
      setIsProfileOpen(false)
      setProfileNotice(
        'Profil CV diperbarui. Lowongan baru atau ekstraksi ulang berikutnya akan memakai profil ini.',
      )
    } catch (error) {
      setProfileError(
        error instanceof Error ? error.message : 'Gagal menyimpan profil CV.',
      )
    } finally {
      setIsSavingProfile(false)
    }
  }

  const navigateTo = useCallback((page: AppPage, nextCareerTab?: CareerTab) => {
    const resolvedCareerTab = nextCareerTab ?? careerTab
    setActivePage(page)
    if (nextCareerTab) {
      setCareerTab(nextCareerTab)
    }
    const targetPath = toRoutePath(page, resolvedCareerTab)
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath)
    }
  }, [careerTab])

  useEffect(() => {
    const handlePopState = () => {
      const next = parseRoute(window.location.pathname)
      setActivePage(next.page)
      setCareerTab(next.careerTab)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const handleOpenCoverLetter = (prefill: CoverLetterPrefill) => {
    setCoverLetterPrefill(prefill)
    setCoverLetterKey((current) => current + 1)
    navigateTo('cover-letter')
  }

  const handleAskAssistant = (context: AssistantContextRef) => {
    setAssistantContext(context)
    setAssistantKey((current) => current + 1)
    navigateTo('assistant')
  }

  const handleOpenReset = () => {
    setResetError(null)
    setIsResetOpen(true)
  }

  const handleOpenTargets = async () => {
    setTargetsError(null)
    if (!targetPrefs) {
      try {
        setTargetPrefs(await getJobTargetPreferences())
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Gagal memuat target kerja.',
        )
        return
      }
    }
    setIsTargetsOpen(true)
  }

  const handleSaveTargetSelection = async (
    selectedTargetIds: number[],
    selectedMajorIds: number[],
    educationLevels: string[],
  ) => {
    setIsSavingTargets(true)
    setTargetsError(null)
    try {
      const updated = await updateJobTargetSelection({
        selectedTargetIds,
        selectedMajorIds,
        educationLevels,
      })
      setTargetPrefs(updated)
      setIsTargetsOpen(false)
      setProfileNotice(
        'Target kerja diperbarui. Klik Refresh Loker untuk menarik lowongan sesuai target baru.',
      )
    } catch (error) {
      setTargetsError(
        error instanceof Error ? error.message : 'Gagal menyimpan target kerja.',
      )
    } finally {
      setIsSavingTargets(false)
    }
  }

  const handleCreateCustomTarget = async (
    name: string,
    category: string,
    keywords: string[],
  ) => {
    setIsSavingTargets(true)
    setTargetsError(null)
    try {
      const updated = await createCustomTarget({
        name,
        category,
        keywords,
        selectImmediately: true,
      })
      setTargetPrefs(updated)
    } catch (error) {
      setTargetsError(
        error instanceof Error ? error.message : 'Gagal menambah custom target.',
      )
    } finally {
      setIsSavingTargets(false)
    }
  }

  const handleDeleteCustomTarget = async (id: number) => {
    setIsSavingTargets(true)
    setTargetsError(null)
    try {
      setTargetPrefs(await deleteCustomTarget(id))
    } catch (error) {
      setTargetsError(
        error instanceof Error ? error.message : 'Gagal menghapus custom target.',
      )
    } finally {
      setIsSavingTargets(false)
    }
  }

  const handleCreateCustomMajor = async (name: string, aliases: string[]) => {
    setIsSavingTargets(true)
    setTargetsError(null)
    try {
      const updated = await createCustomMajor({
        name,
        aliases,
        selectImmediately: true,
      })
      setTargetPrefs(updated)
    } catch (error) {
      setTargetsError(
        error instanceof Error ? error.message : 'Gagal menambah custom jurusan.',
      )
    } finally {
      setIsSavingTargets(false)
    }
  }

  const handleDeleteCustomMajor = async (id: number) => {
    setIsSavingTargets(true)
    setTargetsError(null)
    try {
      setTargetPrefs(await deleteCustomMajor(id))
    } catch (error) {
      setTargetsError(
        error instanceof Error ? error.message : 'Gagal menghapus custom jurusan.',
      )
    } finally {
      setIsSavingTargets(false)
    }
  }

  const handleResetJobs = async (request: ResetJobsRequest) => {
    setIsResetting(true)
    setResetError(null)

    try {
      const result = await resetJobs(request)
      await loadJobs()
      if (result.refreshStateReset) {
        setLastRefresh(null)
        setRefreshResult(null)
      }
      setIsResetOpen(false)
      setProfileNotice(
        `Reset selesai: ${result.deletedJobsCount} lowongan dihapus${
          result.refreshStateReset ? ' dan checkpoint waktu direset' : ''
        }.`,
      )
    } catch (error) {
      setResetError(
        error instanceof Error ? error.message : 'Gagal menjalankan reset.',
      )
    } finally {
      setIsResetting(false)
    }
  }

  return (
    <div className="app-shell">
      <Header
        activePage={activePage}
        onPageChange={(page) => navigateTo(page)}
        lastRefresh={lastRefresh}
        isRefreshing={isRefreshing}
        refreshCooldownSeconds={refreshCooldownSeconds}
        onRefresh={handleRefresh}
        onOpenProfile={handleOpenProfile}
        onOpenTargets={handleOpenTargets}
        onOpenReset={handleOpenReset}
      />
      <main className="main-content">
        {activePage === 'dashboard' ? (
          <Dashboard
            jobs={jobs}
            onOpenCareerTracker={() => navigateTo('career', 'applied')}
            onAskAssistant={handleAskAssistant}
          />
        ) : activePage === 'career' ? (
          <CareerTracker
            activeTab={careerTab}
            onTabChange={(nextTab) => navigateTo('career', nextTab)}
            onCreateCoverLetter={handleOpenCoverLetter}
            onAskAssistant={handleAskAssistant}
          />
        ) : activePage === 'cover-letter' ? (
          <CoverLetterGenerator
            key={coverLetterKey}
            prefill={coverLetterPrefill}
          />
        ) : activePage === 'resume-checker' ? (
          <ResumeChecker onOpenCoverLetter={handleOpenCoverLetter} />
        ) : activePage === 'assistant' ? (
          <CareerAssistant
            key={assistantKey}
            initialContext={assistantContext}
          />
        ) : (
          <>
        <section className="page-intro" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">RUANG PENCARIAN KERJA</p>
            <h1 id="page-title">Lowongan IT</h1>
            <p className="page-description">
              Pantau peluang baru dan atur langkah berikutnya.
            </p>
          </div>
          {isMockApi && (
            <span className="demo-label">Mode demo · data simulasi</span>
          )}
        </section>

        {refreshResult && (
          <RefreshBanner
            message={refreshResult.message}
            newJobsCount={refreshResult.newJobsCount}
          />
        )}
        {profileNotice && (
          <div className="refresh-banner has-new-jobs" role="status">
            <span className="refresh-indicator" aria-hidden="true" />
            <p>{profileNotice}</p>
            <button
              className="button button-quiet"
              type="button"
              onClick={() => setProfileNotice(null)}
            >
              Tutup
            </button>
          </div>
        )}

        <StatusTabs
          activeStatus={activeStatus}
          counts={counts}
          onStatusChange={(status) => {
            setActiveStatus(status)
            changePage(1)
          }}
        />
        <JobFilters
          search={search}
          source={source}
          sortOrder={sortOrder}
          onSearchChange={(value) => {
            setSearch(value)
            changePage(1)
          }}
          onSourceChange={(value) => {
            setSource(value)
            changePage(1)
          }}
          onSortOrderChange={(value) => {
            setSortOrder(value)
            changePage(1)
          }}
        />

        {isLoading ? (
          <section className="loading-state" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <p>Memuat lowongan...</p>
          </section>
        ) : visibleJobs.length > 0 ? (
          <>
            <section className="job-list" aria-label="Daftar lowongan">
              {pageJobs.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  profileSkills={profile?.technicalSkills}
                  isUpdating={updatingIds.includes(job.id)}
                  isRetryingExtraction={retryingExtractionIds.includes(job.id)}
                  onRetryExtraction={handleRetryExtraction}
                  onStatusChange={handleStatusChange}
                  onCreateCoverLetter={handleOpenCoverLetter}
                  onAskAssistant={handleAskAssistant}
                />
              ))}
            </section>
            {pageCount > 1 && (
              <nav
                className="pagination"
                aria-label="Navigasi halaman lowongan"
              >
                <div className="pagination-main">
                  <div className="pagination-navigation">
                    <button
                      className="button button-secondary pagination-edge"
                      type="button"
                      disabled={displayedPage === 1}
                      onClick={() => changePage(1)}
                    >
                      Awal
                    </button>
                    <button
                      className="button button-secondary pagination-edge"
                      type="button"
                      disabled={displayedPage === 1}
                      onClick={() => changePage(displayedPage - 1)}
                    >
                      Sebelumnya
                    </button>
                    {paginationItems.map((item, index) =>
                      item === 'ellipsis' ? (
                        <span
                          className="pagination-ellipsis"
                          aria-hidden="true"
                          key={`ellipsis-${index}`}
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          className={`button button-secondary pagination-page${
                            item === displayedPage ? ' is-current' : ''
                          }`}
                          type="button"
                          aria-label={`Halaman ${item}`}
                          aria-current={
                            item === displayedPage ? 'page' : undefined
                          }
                          key={item}
                          onClick={() => changePage(item)}
                        >
                          {item}
                        </button>
                      ),
                    )}
                    <button
                      className="button button-secondary pagination-edge"
                      type="button"
                      disabled={displayedPage === pageCount}
                      onClick={() => changePage(displayedPage + 1)}
                    >
                      Berikutnya
                    </button>
                    <button
                      className="button button-secondary pagination-edge"
                      type="button"
                      disabled={displayedPage === pageCount}
                      onClick={() => changePage(pageCount)}
                    >
                      Akhir
                    </button>
                  </div>
                  <span className="pagination-summary" aria-live="polite">
                    Halaman {displayedPage} dari {pageCount}
                  </span>
                </div>
                <form className="pagination-jump" onSubmit={handlePageJump}>
                  <label>
                    <span className="field-label">Ke halaman</span>
                    <input
                      type="number"
                      min="1"
                      max={pageCount}
                      step="1"
                      required
                      value={pageInput ?? String(displayedPage)}
                      onChange={(event) => setPageInput(event.target.value)}
                    />
                  </label>
                  <button className="button button-secondary" type="submit">
                    Buka
                  </button>
                </form>
              </nav>
            )}
          </>
        ) : (
          <EmptyState
            hasSearch={Boolean(search.trim())}
            hasSourceFilter={source !== 'ALL'}
          />
        )}
          </>
        )}
      </main>
      <footer className="app-footer">
        <p>Kerja IT · © 2026 Joan Putra Feodora Lase (JLs3103)</p>
        <p>Lowongan terkurasi untuk langkah karier berikutnya.</p>
      </footer>
      {isProfileOpen && profile && (
        <ProfileModal
          profile={profile}
          isSaving={isSavingProfile}
          errorMessage={profileError}
          onClose={() => setIsProfileOpen(false)}
          onSave={handleSaveProfile}
        />
      )}
      {isResetOpen && (
        <ResetJobsModal
          counts={counts}
          lastRefresh={lastRefresh}
          isResetting={isResetting}
          errorMessage={resetError}
          onClose={() => setIsResetOpen(false)}
          onConfirm={handleResetJobs}
        />
      )}
      {isTargetsOpen && targetPrefs && (
        <JobTargetsModal
          key={`${targetPrefs.targets.length}-${targetPrefs.majors.length}`}
          preferences={targetPrefs}
          isSaving={isSavingTargets}
          errorMessage={targetsError}
          onClose={() => setIsTargetsOpen(false)}
          onSaveSelection={handleSaveTargetSelection}
          onCreateCustomTarget={handleCreateCustomTarget}
          onDeleteCustomTarget={handleDeleteCustomTarget}
          onCreateCustomMajor={handleCreateCustomMajor}
          onDeleteCustomMajor={handleDeleteCustomMajor}
        />
      )}
      {errorMessage && (
        <ConfirmDialog
          title="Terjadi Kesalahan"
          message={errorMessage}
          isAlertOnly
          onConfirm={() => setErrorMessage(null)}
          onCancel={() => setErrorMessage(null)}
        />
      )}
    </div>
  )
}

export default App

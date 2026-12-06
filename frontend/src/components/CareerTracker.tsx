import { useEffect, useMemo, useState, type DragEvent, type FormEvent, type MouseEvent } from 'react'
import {
  createApplication,
  createCareerSite,
  createOnGoingJob,
  deleteApplication,
  deleteCareerSite,
  deleteOnGoingJob,
  downloadApplicationsXlsx,
  getApplications,
  getCareerSites,
  getOnGoingJobs,
  moveOnGoingToApplied,
  recordApplicationFollowUp,
  reorderCareerSites,
  updateApplication,
  updateCareerSite,
} from '../services/careerApi'
import type { AssistantContextRef } from '../types/assistant'
import type { CoverLetterPrefill } from '../types/coverLetter'
import {
  FOLLOW_UP_THRESHOLD_DAYS,
  getDaysSince,
} from '../utils/dashboardMetrics'
import { ConfirmDialog } from './ConfirmDialog'
import type {
  ApplicationResult,
  CareerSite,
  JobApplication,
  OnGoingJob,
} from '../types/career'

export type CareerTab = 'applied' | 'ongoing' | 'sites'

const ITEMS_PER_PAGE = 20

const dateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const resultLabels: Record<ApplicationResult, string> = {
  InProgress: 'In Progress',
  Rejected: 'Rejected',
  Accepted: 'Accepted',
}

const statusPresets = [
  'Applied',
  'Screening',
  'HR Interview',
  'Technical Test',
  'User Interview',
  'Offering',
]

function toLocalDateTimeInput(isoString?: string): string {
  const date = isoString ? new Date(isoString) : new Date()
  const offsetMs = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16)
}

function formatDateTime(isoString: string | null): string {
  if (!isoString) return '-'
  return dateTimeFormatter.format(new Date(isoString))
}

function inferOnGoingSource(link: string, notes: string | null): string {
  if (notes?.trim()) return notes.trim()
  try {
    const host = new URL(link).hostname.toLocaleLowerCase()
    if (host.includes('disnakerja.com')) return 'Disnakerja'
    if (host.includes('bukajobs.com')) return 'Bukajobs'
    if (host.includes('browseloker.')) return 'BrowseLoker'
    if (host.includes('lokerblog.com')) return 'Loker Blog'
    if (host.includes('lokerbumn.com')) return 'LokerBUMN'
    if (host.includes('bersamabumn.com')) return 'BersamaBUMN'
    if (host.includes('openkerja.id')) return 'OpenKerja'
    if (host.includes('okejobs.com')) return 'OkeJobs'
    if (host.includes('infolokerkarawang123.com')) return 'Info Loker Karawang'
    if (host.includes('instagram.com')) return 'Instagram'
    if (host.includes('linkedin.com') || host.includes('lnkd.in')) return 'LinkedIn'
    if (host.includes('indeed.com')) return 'Indeed'
    if (host.includes('glints.com')) return 'Glints'
    if (host.includes('kalibrr.com')) return 'Kalibrr'
    if (host.includes('dealls.com')) return 'Dealls'
    if (host.includes('jobstreet.')) return 'JobStreet'
    if (host.includes('glassdoor.')) return 'Glassdoor'
    if (host.includes('pintarnya.com')) return 'Pintarnya'
    if (host.includes('cake.me') || host.includes('cakeresume.com')) return 'Cake'
    if (host.includes('techinasia.com')) return 'Tech in Asia'

    const parts = host.split('.').filter(Boolean)
    const prefixes = new Set([
      'www',
      'karir',
      'career',
      'careers',
      'jobs',
      'job',
      'rekrutmen',
      'recruitment',
      'join',
      'm',
    ])
    while (parts.length > 2 && prefixes.has(parts[0])) {
      parts.shift()
    }
    const brand = parts[0]
    if (brand) {
      return brand.length <= 3
        ? brand.toUpperCase()
        : brand[0].toUpperCase() + brand.slice(1)
    }
  } catch {
    // ignore invalid URL
  }
  return 'Bookmark Manual'
}

interface CareerTrackerProps {
  activeTab?: CareerTab
  onTabChange?: (tab: CareerTab) => void
  onCreateCoverLetter: (prefill: CoverLetterPrefill) => void
  onAskAssistant: (context: AssistantContextRef) => void
}

export function CareerTracker({
  activeTab: controlledTab,
  onTabChange,
  onCreateCoverLetter,
  onAskAssistant,
}: CareerTrackerProps) {
  const [internalTab, setInternalTab] = useState<CareerTab>('applied')
  const activeTab = controlledTab ?? internalTab
  const setActiveTab = (nextTab: CareerTab) => {
    setInternalTab(nextTab)
    onTabChange?.(nextTab)
  }
  const [applications, setApplications] = useState<JobApplication[]>([])
  const [onGoingJobs, setOnGoingJobs] = useState<OnGoingJob[]>([])
  const [careerSites, setCareerSites] = useState<CareerSite[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<{
    type: 'application' | 'ongoing' | 'site'
    id: number
    label: string
  } | null>(null)

  const [appliedCompanySearch, setAppliedCompanySearch] = useState('')
  const [appliedJobTitleSearch, setAppliedJobTitleSearch] = useState('')
  const [resultFilter, setResultFilter] = useState<ApplicationResult | 'ALL'>('ALL')
  const [appliedPage, setAppliedPage] = useState(1)
  const [appliedPageInput, setAppliedPageInput] = useState<string | null>(null)
  const [showAddApplied, setShowAddApplied] = useState(false)
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<number[]>([])
  const [followUpFormId, setFollowUpFormId] = useState<number | null>(null)
  const [followUpNoteDraft, setFollowUpNoteDraft] = useState('')

  const [newCompany, setNewCompany] = useState('')
  const [newJobTitle, setNewJobTitle] = useState('')
  const [newAppliedVia, setNewAppliedVia] = useState('Career Site')
  const [newAppliedLink, setNewAppliedLink] = useState('')
  const [newAppliedDate, setNewAppliedDate] = useState(() => toLocalDateTimeInput())
  const [newStatus, setNewStatus] = useState('Applied')
  const [newResult, setNewResult] = useState<ApplicationResult>('InProgress')
  const [newNotes, setNewNotes] = useState('')
  const [newNextInterviewAt, setNewNextInterviewAt] = useState('')
  const [editingNotesId, setEditingNotesId] = useState<number | null>(null)
  const [editingNotesDraft, setEditingNotesDraft] = useState('')
  const [editingInterviewDraft, setEditingInterviewDraft] = useState('')
  const [isSubmittingApplied, setIsSubmittingApplied] = useState(false)

  const [editingStatusId, setEditingStatusId] = useState<number | null>(null)
  const [editingStatusDraft, setEditingStatusDraft] = useState('')
  const [busyIds, setBusyIds] = useState<number[]>([])

  const [onGoingSearch, setOnGoingSearch] = useState('')
  const [showAddOnGoing, setShowAddOnGoing] = useState(false)
  const [ogCompany, setOgCompany] = useState('')
  const [ogJobTitle, setOgJobTitle] = useState('')
  const [ogLink, setOgLink] = useState('')
  const [ogNotes, setOgNotes] = useState('')
  const [isSubmittingOnGoing, setIsSubmittingOnGoing] = useState(false)

  const [siteSearch, setSiteSearch] = useState('')
  const [showAddSite, setShowAddSite] = useState(false)
  const [siteName, setSiteName] = useState('')
  const [siteUrl, setSiteUrl] = useState('')
  const [siteLastJob, setSiteLastJob] = useState('')
  const [siteDrafts, setSiteDrafts] = useState<Record<number, string>>({})
  const [isSubmittingSite, setIsSubmittingSite] = useState(false)
  const [editingSiteId, setEditingSiteId] = useState<number | null>(null)
  const [editingSiteName, setEditingSiteName] = useState('')
  const [editingSiteUrl, setEditingSiteUrl] = useState('')
  const [draggedSiteId, setDraggedSiteId] = useState<number | null>(null)
  const [dragOverSiteId, setDragOverSiteId] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([getApplications(), getOnGoingJobs(), getCareerSites()])
      .then(([apps, ongoing, sites]) => {
        if (!active) return
        setApplications(apps)
        setOnGoingJobs(ongoing)
        setCareerSites(sites)
        setSiteDrafts(
          Object.fromEntries(sites.map((s) => [s.id, s.lastJobUpdated ?? ''])),
        )
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Gagal memuat Career Tracker.',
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

  const filteredApplications = useMemo(() => {
    const companyQuery = appliedCompanySearch.trim().toLocaleLowerCase()
    const jobTitleQuery = appliedJobTitleSearch.trim().toLocaleLowerCase()
    return applications
      .filter((item) => resultFilter === 'ALL' || item.result === resultFilter)
      .filter((item) => {
        if (companyQuery && !item.company.toLocaleLowerCase().includes(companyQuery)) {
          return false
        }
        if (jobTitleQuery && !item.jobTitle.toLocaleLowerCase().includes(jobTitleQuery)) {
          return false
        }
        return true
      })
  }, [applications, appliedCompanySearch, appliedJobTitleSearch, resultFilter])

  const appliedPageCount = Math.max(
    1,
    Math.ceil(filteredApplications.length / ITEMS_PER_PAGE),
  )
  const safeAppliedPage = Math.min(appliedPage, appliedPageCount)
  const pagedApplications = useMemo(
    () =>
      filteredApplications.slice(
        (safeAppliedPage - 1) * ITEMS_PER_PAGE,
        safeAppliedPage * ITEMS_PER_PAGE,
      ),
    [filteredApplications, safeAppliedPage],
  )

  const filteredOnGoing = useMemo(() => {
    const query = onGoingSearch.trim().toLocaleLowerCase()
    if (!query) return onGoingJobs
    return onGoingJobs.filter((item) =>
      [item.company, item.jobTitle, item.notes ?? '']
        .join(' ')
        .toLocaleLowerCase()
        .includes(query),
    )
  }, [onGoingJobs, onGoingSearch])

  const filteredSites = useMemo(() => {
    const query = siteSearch.trim().toLocaleLowerCase()
    if (!query) return careerSites
    return careerSites.filter((item) =>
      [item.name, item.lastJobUpdated ?? '']
        .join(' ')
        .toLocaleLowerCase()
        .includes(query),
    )
  }, [careerSites, siteSearch])

  const canReorderSites = siteSearch.trim().length === 0

  const duplicateAppliedMatch = useMemo(() => {
    const company = newCompany.trim().toLocaleLowerCase()
    const title = newJobTitle.trim().toLocaleLowerCase()
    if (!company || !title) return null
    return (
      applications.find(
        (item) =>
          item.company.trim().toLocaleLowerCase() === company &&
          item.jobTitle.trim().toLocaleLowerCase() === title,
      ) ?? null
    )
  }, [applications, newCompany, newJobTitle])

  const duplicateOnGoingMatch = useMemo(() => {
    const company = ogCompany.trim().toLocaleLowerCase()
    const title = ogJobTitle.trim().toLocaleLowerCase()
    if (!company || !title) return null
    const inApplied = applications.find(
      (item) =>
        item.company.trim().toLocaleLowerCase() === company &&
        item.jobTitle.trim().toLocaleLowerCase() === title,
    )
    if (inApplied) {
      return `Sudah tercatat di Job Applied (${inApplied.status}, ${formatDateTime(inApplied.appliedDate)}).`
    }
    const inOnGoing = onGoingJobs.find(
      (item) =>
        item.company.trim().toLocaleLowerCase() === company &&
        item.jobTitle.trim().toLocaleLowerCase() === title,
    )
    if (inOnGoing) {
      return `Sudah ada di daftar On Going (${formatDateTime(inOnGoing.createdAt)}).`
    }
    return null
  }, [applications, ogCompany, ogJobTitle, onGoingJobs])

  const handleSiteDragStart = (event: DragEvent<HTMLElement>, siteId: number) => {
    if (!canReorderSites) {
      event.preventDefault()
      return
    }
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(siteId))
    const card = event.currentTarget.closest('.career-card')
    if (card instanceof HTMLElement) {
      event.dataTransfer.setDragImage(card, 24, 24)
    }
    setDraggedSiteId(siteId)
  }

  const handleSiteDragOver = (event: DragEvent<HTMLElement>, targetSiteId: number) => {
    if (!canReorderSites || draggedSiteId === null || draggedSiteId === targetSiteId) {
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (dragOverSiteId !== targetSiteId) {
      setDragOverSiteId(targetSiteId)
    }
  }

  const handleSiteDrop = async (event: DragEvent<HTMLElement>, targetSiteId: number) => {
    event.preventDefault()
    const sourceId = draggedSiteId
    setDraggedSiteId(null)
    setDragOverSiteId(null)

    if (!canReorderSites || sourceId === null || sourceId === targetSiteId) {
      return
    }

    const fromIndex = careerSites.findIndex((item) => item.id === sourceId)
    const toIndex = careerSites.findIndex((item) => item.id === targetSiteId)
    if (fromIndex === -1 || toIndex === -1) {
      return
    }

    const previousSites = careerSites
    const nextSites = [...careerSites]
    const [moved] = nextSites.splice(fromIndex, 1)
    nextSites.splice(toIndex, 0, moved)
    setCareerSites(nextSites)
    setErrorMessage(null)

    try {
      const saved = await reorderCareerSites(nextSites.map((item) => item.id))
      setCareerSites(saved)
    } catch (error: unknown) {
      setCareerSites(previousSites)
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menyimpan urutan Career Site.',
      )
    }
  }

  const handleSiteDragEnd = () => {
    setDraggedSiteId(null)
    setDragOverSiteId(null)
  }

  const changeAppliedPage = (page: number) => {
    setAppliedPage(page)
    setAppliedPageInput(null)
  }

  const handleAppliedPageJump = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const requestedPage = Number(appliedPageInput ?? safeAppliedPage)
    if (
      !Number.isInteger(requestedPage) ||
      requestedPage < 1 ||
      requestedPage > appliedPageCount
    ) {
      setAppliedPageInput(null)
      return
    }
    changeAppliedPage(requestedPage)
  }

  const markBusy = (id: number) => setBusyIds((prev) => [...prev, id])
  const unmarkBusy = (id: number) =>
    setBusyIds((prev) => prev.filter((item) => item !== id))

  const handleAddApplication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSubmittingApplied(true)
    setErrorMessage(null)

    try {
      const isoDate = new Date(newAppliedDate).toISOString()
      const created = await createApplication({
        company: newCompany,
        jobTitle: newJobTitle,
        appliedVia: newAppliedVia,
        appliedLink: newAppliedLink.trim() || null,
        appliedDate: isoDate,
        lastUpdated: isoDate,
        status: newStatus,
        result: newResult,
        notes: newNotes.trim() || null,
        nextInterviewAt: newNextInterviewAt
          ? new Date(newNextInterviewAt).toISOString()
          : null,
      })
      setApplications((prev) => [created, ...prev])
      setNewCompany('')
      setNewJobTitle('')
      setNewAppliedLink('')
      setNewAppliedDate(toLocalDateTimeInput())
      setNewStatus('Applied')
      setNewResult('InProgress')
      setNewNotes('')
      setNewNextInterviewAt('')
      setShowAddApplied(false)
      setAppliedPage(1)
      setNoticeMessage('Lamaran baru berhasil ditambahkan.')
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menambah lamaran.',
      )
    } finally {
      setIsSubmittingApplied(false)
    }
  }

  const handleSaveStatus = async (id: number) => {
    const trimmed = editingStatusDraft.trim()
    if (!trimmed) return
    markBusy(id)
    setErrorMessage(null)
    try {
      const updated = await updateApplication(id, { status: trimmed })
      setApplications((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
      setEditingStatusId(null)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal memperbarui status.',
      )
    } finally {
      unmarkBusy(id)
    }
  }


  const handleSaveNotesAndInterview = async (
    id: number,
    clearInterview = false,
  ) => {
    markBusy(id)
    setErrorMessage(null)
    try {
      const updated = await updateApplication(id, {
        notes: editingNotesDraft.trim(),
        nextInterviewAt:
          !clearInterview && editingInterviewDraft
            ? new Date(editingInterviewDraft).toISOString()
            : undefined,
        clearNextInterviewAt: clearInterview || !editingInterviewDraft,
      })
      setApplications((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
      setEditingNotesId(null)
      setNoticeMessage('Catatan & jadwal interview diperbarui.')
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan catatan lamaran.',
      )
    } finally {
      unmarkBusy(id)
    }
  }

  const handleResultChange = async (id: number, result: ApplicationResult) => {
    markBusy(id)
    setErrorMessage(null)
    try {
      const updated = await updateApplication(id, { result })
      setApplications((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal memperbarui result.',
      )
    } finally {
      unmarkBusy(id)
    }
  }


  const toggleHistory = (id: number) => {
    setExpandedHistoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleRecordFollowUp = async (id: number) => {
    markBusy(id)
    setErrorMessage(null)
    try {
      const updated = await recordApplicationFollowUp(id, followUpNoteDraft)
      setApplications((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
      setFollowUpFormId(null)
      setFollowUpNoteDraft('')
      setNoticeMessage('Follow-up berhasil dicatat.')
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal mencatat follow-up.',
      )
    } finally {
      unmarkBusy(id)
    }
  }


  const handleDeleteApplication = (item: JobApplication) => {
    setPendingDelete({
      type: 'application',
      id: item.id,
      label: `${item.jobTitle} di ${item.company}`,
    })
  }

  const handleAddOnGoing = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSubmittingOnGoing(true)
    setErrorMessage(null)
    try {
      const created = await createOnGoingJob({
        company: ogCompany,
        jobTitle: ogJobTitle,
        link: ogLink,
        notes: ogNotes.trim() || null,
      })
      setOnGoingJobs((prev) => [created, ...prev])
      setOgCompany('')
      setOgJobTitle('')
      setOgLink('')
      setOgNotes('')
      setShowAddOnGoing(false)
      setNoticeMessage('Lowongan ditambahkan ke daftar On Going.')
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menambah On Going.',
      )
    } finally {
      setIsSubmittingOnGoing(false)
    }
  }

  const handleMoveOnGoingToApplied = async (id: number) => {
    markBusy(id)
    setErrorMessage(null)
    try {
      const applied = await moveOnGoingToApplied(id)
      setOnGoingJobs((prev) => prev.filter((item) => item.id !== id))
      setApplications((prev) => [applied, ...prev])
      setNoticeMessage(
        `"${applied.jobTitle}" di ${applied.company} dipindahkan ke Job Applied.`,
      )
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal memindahkan ke Job Applied.',
      )
    } finally {
      unmarkBusy(id)
    }
  }


  const handleDeleteOnGoing = (item: OnGoingJob) => {
    setPendingDelete({
      type: 'ongoing',
      id: item.id,
      label: `${item.jobTitle} di ${item.company}`,
    })
  }

  const handleAddSite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSubmittingSite(true)
    setErrorMessage(null)
    try {
      const created = await createCareerSite({
        name: siteName,
        url: siteUrl,
        lastJobUpdated: siteLastJob.trim() || null,
      })
      setCareerSites((prev) => [...prev, created])
      setSiteDrafts((prev) => ({
        ...prev,
        [created.id]: created.lastJobUpdated ?? '',
      }))
      setSiteName('')
      setSiteUrl('')
      setSiteLastJob('')
      setShowAddSite(false)
      setNoticeMessage('Career Site berhasil ditambahkan.')
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menambah Career Site.',
      )
    } finally {
      setIsSubmittingSite(false)
    }
  }

  const handleSaveSiteProgress = async (id: number) => {
    markBusy(id)
    setErrorMessage(null)
    try {
      const updated = await updateCareerSite(id, {
        lastJobUpdated: siteDrafts[id] ?? '',
      })
      setCareerSites((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
      setNoticeMessage(`Catatan terakhir untuk "${updated.name}" disimpan.`)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menyimpan catatan situs.',
      )
    } finally {
      unmarkBusy(id)
    }
  }


  const handleStartEditSite = (site: CareerSite) => {
    setEditingSiteId(site.id)
    setEditingSiteName(site.name)
    setEditingSiteUrl(site.url)
  }

  const handleSaveSiteDetails = async (
    event: FormEvent<HTMLFormElement>,
    id: number,
  ) => {
    event.preventDefault()
    if (!editingSiteName.trim() || !editingSiteUrl.trim()) return

    markBusy(id)
    setErrorMessage(null)
    try {
      const updated = await updateCareerSite(id, {
        name: editingSiteName.trim(),
        url: editingSiteUrl.trim(),
      })
      setCareerSites((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
      setEditingSiteId(null)
      setNoticeMessage(`Career Site "${updated.name}" diperbarui.`)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal memperbarui Career Site.',
      )
    } finally {
      unmarkBusy(id)
    }
  }


  const handleDeleteSite = (site: CareerSite) => {
    setPendingDelete({
      type: 'site',
      id: site.id,
      label: site.name,
    })
  }

  const executePendingDelete = async () => {
    if (!pendingDelete) return
    const target = pendingDelete
    setPendingDelete(null)
    markBusy(target.id)
    setErrorMessage(null)
    try {
      if (target.type === 'application') {
        await deleteApplication(target.id)
        setApplications((prev) => prev.filter((item) => item.id !== target.id))
      } else if (target.type === 'ongoing') {
        await deleteOnGoingJob(target.id)
        setOnGoingJobs((prev) => prev.filter((item) => item.id !== target.id))
      } else {
        await deleteCareerSite(target.id)
        setCareerSites((prev) => prev.filter((item) => item.id !== target.id))
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menghapus data.',
      )
    } finally {
      unmarkBusy(target.id)
    }
  }

  return (
    <section aria-labelledby="career-title">
      <section className="page-intro">
        <div>
          <p className="eyebrow">PELACAKAN KARIER PRIBADI</p>
          <h1 id="career-title">Career Tracker</h1>
          <p className="page-description">
            Kelola riwayat lamaran, bookmark manual, dan daftar portal karier yang dipantau.
          </p>
        </div>
      </section>

      {noticeMessage && (
        <div className="refresh-banner has-new-jobs" role="status">
          <span className="refresh-indicator" aria-hidden="true" />
          <p>{noticeMessage}</p>
          <button
            className="button button-quiet"
            type="button"
            onClick={() => setNoticeMessage(null)}
          >
            Tutup
          </button>
        </div>
      )}

      <nav className="status-tabs" aria-label="Tab Career Tracker">
        {(
          [
            { tab: 'applied', label: 'Job Applied', href: '/career/applied', count: applications.length },
            { tab: 'ongoing', label: 'On Going', href: '/career/ongoing', count: onGoingJobs.length },
            { tab: 'sites', label: 'Career Site', href: '/career/sites', count: careerSites.length },
          ] as const
        ).map((item) => (
          <a
            key={item.tab}
            href={item.href}
            className={`status-tab${activeTab === item.tab ? ' is-active' : ''}`}
            aria-current={activeTab === item.tab ? 'page' : undefined}
            onClick={(event: MouseEvent<HTMLAnchorElement>) => {
              if (
                event.button === 0 &&
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
              ) {
                event.preventDefault()
                setActiveTab(item.tab)
              }
            }}
          >
            <span>{item.label}</span>
            <span className="status-count">{item.count}</span>
          </a>
        ))}
      </nav>

      {isLoading ? (
        <section className="loading-state" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <p>Memuat data Career Tracker...</p>
        </section>
      ) : activeTab === 'applied' ? (
        <div className="career-section">
          <div className="career-toolbar">
            <label className="search-field">
              <span className="field-label">Cari Perusahaan</span>
              <input
                type="search"
                value={appliedCompanySearch}
                placeholder="Nama perusahaan..."
                onChange={(e) => {
                  setAppliedCompanySearch(e.target.value)
                  setAppliedPage(1)
                }}
              />
            </label>
            <label className="search-field">
              <span className="field-label">Cari Job Title</span>
              <input
                type="search"
                value={appliedJobTitleSearch}
                placeholder="Posisi / job title..."
                onChange={(e) => {
                  setAppliedJobTitleSearch(e.target.value)
                  setAppliedPage(1)
                }}
              />
            </label>
            <label className="source-field">
              <span className="field-label">Result</span>
              <select
                value={resultFilter}
                onChange={(e) => {
                  setResultFilter(e.target.value as ApplicationResult | 'ALL')
                  setAppliedPage(1)
                }}
              >
                <option value="ALL">Semua Result</option>
                <option value="InProgress">In Progress</option>
                <option value="Accepted">Accepted</option>
                <option value="Rejected">Rejected</option>
              </select>
            </label>
            <div className="career-toolbar-action">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setErrorMessage(null)
                  void downloadApplicationsXlsx().catch((error: unknown) => {
                    setErrorMessage(
                      error instanceof Error
                        ? error.message
                        : 'Gagal mengunduh Excel.',
                    )
                  })
                }}
              >
                Export Excel (.xlsx)
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  setNewAppliedDate(toLocalDateTimeInput())
                  setShowAddApplied((prev) => !prev)
                }}
              >
                {showAddApplied ? 'Tutup Form' : '+ Tambah Lamaran'}
              </button>
            </div>
          </div>

          {showAddApplied && (
            <form className="career-form-card" onSubmit={handleAddApplication}>
              <h2>Tambah Lamaran Manual</h2>
              <div className="career-form-grid">
                <label className="profile-field">
                  <span className="field-label">Company</span>
                  <input
                    type="text"
                    required
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder="Contoh: PT Bank Central Asia Tbk"
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">Job Title</span>
                  <input
                    type="text"
                    required
                    value={newJobTitle}
                    onChange={(e) => setNewJobTitle(e.target.value)}
                    placeholder="Contoh: Full Stack Engineer"
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">Applied Via</span>
                  <input
                    type="text"
                    list="applied-via-presets"
                    required
                    value={newAppliedVia}
                    onChange={(e) => setNewAppliedVia(e.target.value)}
                  />
                  <datalist id="applied-via-presets">
                    <option value="Career Site" />
                    <option value="LinkedIn" />
                    <option value="Indeed" />
                    <option value="Glassdoor" />
                    <option value="Glints" />
                    <option value="Kalibrr" />
                    <option value="JobStreet" />
                  </datalist>
                </label>
                <label className="profile-field">
                  <span className="field-label">Applied Link</span>
                  <input
                    type="url"
                    value={newAppliedLink}
                    onChange={(e) => setNewAppliedLink(e.target.value)}
                    placeholder="https://..."
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">Applied Date (Tanggal & Jam)</span>
                  <input
                    type="datetime-local"
                    required
                    value={newAppliedDate}
                    onChange={(e) => setNewAppliedDate(e.target.value)}
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">Status</span>
                  <input
                    type="text"
                    list="status-presets"
                    required
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                  />
                  <datalist id="status-presets">
                    {statusPresets.map((preset) => (
                      <option value={preset} key={preset} />
                    ))}
                  </datalist>
                </label>
                <label className="profile-field">
                  <span className="field-label">Result</span>
                  <select
                    value={newResult}
                    onChange={(e) =>
                      setNewResult(e.target.value as ApplicationResult)
                    }
                  >
                    <option value="InProgress">In Progress</option>
                    <option value="Rejected">Rejected</option>
                    <option value="Accepted">Accepted</option>
                  </select>
                </label>
                <label className="profile-field">
                  <span className="field-label">
                    Jadwal Interview Berikutnya (Opsional)
                  </span>
                  <input
                    type="datetime-local"
                    value={newNextInterviewAt}
                    onChange={(e) => setNewNextInterviewAt(e.target.value)}
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">
                    Catatan / Kontak HR / Link Meeting (Opsional)
                  </span>
                  <input
                    type="text"
                    maxLength={1000}
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Contoh: HR Ibu Sari, Zoom link, ekspektasi gaji..."
                  />
                </label>
              </div>
              {duplicateAppliedMatch && (
                <p className="career-duplicate-warning" role="status">
                  Peringatan duplikat: {duplicateAppliedMatch.jobTitle} di{' '}
                  {duplicateAppliedMatch.company} sudah tercatat pada{' '}
                  {formatDateTime(duplicateAppliedMatch.appliedDate)} (Status:{' '}
                  {duplicateAppliedMatch.status}). Anda tetap bisa menyimpan jika
                  ini lowongan berbeda.
                </p>
              )}
              <div className="career-form-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setShowAddApplied(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={isSubmittingApplied}
                >
                  {isSubmittingApplied ? 'Menyimpan...' : 'Simpan Lamaran'}
                </button>
              </div>
            </form>
          )}

          <div className="career-list">
            {pagedApplications.map((item) => {
              const isBusy = busyIds.includes(item.id)
              const isEditingStatus = editingStatusId === item.id
              const isHistoryOpen = expandedHistoryIds.includes(item.id)
              const isFollowUpOpen = followUpFormId === item.id
              const historyItems = item.history ?? []
              const hasCreatedEntry = historyItems.some(
                (entry) => entry.eventType === 'Created',
              )
              const createdFallbackEntry = {
                id: item.id * 10,
                jobApplicationId: item.id,
                eventType: 'Created',
                status: 'Applied',
                result: 'InProgress' as ApplicationResult,
                note: null,
                occurredAt: item.appliedDate,
              }
              const timelineItems =
                historyItems.length > 0
                  ? hasCreatedEntry
                    ? historyItems
                    : [...historyItems, createdFallbackEntry]
                  : [
                      ...(item.result !== 'InProgress'
                        ? [
                            {
                              id: item.id * 10 + 2,
                              jobApplicationId: item.id,
                              eventType: 'ResultChanged',
                              status: item.status,
                              result: item.result,
                              note: null,
                              occurredAt: item.lastUpdated,
                            },
                          ]
                        : []),
                      ...(item.status !== 'Applied'
                        ? [
                            {
                              id: item.id * 10 + 1,
                              jobApplicationId: item.id,
                              eventType: 'StageChanged',
                              status: item.status,
                              result: 'InProgress' as ApplicationResult,
                              note: null,
                              occurredAt: item.lastUpdated,
                            },
                          ]
                        : []),
                      createdFallbackEntry,
                    ]
              const historyCount = timelineItems.length
              const needsFollowUp =
                item.result === 'InProgress' &&
                getDaysSince(item.lastUpdated) >= FOLLOW_UP_THRESHOLD_DAYS

              return (
                <article className="career-card" key={item.id}>
                  <div className="career-card-top">
                    <div className="career-card-badges">
                      <span className="source-label">{item.appliedVia}</span>
                      <span
                        className={`result-badge result-${item.result.toLowerCase()}`}
                      >
                        {resultLabels[item.result]}
                      </span>
                      {needsFollowUp && (
                        <span className="career-followup-badge">
                          Perlu Follow-Up
                        </span>
                      )}
                      {item.nextInterviewAt && (
                        <span className="career-interview-badge">
                          Interview: {formatDateTime(item.nextInterviewAt)}
                        </span>
                      )}
                    </div>
                    <div className="career-dates">
                      <span>Dilamar: {formatDateTime(item.appliedDate)}</span>
                      <span>Diperbarui: {formatDateTime(item.lastUpdated)}</span>
                    </div>
                  </div>

                  <div className="career-card-main">
                    <div>
                      <h2>{item.jobTitle}</h2>
                      <p className="company-name">{item.company}</p>
                      {item.notes && (
                        <p className="career-card-notes">Catatan: {item.notes}</p>
                      )}
                    </div>
                    {item.appliedLink && (
                      <a
                        className="button button-secondary"
                        href={item.appliedLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Buka Link
                      </a>
                    )}
                  </div>

                  <div className="career-card-controls">
                    <div className="career-status-control">
                      <span className="taxonomy-label">Status:</span>
                      {isEditingStatus ? (
                        <div className="inline-edit-group">
                          <input
                            type="text"
                            list="status-presets"
                            value={editingStatusDraft}
                            onChange={(e) => setEditingStatusDraft(e.target.value)}
                            disabled={isBusy}
                          />
                          <button
                            type="button"
                            className="button button-primary"
                            disabled={isBusy || !editingStatusDraft.trim()}
                            onClick={() => handleSaveStatus(item.id)}
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            className="button button-quiet"
                            disabled={isBusy}
                            onClick={() => setEditingStatusId(null)}
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="status-pill-button"
                          title="Klik untuk ubah status"
                          onClick={() => {
                            setEditingStatusId(item.id)
                            setEditingStatusDraft(item.status)
                          }}
                        >
                          {item.status} ✎
                        </button>
                      )}
                    </div>

                    <div className="career-right-controls">
                      <label className="result-select-label">
                        <span className="taxonomy-label">Result:</span>
                        <select
                          value={item.result}
                          disabled={isBusy}
                          onChange={(e) =>
                            handleResultChange(
                              item.id,
                              e.target.value as ApplicationResult,
                            )
                          }
                        >
                          <option value="InProgress">In Progress</option>
                          <option value="Rejected">Rejected</option>
                          <option value="Accepted">Accepted</option>
                        </select>
                      </label>
                      {item.result === 'InProgress' && (
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={isBusy}
                          onClick={() => {
                            setFollowUpFormId((prev) =>
                              prev === item.id ? null : item.id,
                            )
                            setFollowUpNoteDraft('')
                          }}
                        >
                          Sudah Follow-Up
                        </button>
                      )}
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={isBusy}
                        onClick={() => {
                          if (editingNotesId === item.id) {
                            setEditingNotesId(null)
                            return
                          }
                          setEditingNotesId(item.id)
                          setEditingNotesDraft(item.notes ?? '')
                          setEditingInterviewDraft(
                            item.nextInterviewAt
                              ? toLocalDateTimeInput(item.nextInterviewAt)
                              : '',
                          )
                        }}
                      >
                        Catatan / Jadwal
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => toggleHistory(item.id)}
                      >
                        {isHistoryOpen
                          ? 'Tutup Riwayat'
                          : `Riwayat (${historyCount})`}
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() =>
                          onAskAssistant({
                            jobApplicationId: item.id,
                            label: `${item.company} — ${item.jobTitle}`,
                          })
                        }
                      >
                        Tanya AI
                      </button>
                      <button
                        type="button"
                        className="button button-quiet"
                        disabled={isBusy}
                        onClick={() => handleDeleteApplication(item)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>

                  {editingNotesId === item.id && (
                    <form
                      className="dashboard-followup-form"
                      onSubmit={(event) => {
                        event.preventDefault()
                        void handleSaveNotesAndInterview(item.id, false)
                      }}
                    >
                      <input
                        type="text"
                        maxLength={1000}
                        value={editingNotesDraft}
                        onChange={(e) => setEditingNotesDraft(e.target.value)}
                        placeholder="Catatan lamaran, kontak HR, link meeting..."
                        disabled={isBusy}
                      />
                      <input
                        type="datetime-local"
                        aria-label="Jadwal interview berikutnya"
                        value={editingInterviewDraft}
                        onChange={(e) =>
                          setEditingInterviewDraft(e.target.value)
                        }
                        disabled={isBusy}
                      />
                      <button
                        type="submit"
                        className="button button-primary"
                        disabled={isBusy}
                      >
                        Simpan
                      </button>
                      {item.nextInterviewAt && (
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={isBusy}
                          onClick={() =>
                            void handleSaveNotesAndInterview(item.id, true)
                          }
                        >
                          Hapus Jadwal
                        </button>
                      )}
                      <button
                        type="button"
                        className="button button-quiet"
                        disabled={isBusy}
                        onClick={() => setEditingNotesId(null)}
                      >
                        Batal
                      </button>
                    </form>
                  )}

                  {isFollowUpOpen && (
                    <form
                      className="dashboard-followup-form"
                      onSubmit={(event) => {
                        event.preventDefault()
                        void handleRecordFollowUp(item.id)
                      }}
                    >
                      <input
                        type="text"
                        maxLength={500}
                        value={followUpNoteDraft}
                        onChange={(event) =>
                          setFollowUpNoteDraft(event.target.value)
                        }
                        placeholder="Catatan follow-up (opsional), mis. Follow-up via email HR"
                        disabled={isBusy}
                      />
                      <button
                        type="submit"
                        className="button button-primary"
                        disabled={isBusy}
                      >
                        Simpan Follow-Up
                      </button>
                      <button
                        type="button"
                        className="button button-quiet"
                        disabled={isBusy}
                        onClick={() => {
                          setFollowUpFormId(null)
                          setFollowUpNoteDraft('')
                        }}
                      >
                        Batal
                      </button>
                    </form>
                  )}

                  {isHistoryOpen && (
                    <div className="career-history-timeline">
                      {timelineItems.map((entry) => {
                        const eventLabel =
                          entry.eventType === 'FollowUp'
                            ? 'Follow-Up'
                            : entry.eventType === 'StageChanged'
                              ? 'Ubah Tahap'
                              : entry.eventType === 'ResultChanged'
                                ? 'Hasil'
                                : 'Dilamar'
                        const entryTitle =
                          entry.eventType === 'ResultChanged'
                            ? (resultLabels[entry.result] ?? entry.result)
                            : entry.status
                        const trimmedNote = entry.note?.trim() ?? ''
                        const displayNote =
                          trimmedNote &&
                          trimmedNote !== 'Lamaran dicatat' &&
                          !trimmedNote.startsWith('Status diperbarui ke ') &&
                          !trimmedNote.startsWith('Hasil diperbarui ke ')
                            ? trimmedNote
                            : null
                        return (
                          <div
                            className="career-history-item"
                            key={`${entry.id}-${entry.eventType}-${entry.occurredAt}`}
                          >
                            <span
                              className={`career-history-badge is-${entry.eventType.toLowerCase()}${
                                entry.eventType === 'ResultChanged'
                                  ? ` is-result-${entry.result.toLowerCase()}`
                                  : ''
                              }`}
                            >
                              {eventLabel}
                            </span>
                            <div className="career-history-body">
                              <strong>{entryTitle}</strong>
                              {displayNote && <span> — {displayNote}</span>}
                            </div>
                            <time className="career-history-time">
                              {formatDateTime(entry.occurredAt)}
                            </time>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </article>
              )
            })}
          </div>

          {appliedPageCount > 1 && (
            <nav className="pagination" aria-label="Paginasi Job Applied">
              <div className="pagination-main">
                <div className="pagination-navigation">
                  <button
                    type="button"
                    className="button button-secondary pagination-edge"
                    disabled={safeAppliedPage === 1}
                    onClick={() => changeAppliedPage(1)}
                  >
                    Awal
                  </button>
                  <button
                    type="button"
                    className="button button-secondary pagination-edge"
                    disabled={safeAppliedPage === 1}
                    onClick={() => changeAppliedPage(safeAppliedPage - 1)}
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    className="button button-secondary pagination-edge"
                    disabled={safeAppliedPage === appliedPageCount}
                    onClick={() => changeAppliedPage(safeAppliedPage + 1)}
                  >
                    Berikutnya
                  </button>
                  <button
                    type="button"
                    className="button button-secondary pagination-edge"
                    disabled={safeAppliedPage === appliedPageCount}
                    onClick={() => changeAppliedPage(appliedPageCount)}
                  >
                    Akhir
                  </button>
                </div>
                <span className="pagination-summary">
                  Halaman {safeAppliedPage} dari {appliedPageCount} ({filteredApplications.length} lamaran)
                </span>
              </div>
              <form className="pagination-jump" onSubmit={handleAppliedPageJump}>
                <label>
                  <span className="field-label">Ke halaman</span>
                  <input
                    type="number"
                    min="1"
                    max={appliedPageCount}
                    step="1"
                    required
                    value={appliedPageInput ?? String(safeAppliedPage)}
                    onChange={(event) => setAppliedPageInput(event.target.value)}
                  />
                </label>
                <button className="button button-secondary" type="submit">
                  Buka
                </button>
              </form>
            </nav>
          )}
        </div>
      ) : activeTab === 'ongoing' ? (
        <div className="career-section">
          <div className="career-toolbar">
            <label className="search-field">
              <span className="field-label">Cari bookmark On Going</span>
              <input
                type="search"
                value={onGoingSearch}
                placeholder="Perusahaan, posisi, atau catatan"
                onChange={(e) => setOnGoingSearch(e.target.value)}
              />
            </label>
            <div className="career-toolbar-action">
              <button
                type="button"
                className="button button-primary"
                onClick={() => setShowAddOnGoing((prev) => !prev)}
              >
                {showAddOnGoing ? 'Tutup Form' : '+ Tambah On Going'}
              </button>
            </div>
          </div>

          {showAddOnGoing && (
            <form className="career-form-card" onSubmit={handleAddOnGoing}>
              <h2>Tambah Bookmark On Going</h2>
              <div className="career-form-grid">
                <label className="profile-field">
                  <span className="field-label">Company</span>
                  <input
                    type="text"
                    required
                    value={ogCompany}
                    onChange={(e) => setOgCompany(e.target.value)}
                    placeholder="Contoh: PT Mayora Indah Tbk"
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">Job Title</span>
                  <input
                    type="text"
                    required
                    value={ogJobTitle}
                    onChange={(e) => setOgJobTitle(e.target.value)}
                    placeholder="Contoh: Fullstack Developer"
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">Link</span>
                  <input
                    type="url"
                    required
                    value={ogLink}
                    onChange={(e) => setOgLink(e.target.value)}
                    placeholder="https://www.instagram.com/p/..."
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">Catatan / Sumber (Opsional)</span>
                  <input
                    type="text"
                    value={ogNotes}
                    onChange={(e) => setOgNotes(e.target.value)}
                    placeholder="Contoh: Instagram / LinkedIn Post"
                  />
                </label>
              </div>
              {duplicateOnGoingMatch && (
                <p className="career-duplicate-warning" role="status">
                  Peringatan duplikat: {duplicateOnGoingMatch}
                </p>
              )}
              <div className="career-form-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setShowAddOnGoing(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={isSubmittingOnGoing}
                >
                  {isSubmittingOnGoing ? 'Menyimpan...' : 'Simpan Bookmark'}
                </button>
              </div>
            </form>
          )}

          <div className="career-list">
            {filteredOnGoing.map((item) => {
              const isBusy = busyIds.includes(item.id)
              return (
                <article className="career-card" key={item.id}>
                  <div className="career-card-top">
                    <span className="source-label">
                      {inferOnGoingSource(item.link, item.notes)}
                    </span>
                    <span className="career-dates">
                      Disimpan: {formatDateTime(item.createdAt)}
                    </span>
                  </div>
                  <div className="career-card-main">
                    <div>
                      <h2>{item.jobTitle}</h2>
                      <p className="company-name">{item.company}</p>
                    </div>
                    <div className="career-right-controls">
                      <a
                        className="button button-secondary"
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Buka Link
                      </a>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() =>
                          onCreateCoverLetter({
                            companyName: item.company,
                            jobTitle: item.jobTitle,
                          })
                        }
                      >
                        Cover Letter
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() =>
                          onAskAssistant({
                            onGoingJobId: item.id,
                            label: `${item.company} — ${item.jobTitle}`,
                          })
                        }
                      >
                        Tanya AI
                      </button>
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={isBusy}
                        onClick={() => handleMoveOnGoingToApplied(item.id)}
                      >
                        Tandai Dilamar
                      </button>
                      <button
                        type="button"
                        className="button button-quiet"
                        disabled={isBusy}
                        onClick={() => handleDeleteOnGoing(item)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="career-section">
          <div className="career-toolbar">
            <label className="search-field">
              <span className="field-label">Cari Career Site</span>
              <input
                type="search"
                value={siteSearch}
                placeholder="Nama portal, perusahaan, atau catatan terakhir"
                onChange={(e) => setSiteSearch(e.target.value)}
              />
            </label>
            <div className="career-toolbar-action">
              <button
                type="button"
                className="button button-primary"
                onClick={() => setShowAddSite((prev) => !prev)}
              >
                {showAddSite ? 'Tutup Form' : '+ Tambah Career Site'}
              </button>
            </div>
          </div>

          {showAddSite && (
            <form className="career-form-card" onSubmit={handleAddSite}>
              <h2>Tambah Career Site Pantauan</h2>
              <div className="career-form-grid">
                <label className="profile-field">
                  <span className="field-label">Nama / Portal</span>
                  <input
                    type="text"
                    required
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder="Contoh: Glints - Full Stack Developer"
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">URL Career Site</span>
                  <input
                    type="url"
                    required
                    value={siteUrl}
                    onChange={(e) => setSiteUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </label>
                <label className="profile-field">
                  <span className="field-label">Last Job Updated (Opsional)</span>
                  <input
                    type="text"
                    value={siteLastJob}
                    onChange={(e) => setSiteLastJob(e.target.value)}
                    placeholder="Lowongan terakhir yang dilihat"
                  />
                </label>
              </div>
              {duplicateOnGoingMatch && (
                <p className="career-duplicate-warning" role="status">
                  Peringatan duplikat: {duplicateOnGoingMatch}
                </p>
              )}
              <div className="career-form-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setShowAddSite(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={isSubmittingSite}
                >
                  {isSubmittingSite ? 'Menyimpan...' : 'Simpan Career Site'}
                </button>
              </div>
            </form>
          )}

          <div className="career-list">
            {filteredSites.map((site) => {
              const isBusy = busyIds.includes(site.id)
              const draft = siteDrafts[site.id] ?? ''
              const hasChanged = draft !== (site.lastJobUpdated ?? '')

              return (
                <article
                  className={[
                    'career-card',
                    draggedSiteId === site.id ? 'is-dragging' : '',
                    dragOverSiteId === site.id ? 'is-drag-over' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  key={site.id}
                  onDragOver={(e) => handleSiteDragOver(e, site.id)}
                  onDrop={(e) => handleSiteDrop(e, site.id)}
                >
                  <div className="career-card-main">
                    <div className="career-site-title-row">
                      {canReorderSites && (
                        <span
                          className="career-drag-handle"
                          draggable
                          aria-label={`Seret untuk mengubah urutan ${site.name}`}
                          title="Seret untuk mengubah urutan"
                          onDragStart={(e) => handleSiteDragStart(e, site.id)}
                          onDragEnd={handleSiteDragEnd}
                        >
                          ⋮⋮
                        </span>
                      )}
                      <div>
                        <h2>{site.name}</h2>
                        {site.lastCheckedAt && (
                          <p className="company-name">
                            Terakhir dicek: {formatDateTime(site.lastCheckedAt)}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="career-right-controls">
                      <a
                        className="button button-secondary"
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Buka Situs
                      </a>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={isBusy}
                        onClick={() =>
                          editingSiteId === site.id
                            ? setEditingSiteId(null)
                            : handleStartEditSite(site)
                        }
                      >
                        {editingSiteId === site.id ? 'Tutup Edit' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        className="button button-quiet"
                        disabled={isBusy}
                        onClick={() => handleDeleteSite(site)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                  {editingSiteId === site.id && (
                    <form
                      className="career-form-card"
                      onSubmit={(e) => handleSaveSiteDetails(e, site.id)}
                    >
                      <div className="career-form-grid">
                        <label className="profile-field">
                          <span className="field-label">Nama / Portal</span>
                          <input
                            type="text"
                            required
                            disabled={isBusy}
                            value={editingSiteName}
                            onChange={(e) => setEditingSiteName(e.target.value)}
                          />
                        </label>
                        <label className="profile-field">
                          <span className="field-label">URL Career Site</span>
                          <input
                            type="url"
                            required
                            disabled={isBusy}
                            value={editingSiteUrl}
                            onChange={(e) => setEditingSiteUrl(e.target.value)}
                          />
                        </label>
                      </div>
                      <div className="career-form-actions">
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={isBusy}
                          onClick={() => setEditingSiteId(null)}
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          className="button button-primary"
                          disabled={isBusy}
                        >
                          Simpan Perubahan
                        </button>
                      </div>
                    </form>
                  )}
                  <div className="site-progress-row">
                    <label className="site-progress-input">
                      <span className="taxonomy-label">Last Job Updated</span>
                      <input
                        type="text"
                        value={draft}
                        disabled={isBusy}
                        placeholder="Catat lowongan terakhir yang dilihat di situs ini"
                        onChange={(e) =>
                          setSiteDrafts((prev) => ({
                            ...prev,
                            [site.id]: e.target.value,
                          }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={isBusy || !hasChanged}
                      onClick={() => handleSaveSiteProgress(site.id)}
                    >
                      Simpan
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Konfirmasi Hapus"
          message={`Yakin ingin menghapus "${pendingDelete.label}"? Tindakan ini tidak dapat dibatalkan.`}
          confirmLabel="Ya, Hapus"
          tone="danger"
          onConfirm={executePendingDelete}
          onCancel={() => setPendingDelete(null)}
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
    </section>
  )
}

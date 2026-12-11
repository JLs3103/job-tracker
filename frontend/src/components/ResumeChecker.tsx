import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react'
import { getAiStatus, getAssistantContexts } from '../services/assistantApi'
import {
  deleteResumeScan,
  downloadResumeDocx,
  downloadResumePdf,
  getResumeScanById,
  getResumeScanHistory,
  scanResume,
  updateResumeScanText,
} from '../services/resumeCheckerApi'
import type {
  AiProviderStatus,
  AssistantContextOption,
  AssistantLanguage,
} from '../types/assistant'
import type { CoverLetterPrefill } from '../types/coverLetter'
import type {
  ResumeEditorSuggestion,
  ResumeScanResponse,
  ResumeScanSummary,
  ResumeSkillMatchItem,
} from '../types/resumeChecker'
import { ResumeRadarChart } from './ResumeRadarChart'

interface AttachedImage {
  id: string
  file: File
  previewUrl: string
}

const MAX_IMAGES = 5
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function ScoreRing({ score }: { score: number }) {
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const dashOffset =
    circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference

  return (
    <div className="rc-score-ring" aria-label={`Match Score ${score}`}>
      <svg viewBox="0 0 84 84" width="84" height="84">
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="#e4ece7"
          strokeWidth="7"
        />
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke={score >= 75 ? '#15803d' : score >= 50 ? '#b45309' : '#b91c1c'}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 42 42)"
        />
      </svg>
      <span>{score}</span>
    </div>
  )
}

function SkillComparisonTable({
  title,
  items,
  addedSkills,
  onAddSkill,
}: {
  title: string
  items: ResumeSkillMatchItem[]
  addedSkills: string[]
  onAddSkill: (skill: string) => void
}) {
  if (items.length === 0) {
    return null
  }

  return (
    <div className="rc-skill-block">
      <h3>{title}</h3>
      <div className="rc-table-wrap">
        <table className="rc-skill-table">
          <thead>
            <tr>
              <th>Skill</th>
              <th>Job Description</th>
              <th>Your Resume</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const isAdded = addedSkills.some(
                (s) => s.toLowerCase() === item.skill.toLowerCase(),
              )
              const effectiveResumeCount = isAdded
                ? Math.max(1, item.resumeCount)
                : item.resumeCount
              const isMissing = effectiveResumeCount === 0
              return (
                <tr
                  key={`${item.skill}-${idx}`}
                  className={isMissing ? 'is-missing' : ''}
                >
                  <td>
                    <span
                      className={`rc-status-icon ${isMissing ? 'is-fail' : 'is-pass'}`}
                      aria-hidden="true"
                    >
                      {isMissing ? '✕' : '✓'}
                    </span>
                    <span>{item.skill}</span>
                    {item.required && (
                      <span className="rc-required-note"> (required)</span>
                    )}
                  </td>
                  <td>{item.jobCount}</td>
                  <td>{effectiveResumeCount}</td>
                  <td>
                    {isAdded ? (
                      <span className="rc-applied-tag">✓ Ditambahkan</span>
                    ) : isMissing ? (
                      <button
                        type="button"
                        className="button button-secondary rc-inline-btn"
                        onClick={() => onAddSkill(item.skill)}
                      >
                        + Tambah ke Resume
                      </button>
                    ) : (
                      <span className="rc-sec-preview">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const SECTION_HEADING_PATTERN =
  /\b(CERTIFICATIONS\s*&\s*TRAINING|PROFESSIONAL EXPERIENCE|ORGANIZATIONAL EXPERIENCE|TECHNICAL SKILLS|WORK EXPERIENCE|HARD SKILLS|CERTIFICATIONS|EDUCATION|EXPERIENCE|PROJECTS|ACHIEVEMENTS|SUMMARY|PROFILE|SKILLS|AWARDS)\b/g

function normalizeResumeLines(text: string): string[] {
  const raw = text.replace(/\r\n/g, '\n')
  const expanded: string[] = []

  for (const rawLine of raw.split('\n')) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      if (expanded.length > 0 && expanded[expanded.length - 1] !== '') {
        expanded.push('')
      }
      continue
    }

    // Break inline ALL-CAPS section headers and inline bullets onto their own lines
    const withBreaks = trimmed
      .replace(SECTION_HEADING_PATTERN, '\n$1\n')
      .replace(/\s+•\s+/g, '\n• ')

    for (const part of withBreaks.split('\n')) {
      const clean = part.trim()
      if (!clean) continue
      const isSectionHeader =
        clean.length <= 45 &&
        new RegExp(`^(${SECTION_HEADING_PATTERN.source})$`).test(clean)
      if (
        isSectionHeader &&
        expanded.length > 0 &&
        expanded[expanded.length - 1] !== ''
      ) {
        expanded.push('')
      }
      expanded.push(clean)
    }
  }

  return expanded
}

interface DiffLineItem {
  type: 'same' | 'del' | 'ins'
  text: string
}

function computeLineDiff(beforeLines: string[], afterLines: string[]): DiffLineItem[] {
  const m = beforeLines.length
  const n = afterLines.length
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  )

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] =
        beforeLines[i] === afterLines[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const result: DiffLineItem[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (beforeLines[i] === afterLines[j]) {
      result.push({ type: 'same', text: afterLines[j] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'del', text: beforeLines[i] })
      i++
    } else {
      result.push({ type: 'ins', text: afterLines[j] })
      j++
    }
  }
  while (i < m) {
    result.push({ type: 'del', text: beforeLines[i++] })
  }
  while (j < n) {
    result.push({ type: 'ins', text: afterLines[j++] })
  }
  return result
}

function computeWordDiff(beforeText: string, afterText: string): DiffLineItem[] {
  const a = beforeText.split(/(\s+)/)
  const b = afterText.split(/(\s+)/)
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  )

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] =
        a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const result: DiffLineItem[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: 'same', text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'del', text: a[i] })
      i++
    } else {
      result.push({ type: 'ins', text: b[j] })
      j++
    }
  }
  while (i < m) result.push({ type: 'del', text: a[i++] })
  while (j < n) result.push({ type: 'ins', text: b[j++] })
  return result
}

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1)
}

function textOverlapScore(a: string, b: string): number {
  const wordsA = tokenizeWords(a)
  const wordsB = new Set(tokenizeWords(b))
  if (wordsA.length === 0 || wordsB.size === 0) return 0
  let hits = 0
  for (const w of wordsA) {
    if (wordsB.has(w)) hits++
  }
  return hits / Math.min(wordsA.length, wordsB.size)
}

function applySuggestionToResume(
  currentText: string,
  suggestion: ResumeEditorSuggestion,
): string {
  const excerpt = suggestion.targetExcerpt?.trim() ?? ''
  const replacement = suggestion.suggestedReplacement.trim()

  // 1. Exact substring match
  if (excerpt && currentText.includes(excerpt)) {
    return currentText.replace(excerpt, replacement)
  }

  // 2. Whitespace-flexible regex match
  if (excerpt) {
    const escaped = excerpt
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+')
    const regex = new RegExp(escaped, 'i')
    if (regex.test(currentText)) {
      return currentText.replace(regex, replacement)
    }
  }

  // 3. Normalized line-level fuzzy match so edits happen in-place for clean Git diff
  const lines = normalizeResumeLines(currentText)
  const probe = excerpt || replacement
  let bestIdx = -1
  let bestScore = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const score = textOverlapScore(probe, line)
    if (score > bestScore) {
      bestScore = score
      bestIdx = i
    }
  }

  const threshold = excerpt ? 0.45 : 0.35
  if (bestIdx >= 0 && bestScore >= threshold) {
    const orig = lines[bestIdx]
    const hasBullet = /^[•\-*]\s+/.test(orig)
    const replHasBullet = /^[•\-*]\s+/.test(replacement)
    lines[bestIdx] =
      hasBullet && !replHasBullet ? `• ${replacement}` : replacement
    return lines.join('\n')
  }

  // 3b. Skills category prefix match (e.g. "Database Management:")
  if (suggestion.category.toLowerCase() === 'skills') {
    const colonIdx = replacement.indexOf(':')
    if (colonIdx > 2) {
      const prefix = replacement.slice(0, colonIdx + 1).toLowerCase()
      const skillIdx = lines.findIndex((l) =>
        l.replace(/^[•\-*]\s*/, '').toLowerCase().startsWith(prefix),
      )
      if (skillIdx >= 0) {
        const orig = lines[skillIdx]
        const hasBullet = /^[•\-*]\s+/.test(orig)
        const replHasBullet = /^[•\-*]\s+/.test(replacement)
        lines[skillIdx] =
          hasBullet && !replHasBullet ? `• ${replacement}` : replacement
        return lines.join('\n')
      }
    }
  }

  // 4. Fallback for Summary / Skills if AI omitted targetExcerpt
  if (
    suggestion.category.toLowerCase() === 'content' &&
    /summary|profile|tentang/i.test(suggestion.title)
  ) {
    const eduIdx = lines.findIndex((l) =>
      /^(EDUCATION|EXPERIENCE|PROFESSIONAL EXPERIENCE|SKILLS)\b/.test(l.trim()),
    )
    const summaryIdx = lines.findIndex(
      (l, i) =>
        i > 0 &&
        (eduIdx === -1 || i < eduIdx) &&
        l.trim().length > 40 &&
        !l.includes('@') &&
        !l.includes('http'),
    )
    if (summaryIdx >= 0) {
      lines[summaryIdx] = replacement
      return lines.join('\n')
    }
  }

  return `${lines.join('\n').trimEnd()}\n• ${replacement}`
}

interface ResumeCheckerProps {
  onOpenCoverLetter?: (prefill: CoverLetterPrefill) => void
}

export function ResumeChecker({ onOpenCoverLetter }: ResumeCheckerProps) {
  const [viewMode, setViewMode] = useState<'scan' | 'report' | 'history'>('scan')
  const [reportStep, setReportStep] = useState<'report' | 'resume'>('report')
  const [aiStatus, setAiStatus] = useState<AiProviderStatus | null>(null)
  const [contextOptions, setContextOptions] = useState<AssistantContextOption[]>([])
  const [selectedContextKey, setSelectedContextKey] = useState('')
  const [customTargetLabel, setCustomTargetLabel] = useState('')
  const [customJd, setCustomJd] = useState('')
  const [language, setLanguage] = useState<AssistantLanguage>('English')
  const [cvFile, setCvFile] = useState<File | null>(null)
  const [resumeTextFallback, setResumeTextFallback] = useState('')
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>([])
  const [isDraggingImage, setIsDraggingImage] = useState(false)
  const [isScanning, setIsScanning] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [activeScan, setActiveScan] = useState<ResumeScanResponse | null>(null)
  const [historyItems, setHistoryItems] = useState<ResumeScanSummary[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [initialResumeText, setInitialResumeText] = useState('')
  const [rawResumeText, setRawResumeText] = useState('')
  const [resumeDraft, setResumeDraft] = useState('')
  const [resumeUndoStack, setResumeUndoStack] = useState<string[]>([])
  const [appliedSuggestionIds, setAppliedSuggestionIds] = useState<string[]>([])
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<string[]>([])
  const [addedSkills, setAddedSkills] = useState<string[]>([])
  const [resumeViewMode, setResumeViewMode] = useState<'before' | 'diff' | 'after' | 'raw'>('after')
  const [isEditingRawText, setIsEditingRawText] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [isExportingResume, setIsExportingResume] = useState(false)

  const cvInputRef = useRef<HTMLInputElement | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const attachedImagesRef = useRef<AttachedImage[]>([])

  useEffect(() => {
    attachedImagesRef.current = attachedImages
  }, [attachedImages])

  useEffect(() => {
    return () => {
      for (const item of attachedImagesRef.current) {
        URL.revokeObjectURL(item.previewUrl)
      }
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([
      getAiStatus().catch(() => null),
      getAssistantContexts().catch(() => []),
      getResumeScanHistory().catch(() => []),
    ]).then(([status, contexts, history]) => {
      if (!active) return
      if (status) setAiStatus(status)
      setContextOptions(contexts)
      setHistoryItems(history)
    })
    return () => {
      active = false
    }
  }, [])

  const reloadHistory = async () => {
    setIsLoadingHistory(true)
    try {
      const items = await getResumeScanHistory()
      setHistoryItems(items)
    } finally {
      setIsLoadingHistory(false)
    }
  }

  const addImageFiles = (files: File[]) => {
    const validImages: AttachedImage[] = []
    let skippedReason: string | null = null

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        skippedReason = 'Hanya file gambar (PNG/JPG/WEBP) yang didukung.'
        continue
      }
      if (file.size > MAX_IMAGE_BYTES) {
        skippedReason = 'Ukuran setiap gambar maksimal 5 MB.'
        continue
      }
      if (attachedImages.length + validImages.length >= MAX_IMAGES) {
        skippedReason = `Maksimal ${MAX_IMAGES} gambar screenshot.`
        break
      }

      const fileName =
        file.name && file.name !== 'image.png'
          ? file.name
          : `screenshot-${Date.now()}-${validImages.length + 1}.png`
      const normalizedFile = new File([file], fileName, { type: file.type })
      validImages.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file: normalizedFile,
        previewUrl: URL.createObjectURL(normalizedFile),
      })
    }

    if (validImages.length > 0) {
      setAttachedImages((prev) => [...prev, ...validImages])
    }
    setErrorMessage(skippedReason)
  }

  const removeImage = (id: string) => {
    setAttachedImages((prev) => {
      const target = prev.find((item) => item.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((item) => item.id !== id)
    })
  }

  const handlePaste = (event: ClipboardEvent<HTMLFormElement>) => {
    const items = Array.from(event.clipboardData?.items ?? [])
    const pastedImages = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null)

    if (pastedImages.length > 0) {
      event.preventDefault()
      addImageFiles(pastedImages)
    }
  }

  const handleImageDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDraggingImage(false)
    if (isScanning) return
    const files = Array.from(event.dataTransfer.files ?? [])
    if (files.length > 0) addImageFiles(files)
  }

  const handleScanSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsScanning(true)
    setErrorMessage(null)

    const selectedOption = contextOptions.find(
      (item) => item.key === selectedContextKey,
    )

    try {
      const result = await scanResume({
        cvFile,
        resumeText: resumeTextFallback.trim() || undefined,
        jobPostingId:
          selectedOption?.kind === 'posting' ? selectedOption.id : undefined,
        jobApplicationId:
          selectedOption?.kind === 'application' ? selectedOption.id : undefined,
        onGoingJobId:
          selectedOption?.kind === 'ongoing' ? selectedOption.id : undefined,
        customJobDescription: customJd.trim() || undefined,
        targetLabel: customTargetLabel.trim() || undefined,
        language,
        images: attachedImages.map((item) => item.file),
      })
      const normalizedText = normalizeResumeLines(result.resumeText ?? '').join('\n')
      setActiveScan(result)
      setRawResumeText(result.resumeText ?? '')
      setInitialResumeText(normalizedText)
      setResumeDraft(normalizedText)
      setResumeUndoStack([])
      setAppliedSuggestionIds([])
      setDismissedSuggestionIds([])
      setAddedSkills([])
      setResumeViewMode('after')
      setSaveState('saved')
      setReportStep('report')
      setViewMode('report')
      void reloadHistory()
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal menganalisis resume.',
      )
    } finally {
      setIsScanning(false)
    }
  }

  const handleOpenHistoryItem = async (id: number) => {
    setErrorMessage(null)
    try {
      const detail = await getResumeScanById(id)
      const normalizedText = normalizeResumeLines(detail.resumeText ?? '').join('\n')
      setActiveScan(detail)
      setRawResumeText(detail.resumeText ?? '')
      setInitialResumeText(normalizedText)
      setResumeDraft(normalizedText)
      setResumeUndoStack([])
      setAppliedSuggestionIds([])
      setDismissedSuggestionIds([])
      setAddedSkills([])
      setResumeViewMode('after')
      setSaveState('saved')
      setReportStep('report')
      setViewMode('report')
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal memuat riwayat scan.',
      )
    }
  }

  const handleDeleteHistoryItem = async (id: number) => {
    try {
      await deleteResumeScan(id)
      setHistoryItems((prev) => prev.filter((item) => item.id !== id))
      if (activeScan?.id === id) {
        setActiveScan(null)
        setViewMode('history')
      }
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menghapus riwayat scan.',
      )
    }
  }

  const scrollToSection = (sectionId: string) => {
    document
      .getElementById(sectionId)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const persistResumeDraft = async (nextText: string) => {
    if (!activeScan) return
    setSaveState('saving')
    try {
      await updateResumeScanText(activeScan.id, nextText)
      setSaveState('saved')
    } catch {
      setSaveState('idle')
    }
  }

  const handleApplySuggestion = (suggestion: ResumeEditorSuggestion) => {
    setResumeUndoStack((prev) => [...prev.slice(-14), resumeDraft])
    const nextText = applySuggestionToResume(resumeDraft, suggestion)
    setResumeDraft(nextText)
    setAppliedSuggestionIds((prev) => [...prev, suggestion.id])
    void persistResumeDraft(nextText)
  }

  const handleApplyAllSuggestions = () => {
    const pending = editorSuggestions.filter(
      (s) =>
        !appliedSuggestionIds.includes(s.id) &&
        !dismissedSuggestionIds.includes(s.id),
    )
    if (pending.length === 0) return

    setResumeUndoStack((prev) => [...prev.slice(-14), resumeDraft])
    let nextText = resumeDraft
    for (const sug of pending) {
      nextText = applySuggestionToResume(nextText, sug)
    }
    setResumeDraft(nextText)
    setAppliedSuggestionIds((prev) => [
      ...prev,
      ...pending.map((s) => s.id),
    ])
    void persistResumeDraft(nextText)
  }

  const handleUndoResume = () => {
    if (resumeUndoStack.length === 0) return
    const previous = resumeUndoStack[resumeUndoStack.length - 1]
    setResumeUndoStack((prev) => prev.slice(0, -1))
    setResumeDraft(previous)
    void persistResumeDraft(previous)
  }

  const handleAddSkillToResume = (skill: string) => {
    const trimmed = skill.trim()
    if (!trimmed) return
    if (addedSkills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      return
    }

    setResumeUndoStack((prev) => [...prev.slice(-14), resumeDraft])
    const lines = resumeDraft.replace(/\r\n/g, '\n').split('\n')
    const skillHeaderIndex = lines.findIndex((line) =>
      /^(hard skills|technical skills|skills)\b/i.test(line.trim()),
    )

    let nextText: string
    if (skillHeaderIndex >= 0 && skillHeaderIndex + 1 < lines.length) {
      const targetLineIdx = skillHeaderIndex + 1
      const existingLine = lines[targetLineIdx].trim()
      lines[targetLineIdx] = existingLine
        ? `${lines[targetLineIdx].trimEnd()}, ${trimmed}`
        : `• ${trimmed}`
      nextText = lines.join('\n')
    } else {
      nextText = `${resumeDraft.trimEnd()}\n\nSkills\n• ${trimmed}`
    }

    setResumeDraft(nextText)
    setAddedSkills((prev) => [...prev, trimmed])
    void persistResumeDraft(nextText)
  }

  const handleJumpToCoverLetter = () => {
    if (!activeScan || !onOpenCoverLetter) return
    const parts = activeScan.targetLabel.split('/').map((s) => s.trim())
    const jobTitle = parts[0] || activeScan.targetLabel
    const companyName = parts[1] || ''
    onOpenCoverLetter({
      jobTitle,
      companyName,
    })
  }

  const report = activeScan?.report
  const editorSuggestions = report?.editorSuggestions ?? []
  const appliedPoints = editorSuggestions
    .filter((s) => appliedSuggestionIds.includes(s.id))
    .reduce((sum, s) => sum + s.points, 0)
  const liveMatchScore = report
    ? Math.min(100, report.matchScore + appliedPoints)
    : 0
  const remainingEditorCount = editorSuggestions.filter(
    (s) =>
      !appliedSuggestionIds.includes(s.id) &&
      !dismissedSuggestionIds.includes(s.id),
  ).length
  const remainingTotalSuggestions = report
    ? Math.max(
        0,
        report.totalSuggestions -
          appliedSuggestionIds.length -
          dismissedSuggestionIds.length,
      )
    : 0

  return (
    <section className="rc-workspace" aria-labelledby="rc-title">
      <div className="page-intro">
        <div>
          <p className="eyebrow">AI RESUME CHECKER</p>
          <h1 id="rc-title">Resume Checker &amp; ATS Report</h1>
          <p className="page-description">
            Analisis kecocokan CV PDF Anda terhadap target posisi dengan skor
            ATS, radar 5 kategori, tabel skill, format tanggal, dan kelengkapan
            section.
          </p>
        </div>
        <div className="career-right-controls">
          {aiStatus && (
            <span
              className={`ai-status-pill${
                aiStatus.geminiConfigured || aiStatus.ollamaReachable
                  ? ' is-ready'
                  : ' is-warn'
              }`}
            >
              AI: {aiStatus.activeMode}
            </span>
          )}
          <button
            type="button"
            className={`button ${
              viewMode === 'scan' ? 'button-primary' : 'button-secondary'
            }`}
            onClick={() => setViewMode('scan')}
          >
            + New Scan
          </button>
          <button
            type="button"
            className={`button ${
              viewMode === 'history' ? 'button-primary' : 'button-secondary'
            }`}
            onClick={() => {
              setViewMode('history')
              void reloadHistory()
            }}
          >
            Scan History ({historyItems.length})
          </button>
          {activeScan && viewMode !== 'report' && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setViewMode('report')}
            >
              Report Terakhir
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <p className="assistant-error" role="alert">
          {errorMessage}
        </p>
      )}

      {viewMode === 'scan' && (
        <form
          className="career-form-card"
          onSubmit={handleScanSubmit}
          onPaste={handlePaste}
        >
          <h2>Scan Resume Baru</h2>
          <div className="career-form-grid">
            <div className="profile-field">
              <span className="field-label">Upload CV (PDF, maks. 5 MB)</span>
              <div className="rc-cv-picker">
                <input
                  ref={cvInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="visually-hidden"
                  disabled={isScanning}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0] ?? null
                    setCvFile(file)
                  }}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={isScanning}
                  onClick={() => cvInputRef.current?.click()}
                >
                  {cvFile ? `PDF: ${cvFile.name}` : 'Pilih File CV (.pdf)'}
                </button>
                {cvFile && (
                  <button
                    type="button"
                    className="button button-quiet"
                    disabled={isScanning}
                    onClick={() => setCvFile(null)}
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>

            <label className="profile-field">
              <span className="field-label">
                Target Lowongan / Lamaran (Opsional)
              </span>
              <select
                value={selectedContextKey}
                disabled={isScanning}
                onChange={(e) => setSelectedContextKey(e.target.value)}
              >
                <option value="">-- Posisi Kustom / Isi JD Manual --</option>
                {contextOptions.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label} ({option.subtitle})
                  </option>
                ))}
              </select>
            </label>

            <label className="profile-field">
              <span className="field-label">
                Judul Posisi / Perusahaan (Opsional)
              </span>
              <input
                type="text"
                value={customTargetLabel}
                disabled={isScanning}
                placeholder="Contoh: IT (Fulltime Jakarta) / PT Sinergia"
                onChange={(e) => setCustomTargetLabel(e.target.value)}
              />
            </label>

            <label className="profile-field">
              <span className="field-label">Bahasa Report</span>
              <select
                value={language}
                disabled={isScanning}
                onChange={(e) =>
                  setLanguage(e.target.value as AssistantLanguage)
                }
              >
                <option value="English">English</option>
                <option value="Indonesian">Bahasa Indonesia</option>
              </select>
            </label>
          </div>

          {!cvFile && (
            <label className="profile-field">
              <span className="field-label">
                Atau Tempel Teks Resume (Jika tidak upload PDF)
              </span>
              <textarea
                rows={4}
                value={resumeTextFallback}
                disabled={isScanning}
                placeholder="Tempel isi teks CV Anda di sini jika belum sempat upload PDF..."
                onChange={(e) => setResumeTextFallback(e.target.value)}
              />
            </label>
          )}

          <label className="profile-field">
            <span className="field-label">
              Job Description{' '}
              {attachedImages.length > 0
                ? '(Opsional jika pakai screenshot)'
                : ''}
            </span>
            <textarea
              rows={4}
              value={customJd}
              disabled={isScanning}
              placeholder="Tempel Job Description di sini, atau Ctrl+V screenshot lowongan..."
              onChange={(e) => setCustomJd(e.target.value)}
            />
          </label>

          <div
            className={`cv-upload-box jd-dropzone${
              isDraggingImage ? ' is-dragging' : ''
            }`}
            onDragOver={(e) => {
              e.preventDefault()
              if (!isScanning) setIsDraggingImage(true)
            }}
            onDragLeave={() => setIsDraggingImage(false)}
            onDrop={handleImageDrop}
          >
            <div>
              <span className="field-label">
                Lampiran Screenshot Job Description ({attachedImages.length}/
                {MAX_IMAGES})
              </span>
              <p className="cv-upload-hint">
                Tekan Ctrl+V langsung setelah screenshot, tarik &amp; lepas
                gambar ke sini, atau pilih file (PNG/JPG/WEBP, maks. 5 MB/file).
              </p>
            </div>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="visually-hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                e.target.value = ''
                if (files.length > 0) addImageFiles(files)
              }}
              disabled={isScanning || attachedImages.length >= MAX_IMAGES}
            />
            <button
              type="button"
              className="button button-secondary"
              onClick={() => imageInputRef.current?.click()}
              disabled={isScanning || attachedImages.length >= MAX_IMAGES}
            >
              Pilih Gambar
            </button>
          </div>

          {attachedImages.length > 0 && (
            <div className="jd-image-list">
              {attachedImages.map((item) => (
                <div className="jd-image-chip" key={item.id}>
                  <img src={item.previewUrl} alt={item.file.name} />
                  <div className="jd-image-meta">
                    <span>{item.file.name}</span>
                    <button
                      type="button"
                      className="button button-quiet"
                      disabled={isScanning}
                      onClick={() => removeImage(item.id)}
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="career-form-actions">
            <button
              type="submit"
              className="button button-primary"
              disabled={isScanning}
            >
              {isScanning
                ? 'Menganalisis Resume & ATS...'
                : 'Scan Resume & Buat Report'}
            </button>
          </div>
        </form>
      )}

      {viewMode === 'history' && (
        <section className="dashboard-panel">
          <h2>Riwayat Scan Resume</h2>
          {isLoadingHistory ? (
            <p className="dashboard-empty-note">Memuat riwayat scan...</p>
          ) : historyItems.length === 0 ? (
            <p className="dashboard-empty-note">
              Belum ada riwayat scan. Klik &ldquo;+ New Scan&rdquo; untuk
              menganalisis CV pertama Anda.
            </p>
          ) : (
            <div className="dashboard-followup-list">
              {historyItems.map((item) => (
                <article className="dashboard-followup-item" key={item.id}>
                  <div className="dashboard-followup-row">
                    <div>
                      <strong>
                        {item.targetLabel} — Skor {item.matchScore}/100
                      </strong>
                      <p className="company-name">
                        File: {item.fileName} • {item.totalSuggestions} saran •{' '}
                        {dateFormatter.format(new Date(item.createdAt))} (
                        {item.providerUsed})
                      </p>
                    </div>
                    <div className="career-right-controls">
                      <button
                        type="button"
                        className="button button-primary"
                        onClick={() => void handleOpenHistoryItem(item.id)}
                      >
                        Buka Report
                      </button>
                      <button
                        type="button"
                        className="button button-quiet"
                        onClick={() => void handleDeleteHistoryItem(item.id)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {viewMode === 'report' && activeScan && report && (
        <div className="rc-step-shell">
          <div className="rc-stepper" role="tablist" aria-label="Tahapan Resume Checker">
            <button
              type="button"
              role="tab"
              aria-selected={reportStep === 'report'}
              className={`rc-step-tab${reportStep === 'report' ? ' is-active' : ''}`}
              onClick={() => setReportStep('report')}
            >
              <small>Step 1</small>
              <strong>Report</strong>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={reportStep === 'resume'}
              className={`rc-step-tab${reportStep === 'resume' ? ' is-active' : ''}`}
              onClick={() => setReportStep('resume')}
            >
              <small>Step 2</small>
              <strong>Resume</strong>
            </button>
            {onOpenCoverLetter && (
              <button
                type="button"
                className="rc-step-tab"
                onClick={handleJumpToCoverLetter}
              >
                <small>Step 3</small>
                <strong>Cover Letter</strong>
              </button>
            )}
          </div>

          {reportStep === 'resume' ? (
            <div className="rc-report-layout">
              <aside className="rc-sidebar">
                <div className="rc-sidebar-card is-scrollable">
                  <p className="rc-target-title">{activeScan.targetLabel}</p>
                  <div className="rc-score-header">
                    <ScoreRing score={liveMatchScore} />
                    <div>
                      <strong>{remainingEditorCount} saran edit tersisa</strong>
                      <p className="rc-ats-tip">
                        {report.totalSuggestions > editorSuggestions.length
                          ? `Dari ${report.totalSuggestions} temuan di Report — terapkan saran di bawah untuk meningkatkan skor ATS.`
                          : 'Terapkan saran di bawah untuk meningkatkan skor ATS.'}
                      </p>
                    </div>
                  </div>

                  {remainingEditorCount > 1 && (
                    <div className="rc-suggestion-toolbar">
                      <span className="dashboard-empty-note">
                        {remainingEditorCount} saran siap diterapkan
                      </span>
                      <button
                        type="button"
                        className="button button-primary rc-inline-btn"
                        onClick={handleApplyAllSuggestions}
                      >
                        Apply All
                      </button>
                    </div>
                  )}

                  <div className="rc-suggestion-list">
                    {editorSuggestions.length === 0 ? (
                      <p className="dashboard-empty-note">
                        Tidak ada saran rewrite otomatis untuk scan ini. Anda
                        tetap bisa mengedit teks resume secara langsung di kanan.
                      </p>
                    ) : (
                      editorSuggestions.map((sug) => {
                        const isApplied = appliedSuggestionIds.includes(sug.id)
                        const isDismissed = dismissedSuggestionIds.includes(
                          sug.id,
                        )
                        if (isDismissed) return null
                        return (
                          <article
                            className={`rc-suggestion-card${
                              isApplied ? ' is-applied' : ''
                            }`}
                            key={sug.id}
                          >
                            <div className="rc-suggestion-head">
                              <span className="source-label">{sug.category}</span>
                              <span className="rc-points-badge">
                                +{sug.points} pts
                              </span>
                            </div>
                            <strong>{sug.title}</strong>
                            <p className="dashboard-empty-note">
                              {sug.description}
                            </p>
                            <p className="rc-suggestion-preview">
                              {sug.suggestedReplacement}
                            </p>
                            <div className="rc-suggestion-actions">
                              {isApplied ? (
                                <span className="rc-applied-tag">
                                  ✓ Applied
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="button button-primary"
                                    onClick={() => handleApplySuggestion(sug)}
                                  >
                                    Apply
                                  </button>
                                  <button
                                    type="button"
                                    className="button button-quiet"
                                    onClick={() =>
                                      setDismissedSuggestionIds((prev) => [
                                        ...prev,
                                        sug.id,
                                      ])
                                    }
                                  >
                                    Dismiss
                                  </button>
                                </>
                              )}
                            </div>
                          </article>
                        )
                      })
                    )}
                  </div>
                </div>
              </aside>

              <div className="rc-report-main">
                <section className="dashboard-panel">
                  <div className="rc-editor-toolbar">
                    <div className="career-right-controls">
                      <button
                        type="button"
                        className={`button ${
                          isEditingRawText ? 'button-primary' : 'button-secondary'
                        }`}
                        onClick={() => setIsEditingRawText((prev) => !prev)}
                      >
                        {isEditingRawText
                          ? 'Lihat Lembar A4'
                          : 'Edit Teks Manual'}
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={resumeUndoStack.length === 0}
                        onClick={handleUndoResume}
                      >
                        Undo
                      </button>
                      <div
                        className="rc-view-radios"
                        role="radiogroup"
                        aria-label="Mode pratinjau resume"
                      >
                        {(
                          [
                            ['before', 'Before'],
                            ['diff', 'Diff'],
                            ['after', 'After'],
                            ['raw', 'ATS Raw'],
                          ] as const
                        ).map(([mode, label]) => (
                          <label
                            key={mode}
                            className={`rc-view-radio${
                              resumeViewMode === mode ? ' is-active' : ''
                            }`}
                          >
                            <input
                              type="radio"
                              name="rc-resume-view-mode"
                              value={mode}
                              checked={resumeViewMode === mode}
                              onChange={() => setResumeViewMode(mode)}
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                      <span className="rc-save-indicator">
                        {saveState === 'saving'
                          ? 'Menyimpan...'
                          : saveState === 'saved'
                            ? '✓ Tersimpan'
                            : ''}
                      </span>
                    </div>
                    <div className="career-right-controls">
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={isExportingResume || !resumeDraft.trim()}
                        onClick={() => {
                          setIsExportingResume(true)
                          void downloadResumeDocx(
                            resumeDraft,
                            activeScan.fileName.replace(/\.pdf$/i, ''),
                          )
                            .catch((err: unknown) =>
                              setErrorMessage(
                                err instanceof Error
                                  ? err.message
                                  : 'Gagal download .docx.',
                              ),
                            )
                            .finally(() => setIsExportingResume(false))
                        }}
                      >
                        Download .docx
                      </button>
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={isExportingResume || !resumeDraft.trim()}
                        onClick={() => {
                          setIsExportingResume(true)
                          void downloadResumePdf(
                            resumeDraft,
                            activeScan.fileName.replace(/\.pdf$/i, ''),
                          )
                            .catch((err: unknown) =>
                              setErrorMessage(
                                err instanceof Error
                                  ? err.message
                                  : 'Gagal download .pdf.',
                              ),
                            )
                            .finally(() => setIsExportingResume(false))
                        }}
                      >
                        Download .pdf
                      </button>
                    </div>
                  </div>

                  {isEditingRawText ? (
                    <textarea
                      className="rc-editor-textarea"
                      rows={24}
                      value={resumeDraft}
                      onChange={(e) => {
                        setResumeDraft(e.target.value)
                        setSaveState('idle')
                      }}
                      onBlur={() => void persistResumeDraft(resumeDraft)}
                    />
                  ) : (
                    <div className="rc-a4-sheet" aria-label="Pratinjau dokumen resume A4">
                      {(() => {
                        const renderFormattedLine = (line: string, idx: number) => {
                          if (!line) {
                            return <div className="rc-a4-spacer" key={`sp-${idx}`} />
                          }
                          if (idx === 0 && line.length <= 80) {
                            return (
                              <h2 key={`ln-${idx}`} className="rc-a4-name">
                                {line}
                              </h2>
                            )
                          }
                          if (
                            idx === 1 &&
                            line.length <= 65 &&
                            !line.includes('@') &&
                            !line.includes('|') &&
                            !line.includes('http')
                          ) {
                            return (
                              <p key={`ln-${idx}`} className="rc-a4-role">
                                {line}
                              </p>
                            )
                          }
                          const isBullet =
                            line.startsWith('•') ||
                            line.startsWith('- ') ||
                            line.startsWith('* ')
                          if (isBullet) {
                            const bulletText = line.replace(/^[•\-*]\s*/, '')
                            return (
                              <div key={`ln-${idx}`} className="rc-a4-bullet">
                                <span aria-hidden="true">•</span>
                                <span>{bulletText}</span>
                              </div>
                            )
                          }
                          const isHeading =
                            idx > 1 &&
                            line.length <= 45 &&
                            !line.includes('@') &&
                            !line.includes('|') &&
                            !line.includes('http') &&
                            !/[.,;]$/.test(line)
                          if (isHeading) {
                            return (
                              <h3 key={`ln-${idx}`} className="rc-a4-section">
                                {line}
                              </h3>
                            )
                          }
                          return (
                            <p key={`ln-${idx}`} className="rc-a4-line">
                              {line}
                            </p>
                          )
                        }

                        if (resumeViewMode === 'raw') {
                          return (
                            <div className="rc-ats-raw-wrap">
                              <p className="rc-diff-empty-note">
                                Simulasi urutan teks mentah persis seperti yang
                                dibaca oleh parser teks ATS dari file PDF Anda.
                              </p>
                              <pre className="rc-ats-raw-view">
                                {rawResumeText || resumeDraft}
                              </pre>
                            </div>
                          )
                        }

                        if (resumeViewMode === 'diff') {
                          const beforeLines = normalizeResumeLines(initialResumeText)
                          const afterLines = normalizeResumeLines(resumeDraft)
                          const diffItems = computeLineDiff(beforeLines, afterLines)
                          const hasChanges = diffItems.some((d) => d.type !== 'same')

                          const nodes: React.ReactNode[] = []
                          if (!hasChanges) {
                            nodes.push(
                              <p className="rc-diff-empty-note" key="diff-empty">
                                Belum ada perbedaan antara versi Before dan After pada sesi ini. Klik Apply pada saran di kiri atau edit teks untuk melihat diff.
                              </p>,
                            )
                          }

                          for (let i = 0; i < diffItems.length; i++) {
                            const item = diffItems[i]
                            if (item.type === 'same') {
                              nodes.push(renderFormattedLine(item.text, i))
                              continue
                            }

                            // Collect consecutive del + ins runs so modified lines show word-level diffs
                            const dels: string[] = []
                            const ins: string[] = []
                            while (i < diffItems.length && diffItems[i].type === 'del') {
                              dels.push(diffItems[i].text)
                              i++
                            }
                            while (i < diffItems.length && diffItems[i].type === 'ins') {
                              ins.push(diffItems[i].text)
                              i++
                            }
                            i--

                            const pairCount = Math.min(dels.length, ins.length)
                            for (let p = 0; p < pairCount; p++) {
                              const wordDiff = computeWordDiff(dels[p], ins[p])
                              nodes.push(
                                <div
                                  key={`diff-del-${i}-${p}`}
                                  className="rc-diff-line rc-diff-del"
                                >
                                  <span className="rc-diff-sign" aria-hidden="true">
                                    -
                                  </span>
                                  <span>
                                    {wordDiff
                                      .filter((w) => w.type !== 'ins')
                                      .map((w, wi) =>
                                        w.type === 'del' ? (
                                          <span key={wi} className="rc-diff-word-del">
                                            {w.text}
                                          </span>
                                        ) : (
                                          <span key={wi}>{w.text}</span>
                                        ),
                                      )}
                                  </span>
                                </div>,
                              )
                              nodes.push(
                                <div
                                  key={`diff-ins-${i}-${p}`}
                                  className="rc-diff-line rc-diff-ins"
                                >
                                  <span className="rc-diff-sign" aria-hidden="true">
                                    +
                                  </span>
                                  <span>
                                    {wordDiff
                                      .filter((w) => w.type !== 'del')
                                      .map((w, wi) =>
                                        w.type === 'ins' ? (
                                          <span key={wi} className="rc-diff-word-ins">
                                            {w.text}
                                          </span>
                                        ) : (
                                          <span key={wi}>{w.text}</span>
                                        ),
                                      )}
                                  </span>
                                </div>,
                              )
                            }
                            for (let d = pairCount; d < dels.length; d++) {
                              nodes.push(
                                <div
                                  key={`diff-del-extra-${i}-${d}`}
                                  className="rc-diff-line rc-diff-del"
                                >
                                  <span className="rc-diff-sign" aria-hidden="true">
                                    -
                                  </span>
                                  <span className="rc-diff-word-del">
                                    {dels[d] || '\u00A0'}
                                  </span>
                                </div>,
                              )
                            }
                            for (let a = pairCount; a < ins.length; a++) {
                              nodes.push(
                                <div
                                  key={`diff-ins-extra-${i}-${a}`}
                                  className="rc-diff-line rc-diff-ins"
                                >
                                  <span className="rc-diff-sign" aria-hidden="true">
                                    +
                                  </span>
                                  <span className="rc-diff-word-ins">
                                    {ins[a] || '\u00A0'}
                                  </span>
                                </div>,
                              )
                            }
                          }
                          return nodes
                        }

                        const sourceText =
                          resumeViewMode === 'before'
                            ? initialResumeText
                            : resumeDraft
                        return normalizeResumeLines(sourceText).map((line, idx) =>
                          renderFormattedLine(line, idx),
                        )
                      })()}
                    </div>
                  )}
                </section>
              </div>
            </div>
          ) : (
            <div className="rc-report-layout">
          <aside className="rc-sidebar">
            <div className="rc-sidebar-card">
              <p className="rc-target-title">{activeScan.targetLabel}</p>
              <p className="rc-file-meta">
                {activeScan.fileName} • {activeScan.providerUsed}
              </p>

              <div className="rc-score-header">
                <ScoreRing score={liveMatchScore} />
                <div>
                  <strong>{remainingTotalSuggestions} temuan</strong>
                  <p className="rc-ats-tip">
                    {editorSuggestions.length > 0
                      ? `${remainingEditorCount} saran edit otomatis tersedia di tab Resume. `
                      : ''}
                    Skor 75+ lebih berpeluang lolos ATS.
                  </p>
                </div>
              </div>

              <div className="rc-category-nav">
                {[
                  {
                    id: 'rc-sec-content',
                    label: 'Content',
                    color: '#2563eb',
                    data: report.contentScore,
                  },
                  {
                    id: 'rc-sec-skills',
                    label: 'Skills',
                    color: '#0d9488',
                    data: report.skillsScore,
                  },
                  {
                    id: 'rc-sec-format',
                    label: 'Format',
                    color: '#ea580c',
                    data: report.formatScore,
                  },
                  {
                    id: 'rc-sec-sections',
                    label: 'Sections',
                    color: '#e11d48',
                    data: report.sectionsScore,
                  },
                  {
                    id: 'rc-sec-style',
                    label: 'Style',
                    color: '#7c3aed',
                    data: report.styleScore,
                  },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className="rc-category-row"
                    onClick={() => scrollToSection(cat.id)}
                  >
                    <div className="rc-category-meta">
                      <strong>{cat.label}</strong>
                      <span>
                        {cat.data.suggestionCount === 0
                          ? '✓ Complete'
                          : `${cat.data.suggestionCount} suggestions`}
                      </span>
                    </div>
                    <div className="rc-category-track">
                      <div
                        className="rc-category-fill"
                        style={{
                          width: `${cat.data.score}%`,
                          background: cat.color,
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="button button-primary"
                onClick={() => setReportStep('resume')}
              >
                Edit Resume
              </button>
            </div>
          </aside>

          <div className="rc-report-main">
            <section className="dashboard-panel">
              <div className="rc-overview-head">
                <div>
                  <h2>Overview</h2>
                  <p className="rc-match-line">
                    Match Score: <strong>{liveMatchScore}</strong>
                  </p>
                </div>
              </div>
              <p className="rc-overview-summary">{report.overviewSummary}</p>

              <div className="rc-overview-grid">
                <div className="rc-radar-box">
                  <ResumeRadarChart
                    axes={[
                      {
                        label: 'Content',
                        score: report.contentScore.score,
                        color: '#2563eb',
                      },
                      {
                        label: 'Format',
                        score: report.formatScore.score,
                        color: '#ea580c',
                      },
                      {
                        label: 'Style',
                        score: report.styleScore.score,
                        color: '#7c3aed',
                      },
                      {
                        label: 'Sections',
                        score: report.sectionsScore.score,
                        color: '#e11d48',
                      },
                      {
                        label: 'Skills',
                        score: report.skillsScore.score,
                        color: '#0d9488',
                      },
                    ]}
                  />
                </div>

                <div className="rc-highlight-stack">
                  <div className="assistant-fit-box">
                    <h3>Highlights</h3>
                    <ul>
                      {report.highlights.map((item, idx) => (
                        <li key={`hl-${idx}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="assistant-fit-box is-gap">
                    <h3>Improvements</h3>
                    <ul>
                      {report.improvements.map((item, idx) => (
                        <li key={`imp-${idx}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </section>

            <section className="dashboard-panel" id="rc-sec-content">
              <h2>Content</h2>
              <div className="rc-summary-banner is-blue">
                <div>
                  <span>Measurable Result</span>
                  <strong>{report.measurableResultSuggestions.length}</strong>
                </div>
                <div>
                  <span>Spelling &amp; Grammar</span>
                  <strong className={report.spellingGrammarPass ? 'is-pass' : ''}>
                    {report.spellingGrammarPass ? 'PASS' : 'REVIEW'}
                  </strong>
                </div>
              </div>

              {report.measurableResultSuggestions.length > 0 && (
                <div className="rc-subcard is-warn">
                  <h3>
                    Measurable Result ({report.measurableResultSuggestions.length}{' '}
                    suggestions)
                  </h3>
                  <p className="dashboard-empty-note">
                    Add specific, measurable achievements to highlight the
                    impact of your work.
                  </p>
                  <div className="rc-quote-list">
                    {report.measurableResultSuggestions.map((line, idx) => {
                      const matchedSuggestion = editorSuggestions.find(
                        (s) =>
                          s.targetExcerpt &&
                          (line
                            .toLowerCase()
                            .includes(s.targetExcerpt.toLowerCase()) ||
                            s.targetExcerpt
                              .toLowerCase()
                              .includes(line.toLowerCase()) ||
                            textOverlapScore(line, s.targetExcerpt) >= 0.55),
                      )
                      const isApplied = matchedSuggestion
                        ? appliedSuggestionIds.includes(matchedSuggestion.id)
                        : false

                      return (
                        <div className="rc-quote-item" key={`mr-${idx}`}>
                          <p className="rc-quote-text">{line}</p>
                          <div className="rc-quote-actions">
                            {matchedSuggestion &&
                              (isApplied ? (
                                <span className="rc-applied-tag">
                                  ✓ Applied
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="button button-primary rc-inline-btn"
                                  onClick={() =>
                                    handleApplySuggestion(matchedSuggestion)
                                  }
                                >
                                  Apply Saran (+{matchedSuggestion.points} pts)
                                </button>
                              ))}
                            <button
                              type="button"
                              className="button button-secondary rc-inline-btn"
                              onClick={() => setReportStep('resume')}
                            >
                              Edit di Step 2
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              <div
                className={`rc-subcard ${
                  report.spellingGrammarPass ? 'is-pass' : 'is-warn'
                }`}
              >
                <h3>Spelling &amp; Grammar</h3>
                <p className="dashboard-empty-note">
                  {report.spellingGrammarNote}
                </p>
              </div>
            </section>

            <section className="dashboard-panel" id="rc-sec-skills">
              <h2>Skills</h2>
              <div className="rc-summary-banner is-teal">
                <div>
                  <span>Missing Hard Skills</span>
                  <strong>
                    {
                      report.hardSkills.filter(
                        (item) => item.required && item.resumeCount === 0,
                      ).length
                    }
                  </strong>
                </div>
                <div>
                  <span>Missing Soft Skills</span>
                  <strong>
                    {
                      report.softSkills.filter(
                        (item) => item.required && item.resumeCount === 0,
                      ).length
                    }
                  </strong>
                </div>
              </div>

              <SkillComparisonTable
                title="Hard Skills"
                items={report.hardSkills}
                addedSkills={addedSkills}
                onAddSkill={handleAddSkillToResume}
              />
              <SkillComparisonTable
                title="Soft Skills"
                items={report.softSkills}
                addedSkills={addedSkills}
                onAddSkill={handleAddSkillToResume}
              />
            </section>

            <section className="dashboard-panel" id="rc-sec-format">
              <h2>Format</h2>
              <div className="rc-summary-banner is-orange">
                <div>
                  <span>Date Formatting</span>
                  <strong>
                    {
                      report.dateChecks.filter(
                        (d) =>
                          !d.reverseChronological ||
                          !d.includesMonthYear ||
                          !d.avoidsExactDay ||
                          !d.atsFormat,
                      ).length
                    }
                  </strong>
                </div>
                <div>
                  <span>Resume Length</span>
                  <strong className={report.resumeLengthPass ? 'is-pass' : ''}>
                    {report.resumeLengthPass ? 'PASS' : 'REVIEW'}
                  </strong>
                </div>
                <div>
                  <span>Bullet Points</span>
                  <strong>
                    {report.bulletPointSuggestions.length === 0
                      ? 'PASS'
                      : report.bulletPointSuggestions.length}
                  </strong>
                </div>
              </div>

              {report.pdfLayoutAudit && (
                <div
                  className={`rc-subcard ${
                    report.pdfLayoutAudit.warnings.length === 0
                      ? 'is-pass'
                      : 'is-warn'
                  }`}
                >
                  <h3>ATS PDF Layout Audit</h3>
                  <div className="rc-date-box">
                    <ul>
                      <li>
                        {report.pdfLayoutAudit.singleColumnPass ? '✓' : '✕'}{' '}
                        Single-Column Layout (bebas multi-kolom / tabel)
                      </li>
                      <li>
                        {report.pdfLayoutAudit.readableFontSizePass ? '✓' : '✕'}{' '}
                        Ukuran Font Terbaca (min{' '}
                        {report.pdfLayoutAudit.minFontSizePt.toFixed(1)} pt)
                      </li>
                      <li>
                        {report.pdfLayoutAudit.pageCountPass ? '✓' : '✕'}{' '}
                        Jumlah Halaman ({report.pdfLayoutAudit.pageCount}{' '}
                        halaman)
                      </li>
                    </ul>
                    {report.pdfLayoutAudit.warnings.length > 0 && (
                      <ul>
                        {report.pdfLayoutAudit.warnings.map((w, wi) => (
                          <li key={`pa-w-${wi}`}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {report.dateChecks.length > 0 && (
                <div className="rc-subcard">
                  <h3>Date Formatting</h3>
                  <div className="rc-date-grid">
                    {report.dateChecks.map((check, idx) => (
                      <div className="rc-date-box" key={`dc-${idx}`}>
                        <strong>{check.section}</strong>
                        <ul>
                          <li>
                            {check.reverseChronological ? '✓' : '✕'} Listed in
                            reverse-chronological order
                          </li>
                          <li>
                            {check.includesMonthYear ? '✓' : '✕'} Includes month
                            and year
                          </li>
                          <li>
                            {check.avoidsExactDay ? '✓' : '✕'} Exact start/end
                            days (DD/MM/YYYY) avoided
                          </li>
                          <li>
                            {check.atsFormat ? '✓' : '✕'} Consistent
                            ATS-preferred date format
                          </li>
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                className={`rc-subcard ${
                  report.resumeLengthPass ? 'is-pass' : 'is-warn'
                }`}
              >
                <h3>Resume Length</h3>
                <p className="dashboard-empty-note">{report.resumeLengthNote}</p>
              </div>

              {report.bulletPointSuggestions.length > 0 && (
                <div className="rc-subcard is-warn">
                  <h3>
                    Bullet Points ({report.bulletPointSuggestions.length}{' '}
                    suggestions)
                  </h3>
                  <div className="rc-quote-list">
                    {report.bulletPointSuggestions.map((line, idx) => (
                      <div className="rc-quote-item" key={`bp-${idx}`}>
                        {line}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="dashboard-panel" id="rc-sec-sections">
              <h2>Sections</h2>
              <div className="rc-summary-banner is-rose">
                <div>
                  <span>Sections Status</span>
                  <strong
                    className={
                      report.sectionChecks.every((s) => s.present)
                        ? 'is-pass'
                        : ''
                    }
                  >
                    {report.sectionChecks.every((s) => s.present)
                      ? 'PASS'
                      : `${report.sectionChecks.filter((s) => !s.present).length} MISSING`}
                  </strong>
                </div>
              </div>
              <ul className="rc-section-checklist">
                {report.sectionChecks.map((sec, idx) => (
                  <li key={`sec-${idx}`}>
                    <span
                      className={`rc-status-icon ${sec.present ? 'is-pass' : 'is-fail'}`}
                    >
                      {sec.present ? '✓' : '✕'}
                    </span>
                    <strong>{sec.name}</strong>
                    {sec.preview && (
                      <span className="rc-sec-preview"> — {sec.preview}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            <section className="dashboard-panel" id="rc-sec-style">
              <h2>Style</h2>
              <div className="rc-summary-banner is-purple">
                <div>
                  <span>Voice</span>
                  <strong className={report.voicePass ? 'is-pass' : ''}>
                    {report.voicePass ? 'PASS' : 'REVIEW'}
                  </strong>
                </div>
                <div>
                  <span>Buzzwords &amp; Cliches</span>
                  <strong className={report.buzzwordsPass ? 'is-pass' : ''}>
                    {report.buzzwordsPass ? 'PASS' : 'REVIEW'}
                  </strong>
                </div>
              </div>

              <div
                className={`rc-subcard ${
                  report.voicePass ? 'is-pass' : 'is-warn'
                }`}
              >
                <h3>Voice</h3>
                <p className="dashboard-empty-note">{report.voiceNote}</p>
                {report.toneTags.length > 0 && (
                  <div className="rc-tone-tags">
                    {report.toneTags.map((tag) => (
                      <span className="rc-tone-tag" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div
                className={`rc-subcard ${
                  report.buzzwordsPass ? 'is-pass' : 'is-warn'
                }`}
              >
                <h3>Buzzwords &amp; Cliches</h3>
                <p className="dashboard-empty-note">{report.buzzwordsNote}</p>
              </div>
            </section>
          </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

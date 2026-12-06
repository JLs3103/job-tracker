import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  generateInterviewPrep,
  getAiStatus,
  getAssistantContexts,
  sendCareerChat,
} from '../services/assistantApi'
import type {
  AiProviderStatus,
  AssistantContextOption,
  AssistantContextRef,
  AssistantLanguage,
  CareerChatMessage,
  InterviewPrepResponse,
} from '../types/assistant'

interface CareerAssistantProps {
  initialContext?: AssistantContextRef | null
}

interface AttachedImage {
  id: string
  file: File
  previewUrl: string
}

const MAX_IMAGES = 5
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

const STARTER_PROMPTS_ID = [
  'Simulasikan interview HR & teknis untuk posisi ini (1 pertanyaan dulu).',
  'Analisis CV gap & poin pengalaman yang paling cocok ditonjolkan.',
  'Buatkan pesan follow-up sopan untuk lamaran ini.',
  'Evaluasi progress dan pola lamaran saya di Career Tracker.',
]

const STARTER_PROMPTS_EN = [
  'Simulate an HR & technical interview for this role (one question at a time).',
  'Analyze my CV gaps and which experience highlights fit this role best.',
  'Draft a polite follow-up message for this application.',
  'Evaluate my overall application progress and patterns in Career Tracker.',
]

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenPattern =
    /(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|`[^`\n]+?`|\[[^\]\n]+?\]\(https?:\/\/[^\s)]+\))/g
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }

    const token = match[0]
    const key = `tok-${match.index}`
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>)
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>)
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token)
      if (linkMatch) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
          >
            {linkMatch[1]}
          </a>,
        )
      } else {
        nodes.push(token)
      }
    }

    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }

  return nodes.length > 0 ? nodes : [text]
}

function MarkdownMessage({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i += 1
      }
      i += 1
      blocks.push(
        <pre key={`pre-${i}`}>
          <code>{codeLines.join('\n')}</code>
        </pre>,
      )
      continue
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      blocks.push(
        <h3 key={`h-${i}`} className="assistant-md-heading">
          {renderInlineMarkdown(headingMatch[2])}
        </h3>,
      )
      i += 1
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i += 1
      }
      blocks.push(
        <blockquote key={`bq-${i}`}>
          {quoteLines.map((q, idx) => (
            <Fragment key={`bql-${idx}`}>
              {idx > 0 && <br />}
              {renderInlineMarkdown(q)}
            </Fragment>
          ))}
        </blockquote>,
      )
      continue
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''))
        i += 1
      }
      blocks.push(
        <ul key={`ul-${i}`}>
          {items.map((item, idx) => (
            <li key={`uli-${idx}`}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>,
      )
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
        i += 1
      }
      blocks.push(
        <ol key={`ol-${i}`}>
          {items.map((item, idx) => (
            <li key={`oli-${idx}`}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>,
      )
      continue
    }

    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim())
      i += 1
    }
    blocks.push(
      <p key={`p-${i}`}>
        {paraLines.map((pLine, idx) => (
          <Fragment key={`pl-${idx}`}>
            {idx > 0 && <br />}
            {renderInlineMarkdown(pLine)}
          </Fragment>
        ))}
      </p>,
    )
  }

  return <div className="assistant-md">{blocks}</div>
}

export function CareerAssistant({ initialContext }: CareerAssistantProps) {
  const [assistantMode, setAssistantMode] = useState<'chat' | 'prep'>('chat')
  const [activeContext, setActiveContext] = useState<AssistantContextRef | null>(
    () => initialContext ?? null,
  )
  const [contextOptions, setContextOptions] = useState<AssistantContextOption[]>([])
  const [language, setLanguage] = useState<AssistantLanguage>('Auto')
  const [includeTrackerSummary, setIncludeTrackerSummary] = useState(true)
  const [messages, setMessages] = useState<CareerChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [customJd, setCustomJd] = useState('')
  const [isGeneratingPrep, setIsGeneratingPrep] = useState(false)
  const [prepResult, setPrepResult] = useState<InterviewPrepResponse | null>(null)
  const [prepError, setPrepError] = useState<string | null>(null)
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>([])
  const [isDraggingImage, setIsDraggingImage] = useState(false)
  const [aiStatus, setAiStatus] = useState<AiProviderStatus | null>(null)
  const logRef = useRef<HTMLDivElement | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const attachedImagesRef = useRef<AttachedImage[]>([])

  useEffect(() => {
    let active = true
    getAiStatus()
      .then((status) => {
        if (active) setAiStatus(status)
      })
      .catch(() => {
        // ignore optional status failure
      })
    return () => {
      active = false
    }
  }, [])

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
    getAssistantContexts()
      .then((items) => {
        if (active) setContextOptions(items)
      })
      .catch(() => {
        // ignore optional context dropdown failure
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight
    }
  }, [messages, isSending])

  const activeSubtitle = activeContext?.label
    ? `Konteks aktif: ${activeContext.label}`
    : 'Umum (Profil CV + ringkasan Career Tracker Anda).'

  const submitPrompt = async (rawText: string) => {
    const trimmed = rawText.trim()
    if (!trimmed || isSending) return

    const userMsg: CareerChatMessage = { role: 'user', content: trimmed }
    const historyPayload = messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }))

    setMessages((prev) => [...prev, userMsg])
    setDraft('')
    setErrorMessage(null)
    setIsSending(true)

    try {
      const response = await sendCareerChat({
        message: trimmed,
        history: historyPayload,
        jobPostingId: activeContext?.jobPostingId,
        jobApplicationId: activeContext?.jobApplicationId,
        onGoingJobId: activeContext?.onGoingJobId,
        includeTrackerSummary,
        language,
      })

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: response.reply,
          providerUsed: response.providerUsed,
        },
      ])
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal menghubungi AI Assistant.',
      )
    } finally {
      setIsSending(false)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submitPrompt(draft)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void submitPrompt(draft)
    }
  }

  const selectedContextKey = activeContext?.jobApplicationId
    ? `application:${activeContext.jobApplicationId}`
    : activeContext?.onGoingJobId
      ? `ongoing:${activeContext.onGoingJobId}`
      : activeContext?.jobPostingId
        ? `posting:${activeContext.jobPostingId}`
        : ''

  const hasContextOption =
    selectedContextKey !== '' &&
    contextOptions.some((item) => item.key === selectedContextKey)

  const handleSelectContextKey = (key: string) => {
    if (!key) {
      setActiveContext(null)
      return
    }
    const found = contextOptions.find((item) => item.key === key)
    if (!found) return
    setActiveContext({
      jobApplicationId: found.kind === 'application' ? found.id : undefined,
      onGoingJobId: found.kind === 'ongoing' ? found.id : undefined,
      jobPostingId: found.kind === 'posting' ? found.id : undefined,
      label: found.label,
    })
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
    if (skippedReason) {
      setPrepError(skippedReason)
    } else if (validImages.length > 0) {
      setPrepError(null)
    }
  }

  const removeImage = (id: string) => {
    setAttachedImages((prev) => {
      const target = prev.find((item) => item.id === id)
      if (target) {
        URL.revokeObjectURL(target.previewUrl)
      }
      return prev.filter((item) => item.id !== id)
    })
  }

  const handlePrepPaste = (event: ClipboardEvent<HTMLFormElement>) => {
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

  const handleImageSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length > 0) {
      addImageFiles(files)
    }
  }

  const handleImageDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDraggingImage(false)
    if (isGeneratingPrep) return
    const files = Array.from(event.dataTransfer.files ?? [])
    if (files.length > 0) {
      addImageFiles(files)
    }
  }

  const handleGeneratePrep = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsGeneratingPrep(true)
    setPrepError(null)
    try {
      const response = await generateInterviewPrep({
        jobPostingId: activeContext?.jobPostingId,
        jobApplicationId: activeContext?.jobApplicationId,
        onGoingJobId: activeContext?.onGoingJobId,
        customJobDescription: customJd.trim() || undefined,
        language,
        images: attachedImages.map((item) => item.file),
      })
      setPrepResult(response)
    } catch (error: unknown) {
      setPrepError(
        error instanceof Error
          ? error.message
          : 'Gagal membuat analisis Interview Prep.',
      )
    } finally {
      setIsGeneratingPrep(false)
    }
  }

  const handlePracticeInChat = (question: string) => {
    setMessages((prev) => [
      ...prev,
      {
        role: 'assistant',
        content: `**Latihan Pertanyaan Interview:**\n\n${question}\n\nSilakan ketik jawaban Anda di bawah, nanti saya beri evaluasi dan saran perbaikannya.`,
      },
    ])
    setAssistantMode('chat')
  }

  return (
    <section className="assistant-workspace" aria-labelledby="assistant-title">
      <div className="page-intro">
        <div>
          <p className="eyebrow">AI Career & Interview Copilot</p>
          <h1 id="assistant-title">AI Assistant</h1>
          <p className="intro-copy">
            Diskusikan persiapan interview, CV gap analysis, pesan follow-up,
            atau evaluasi lamaran langsung dengan konteks profil dan tracker Anda.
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
              title={`Gemini: ${aiStatus.geminiConfigured ? aiStatus.geminiModel : 'Tidak aktif'} • Ollama: ${aiStatus.ollamaReachable ? aiStatus.ollamaModel : 'Offline'}`}
            >
              AI: {aiStatus.activeMode}
            </span>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              className="button button-secondary"
              disabled={isSending}
              onClick={() => {
                setMessages([])
                setErrorMessage(null)
              }}
            >
              Reset Chat
            </button>
          )}
        </div>
      </div>

      <nav className="status-tabs" aria-label="Mode AI Assistant">
        <button
          type="button"
          className={`status-tab${assistantMode === 'chat' ? ' is-active' : ''}`}
          onClick={() => setAssistantMode('chat')}
        >
          <span>Chat Copilot</span>
        </button>
        <button
          type="button"
          className={`status-tab${assistantMode === 'prep' ? ' is-active' : ''}`}
          onClick={() => setAssistantMode('prep')}
        >
          <span>Interview Prep &amp; CV Fit</span>
        </button>
      </nav>

      <div className="assistant-context-bar">
        <div className="search-field">
          <span className="field-label">Konteks Lowongan / Lamaran</span>
          {contextOptions.length > 0 ? (
            <select
              aria-label="Pilih target lowongan atau lamaran"
              value={selectedContextKey}
              disabled={isSending || isGeneratingPrep}
              onChange={(e) => handleSelectContextKey(e.target.value)}
            >
              <option value="">
                Umum (Profil CV + ringkasan Career Tracker Anda)
              </option>
              {activeContext && !hasContextOption && selectedContextKey && (
                <option value={selectedContextKey}>
                  {activeContext.label ?? selectedContextKey}
                </option>
              )}
              {contextOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label} ({option.subtitle})
                </option>
              ))}
            </select>
          ) : (
            <div className="assistant-context-pill">
              <span>{activeSubtitle}</span>
              {activeContext && (
                <button
                  type="button"
                  className="button button-quiet"
                  disabled={isSending || isGeneratingPrep}
                  onClick={() => setActiveContext(null)}
                >
                  Kembali ke Umum
                </button>
              )}
            </div>
          )}
        </div>
        <label className="source-field">
          <span className="field-label">Bahasa Jawaban</span>
          <select
            value={language}
            disabled={isSending || isGeneratingPrep}
            onChange={(e) => setLanguage(e.target.value as AssistantLanguage)}
          >
            <option value="Auto">Auto (Ikuti pesan)</option>
            <option value="Indonesian">Bahasa Indonesia</option>
            <option value="English">English</option>
          </select>
        </label>
        {assistantMode === 'chat' && (
          <label className="assistant-toggle">
            <input
              type="checkbox"
              checked={includeTrackerSummary}
              disabled={isSending}
              onChange={(e) => setIncludeTrackerSummary(e.target.checked)}
            />
            <span>Sertakan statistik Job Applied</span>
          </label>
        )}
      </div>

      {assistantMode === 'prep' ? (
        <div className="assistant-prep-panel">
          <form
            className="dashboard-panel"
            onSubmit={handleGeneratePrep}
            onPaste={handlePrepPaste}
          >
            <label className="profile-field">
              <span className="field-label">
                Deskripsi Lowongan / Kualifikasi Tambahan{' '}
                {attachedImages.length > 0
                  ? '(Opsional jika pakai screenshot)'
                  : '(Opsional)'}
              </span>
              <textarea
                rows={3}
                value={customJd}
                disabled={isGeneratingPrep}
                placeholder="Tempel kualifikasi atau job description di sini, atau Ctrl+V screenshot lowongan..."
                onChange={(e) => setCustomJd(e.target.value)}
              />
            </label>

            <div
              className={`cv-upload-box jd-dropzone${
                isDraggingImage ? ' is-dragging' : ''
              }`}
              onDragOver={(e) => {
                e.preventDefault()
                if (!isGeneratingPrep) setIsDraggingImage(true)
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
                  gambar ke sini, atau pilih file (PNG/JPG/WEBP, maks. 5
                  MB/file).
                </p>
              </div>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="visually-hidden"
                onChange={handleImageSelect}
                disabled={
                  isGeneratingPrep || attachedImages.length >= MAX_IMAGES
                }
              />
              <button
                type="button"
                className="button button-secondary"
                onClick={() => imageInputRef.current?.click()}
                disabled={
                  isGeneratingPrep || attachedImages.length >= MAX_IMAGES
                }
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
                        aria-label={`Hapus ${item.file.name}`}
                        disabled={isGeneratingPrep}
                        onClick={() => removeImage(item.id)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {prepError && (
              <p className="assistant-error" role="alert">
                {prepError}
              </p>
            )}
            <div className="career-form-actions">
              <button
                type="submit"
                className="button button-primary"
                disabled={isGeneratingPrep}
              >
                {isGeneratingPrep
                  ? 'Menganalisis CV & Menyiapkan Soal...'
                  : 'Analisis CV & Buat Soal Interview'}
              </button>
            </div>
          </form>

          {prepResult && (
            <div className="assistant-prep-results">
              <section className="dashboard-panel">
                <div className="assistant-fit-header">
                  <div>
                    <span className="dashboard-kpi-label">
                      Skor Kecocokan CV ({prepResult.providerUsed})
                    </span>
                    <h2 className="assistant-fit-score">
                      {prepResult.fitScore}/100
                    </h2>
                  </div>
                  {prepResult.contextLabel && (
                    <span className="source-label">
                      {prepResult.contextLabel}
                    </span>
                  )}
                </div>
                <div className="dashboard-bar-track">
                  <div
                    className="dashboard-bar-fill"
                    style={{ width: `${prepResult.fitScore}%` }}
                  />
                </div>
                <p className="dashboard-empty-note">{prepResult.fitSummary}</p>

                <div className="assistant-fit-columns">
                  <div className="assistant-fit-box">
                    <h3>Kekuatan CV</h3>
                    <ul>
                      {prepResult.strengths.map((item, idx) => (
                        <li key={`str-${idx}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="assistant-fit-box is-gap">
                    <h3>Area Perlu Disiapkan (Gap)</h3>
                    <ul>
                      {prepResult.gaps.map((item, idx) => (
                        <li key={`gap-${idx}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>

              <section className="dashboard-panel">
                <h2>Pertanyaan Latihan Interview</h2>
                <div className="assistant-prep-questions">
                  {prepResult.questions.map((q, idx) => (
                    <article className="assistant-prep-qcard" key={`q-${idx}`}>
                      <div className="assistant-prep-qhead">
                        <span className="source-label">{q.category}</span>
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => handlePracticeInChat(q.question)}
                        >
                          Latihan Jawab di Chat
                        </button>
                      </div>
                      <p className="assistant-prep-question">{q.question}</p>
                      {q.focusTip && (
                        <p className="dashboard-empty-note">
                          <strong>Fokus penilai:</strong> {q.focusTip}
                        </p>
                      )}
                      {q.sampleOutline && (
                        <details className="assistant-prep-outline">
                          <summary>Lihat kerangka jawaban</summary>
                          <p>{q.sampleOutline}</p>
                        </details>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      ) : (
        <div className="assistant-chat-card">
        <div className="assistant-chat-log" ref={logRef} aria-live="polite">
          {messages.length === 0 ? (
            <div className="assistant-empty">
              <p className="assistant-empty-title">
                Pilih pertanyaan cepat atau ketik pertanyaan Anda di bawah:
              </p>
              <div className="assistant-starters">
                {(language === 'English' ? STARTER_PROMPTS_EN : STARTER_PROMPTS_ID).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="assistant-starter-chip"
                    disabled={isSending}
                    onClick={() => void submitPrompt(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, index) => (
              <article
                key={`${msg.role}-${index}`}
                className={`assistant-bubble is-${msg.role}`}
              >
                <div className="assistant-bubble-meta">
                  <strong>{msg.role === 'user' ? 'Anda' : 'AI Assistant'}</strong>
                  {msg.providerUsed && (
                    <span className="assistant-provider-tag">
                      {msg.providerUsed}
                    </span>
                  )}
                </div>
                <div className="assistant-bubble-body">
                  {msg.role === 'assistant' ? (
                    <MarkdownMessage content={msg.content} />
                  ) : (
                    msg.content
                  )}
                </div>
              </article>
            ))
          )}
          {isSending && (
            <article className="assistant-bubble is-assistant is-loading">
              <div className="assistant-bubble-meta">
                <strong>AI Assistant</strong>
              </div>
              <div className="assistant-bubble-body">Sedang menyusun jawaban...</div>
            </article>
          )}
        </div>

        {errorMessage && (
          <p className="assistant-error" role="alert">
            {errorMessage}
          </p>
        )}

        <form className="assistant-composer" onSubmit={handleSubmit}>
          <textarea
            rows={2}
            value={draft}
            disabled={isSending}
            placeholder="Tulis pertanyaan, jawaban mock interview, atau minta draf follow-up... (Enter untuk kirim)"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button
            type="submit"
            className="button button-primary"
            disabled={isSending || !draft.trim()}
          >
            {isSending ? 'Mengirim...' : 'Kirim'}
          </button>
        </form>
        </div>
      )}
    </section>
  )
}

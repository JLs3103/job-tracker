import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { sendCareerChat } from '../services/assistantApi'
import type {
  AssistantContextRef,
  AssistantLanguage,
  CareerChatMessage,
} from '../types/assistant'

interface CareerAssistantProps {
  initialContext?: AssistantContextRef | null
}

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
  const [activeContext, setActiveContext] = useState<AssistantContextRef | null>(
    () => initialContext ?? null,
  )
  const [language, setLanguage] = useState<AssistantLanguage>('Auto')
  const [includeTrackerSummary, setIncludeTrackerSummary] = useState(true)
  const [messages, setMessages] = useState<CareerChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const logRef = useRef<HTMLDivElement | null>(null)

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

      <div className="assistant-context-bar">
        <div className="search-field">
          <span className="field-label">Konteks Lowongan / Lamaran</span>
          <div className="assistant-context-pill">
            <span>{activeSubtitle}</span>
            {activeContext && (
              <button
                type="button"
                className="button button-quiet"
                disabled={isSending}
                onClick={() => setActiveContext(null)}
              >
                Kembali ke Umum
              </button>
            )}
          </div>
        </div>
        <label className="source-field">
          <span className="field-label">Bahasa Jawaban</span>
          <select
            value={language}
            disabled={isSending}
            onChange={(e) => setLanguage(e.target.value as AssistantLanguage)}
          >
            <option value="Auto">Auto (Ikuti pesan)</option>
            <option value="Indonesian">Bahasa Indonesia</option>
            <option value="English">English</option>
          </select>
        </label>
        <label className="assistant-toggle">
          <input
            type="checkbox"
            checked={includeTrackerSummary}
            disabled={isSending}
            onChange={(e) => setIncludeTrackerSummary(e.target.checked)}
          />
          <span>Sertakan statistik Job Applied</span>
        </label>
      </div>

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
    </section>
  )
}

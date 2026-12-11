import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react'
import { getAiStatus } from '../services/assistantApi'
import {
  generateCoverLetter,
  openCoverLetterFolder,
  saveCoverLetterToFolder,
} from '../services/coverLetterApi'
import type { AiProviderStatus } from '../types/assistant'
import type {
  CoverLetterLanguage,
  CoverLetterLength,
  CoverLetterPrefill,
  CoverLetterTone,
  GenerateCoverLetterResponse,
  SaveCoverLetterResponse,
} from '../types/coverLetter'
import { ConfirmDialog } from './ConfirmDialog'

interface CoverLetterGeneratorProps {
  prefill: CoverLetterPrefill | null
}

interface AttachedImage {
  id: string
  file: File
  previewUrl: string
}

const MAX_IMAGES = 5
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export function CoverLetterGenerator({ prefill }: CoverLetterGeneratorProps) {
  const [companyName, setCompanyName] = useState(prefill?.companyName ?? '')
  const [jobTitle, setJobTitle] = useState(prefill?.jobTitle ?? '')
  const [location, setLocation] = useState(prefill?.location ?? '')
  const [language, setLanguage] = useState<CoverLetterLanguage>('Auto')
  const [tone, setTone] = useState<CoverLetterTone>('Formal')
  const [length, setLength] = useState<CoverLetterLength>('Short')
  const [jobDescription, setJobDescription] = useState('')
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>([])
  const [isDraggingImage, setIsDraggingImage] = useState(false)

  const [isGenerating, setIsGenerating] = useState(false)
  const [autoSaveFiles, setAutoSaveFiles] = useState(true)
  const [isSavingFormat, setIsSavingFormat] = useState<'docx' | 'pdf' | 'both' | null>(null)
  const [savedResult, setSavedResult] = useState<SaveCoverLetterResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [aiStatus, setAiStatus] = useState<AiProviderStatus | null>(null)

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
  const [copiedKey, setCopiedKey] = useState<'intro' | 'letter' | null>(null)

  const [result, setResult] = useState<GenerateCoverLetterResponse | null>(null)
  const [salutation, setSalutation] = useState('')
  const [paragraphs, setParagraphs] = useState<string[]>([])
  const [closing, setClosing] = useState('')
  const [shortIntroMessage, setShortIntroMessage] = useState('')

  const imageInputRef = useRef<HTMLInputElement>(null)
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

  const addImageFiles = (files: File[]) => {
    const validImages: AttachedImage[] = []
    let skippedReason: string | null = null

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        skippedReason = 'Format gambar harus PNG, JPG, atau WEBP.'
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
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file: normalizedFile,
        previewUrl: URL.createObjectURL(normalizedFile),
      })
    }

    if (skippedReason) {
      setErrorMessage(skippedReason)
    }
    if (validImages.length > 0) {
      setAttachedImages((prev) => [...prev, ...validImages])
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

  const handlePaste = (event: ClipboardEvent<HTMLFormElement>) => {
    if (isGenerating) return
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
    if (isGenerating) return
    const files = Array.from(event.dataTransfer.files ?? [])
    if (files.length > 0) {
      addImageFiles(files)
    }
  }

  const handleGenerate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!jobDescription.trim() && attachedImages.length === 0) {
      setErrorMessage(
        'Isi teks Job Description atau tempel/unggah minimal 1 screenshot.',
      )
      return
    }

    setIsGenerating(true)
    setErrorMessage(null)
    setSavedResult(null)

    try {
      const generated = await generateCoverLetter({
        companyName: companyName.trim(),
        jobTitle: jobTitle.trim(),
        location: location.trim() || null,
        jobDescription: jobDescription.trim(),
        language,
        tone,
        length,
        images: attachedImages.map((item) => item.file),
      })
      setResult(generated)
      setSalutation(generated.salutation)
      setParagraphs(generated.paragraphs)
      setClosing(generated.closing)
      setShortIntroMessage(generated.shortIntroMessage)

      if (autoSaveFiles) {
        const saved = await saveCoverLetterToFolder({
          companyName: generated.companyName,
          jobTitle: generated.jobTitle,
          location: generated.location,
          salutation: generated.salutation,
          paragraphs: generated.paragraphs,
          closing: generated.closing,
          format: 'both',
        })
        setSavedResult(saved)
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal membuat Cover Letter dengan AI.',
      )
    } finally {
      setIsGenerating(false)
    }
  }

  const handleCopy = async (text: string, key: 'intro' | 'letter') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 2000)
    } catch {
      setErrorMessage('Gagal menyalin teks ke clipboard.')
    }
  }

  const buildFullLetterText = () => {
    if (!result) return ''
    const today = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(new Date())

    return [
      ...result.headerLines,
      '',
      today,
      '',
      'Hiring Manager',
      result.companyName,
      ...(result.location ? [result.location] : []),
      '',
      salutation,
      '',
      ...paragraphs.flatMap((para) => [para, '']),
      closing,
      '',
      'Joan Putra Feodora Lase',
    ].join('\n')
  }

  const handleSaveToFolder = async (format: 'docx' | 'pdf' | 'both') => {
    if (!result) return
    setIsSavingFormat(format)
    setErrorMessage(null)
    try {
      const saved = await saveCoverLetterToFolder({
        companyName: result.companyName,
        jobTitle: result.jobTitle,
        location: result.location,
        salutation,
        paragraphs,
        closing,
        format,
      })
      setSavedResult(saved)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan file ke folder Cover Letter.',
      )
    } finally {
      setIsSavingFormat(null)
    }
  }

  const handleOpenFolder = async () => {
    if (!savedResult) return
    try {
      await openCoverLetterFolder(savedResult.folderPath)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Gagal membuka folder.',
      )
    }
  }

  return (
    <section aria-labelledby="cover-letter-title">
      <section className="page-intro">
        <div>
          <p className="eyebrow">ASISTEN LAMARAN AI</p>
          <h1 id="cover-letter-title">Cover Letter Generator</h1>
          <p className="page-description">
            Buat Cover Letter ATS-friendly (A4 Times New Roman 12pt), pesan pembuka email, dan rekomendasi gaji — mendukung teks maupun screenshot (Ctrl+V / Drag & Drop).
          </p>
        </div>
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
      </section>

      <form
        className="career-form-card"
        onSubmit={handleGenerate}
        onPaste={handlePaste}
      >
        <div className="career-form-grid">
          <label className="profile-field">
            <span className="field-label">Company Name</span>
            <input
              type="text"
              required
              value={companyName}
              disabled={isGenerating}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Contoh: PT AION Group International"
            />
          </label>
          <label className="profile-field">
            <span className="field-label">Job Title</span>
            <input
              type="text"
              required
              value={jobTitle}
              disabled={isGenerating}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Contoh: Junior Software Engineer"
            />
          </label>
          <label className="profile-field">
            <span className="field-label">Location / Work Mode (Opsional)</span>
            <input
              type="text"
              value={location}
              disabled={isGenerating}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Contoh: Jakarta Selatan / Remote"
            />
          </label>
          <label className="profile-field">
            <span className="field-label">Bahasa Output</span>
            <select
              value={language}
              disabled={isGenerating}
              onChange={(e) =>
                setLanguage(e.target.value as CoverLetterLanguage)
              }
            >
              <option value="Auto">Otomatis (ikuti Job Description)</option>
              <option value="Indonesian">Bahasa Indonesia</option>
              <option value="English">English</option>
            </select>
          </label>
          <div className="profile-field">
            <span className="field-label">Tone</span>
            <div className="cl-pill-group">
              {(['Formal', 'Casual', 'Concise'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  disabled={isGenerating}
                  className={`button ${
                    tone === item ? 'button-primary' : 'button-secondary'
                  }`}
                  onClick={() => setTone(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="profile-field">
            <span className="field-label">Panjang (Short ~250 / Long ~350 kata)</span>
            <div className="cl-pill-group">
              {(['Short', 'Long'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  disabled={isGenerating}
                  className={`button ${
                    length === item ? 'button-primary' : 'button-secondary'
                  }`}
                  onClick={() => setLength(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="profile-field cover-jd-field">
          <span className="field-label">
            Job Description {attachedImages.length > 0 ? '(Opsional jika pakai screenshot)' : ''}
          </span>
          <textarea
            rows={6}
            required={attachedImages.length === 0}
            value={jobDescription}
            disabled={isGenerating}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Tempelkan teks deskripsi lowongan di sini, atau langsung tekan Ctrl+V untuk menempel screenshot..."
          />
        </label>

        <div className="jd-attachments">
          <div
            className={`cv-upload-box jd-dropzone${isDraggingImage ? ' is-dragging' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              if (!isGenerating) setIsDraggingImage(true)
            }}
            onDragLeave={() => setIsDraggingImage(false)}
            onDrop={handleImageDrop}
          >
            <div>
              <p className="field-label">
                Lampiran Screenshot Job Description ({attachedImages.length}/{MAX_IMAGES})
              </p>
              <p className="cv-upload-hint">
                Tekan Ctrl+V langsung setelah screenshot, tarik & lepas gambar ke sini, atau pilih file (PNG/JPG/WEBP, maks. 5 MB/file).
              </p>
            </div>
            <input
              ref={imageInputRef}
              className="sr-only"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={handleImageSelect}
              disabled={isGenerating || attachedImages.length >= MAX_IMAGES}
            />
            <button
              className="button button-secondary"
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={isGenerating || attachedImages.length >= MAX_IMAGES}
            >
              Pilih Gambar
            </button>
          </div>

          {attachedImages.length > 0 && (
            <ul className="jd-thumb-grid" aria-label="Lampiran screenshot">
              {attachedImages.map((item) => (
                <li className="jd-thumb-card" key={item.id}>
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="jd-thumb-img"
                  />
                  <div className="jd-thumb-meta">
                    <span>{item.file.name}</span>
                    <button
                      type="button"
                      className="tag-remove"
                      aria-label={`Hapus ${item.file.name}`}
                      disabled={isGenerating}
                      onClick={() => removeImage(item.id)}
                    >
                      ×
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="career-form-actions cover-generate-bar">
          <label className="auto-save-toggle">
            <input
              type="checkbox"
              checked={autoSaveFiles}
              disabled={isGenerating}
              onChange={(e) => setAutoSaveFiles(e.target.checked)}
            />
            <span>Otomatis simpan Word & PDF ke Downloads\Cover Letter</span>
          </label>
          <button
            type="submit"
            className="button button-primary"
            disabled={isGenerating}
          >
            {isGenerating && <span className="spinner" aria-hidden="true" />}
            {isGenerating ? 'Menyusun Cover Letter...' : 'Generate Cover Letter'}
          </button>
        </div>
      </form>

      {result && (
        <div className="cover-letter-results">
          <article className="career-card">
            <div className="career-card-top">
              <div className="career-card-badges">
                <span className="source-label">
                  Expected Salary Recommendation
                </span>
                <span className="match-badge match-high">
                  {result.expectedSalary}
                </span>
              </div>
              <span className="career-dates">
                AI: {result.providerUsed} · {result.language}
              </span>
            </div>
            <p className="salary-range-line">
              Rentang wajar: <strong>{result.expectedSalaryRange}</strong>
            </p>
            <p className="match-reason">{result.salaryJustification}</p>
          </article>

          <article className="career-card">
            <div className="career-card-main">
              <div>
                <h2>Pesan Pembuka Email / LinkedIn</h2>
                <p className="company-name">
                  Siap ditempel ke body email atau pesan LinkedIn / portal.
                </p>
              </div>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => handleCopy(shortIntroMessage, 'intro')}
              >
                {copiedKey === 'intro' ? 'Tersalin!' : 'Copy Pesan'}
              </button>
            </div>
            <label className="profile-field">
              <span className="sr-only">Isi pesan pembuka email</span>
              <textarea
                rows={4}
                value={shortIntroMessage}
                onChange={(e) => setShortIntroMessage(e.target.value)}
              />
            </label>
          </article>

          <article className="career-card">
            <div className="career-card-main">
              <div>
                <h2>Cover Letter ({result.companyName})</h2>
                <p className="company-name">
                  Semua paragraf bisa diedit sebelum Copy atau Download Word/PDF.
                </p>
              </div>
              <div className="career-right-controls">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => handleCopy(buildFullLetterText(), 'letter')}
                >
                  {copiedKey === 'letter' ? 'Tersalin!' : 'Copy Cover Letter'}
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={isSavingFormat !== null}
                  onClick={() => handleSaveToFolder('both')}
                >
                  {isSavingFormat === 'both' ? 'Menyimpan...' : 'Simpan Word & PDF'}
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={isSavingFormat !== null}
                  onClick={() => handleSaveToFolder('docx')}
                >
                  {isSavingFormat === 'docx' ? 'Menyimpan...' : 'Simpan Word'}
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={isSavingFormat !== null}
                  onClick={() => handleSaveToFolder('pdf')}
                >
                  {isSavingFormat === 'pdf' ? 'Menyimpan...' : 'Simpan PDF'}
                </button>
              </div>
            </div>

            {savedResult && (
              <div className="refresh-banner has-new-jobs saved-folder-banner" role="status">
                <span className="refresh-indicator" aria-hidden="true" />
                <p>
                  Tersimpan otomatis di <strong>{savedResult.folderPath}</strong>
                </p>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={handleOpenFolder}
                >
                  Buka Folder
                </button>
              </div>
            )}

            <div className="cover-letter-editor">
              <label className="profile-field">
                <span className="field-label">Salam Pembuka</span>
                <input
                  type="text"
                  value={salutation}
                  onChange={(e) => setSalutation(e.target.value)}
                />
              </label>

              {paragraphs.map((para, index) => (
                <label className="profile-field" key={index}>
                  <span className="field-label">Paragraf {index + 1}</span>
                  <textarea
                    rows={4}
                    value={para}
                    onChange={(e) => {
                      const next = [...paragraphs]
                      next[index] = e.target.value
                      setParagraphs(next)
                    }}
                  />
                </label>
              ))}

              <label className="profile-field">
                <span className="field-label">Penutup</span>
                <input
                  type="text"
                  value={closing}
                  onChange={(e) => setClosing(e.target.value)}
                />
              </label>
            </div>
          </article>
        </div>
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

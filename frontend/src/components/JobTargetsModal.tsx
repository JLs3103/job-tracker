import { useMemo, useState, type FormEvent } from 'react'
import {
  educationLevelOptions,
  type JobMajorPreset,
  type JobTargetPreferences,
  type JobTargetPreset,
} from '../types/targets'

interface JobTargetsModalProps {
  preferences: JobTargetPreferences
  isSaving: boolean
  errorMessage: string | null
  onClose: () => void
  onSaveSelection: (
    selectedTargetIds: number[],
    selectedMajorIds: number[],
    educationLevels: string[],
  ) => Promise<void>
  onCreateCustomTarget: (
    name: string,
    category: string,
    keywords: string[],
  ) => Promise<void>
  onDeleteCustomTarget: (id: number) => Promise<void>
  onCreateCustomMajor: (name: string, aliases: string[]) => Promise<void>
  onDeleteCustomMajor: (id: number) => Promise<void>
}

export function JobTargetsModal({
  preferences,
  isSaving,
  errorMessage,
  onClose,
  onSaveSelection,
  onCreateCustomTarget,
  onDeleteCustomTarget,
  onCreateCustomMajor,
  onDeleteCustomMajor,
}: JobTargetsModalProps) {
  const [selectedTargetIds, setSelectedTargetIds] = useState<number[]>(() =>
    preferences.targets.filter((item) => item.isSelected).map((item) => item.id),
  )
  const [selectedMajorIds, setSelectedMajorIds] = useState<number[]>(() =>
    preferences.majors.filter((item) => item.isSelected).map((item) => item.id),
  )
  const [educationLevels, setEducationLevels] = useState<string[]>(
    () => preferences.educationLevels,
  )

  const [targetQuery, setTargetQuery] = useState('')
  const [targetMenuOpen, setTargetMenuOpen] = useState(false)
  const [showCustomTargetForm, setShowCustomTargetForm] = useState(false)
  const [customTargetName, setCustomTargetName] = useState('')
  const [customTargetCategory, setCustomTargetCategory] = useState('Custom')
  const [customTargetKeywords, setCustomTargetKeywords] = useState('')

  const [majorQuery, setMajorQuery] = useState('')
  const [majorMenuOpen, setMajorMenuOpen] = useState(false)
  const [showCustomMajorForm, setShowCustomMajorForm] = useState(false)
  const [customMajorName, setCustomMajorName] = useState('')
  const [customMajorAliases, setCustomMajorAliases] = useState('')

  const selectedTargets = useMemo(
    () =>
      preferences.targets.filter((item) => selectedTargetIds.includes(item.id)),
    [preferences.targets, selectedTargetIds],
  )

  const selectedMajors = useMemo(
    () =>
      preferences.majors.filter((item) => selectedMajorIds.includes(item.id)),
    [preferences.majors, selectedMajorIds],
  )

  const filteredTargets = useMemo(() => {
    const query = targetQuery.trim().toLocaleLowerCase()
    if (!query) return preferences.targets
    return preferences.targets.filter((item) =>
      [item.name, item.category, ...item.keywords]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query),
    )
  }, [preferences.targets, targetQuery])

  const groupedTargets = useMemo(() => {
    const groups = new Map<string, JobTargetPreset[]>()
    for (const item of filteredTargets) {
      const list = groups.get(item.category) ?? []
      list.push(item)
      groups.set(item.category, list)
    }
    return Array.from(groups.entries())
  }, [filteredTargets])

  const filteredMajors = useMemo(() => {
    const query = majorQuery.trim().toLocaleLowerCase()
    if (!query) return preferences.majors
    return preferences.majors.filter((item) =>
      [item.name, ...item.aliases]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query),
    )
  }, [preferences.majors, majorQuery])

  const toggleTarget = (id: number) => {
    setSelectedTargetIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleMajor = (id: number) => {
    setSelectedMajorIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleEducation = (level: string) => {
    setEducationLevels((prev) =>
      prev.includes(level)
        ? prev.filter((item) => item !== level)
        : [...prev, level],
    )
  }

  const handleAddCustomTarget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!customTargetName.trim() || isSaving) return

    const keywords = customTargetKeywords
      .split(/[,\n]/)
      .map((item) => item.trim())
      .filter(Boolean)

    await onCreateCustomTarget(
      customTargetName.trim(),
      customTargetCategory.trim() || 'Custom',
      keywords.length > 0 ? keywords : [customTargetName.trim().toLowerCase()],
    )
    setCustomTargetName('')
    setCustomTargetKeywords('')
    setShowCustomTargetForm(false)
  }

  const handleAddCustomMajor = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!customMajorName.trim() || isSaving) return

    const aliases = customMajorAliases
      .split(/[,\n]/)
      .map((item) => item.trim())
      .filter(Boolean)

    await onCreateCustomMajor(customMajorName.trim(), aliases)
    setCustomMajorName('')
    setCustomMajorAliases('')
    setShowCustomMajorForm(false)
  }

  const handleSave = async () => {
    if (isSaving) return
    await onSaveSelection(selectedTargetIds, selectedMajorIds, educationLevels)
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSaving) {
          onClose()
        }
      }}
    >
      <section
        className="modal-panel modal-panel-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="targets-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">KUSTOMISASI TARGET KERJA</p>
            <h2 id="targets-modal-title">Target Pekerjaan, Jenjang &amp; Jurusan</h2>
          </div>
          <button
            type="button"
            className="button button-quiet"
            disabled={isSaving}
            onClick={onClose}
          >
            Tutup
          </button>
        </div>

        <div className="modal-body">
          <p className="modal-subtitle">
            Pilih satu atau lebih target bidang pekerjaan beserta jenjang dan jurusan
            opsional. Penarikan saat <strong>Refresh Loker</strong> akan mengikuti
            pengaturan ini.
          </p>

          {/* 1. Target Pekerjaan */}
          <div className="target-section">
            <div className="target-section-header">
              <strong>1. Target Pekerjaan / Bidang ({selectedTargets.length} dipilih)</strong>
              <button
                type="button"
                className="button button-secondary"
                disabled={isSaving}
                onClick={() => setShowCustomTargetForm((prev) => !prev)}
              >
                {showCustomTargetForm ? 'Tutup Form Custom' : '+ Tambah Custom Target'}
              </button>
            </div>

            {selectedTargets.length > 0 && (
              <div className="tag-chip-list">
                {selectedTargets.map((target) => (
                  <span className="tag-chip" key={target.id}>
                    <span>{target.name}</span>
                    <button
                      type="button"
                      className="tag-chip-remove"
                      aria-label={`Hapus pilihan ${target.name}`}
                      disabled={isSaving}
                      onClick={() => toggleTarget(target.id)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="target-dropdown">
              <button
                type="button"
                className="target-dropdown-trigger"
                aria-expanded={targetMenuOpen}
                onClick={() => setTargetMenuOpen((prev) => !prev)}
              >
                <span>
                  {targetMenuOpen
                    ? 'Tutup daftar pilihan bidang pekerjaan'
                    : 'Pilih / cari bidang pekerjaan dari katalog...'}
                </span>
                <span>{targetMenuOpen ? '▲' : '▼'}</span>
              </button>

              {targetMenuOpen && (
                <div className="target-dropdown-menu">
                  <input
                    type="search"
                    className="target-dropdown-search"
                    value={targetQuery}
                    placeholder="Cari nama bidang atau keyword (mis. React, Finance, PPIC)..."
                    onChange={(e) => setTargetQuery(e.target.value)}
                  />
                  <div className="target-dropdown-list">
                    {groupedTargets.map(([category, items]) => (
                      <div className="target-group" key={category}>
                        <p className="target-group-title">{category}</p>
                        {items.map((item) => (
                          <div className="target-option-row" key={item.id}>
                            <label className="target-option-label">
                              <input
                                type="checkbox"
                                checked={selectedTargetIds.includes(item.id)}
                                disabled={isSaving}
                                onChange={() => toggleTarget(item.id)}
                              />
                              <span>
                                <strong>{item.name}</strong>
                                <small>{item.keywords.slice(0, 6).join(', ')}</small>
                              </span>
                            </label>
                            {item.isCustom && (
                              <button
                                type="button"
                                className="button button-quiet"
                                disabled={isSaving}
                                title={`Hapus custom target ${item.name}`}
                                onClick={() => void onDeleteCustomTarget(item.id)}
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                    {groupedTargets.length === 0 && (
                      <p className="target-empty-note">
                        Tidak ditemukan di katalog. Klik &ldquo;+ Tambah Custom Target&rdquo; di atas.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {showCustomTargetForm && (
              <form className="career-form-card" onSubmit={handleAddCustomTarget}>
                <div className="career-form-grid">
                  <label className="profile-field">
                    <span className="field-label">Nama Target Pekerjaan</span>
                    <input
                      type="text"
                      required
                      value={customTargetName}
                      onChange={(e) => setCustomTargetName(e.target.value)}
                      placeholder="Contoh: SAP Functional Consultant"
                    />
                  </label>
                  <label className="profile-field">
                    <span className="field-label">Kategori</span>
                    <input
                      type="text"
                      value={customTargetCategory}
                      onChange={(e) => setCustomTargetCategory(e.target.value)}
                      placeholder="Custom"
                    />
                  </label>
                </div>
                <label className="profile-field">
                  <span className="field-label">
                    Job Title &amp; Skill Keywords (pisahkan dengan koma)
                  </span>
                  <input
                    type="text"
                    value={customTargetKeywords}
                    onChange={(e) => setCustomTargetKeywords(e.target.value)}
                    placeholder="Contoh: sap, sap fico, abap, erp consultant"
                  />
                </label>
                <div className="career-form-actions">
                  <button
                    type="submit"
                    className="button button-primary"
                    disabled={isSaving || !customTargetName.trim()}
                  >
                    Simpan Target Custom
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* 2. Jenjang Pendidikan */}
          <div className="target-section">
            <div className="target-section-header">
              <strong>
                2. Jenjang Pendidikan (Opsional —{' '}
                {educationLevels.length === 0
                  ? 'Semua Jenjang'
                  : educationLevels.join(', ')}
                )
              </strong>
            </div>
            <div className="education-pill-row">
              {educationLevelOptions.map((level) => {
                const active = educationLevels.includes(level)
                return (
                  <button
                    key={level}
                    type="button"
                    className={`education-pill${active ? ' is-active' : ''}`}
                    disabled={isSaving}
                    onClick={() => toggleEducation(level)}
                  >
                    {level}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 3. Jurusan / Program Studi */}
          <div className="target-section">
            <div className="target-section-header">
              <strong>
                3. Jurusan / Program Studi (Opsional —{' '}
                {selectedMajors.length === 0
                  ? 'Semua Jurusan'
                  : `${selectedMajors.length} dipilih`}
                )
              </strong>
              <button
                type="button"
                className="button button-secondary"
                disabled={isSaving}
                onClick={() => setShowCustomMajorForm((prev) => !prev)}
              >
                {showCustomMajorForm ? 'Tutup Form Jurusan' : '+ Tambah Custom Jurusan'}
              </button>
            </div>

            {selectedMajors.length > 0 && (
              <div className="tag-chip-list">
                {selectedMajors.map((major: JobMajorPreset) => (
                  <span className="tag-chip" key={major.id}>
                    <span>{major.name}</span>
                    <button
                      type="button"
                      className="tag-chip-remove"
                      aria-label={`Hapus jurusan ${major.name}`}
                      disabled={isSaving}
                      onClick={() => toggleMajor(major.id)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="target-dropdown">
              <button
                type="button"
                className="target-dropdown-trigger"
                aria-expanded={majorMenuOpen}
                onClick={() => setMajorMenuOpen((prev) => !prev)}
              >
                <span>
                  {majorMenuOpen
                    ? 'Tutup daftar jurusan'
                    : 'Pilih / cari jurusan dari katalog...'}
                </span>
                <span>{majorMenuOpen ? '▲' : '▼'}</span>
              </button>

              {majorMenuOpen && (
                <div className="target-dropdown-menu">
                  <input
                    type="search"
                    className="target-dropdown-search"
                    value={majorQuery}
                    placeholder="Cari jurusan (mis. Teknik Informatika, Akuntansi)..."
                    onChange={(e) => setMajorQuery(e.target.value)}
                  />
                  <div className="target-dropdown-list">
                    {filteredMajors.map((major) => (
                      <div className="target-option-row" key={major.id}>
                        <label className="target-option-label">
                          <input
                            type="checkbox"
                            checked={selectedMajorIds.includes(major.id)}
                            disabled={isSaving}
                            onChange={() => toggleMajor(major.id)}
                          />
                          <span>
                            <strong>{major.name}</strong>
                            <small>{major.aliases.join(', ')}</small>
                          </span>
                        </label>
                        {major.isCustom && (
                          <button
                            type="button"
                            className="button button-quiet"
                            disabled={isSaving}
                            onClick={() => void onDeleteCustomMajor(major.id)}
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {showCustomMajorForm && (
              <form className="career-form-card" onSubmit={handleAddCustomMajor}>
                <div className="career-form-grid">
                  <label className="profile-field">
                    <span className="field-label">Nama Jurusan</span>
                    <input
                      type="text"
                      required
                      value={customMajorName}
                      onChange={(e) => setCustomMajorName(e.target.value)}
                      placeholder="Contoh: Teknik Mekatronika"
                    />
                  </label>
                  <label className="profile-field">
                    <span className="field-label">Sinonim / Alias (Opsional, koma)</span>
                    <input
                      type="text"
                      value={customMajorAliases}
                      onChange={(e) => setCustomMajorAliases(e.target.value)}
                      placeholder="mekatronika, mechatronics"
                    />
                  </label>
                </div>
                <div className="career-form-actions">
                  <button
                    type="submit"
                    className="button button-primary"
                    disabled={isSaving || !customMajorName.trim()}
                  >
                    Simpan Jurusan Custom
                  </button>
                </div>
              </form>
            )}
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
              disabled={isSaving}
              onClick={onClose}
            >
              Batal
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={isSaving}
              onClick={() => void handleSave()}
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Target Kerja'}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

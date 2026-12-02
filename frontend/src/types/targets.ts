export const educationLevelOptions = ['SMA/SMK', 'D3', 'D4/S1', 'S2'] as const

export interface JobTargetPreset {
  id: number
  name: string
  category: string
  keywords: string[]
  isSelected: boolean
  isCustom: boolean
}

export interface JobMajorPreset {
  id: number
  name: string
  aliases: string[]
  isSelected: boolean
  isCustom: boolean
}

export interface JobTargetPreferences {
  targets: JobTargetPreset[]
  majors: JobMajorPreset[]
  educationLevels: string[]
}

export interface UpdateJobTargetSelectionRequest {
  selectedTargetIds: number[]
  selectedMajorIds: number[]
  educationLevels: string[]
}

export interface CreateCustomTargetRequest {
  name: string
  category?: string
  keywords: string[]
  selectImmediately?: boolean
}

export interface CreateCustomMajorRequest {
  name: string
  aliases?: string[]
  selectImmediately?: boolean
}

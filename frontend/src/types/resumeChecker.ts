import type { AssistantLanguage } from './assistant'

export interface ResumeCategoryScore {
  score: number
  suggestionCount: number
}

export interface ResumeSkillMatchItem {
  skill: string
  required: boolean
  jobCount: number
  resumeCount: number
}

export interface ResumeDateCheckItem {
  section: string
  reverseChronological: boolean
  includesMonthYear: boolean
  avoidsExactDay: boolean
  atsFormat: boolean
}

export interface ResumeSectionCheckItem {
  name: string
  preview: string
  present: boolean
}

export interface ResumePdfLayoutAudit {
  pageCount: number
  singleColumnPass: boolean
  readableFontSizePass: boolean
  minFontSizePt: number
  pageCountPass: boolean
  warnings: string[]
}

export interface ResumeEditorSuggestion {
  id: string
  category: string
  title: string
  description: string
  points: number
  targetExcerpt: string | null
  suggestedReplacement: string
}

export interface ResumeScanReport {
  matchScore: number
  totalSuggestions: number
  overviewSummary: string
  highlights: string[]
  improvements: string[]
  contentScore: ResumeCategoryScore
  skillsScore: ResumeCategoryScore
  formatScore: ResumeCategoryScore
  sectionsScore: ResumeCategoryScore
  styleScore: ResumeCategoryScore
  measurableResultSuggestions: string[]
  spellingGrammarPass: boolean
  spellingGrammarNote: string
  hardSkills: ResumeSkillMatchItem[]
  softSkills: ResumeSkillMatchItem[]
  dateChecks: ResumeDateCheckItem[]
  resumeLengthPass: boolean
  resumeLengthNote: string
  bulletPointSuggestions: string[]
  sectionChecks: ResumeSectionCheckItem[]
  voicePass: boolean
  voiceNote: string
  toneTags: string[]
  buzzwordsPass: boolean
  buzzwordsNote: string
  editorSuggestions?: ResumeEditorSuggestion[]
  pdfLayoutAudit?: ResumePdfLayoutAudit | null
}

export interface ResumeScanResponse {
  id: number
  targetLabel: string
  fileName: string
  providerUsed: string
  createdAt: string
  report: ResumeScanReport
  resumeText?: string | null
}

export interface ResumeScanSummary {
  id: number
  targetLabel: string
  fileName: string
  matchScore: number
  totalSuggestions: number
  providerUsed: string
  createdAt: string
}

export interface ScanResumeRequest {
  cvFile?: File | null
  resumeText?: string
  jobPostingId?: number
  jobApplicationId?: number
  onGoingJobId?: number
  customJobDescription?: string
  targetLabel?: string
  language?: AssistantLanguage
  images?: File[]
}

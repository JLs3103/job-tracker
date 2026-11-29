export type CoverLetterLanguage = 'Auto' | 'Indonesian' | 'English'

export interface CoverLetterPrefill {
  companyName: string
  jobTitle: string
  location?: string | null
}

export interface GenerateCoverLetterRequest {
  companyName: string
  jobTitle: string
  location?: string | null
  jobDescription?: string
  language: CoverLetterLanguage
  images?: File[]
}

export interface GenerateCoverLetterResponse {
  companyName: string
  jobTitle: string
  location: string | null
  language: string
  providerUsed: string
  headerLines: string[]
  salutation: string
  paragraphs: string[]
  closing: string
  shortIntroMessage: string
  expectedSalary: string
  expectedSalaryRange: string
  salaryJustification: string
}

export interface ExportCoverLetterRequest {
  companyName: string
  jobTitle: string
  location?: string | null
  salutation: string
  paragraphs: string[]
  closing: string
  format: 'docx' | 'pdf' | 'both'
  dateText?: string | null
}

export interface SaveCoverLetterResponse {
  folderPath: string
  savedFiles: string[]
}

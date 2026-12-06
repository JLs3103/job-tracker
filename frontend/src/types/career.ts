export const applicationResults = ['InProgress', 'Rejected', 'Accepted'] as const

export type ApplicationResult = (typeof applicationResults)[number]

export type ApplicationHistoryEventType =
  | 'Created'
  | 'StageChanged'
  | 'ResultChanged'
  | 'FollowUp'

export interface JobApplicationHistoryItem {
  id: number
  jobApplicationId: number
  eventType: ApplicationHistoryEventType | string
  status: string
  result: ApplicationResult
  note: string | null
  occurredAt: string
}

export interface JobApplication {
  id: number
  company: string
  jobTitle: string
  appliedVia: string
  appliedLink: string | null
  appliedDate: string
  lastUpdated: string
  status: string
  result: ApplicationResult
  sourceJobPostingId: number | null
  notes?: string | null
  nextInterviewAt?: string | null
  history?: JobApplicationHistoryItem[]
}

export interface CreateJobApplicationRequest {
  company: string
  jobTitle: string
  appliedVia: string
  appliedLink?: string | null
  appliedDate?: string
  lastUpdated?: string
  status?: string
  result?: ApplicationResult
  notes?: string | null
  nextInterviewAt?: string | null
}

export interface UpdateJobApplicationRequest {
  company?: string
  jobTitle?: string
  appliedVia?: string
  appliedLink?: string | null
  appliedDate?: string
  lastUpdated?: string
  status?: string
  result?: ApplicationResult
  notes?: string | null
  nextInterviewAt?: string | null
  clearNextInterviewAt?: boolean
}

export interface OnGoingJob {
  id: number
  company: string
  jobTitle: string
  link: string
  notes: string | null
  createdAt: string
}

export interface CreateOnGoingJobRequest {
  company: string
  jobTitle: string
  link: string
  notes?: string | null
}

export interface CareerSite {
  id: number
  name: string
  url: string
  lastJobUpdated: string | null
  lastCheckedAt: string | null
}

export interface CreateCareerSiteRequest {
  name: string
  url: string
  lastJobUpdated?: string | null
}

export interface UpdateCareerSiteRequest {
  name?: string
  url?: string
  lastJobUpdated?: string | null
}

export type CareerRestoreMode = 'Merge' | 'Replace'

export interface CareerBackupPayload {
  version: number
  exportedAt: string
  profile: Record<string, unknown> | null
  applications: JobApplication[]
  onGoingJobs: OnGoingJob[]
  careerSites: CareerSite[]
}

export interface CareerRestoreResponse {
  applicationsRestored: number
  onGoingRestored: number
  careerSitesRestored: number
  profileRestored: boolean
}

export interface CareerChatMessage {
  role: 'user' | 'assistant'
  content: string
  providerUsed?: string
}

export interface AssistantContextRef {
  jobPostingId?: number
  jobApplicationId?: number
  onGoingJobId?: number
  label?: string
}

export interface AssistantContextOption {
  key: string
  kind: 'application' | 'ongoing' | 'posting'
  id: number
  label: string
  subtitle: string
}

export type AssistantLanguage = 'Auto' | 'Indonesian' | 'English'

export interface CareerChatRequest {
  message: string
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
  jobPostingId?: number
  jobApplicationId?: number
  onGoingJobId?: number
  includeTrackerSummary?: boolean
  language?: AssistantLanguage
}

export interface CareerChatResponse {
  reply: string
  providerUsed: string
  contextLabel: string | null
}

export interface InterviewPrepRequest {
  jobPostingId?: number
  jobApplicationId?: number
  onGoingJobId?: number
  customJobDescription?: string
  language?: AssistantLanguage
  images?: File[]
}

export interface InterviewPrepQuestion {
  category: string
  question: string
  focusTip: string
  sampleOutline: string
}

export interface InterviewPrepResponse {
  fitScore: number
  fitSummary: string
  strengths: string[]
  gaps: string[]
  questions: InterviewPrepQuestion[]
  providerUsed: string
  contextLabel: string | null
}

export interface AiProviderStatus {
  geminiConfigured: boolean
  geminiModel: string
  ollamaReachable: boolean
  ollamaModel: string
  activeMode: string
}

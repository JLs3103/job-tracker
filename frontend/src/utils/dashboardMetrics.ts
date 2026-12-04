import type { JobApplication } from '../types/career'

export const FOLLOW_UP_THRESHOLD_DAYS = 7

export interface FollowUpCandidate {
  application: JobApplication
  daysSinceUpdate: number
}

export interface ChannelMetric {
  channel: string
  total: number
  progressed: number
  accepted: number
}

export interface MonthlyMetric {
  monthKey: string
  label: string
  count: number
}

export interface DashboardMetrics {
  totalApplications: number
  inProgressCount: number
  acceptedCount: number
  rejectedCount: number
  progressedCount: number
  progressRatePercent: number
  followUps: FollowUpCandidate[]
  channels: ChannelMetric[]
  monthlyActivity: MonthlyMetric[]
}

const monthLabelFormatter = new Intl.DateTimeFormat('id-ID', {
  month: 'short',
  year: 'numeric',
})

export function isProgressedStatus(status: string): boolean {
  const normalized = status.trim().toLocaleLowerCase()
  return Boolean(normalized) && normalized !== 'applied'
}

export function getDaysSince(isoDate: string, nowMs = Date.now()): number {
  const parsed = new Date(isoDate).getTime()
  if (!Number.isFinite(parsed)) return 0
  return Math.max(0, Math.floor((nowMs - parsed) / (24 * 60 * 60 * 1000)))
}

export function computeDashboardMetrics(
  applications: JobApplication[],
  nowMs = Date.now(),
): DashboardMetrics {
  const inProgress = applications.filter((item) => item.result === 'InProgress')
  const accepted = applications.filter((item) => item.result === 'Accepted')
  const rejected = applications.filter((item) => item.result === 'Rejected')
  const progressed = applications.filter(
    (item) => item.result === 'Accepted' || isProgressedStatus(item.status),
  )

  const progressRatePercent =
    applications.length > 0
      ? Math.round((progressed.length / applications.length) * 100)
      : 0

  const followUps: FollowUpCandidate[] = inProgress
    .map((application) => ({
      application,
      daysSinceUpdate: getDaysSince(application.lastUpdated, nowMs),
    }))
    .filter((entry) => entry.daysSinceUpdate >= FOLLOW_UP_THRESHOLD_DAYS)
    .sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate)

  const channelMap = new Map<string, ChannelMetric>()
  for (const item of applications) {
    const channel = item.appliedVia.trim() || 'Lainnya'
    const current = channelMap.get(channel) ?? {
      channel,
      total: 0,
      progressed: 0,
      accepted: 0,
    }
    current.total += 1
    if (item.result === 'Accepted' || isProgressedStatus(item.status)) {
      current.progressed += 1
    }
    if (item.result === 'Accepted') {
      current.accepted += 1
    }
    channelMap.set(channel, current)
  }
  const channels = Array.from(channelMap.values()).sort(
    (a, b) => b.total - a.total || a.channel.localeCompare(b.channel),
  )

  const monthMap = new Map<string, MonthlyMetric>()
  for (const item of applications) {
    const date = new Date(item.appliedDate)
    if (Number.isNaN(date.getTime())) continue
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const monthKey = `${year}-${month}`
    const current = monthMap.get(monthKey) ?? {
      monthKey,
      label: monthLabelFormatter.format(date),
      count: 0,
    }
    current.count += 1
    monthMap.set(monthKey, current)
  }
  const monthlyActivity = Array.from(monthMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .slice(-6)

  return {
    totalApplications: applications.length,
    inProgressCount: inProgress.length,
    acceptedCount: accepted.length,
    rejectedCount: rejected.length,
    progressedCount: progressed.length,
    progressRatePercent,
    followUps,
    channels,
    monthlyActivity,
  }
}

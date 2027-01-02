import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Allow only https:// URLs for external images to avoid mixed content or data: URIs. */
export function safeImageUrl(url?: string): string | undefined {
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' ? parsed.href : undefined
  } catch {
    return undefined
  }
}

/**
 * Calculate relationship health color based on score
 */
export function getHealthColor(score: number): 'high' | 'medium' | 'low' {
  if (score >= 70) return 'high'
  if (score >= 40) return 'medium'
  return 'low'
}

/**
 * Calculate orbit distance based on health score and intimacy
 * Higher health = closer to center
 * Capped at 260px to fit within the 600px container
 */
export function calculateOrbitDistance(
  healthScore: number,
  intimacyLevel: number,
  baseDistance: number = 80
): number {
  // Intimacy affects base distance (closer = more intimate)
  const intimacyFactor = 1 - (intimacyLevel - 1) / 9 // 0 to 1, where 10 intimacy = 0
  
  // Health affects variance (lower health = drifts further)
  const healthVariance = (100 - healthScore) * 1.5
  
  const distance = baseDistance + (intimacyFactor * 80) + healthVariance
  
  // Cap at 260px to stay within container
  return Math.min(distance, 260)
}

/**
 * Get status badge styling based on automation policy
 */
export function getAutomationPolicyStyle(policy: string): {
  bg: string
  text: string
  label: string
} {
  switch (policy) {
    case 'ALWAYS_AUTO_SEND':
      return { bg: 'bg-cyber-emerald/20', text: 'text-cyber-emerald', label: 'Auto' }
    case 'AUTO_SEND_LOW_RISK':
      return { bg: 'bg-solar-amber/20', text: 'text-solar-amber', label: 'Smart' }
    case 'ALWAYS_REVIEW':
    default:
      return { bg: 'bg-neon-violet/20', text: 'text-neon-violet', label: 'Review' }
  }
}

import type { Contact } from '@/types';
import { differenceInDays, parseISO } from 'date-fns';

/**
 * Ideal days between contacts for an intimacy level (1-10). A missing or zero
 * level counts as 5. The score stays at 100 while days since last contact is
 * at most this value: 1 -> 54.5, 5 -> 32.5, 10 -> 5 (never below 2).
 */
export function idealFrequencyDays(intimacy: number): number {
  return Math.max(2, 60 - ((intimacy || 5) * 5.5));
}

/**
 * Whole days between contacts: the last day on which the health score is
 * still 100. Used for due dates and the frequency label.
 */
export function cadenceDays(intimacy: number): number {
  return Math.floor(idealFrequencyDays(intimacy));
}

/**
 * Calculates relationship health score (0-100) based on interaction history.
 * 
 * Logic:
 * - Start with 100
 * - Decay based on days since last interaction
 * - Higher intimacy levels decay faster (require more frequent contact)
 * - Penalties for "ghosting" or missed scheduled events (not implemented yet)
 */
export function calculateHealthScore(contact: Contact, now: Date = new Date()): number {
  if (!contact.lastInteractionDate) return 50; // Neutral start
  
  const daysSince = differenceInDays(now, parseISO(contact.lastInteractionDate));
  const intimacy = contact.intimacyLevel || 5;
  const idealFrequency = idealFrequencyDays(intimacy);
  
  if (daysSince <= idealFrequency) return 100;
  
  const overdueDays = daysSince - idealFrequency;
  const decayRate = 2 + (intimacy / 2); // Higher intimacy = faster decay
  
  const rawScore = 100 - (overdueDays * decayRate);
  return Math.max(0, Math.min(100, Math.round(rawScore)));
}

/**
 * Calculates risk of ghosting (0.0 - 1.0).
 * High score = high risk that the contact is ghosting the user.
 */
export function calculateGhostingRisk(contact: Contact, now: Date = new Date()): number {
  const health = calculateHealthScore(contact, now);
  
  // Inverse of health, but weighted
  let risk = (100 - health) / 100;
  
  // Boost risk if intimacy is high but health is low (unexpected silence)
  if (contact.intimacyLevel > 7 && health < 40) {
    risk = Math.min(1, risk * 1.5);
  }
  
  return parseFloat(risk.toFixed(2));
}

/**
 * Suggests an automation policy based on intimacy level.
 * High intimacy -> More manual/personal (ALWAYS_REVIEW)
 * Low intimacy -> safe to automate (AUTO_SEND_LOW_RISK)
 */
export function suggestAutoPolicy(intimacy: number): 'ALWAYS_REVIEW' | 'AUTO_SEND_LOW_RISK' | 'ALWAYS_AUTO_SEND' {
  if (intimacy >= 8) return 'ALWAYS_REVIEW'; // Partner/Close Family
  if (intimacy >= 4) return 'AUTO_SEND_LOW_RISK'; // Friends
  return 'ALWAYS_AUTO_SEND'; // Network/Acquaintances
}

/**
 * Describes the contact frequency the health score expects, in the same
 * whole days the cadence uses (e.g. intimacy 5 -> "About every 32 days").
 */
export function getFrequencyDescription(intimacy: number): string {
  return `About every ${cadenceDays(intimacy)} days`;
}

/**
 * Returns a color class based on health score.
 */
export function getHealthColorClass(score: number): string {
  if (score >= 80) return 'text-cyber-emerald';
  if (score >= 50) return 'text-solar-amber';
  return 'text-toxic-rose';
}

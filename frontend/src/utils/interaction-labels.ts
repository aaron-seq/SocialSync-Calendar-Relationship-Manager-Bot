/**
 * Display labels for interaction logs. Pure; shared by blocs and components.
 */
import type { InteractionPlatform, InteractionType } from '@/types';

export const INTERACTION_TYPE_OPTIONS: { value: InteractionType; label: string }[] = [
  { value: 'MESSAGE_SENT', label: 'Message sent' },
  { value: 'MESSAGE_RECEIVED', label: 'Message received' },
  { value: 'CALL', label: 'Call' },
  { value: 'VIDEO_CALL', label: 'Video call' },
  { value: 'MEETING', label: 'Met up' },
  { value: 'GIFT_SENT', label: 'Gift sent' },
  { value: 'GIFT_RECEIVED', label: 'Gift received' },
  { value: 'NOTE', label: 'Note' },
];

const PLATFORM_LABELS: Record<InteractionPlatform, string> = {
  WHATSAPP: 'WhatsApp',
  INSTAGRAM: 'Instagram',
  EMAIL: 'Email',
  SMS: 'SMS',
  IN_PERSON: 'In person',
  PHONE: 'Phone',
  VIDEO: 'Video',
};

export function interactionTypeLabel(type: InteractionType): string {
  return INTERACTION_TYPE_OPTIONS.find(o => o.value === type)?.label ?? type;
}

export function platformLabel(platform: InteractionPlatform): string {
  return PLATFORM_LABELS[platform] ?? platform;
}

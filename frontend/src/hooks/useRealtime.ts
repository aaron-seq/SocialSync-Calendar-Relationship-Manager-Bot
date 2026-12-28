import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase.service';
import { logger } from '@/lib/logger';

type RealtimeEvent = 'INSERT' | 'UPDATE' | 'DELETE' | '*';

interface UseRealtimeOptions {
  table: string;
  channelName?: string;
  event?: RealtimeEvent;
  filter?: string;
  enabled?: boolean;
  onInsert?: (payload: any) => void;
  onUpdate?: (payload: any) => void;
  onDelete?: (payload: any) => void;
}

/**
 * Hook to subscribe to Supabase Realtime changes.
 */
export function useRealtime({
  table,
  channelName,
  event = '*',
  filter,
  enabled = true,
  onInsert,
  onUpdate,
  onDelete,
}: UseRealtimeOptions) {
  // Callers pass inline callbacks. Reading them through a ref keeps one
  // subscription per mount instead of one per render.
  const callbacks = useRef({ onInsert, onUpdate, onDelete });
  useLayoutEffect(() => {
    callbacks.current = { onInsert, onUpdate, onDelete };
  });

  // The client hands out one channel per topic, so a shared topic would let one
  // hook's unmount close the channel for the others.
  const channelId = `${channelName || `public:${table}`}:${useId()}`;

  useEffect(() => {
    // Without credentials getSupabaseClient() throws, and a throw in an
    // effect unmounts the entire app. Skip realtime instead.
    if (!enabled || !isSupabaseConfigured()) return;

    const client = getSupabaseClient();
    
    // Create channel
    const channel = client
      .channel(channelId)
      .on(
        'postgres_changes' as any,
        {
          event,
          schema: 'public',
          table,
          filter,
        },
        (payload: any) => {
          logger.debug(`Realtime ${payload.eventType} on ${table}`);
          
          switch (payload.eventType) {
            case 'INSERT':
              callbacks.current.onInsert?.(payload.new);
              break;
            case 'UPDATE':
              callbacks.current.onUpdate?.(payload.new);
              break;
            case 'DELETE':
              callbacks.current.onDelete?.(payload.old);
              break;
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          logger.debug(`Subscribed to realtime channel: ${channelId}`);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          logger.warn('Realtime subscription failed', { table, status });
        }
      });

    // Cleanup
    return () => {
      logger.debug(`Unsubscribing from channel: ${channelId}`);
      client.removeChannel(channel);
    };
  }, [table, channelId, event, filter, enabled]);
}

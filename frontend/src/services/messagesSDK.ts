import { getSupabaseClient } from './supabase.service';
import { readAllPages } from './accountSDK';
import { telemetry } from '@/utils/telemetry';
import type { Draft, DraftWithContext, Event } from '@/types';
import { ContactsSDK, type SDKResponse } from './contactsSDK';
import { generateDraftContent } from './llm.service';
import { determineDraftStatus } from '@/utils/automation-policy';

export class MessagesSDK {
  private static get client() {
    return getSupabaseClient();
  }

  /**
   * Generate a new draft for a contact/event.
   * Fetches context, calls AI service, and saves to queue.
   */
  static async generateDraft(
    contactId: string, 
    eventId?: string,
  ): Promise<SDKResponse<DraftWithContext>> {
    return telemetry.measure('MessagesSDK.generateDraft', async () => {
      try {
        // 1. Fetch Contact Context
        const { data: contact, error: contactError } = await this.client
          .from('contacts')
          .select('*')
          .eq('id', contactId)
          .single();
          
        if (contactError || !contact) throw new Error('Contact not found');

        // 2. Fetch Event Context (if applicable)
        let event: Event | null = null;
        if (eventId) {
          const { data: eventData, error: eventError } = await this.client
            .from('events')
            .select('*')
            .eq('id', eventId)
            .single();
          if (eventError) throw new Error(`Could not load event: ${eventError.message}`);
          if (!eventData || eventData.contact_id !== contactId) {
            throw new Error('Event not found for this contact');
          }
          event = {
            id: eventData.id,
            contactId: eventData.contact_id,
            eventType: eventData.event_type,
            eventName: eventData.event_name,
            eventDate: eventData.event_date,
            originalYear: eventData.original_year,
            recurrenceRule: eventData.recurrence_rule,
            significanceLevel: eventData.significance_level,
            automationOverride: eventData.automation_override,
            reminderDaysBefore: eventData.reminder_days_before,
            notes: eventData.notes,
            createdAt: eventData.created_at,
            updatedAt: eventData.updated_at,
          };
        }

        // 3. Generate Content
        const contactModel = ContactsSDK.mapDatabaseToContact(contact);
        const generation = await generateDraftContent(contactModel, event);
        const { content, rationale, modelUsed } = generation;
        if (!generation.success || typeof content !== 'string' || !content.trim()) {
          throw new Error(generation.error || 'Draft generation returned no usable message');
        }

        // 4. Determine Status (does it need review?)
        const status = determineDraftStatus(contactModel.defaultAutoPolicy, event, modelUsed);

        // 5. Save to Queue
        const { data: draft, error: insertError } = await this.client
          .from('message_queue')
          .insert({
            contact_id: contactId,
            event_id: eventId,
            generated_content: content,
            ai_rationale: rationale,
            status,
            ai_model_used: modelUsed || 'unknown',
            platform_used: contact.default_channel || 'WHATSAPP',
            scheduled_send_time: event?.eventDate || new Date().toISOString()
          })
          .select()
          .single();

        if (insertError) throw insertError;

        return { success: true, data: {
          ...this.mapDatabaseToDraft(draft),
          contactName: contactModel.fullName,
          contactAvatar: contactModel.avatarUrl,
          healthScore: contactModel.healthScore,
          eventType: event?.eventType,
          eventName: event?.eventName,
        }, error: null };
      } catch (err) {
        telemetry.trackError(err as Error, 'MessagesSDK.generateDraft');
        return { success: false, data: null, error: err as Error };
      }
    });
  }

  /**
   * Fetch pending drafts needing review.
   */
  static async getPendingDrafts(): Promise<SDKResponse<DraftWithContext[]>> {
    return telemetry.measure('MessagesSDK.getPendingDrafts', async () => {
      try {
        const data = await readAllPages<Record<string, unknown> & { id: string }>('message_queue', () =>
          this.client
            .from('message_queue')
            .select(`
              *,
              contacts (
                full_name,
                avatar_url,
                health_score,
                last_interaction_date,
                intimacy_level
              ),
              events (
                event_type,
                event_name
              )
            `, { count: 'exact' })
            .in('status', ['WAITING_FOR_REVIEW', 'APPROVED_WAITING'])
        );

        const drafts: DraftWithContext[] = data.map((row: any) => ({
          ...this.mapDatabaseToDraft(row),
          contactName: row.contacts.full_name,
          contactAvatar: row.contacts.avatar_url,
          healthScore: ContactsSDK.mapDatabaseToContact(row.contacts).healthScore,
          eventType: row.events?.event_type,
          eventName: row.events?.event_name,
          // Explicitly map these fields to ensure frontend gets them
          aiRationale: row.ai_rationale,
          generatedGifUrl: row.generated_gif_url
        }));

        // Keyset pagination orders by id; restore scheduled_send_time ASC (nulls last).
        drafts.sort((a, b) => {
          if (!a.scheduledSendTime && !b.scheduledSendTime) return 0;
          if (!a.scheduledSendTime) return 1;
          if (!b.scheduledSendTime) return -1;
          const diff = Date.parse(a.scheduledSendTime) - Date.parse(b.scheduledSendTime);
          return Number.isNaN(diff) ? a.scheduledSendTime.localeCompare(b.scheduledSendTime) : diff;
        });

        return { success: true, data: drafts, error: null };
      } catch (err) {
        telemetry.trackError(err as Error, 'MessagesSDK.getPendingDrafts');
        return { success: false, data: null, error: err as Error };
      }
    });
  }

  /**
   * Approve a draft for sending. `updatedAt` is the version the user was
   * shown, passed back exactly as loaded: if the draft changed since then (an
   * edit in another tab), nothing is approved. Returns the new version so an
   * immediate edit or cancel without refetching stays concurrency-checked.
   */
  static async approveDraft(draftId: string, updatedAt: string): Promise<SDKResponse<{ updatedAt: string }>> {
    return telemetry.measure('MessagesSDK.approveDraft', async () => {
      try {
        const { data, error } = await this.client
          .from('message_queue')
          .update({ status: 'APPROVED_WAITING' })
          .eq('id', draftId)
          .eq('status', 'WAITING_FOR_REVIEW')
          .eq('updated_at', updatedAt)
          .select('id, updated_at');

        if (error) throw error;
        if (data?.length !== 1) throw new Error('Draft is unavailable or no longer awaiting review. Refresh the queue.');
        
        telemetry.track('message.approved', { draftId });
        return { success: true, data: { updatedAt: data[0].updated_at }, error: null };
      } catch (err) {
        telemetry.trackError(err as Error, 'MessagesSDK.approveDraft');
        return { success: false, data: null, error: err as Error };
      }
    });
  }

  /**
   * Update draft content (user edit). Pass `expectedUpdatedAt` to reject stale
   * edits; returns the new version for follow-up actions.
   */
  static async updateDraft(
    draftId: string,
    content: string,
    expectedUpdatedAt?: string
  ): Promise<SDKResponse<{ updatedAt: string }>> {
    return telemetry.measure('MessagesSDK.updateDraft', async () => {
      try {
        const trimmedContent = content.trim();
        if (!trimmedContent) throw new Error('Draft content cannot be empty');
        let query = this.client
          .from('message_queue')
          .update({ 
            generated_content: trimmedContent,
            user_edited: true,
            edited_content: trimmedContent,
            status: 'WAITING_FOR_REVIEW',
          })
          .eq('id', draftId)
          .in('status', ['WAITING_FOR_REVIEW', 'APPROVED_WAITING']);
        if (expectedUpdatedAt !== undefined) {
          query = query.eq('updated_at', expectedUpdatedAt);
        }
        const { data, error } = await query.select('id, updated_at');

        if (error) throw error;
        if (data?.length !== 1) {
          throw new Error(
            expectedUpdatedAt !== undefined
              ? 'Draft changed elsewhere or is no longer editable. Refresh the queue.'
              : 'Draft is unavailable or no longer editable. Refresh the queue.'
          );
        }
        return { success: true, data: { updatedAt: data[0].updated_at }, error: null };
      } catch (err) {
        telemetry.trackError(err as Error, 'MessagesSDK.updateDraft');
        return { success: false, data: null, error: err as Error };
      }
    });
  }
  
  /**
   * Reject/Cancel a draft. Pass `expectedUpdatedAt` to reject stale cancels
   * when the draft changed in another tab.
   */
  static async rejectDraft(draftId: string, expectedUpdatedAt?: string): Promise<SDKResponse<void>> {
    return telemetry.measure('MessagesSDK.rejectDraft', async () => {
      try {
        let query = this.client
          .from('message_queue')
          .update({ status: 'CANCELLED' })
          .eq('id', draftId)
          .in('status', ['WAITING_FOR_REVIEW', 'APPROVED_WAITING']);
        if (expectedUpdatedAt !== undefined) {
          query = query.eq('updated_at', expectedUpdatedAt);
        }
        const { data, error } = await query.select('id');

        if (error) throw error;
        if (data?.length !== 1) {
          throw new Error(
            expectedUpdatedAt !== undefined
              ? 'Draft changed elsewhere or is no longer cancellable. Refresh the queue.'
              : 'Draft is unavailable or no longer cancellable. Refresh the queue.'
          );
        }
        
        telemetry.track('message.rejected', { draftId });
        return { success: true, data: undefined, error: null };
      } catch (err) {
        telemetry.trackError(err as Error, 'MessagesSDK.rejectDraft');
        return { success: false, data: null, error: err as Error };
      }
    });
  }

  /**
   * Record that the user sent an approved draft themselves (the app sends
   * nothing). The database function also logs the contact, all or nothing.
   */
  static async markSent(draftId: string): Promise<SDKResponse<void>> {
    return this.callDraftFunction('mark_draft_sent', draftId);
  }

  /** Undo markSent: back to approved, without the contact log it made. */
  static async undoMarkSent(draftId: string): Promise<SDKResponse<void>> {
    return this.callDraftFunction('undo_mark_draft_sent', draftId);
  }

  /** Both functions raise an error when they change nothing, and return the draft's id. */
  private static async callDraftFunction(
    name: 'mark_draft_sent' | 'undo_mark_draft_sent',
    draftId: string,
  ): Promise<SDKResponse<void>> {
    return telemetry.measure(`MessagesSDK.${name}`, async () => {
      try {
        const { data, error } = await this.client.rpc(name, { draft_id: draftId });
        if (error) throw error;
        // supabase-js reports a proxy's empty 404 as a success.
        if (data !== draftId) throw new Error('The server did not confirm the change. Refresh the queue.');
        return { success: true, data: undefined, error: null };
      } catch (err) {
        telemetry.trackError(err as Error, `MessagesSDK.${name}`);
        return { success: false, data: null, error: err as Error };
      }
    });
  }

  // --- Mappers ---

  private static mapDatabaseToDraft(row: any): Draft {
    return {
      id: row.id,
      eventId: row.event_id,
      contactId: row.contact_id,
      generatedContent: row.generated_content,
      generatedGifQuery: row.generated_gif_query,
      generatedGifUrl: row.generated_gif_url,
      aiRationale: row.ai_rationale,
      aiModelUsed: row.ai_model_used,
      alternativeDrafts: row.alternative_drafts,
      status: row.status,
      scheduledSendTime: row.scheduled_send_time,
      actualSentTime: row.actual_sent_time,
      platformUsed: row.platform_used,
      deliveryStatus: row.delivery_status,
      errorMessage: row.error_message,
      userEdited: row.user_edited,
      editedContent: row.edited_content,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
}

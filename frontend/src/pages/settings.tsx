import { useState, type FormEvent } from 'react';
import { GlassCard } from '@/components/ui/glass-card';
import { ToastContainer, useToasts } from '@/components/ui/toast';
import { useAccount } from '@/bloc/account/account.bloc';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { useMessages } from '@/bloc/messages/messages.bloc';
import { calculateAverageHealth } from '@/bloc/contacts/contacts.bloc';
import { Database, Sparkles, Bell, User, Check, X, Download, Trash2 } from 'lucide-react';

const DELETE_PHRASE = 'delete all my data';

function StatusRow({ label, ok, detail }: { label: string; ok: boolean; detail: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div>
        <p className="text-sm text-starlight">{label}</p>
        <p className="text-xs text-moon-dust break-all">{detail}</p>
      </div>
      {ok ? (
        <span className="flex items-center gap-1 text-xs text-cyber-emerald flex-shrink-0">
          <Check className="w-3.5 h-3.5" /> Connected
        </span>
      ) : (
        <span className="flex items-center gap-1 text-xs text-solar-amber flex-shrink-0">
          <X className="w-3.5 h-3.5" /> Not set
        </span>
      )}
    </div>
  );
}

export function Settings() {
  const { contacts, isLoading: contactsLoading, error: contactsError, refetch: refetchContacts } = useContacts();
  const { drafts, isLoading: draftsLoading, error: draftsError, refetch: refetchDrafts } = useMessages();
  const { userId, llmConfigured: groqReady, isExporting, exportData, isDeleting, deleteData } = useAccount();
  const { toasts, addToast, dismissToast } = useToasts();
  const [permission, setPermission] = useState(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );

  const [confirmation, setConfirmation] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const canDelete = confirmation === DELETE_PHRASE && !isDeleting && !isExporting;

  // Never show a zero that only means "not loaded".
  const contactValue = (value: string | number) => (contactsError ? '—' : contactsLoading ? '…' : value);
  const draftCount = draftsError ? '—' : draftsLoading ? '…' : drafts.length;
  const notLoaded = [contactsError && 'contacts', draftsError && 'drafts'].filter(Boolean).join(' and ');

  const retryLoad = () => {
    if (contactsError) refetchContacts();
    if (draftsError) refetchDrafts();
  };

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';

  const handleExport = async () => {
    try {
      await exportData();
      addToast({ type: 'success', message: 'Export downloaded' });
    } catch (err) {
      addToast({ type: 'error', message: `Export failed: ${(err as Error).message}` });
    }
  };

  const handleDelete = async (e: FormEvent) => {
    e.preventDefault();
    if (!canDelete) return;
    setDeleteError(null);
    try {
      await deleteData();
    } catch (err) {
      setDeleteError((err as Error).message);
    }
  };

  const requestPermission = async () => {
    if (typeof Notification === 'undefined') return;
    setPermission(await Notification.requestPermission());
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-display font-bold text-starlight">Settings</h1>
        <p className="text-moon-dust mt-1">Connection status and preferences</p>
      </div>

      <GlassCard className="p-5">
        <h2 className="font-medium text-starlight flex items-center gap-2 mb-3">
          <Database className="w-4 h-4 text-neon-violet" /> Connections
        </h2>
        <div className="divide-y divide-white/5">
          <StatusRow
            label="Supabase"
            ok={Boolean(supabaseUrl)}
            detail={supabaseUrl || 'Set VITE_SUPABASE_URL in frontend/.env'}
          />
          <StatusRow
            label="Groq"
            ok={groqReady}
            detail={
              groqReady
                ? 'llama-3.3-70b-versatile'
                : 'No VITE_GROQ_API_KEY — drafts use built-in templates'
            }
          />
        </div>
      </GlassCard>

      <GlassCard className="p-5">
        <h2 className="font-medium text-starlight flex items-center gap-2 mb-3">
          <Bell className="w-4 h-4 text-neon-violet" /> Notifications
        </h2>
        {permission === 'unsupported' && (
          <p className="text-sm text-moon-dust">This browser does not support notifications.</p>
        )}
        {permission === 'granted' && (
          <p className="text-sm text-cyber-emerald flex items-center gap-2">
            <Check className="w-4 h-4" /> Permission granted. Supported browsers can show reminders while SocialSync is open.
          </p>
        )}
        {permission === 'denied' && (
          <p className="text-sm text-moon-dust">
            Blocked. Re-enable notifications for this site in your browser settings.
          </p>
        )}
        {permission === 'default' && (
          <button onClick={requestPermission} className="btn-neon text-sm">
            Enable browser notifications
          </button>
        )}
      </GlassCard>

      <GlassCard className="p-5">
        <h2 className="font-medium text-starlight flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-neon-violet" /> Your data
        </h2>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <p className="text-2xl font-display font-bold text-starlight">{contactValue(contacts.length)}</p>
            <p className="text-xs text-moon-dust">Contacts</p>
          </div>
          <div>
            <p className="text-2xl font-display font-bold text-starlight">{draftCount}</p>
            <p className="text-xs text-moon-dust">Drafts</p>
          </div>
          <div>
            <p className="text-2xl font-display font-bold text-starlight">
              {contactValue(contacts.length > 0 ? `${calculateAverageHealth(contacts)}%` : '—')}
            </p>
            <p className="text-xs text-moon-dust">Avg health</p>
          </div>
        </div>
        {notLoaded && (
          <p role="alert" className="text-sm text-solar-amber mt-4">
            Could not load your {notLoaded}.
            <button type="button" onClick={retryLoad} className="ml-2 text-neon-violet hover:text-starlight transition-colors">
              Retry
            </button>
          </p>
        )}
      </GlassCard>

      <GlassCard className="p-5">
        <h2 className="font-medium text-starlight flex items-center gap-2 mb-3">
          <User className="w-4 h-4 text-neon-violet" /> Account
        </h2>
        <p className="text-sm text-moon-dust">
          You are signed in anonymously. Your data is tied to this browser and is not
          shared across devices.
        </p>
        <p className="text-xs text-moon-dust/60 font-mono mt-2 break-all">
          {userId === undefined ? 'Loading…' : userId ? `User ID: ${userId}` : 'Could not read your user ID'}
        </p>
        <div className="mt-4 pt-4 border-t border-white/5">
          <button
            onClick={handleExport}
            disabled={isExporting || isDeleting}
            className="btn-neon text-sm flex items-center gap-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> {isExporting ? 'Exporting…' : 'Export my data'}
          </button>
          <p className="text-xs text-moon-dust mt-2">
            Downloads everything stored for this browser's account as a JSON file. Anonymous
            accounts can't be recovered if browser data is cleared, so keep a copy.
          </p>
        </div>
      </GlassCard>

      <GlassCard className="p-5 border border-toxic-rose/30">
        <h2 className="font-medium text-starlight flex items-center gap-2 mb-3">
          <Trash2 className="w-4 h-4 text-toxic-rose" /> Delete your data
        </h2>
        <p className="text-sm text-moon-dust">
          Deletes every contact, event, draft, logged interaction, saved asset and preference in
          this account, and clears what SocialSync keeps in this browser. This cannot be undone.
          Export your data first if you might want it later.
        </p>
        <p className="text-xs text-moon-dust mt-2">
          An empty anonymous sign-in record, a random ID with none of the data above, stays in
          the database.
        </p>
        <form onSubmit={handleDelete} className="mt-4">
          <label htmlFor="delete-confirmation" className="block text-sm text-starlight mb-2">
            Type <strong>{DELETE_PHRASE}</strong> to confirm
          </label>
          <input
            id="delete-confirmation"
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={confirmation}
            onChange={e => setConfirmation(e.target.value)}
            className="block w-full max-w-sm mb-3 px-4 py-2.5 rounded-xl bg-void-slate/50 border border-white/10 text-starlight focus:outline-none focus:border-neon-violet/50 transition-colors"
          />
          <button
            type="submit"
            disabled={!canDelete}
            className="btn-neon text-sm flex items-center gap-2 text-toxic-rose border-toxic-rose/30 hover:bg-toxic-rose/10 disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" /> {isDeleting ? 'Deleting…' : 'Delete all my data'}
          </button>
        </form>
        {deleteError && (
          <p role="alert" className="text-sm text-toxic-rose mt-3">{deleteError}</p>
        )}
      </GlassCard>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

import { useState } from 'react';
import { GlassCard } from '@/components/ui/glass-card';
import { ToastContainer, useToasts } from '@/components/ui/toast';
import { useAccount } from '@/bloc/account/account.bloc';
import { useContacts } from '@/bloc/contacts/contacts.bloc';
import { useMessages } from '@/bloc/messages/messages.bloc';
import { calculateAverageHealth } from '@/bloc/contacts/contacts.bloc';
import { Database, Sparkles, Bell, User, Check, X, Download } from 'lucide-react';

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
  const { userId, llmConfigured: groqReady, isExporting, exportData } = useAccount();
  const { toasts, addToast, dismissToast } = useToasts();
  const [permission, setPermission] = useState(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );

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
            disabled={isExporting}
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

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

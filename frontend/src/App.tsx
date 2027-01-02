import { useCallback, useEffect, useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import { DashboardLayout } from './layouts/dashboard-layout'
import { Dashboard } from './pages/dashboard'
import { ReviewQueue } from './pages/review-queue'
import { Calendar } from './pages/calendar'
import { Contacts } from './pages/contacts'
import { Settings } from './pages/settings'
import { NotFound } from './pages/not-found'
import { GlassCard } from '@/components/ui/glass-card'
import { isSupabaseConfigured, ensureSession, onSessionChange } from '@/services/supabase.service'
import { isLLMConfigured } from '@/services/llm.service'
import { useReminders } from '@/hooks/useReminders'
import { Database } from 'lucide-react'
import type { ApiError } from '@/types'

/**
 * Shown instead of the app when Supabase credentials are missing.
 * Every page needs the database, so there is nothing useful to render.
 */
function SetupRequired() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <GlassCard className="max-w-lg p-8">
        <div className="w-14 h-14 rounded-full bg-solar-amber/20 flex items-center justify-center mb-5">
          <Database className="w-7 h-7 text-solar-amber" />
        </div>

        <h1 className="text-2xl font-display font-bold text-starlight mb-2">
          Connect your database
        </h1>

        <p className="text-moon-dust mb-5">
          SocialSync stores every contact, event, and draft in Supabase. Add your
          project credentials to <code className="text-starlight">frontend/.env</code> and
          restart the dev server.
        </p>

        <pre className="p-4 rounded-lg bg-void-slate/60 text-xs font-mono text-moon-dust overflow-x-auto mb-5">
{`VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
VITE_GROQ_API_KEY=gsk_...        # optional`}
        </pre>

        <ol className="text-sm text-moon-dust space-y-2 list-decimal list-inside">
          <li>Create a project at supabase.com</li>
          <li>Run <code className="text-starlight">database/schema.sql</code> in the SQL Editor</li>
          <li>Enable <strong className="text-starlight">Anonymous sign-ins</strong> under Authentication &rarr; Sign In / Providers</li>
          <li>Copy the URL and publishable key from the Connect dialog</li>
        </ol>

        <p className="text-sm text-moon-dust mt-4">
          Just looking? Run <code className="text-starlight">npm run demo</code> to see the app
          with sample people.
        </p>

        <p className="text-xs text-moon-dust/70 mt-5">
          AI drafts: {isLLMConfigured()
            ? 'Groq key detected.'
            : 'no Groq key — drafts will use built-in templates.'}
        </p>
      </GlassCard>
    </div>
  )
}

type SessionState =
  | { status: 'pending' }
  | { status: 'ready'; userId: string }
  | { status: 'failed'; error: ApiError }

/**
 * Blocks rendering until an auth session exists, so blocs don't query as anon,
 * and follows the session afterwards: without one every read comes back empty,
 * which would look like an account with no data.
 */
function useSession() {
  const [session, setSession] = useState<SessionState>({ status: 'pending' })

  const connect = useCallback(async (startFresh = false) => {
    setSession({ status: 'pending' })
    const result = await ensureSession({ startFresh })
    setSession(result.success
      ? { status: 'ready', userId: result.data }
      : { status: 'failed', error: result.error })
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured()) return
    connect()
    return onSessionChange(userId => {
      setSession(userId
        ? { status: 'ready', userId }
        : { status: 'failed', error: { code: 'SESSION_LOST', message: 'The saved sign-in was removed' } })
    })
  }, [connect])

  return { session, connect }
}

/** Shown instead of the app when there is no session to load data with. */
function SignInProblem({ error, connect }: { error: ApiError; connect: (startFresh?: boolean) => void }) {
  const lost = error.code === 'SESSION_LOST'

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <GlassCard className="max-w-lg p-8">
        <h1 className="text-2xl font-display font-bold text-starlight mb-2">
          {lost ? 'Your saved sign-in is no longer valid' : 'Could not sign in'}
        </h1>
        {lost && (
          <>
            <p className="text-moon-dust mb-4">
              This browser had a SocialSync account, but its saved sign-in is gone or was
              refused. If you just deleted your data in another tab, this is expected.
            </p>
            <p className="text-sm text-moon-dust mb-4">
              Starting fresh creates a new, empty account. The earlier account&rsquo;s
              contacts, events and drafts will not be in it.
            </p>
          </>
        )}
        {error.code === 'ANONYMOUS_DISABLED' && (
          <>
            <p className="text-moon-dust mb-4">
              SocialSync signs you in anonymously so the database&rsquo;s row-level
              security policies can identify you. That is turned off for this project.
            </p>
            <p className="text-sm text-moon-dust mb-4">
              Enable <strong className="text-starlight">Anonymous sign-ins</strong> under
              Authentication &rarr; Sign In / Providers in your Supabase dashboard.
            </p>
          </>
        )}
        {!lost && error.code !== 'ANONYMOUS_DISABLED' && (
          <p className="text-moon-dust mb-4">
            The sign-in service could not be reached or rejected the project key. Nothing was
            changed. Check your connection, project URL, and <code className="text-starlight">VITE_SUPABASE_ANON_KEY</code>, then try again.
          </p>
        )}
        <pre className="p-3 rounded-lg bg-void-slate/60 text-xs font-mono text-toxic-rose overflow-x-auto mb-5">
          {error.message}
        </pre>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            // After a failed start (a lock another tab held) auth-js can stay
            // stuck until the page loads again.
            onClick={() => (error.code === 'AUTH_ERROR' ? window.location.reload() : connect())}
            className="btn-neon-solid text-sm"
          >
            Retry
          </button>
          {lost && (
            <button type="button" onClick={() => connect(true)} className="btn-neon text-sm">Start fresh</button>
          )}
        </div>
      </GlassCard>
    </div>
  )
}

function AppRoutes() {
  useReminders(); // Initialize reminders

  return (
    <Routes>
      <Route element={<DashboardLayout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/review" element={<ReviewQueue />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/contacts" element={<Contacts />} />
        <Route path="/settings" element={<Settings />} />
        {/* Catch-all: an unmatched path used to render a blank page. */}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

function App() {
  const { session, connect } = useSession()

  if (!isSupabaseConfigured()) return <SetupRequired />

  if (session.status === 'pending') {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-moon-dust animate-pulse">Connecting…</p>
      </div>
    )
  }

  if (session.status === 'failed') return <SignInProblem error={session.error} connect={connect} />

  // Another tab can switch this browser to another account. The key drops
  // everything loaded for the previous one; a token refresh keeps the same id.
  return <AppRoutes key={session.userId} />
}

export default App

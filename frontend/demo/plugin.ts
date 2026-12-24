import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

// Not the normal dev port: browser storage is kept per port, and the app would
// take the demo's sign-in for a lost account once a real project is connected.
const PORT = 3100;

/** `npm run demo`: the app with sample people and no accounts. See demo/supabase.ts. */
export function demo(): Plugin {
  return {
    name: 'socialsync-demo',
    config() {
      // Real environment variables win over .env files, so a configured
      // project or Groq key is never used by the demo.
      process.env.VITE_SUPABASE_URL = `http://localhost:${PORT}`;
      process.env.VITE_SUPABASE_ANON_KEY = 'demo';
      process.env.VITE_GROQ_API_KEY = '';
      return { server: { host: '127.0.0.1', port: PORT, strictPort: true } };
    },
    async configureServer(server) {
      const { createDemoSupabase } = await server.ssrLoadModule('/demo/supabase.ts');
      const handle: (req: IncomingMessage, res: ServerResponse) => Promise<void> = await createDemoSupabase();

      server.middlewares.use((req, res, next) => {
        if (/^\/(auth|rest)\/v1\//.test(req.url ?? '')) handle(req, res).catch(next);
        else next();
      });
      // Vite ignores sockets that are not its own, which would leave these open.
      server.httpServer?.on('upgrade', (req, socket) => {
        if (req.url?.startsWith('/realtime/')) socket.destroy();
      });
      server.config.logger.info('\n  Demo: sample people, no accounts. Changes last until you stop it.');
    },
  };
}

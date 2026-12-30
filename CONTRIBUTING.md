# Contributing to SocialSync

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Your first change

1. Pick a [good first issue](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) and leave a comment so nobody does the same work twice.
2. [Fork the repository](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/fork), then clone your fork and connect it to this one. Replace `YOUR-NAME` with your GitHub name:

   ```sh
   git clone https://github.com/YOUR-NAME/SocialSync-Calendar-Relationship-Manager-Bot.git socialsync
   cd socialsync
   git remote add upstream https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot.git
   git switch -c fix/short-description
   ```

3. Start the app with sample data: `cd frontend`, `npm ci`, `npm run demo`. The page updates as you edit files in `frontend/src`.
4. Make the change, add or update a test, and [run the checks](#before-opening-a-pull-request).
5. Push to your fork and open a pull request against `feature/production-readiness`, the default branch. `main` is an old copy.

The demo has no live updates between tabs, so the browser console shows Realtime warnings there. It uses templates for drafts. Work on sign-in, Realtime or Groq needs [your own Supabase project](README.md#use-it-with-your-own-data).

## How the code is organised

- [CLAUDE.md](CLAUDE.md) describes the layers, conventions and gotchas. [frontend/docs/architecture.md](frontend/docs/architecture.md) explains the design.

## Code rules

- Keep business logic in a `use[Feature]` hook under `src/bloc/`, not in components.
- Components must not import from `services/` or the Supabase client. Go through a bloc.
- Style with Tailwind utility classes and the color tokens in `frontend/tailwind.config.js` (for example `text-neon-violet`, `bg-void-slate`), not raw hex values in components (alpha surface definitions live in `src/styles/globals.css`). Use `cn()` from `@/lib/utils` for conditional classes.
- Never fail silently: log through `@/lib/logger` and surface the error.
- Write comments that explain why, not what.
- Add or update tests for behavior you change.

## Branches

- `feat/short-description` - New features
- `fix/issue-description` - Bug fixes
- `docs/what-changed` - Documentation updates
- `refactor/what-changed` - Code refactoring
- `test/what-tested` - Test additions

## Commits

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

[optional body]

[optional footer]
```

Types:

- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation only
- `style`: Code style (formatting, semicolons)
- `refactor`: Code change that neither fixes a bug nor adds a feature
- `test`: Adding or updating tests
- `chore`: Build process, dependencies, tooling

Examples:

```
feat(contacts): add health score calculation
fix(drafts): resolve null pointer in approval flow
docs(readme): update installation instructions
test(bloc): add unit tests for automation policy
```

## Before opening a pull request

1. Update from the default branch: `git pull upstream feature/production-readiness`. If you cloned this repository and not a fork, use `origin` in place of `upstream`.
2. Run the checks from `frontend/`. CI runs the same checks on pull requests.

   ```sh
   npm run lint
   npm run typecheck
   npm run test:coverage
   npm run build
   ```

   If tests time out on a slow or busy computer, give them fewer workers: `npm test -- --maxWorkers=2`. CI also runs date and reminder tests in `UTC`, `Asia/Kolkata`, and `America/Los_Angeles` (see [engineering decisions](docs/engineering-evidence.md#recurring-dates)).

   If you add a query to `src/services` that `npm run demo` can't answer, extend [`frontend/demo/supabase.ts`](frontend/demo/supabase.ts). For schema changes, also run the database test. CI runs it for you, so this is optional. On Linux or macOS, from the repository root, as a user that isn't root:

   ```sh
   PATH="$(pg_config --bindir):$PATH" bash database/tests/rls-smoke.sh
   ```

   It needs the Postgres 15 or later server. If `pg_config` is missing, put the folder that holds `initdb` on your `PATH` instead (on Debian and Ubuntu, `/usr/lib/postgresql/<version>/bin`).

3. Review your own diff. In the description, say what changed, why, and how you verified it.

## Questions

Open an [issue](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/new/choose). Report security problems [privately](SECURITY.md).

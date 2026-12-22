# Contributing to SocialSync

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup and architecture

- Set up the app with the [README's local setup](README.md#local-setup), including the `frontend/.env` file.
- [CLAUDE.md](CLAUDE.md) describes the layers, conventions and gotchas. [frontend/docs/architecture.md](frontend/docs/architecture.md) explains the design.

## Code rules

- Keep business logic in a `use[Feature]` hook under `src/bloc/`, not in components.
- Components must not import from `services/` or the Supabase client. Go through a bloc.
- Style with Tailwind utility classes and the color tokens in `frontend/tailwind.config.js` (for example `text-neon-violet`, `bg-void-slate`), not raw hex values. Use `cn()` from `@/lib/utils` for conditional classes.
- Never fail silently: log through `@/lib/logger` and surface the error.
- Write comments that explain why, not what.
- Add or update tests for behavior you change.

## Branches

- `feature/short-description` - New features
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

1. Update from the default branch: `git pull origin feature/production-readiness`.
2. Run the checks from `frontend/`. CI runs the same checks on pull requests.

   ```sh
   npm run lint
   npm run typecheck
   npm run test:coverage
   npm run build
   ```

3. Review your own diff. In the description, say what changed, why, and how you verified it.

## Questions

Open an [issue](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues).

# Commit and release rules

Enable the repository hook once per clone with `git config --local core.hooksPath .githooks`.
Preserve any custom hook setup as described in [CONTRIBUTING.md](CONTRIBUTING.md).
Use Conventional Commits for every non-merge commit and squash title. Never bypass the hook.

- Use `fix(client): preserve pagination links` or `perf: reduce allocations` for patches.
- Use `feat: support sparse fieldsets` for minor releases.
- Mark incompatible changes with `!` before the colon or a `BREAKING CHANGE:` footer.
  Include migration guidance. These changes trigger a major release, including on 0.x.
- Other accepted types are `build`, `chore`, `ci`, `docs`, `refactor`, `revert`, `style` and `test`.
  Use a concise description after a colon and space. Scopes are optional.

Run `npm run typecheck` and `npm run coverage` before submitting code changes.
Leave version numbers, tags and CHANGELOG.md to the manually dispatched Release workflow.

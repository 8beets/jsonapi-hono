# Contributing

Open an issue before a large change, so we can agree on the approach. By contributing, you agree to license your work
under the [Apache License 2.0](LICENSE).

## Building

You need the Node.js version in [.nvmrc](.nvmrc) (CI also tests Node 22 and 24).

```sh
npm ci
npm run typecheck      # tsc over src and test
npm test               # Vitest
npm run coverage       # tests with coverage; every line and branch must be covered
npm run build          # dist/: ES modules, .d.ts and source maps
npm run lint:package   # builds, then checks the package with publint and Are The Types Wrong
```

The source imports its own files with `.ts` extensions; `tsc` rewrites them to `.js` in `dist/`. The `prepare` script
builds `dist/` on `npm install`, `npm publish`, and when someone installs the package straight from GitHub
(`npm install github:8beets/jsonapi-hono#<commit>`).

## Code Quality report

CI attaches a **Code Quality** artifact to every pull request from this repository. It
compares coverage with the base commit and fails if line coverage drops or less than 80% of added executable lines are
covered. It also lists the package's packed size and, as advice only, the [Kimün](https://github.com/lnds/kimun)
health score and functions above cyclomatic complexity 15. CI sends raw reports and thresholds to
[quality-report-action](https://github.com/8beets/quality-report-action) for evaluation.

## Changing the public API

- Export everything public from `src/index.ts`, with a doc comment.
- Give exported functions explicit return types when the inferred one is large (declaration emit refuses huge types).
- Cover behavior changes with tests.

## Commits

`npm ci` and `npm install` enable the [commit-msg hook](.githooks/commit-msg) in fresh local clones.
It needs only Git and standard shell tools. If you already use custom hooks, call this hook
from your existing commit-msg hook instead. CI checks every non-merge commit in a pull request.

Use [Conventional Commits](https://www.conventionalcommits.org/) for commits and squash titles.
See [AGENTS.md](AGENTS.md) for accepted types and examples. A breaking change triggers a
major release even before 1.0. Include migration instructions in the commit body.

## Releasing

After CI passes on a push to `main`, [semantic-release](https://github.com/semantic-release/semantic-release)
selects the highest required bump since the last stable tag. If no commit warrants a release,
the workflow skips publishing. It updates the package, lockfile and changelog, commits them,
tags the release and generates GitHub release notes. Do not edit versions or create tags manually.

Set `PUBLISH_TO_NPM` to `true` as a GitHub repository variable and configure npm trusted
publishing for this repository, workflow `release.yml` and environment `npm`.
The publish job uses OIDC and checks the package version against the release tag.

If npm publication fails, rerun the failed job. To recover a skipped publication,
use **Actions → Release → Run workflow** on `main`. This retries only the latest stable
GitHub release without creating a new version. Check that the version is missing on npm first.

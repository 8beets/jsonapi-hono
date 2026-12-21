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

CI attaches a **Code Quality** artifact to every pull request from this repository (`scripts/quality.mjs`). It
compares coverage with the base commit and fails if line coverage drops or less than 80% of added executable lines are
covered. It also lists the package's packed size and, as advice only, the [Kimün](https://github.com/lnds/kimun)
health score and functions above cyclomatic complexity 15. To see it locally, run `npm run coverage`, `npm run build`
and `node scripts/quality.mjs` (with `km` on your `PATH`, and `QUALITY_BASE` set to a checkout of the base commit with
its own coverage and build to compare).

## Changing the public API

- Export everything public from `src/index.ts`, with a doc comment.
- Give exported functions explicit return types when the inferred one is large (declaration emit refuses huge types).
- Add an entry to the [changelog](CHANGELOG.md) under a `## Unreleased` heading, and cover behaviour changes with tests.
- Breaking changes bump the minor version while the package is 0.x.

## Releasing

Releases are cut from tags.

1. Set `version` in `package.json`, and rename the changelog's `## Unreleased` heading to `## x.y.z (date)`.
2. Merge that to `main`, then push a tag such as `v0.2.0` (prereleases such as `v0.2.0-beta.1` publish under the
   `next` dist-tag).
3. The [release workflow](.github/workflows/release.yml) checks the tag against `package.json` and the changelog,
   runs every check, and publishes to npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers) and a
   provenance statement. No npm token is stored in the repository.

Publishing stays off until the repository variable `PUBLISH_TO_NPM` is `true`, a `npm` environment exists in the
repository settings, and the package's settings on npmjs.com trust this repository's `release.yml` in that environment.
npm can only trust a package that already exists, so version 0.1.0 is published by hand with `npm publish`.

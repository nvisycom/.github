# nvisycom/.github

Organization-wide defaults and automation for Nvisy's open-source repositories.

- **Issue forms and pull request template** (`.github/`): used by every
  repository that has none of its own. The forms set the organization's issue
  types (Bug, Feature, Task).
- **Project sync** (`scripts/project-sync.ts`): adds every open issue and
  human pull request in a public repository to the
  [Nvisy OSS](https://github.com/orgs/nvisycom/projects/7) project. It runs on
  a 15-minute schedule, which GitHub runs late and sometimes hours apart, so a
  new item can take a few hours to appear. Status after that is kept by the
  project's built-in workflows.
- **Labels** (`labels.yml`): the labels every public repository shares,
  synced on change and daily. Repositories keep their own area labels alongside.

## Authentication

Both workflows run as the organization's `nvisy-bot` app. Its client ID is in
the workflows; its private key is this repository's `PROJECT_APP_PRIVATE_KEY`
secret, which never leaves this repository.

## Development

The scripts are TypeScript that Node 24 runs directly, so there is no build
step. They talk to GitHub through [Octokit](https://github.com/octokit/octokit.js),
which handles pagination, retries and rate limits (`scripts/github.ts`).
`npm ci` also installs Biome and the type checker for `npm run check` and
`npm run typecheck`. Run either script locally with
`GH_TOKEN=$(gh auth token)`; set `DRY_RUN=1` to see what it would change.

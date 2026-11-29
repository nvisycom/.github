# nvisycom/.github

Organization-wide defaults and automation for Nvisy's open-source repositories.

- **Issue forms and pull request template** (`.github/`): used by every
  repository that has none of its own. The forms set the organization's issue
  types (Bug, Feature, Task).
- **Project add** (`.github/workflows/project-add.yml`): a reusable workflow
  that adds an issue or human pull request to the
  [Nvisy OSS](https://github.com/orgs/nvisycom/projects/7) project the moment
  it opens. Each public repository calls it (see below).
- **Project sync** (`scripts/project-sync.ts`): the backfill. On a 15-minute
  schedule, which GitHub runs late and sometimes hours apart, it adds any open
  issue or human pull request the project is missing, so a repository without
  the caller is still covered. Status after that is kept by the project's
  built-in workflows.
- **Labels** (`labels.yml`): the labels every public repository shares,
  synced on change and daily. Repositories keep their own area labels alongside.

## Calling project add

Each public repository carries this as `.github/workflows/project.yml`:

```yaml
name: Project

on:
  issues:
    types: [opened, reopened, transferred]
  pull_request_target:
    types: [opened, reopened]

permissions: {}

jobs:
  add:
    name: Add to project
    uses: nvisycom/.github/.github/workflows/project-add.yml@main
    secrets: inherit
```

`pull_request_target` lets pull requests from forks through too. It is safe
here because the workflow never checks out or runs the pull request's code.

## Authentication

All three workflows run as the organization's `nvisy-bot` app. Its client ID
is in the workflows; its private key is the `PROJECT_APP_PRIVATE_KEY` secret,
which must be set at the organization level for the callers in other
repositories to see it.

## Development

The scripts are TypeScript that Node 24 runs directly, so there is no build
step. They talk to GitHub through [Octokit](https://github.com/octokit/octokit.js),
which handles pagination, retries and rate limits (`scripts/github.ts`).
`npm ci` also installs Biome and the type checker for `npm run check` and
`npm run typecheck`. Run either script locally with
`GH_TOKEN=$(gh auth token)`; set `DRY_RUN=1` to see what it would change.

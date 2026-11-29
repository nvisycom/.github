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
  issue or human pull request the project is missing: pull requests from forks,
  and repositories without the caller. Status after that is kept by the project's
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
  pull_request:
    types: [opened, reopened]

permissions: {}

jobs:
  add:
    name: Add to project
    uses: nvisycom/.github/.github/workflows/project-add.yml@main
    secrets:
      PROJECT_APP_PRIVATE_KEY: ${{ secrets.PROJECT_APP_PRIVATE_KEY }}
```

It uses `pull_request`, not `pull_request_target`: GitHub blocks the latter in
public repositories by default, and nothing here needs it. Pull requests from
forks get no secrets under `pull_request`, so for those the job skips and the
backfill adds them on its next run.

## Authentication

Two GitHub Apps, each holding only what its job needs:

| App | Used by | Permissions | Credentials |
| --- | --- | --- | --- |
| Project app | `project-add.yml`, `project-sync.yml` | Organization projects: read and write; issues and pull requests: read | Organization variable `PROJECT_APP_CLIENT_ID`, organization secret `PROJECT_APP_PRIVATE_KEY` |
| `nvisy-bot` | `labels.yml` | Issues: read and write | Client ID in the workflow, repository secret `NVISY_BOT_PRIVATE_KEY` in this repository only |

Anyone who can write to a public repository can read the project app's key
from a workflow there, which is why that app can do nothing beyond the project.
It is installed on the public repositories only. `nvisy-bot`'s key never
leaves this repository.

## Development

The scripts are TypeScript that Node 24 runs directly, so there is no build
step. They talk to GitHub through [Octokit](https://github.com/octokit/octokit.js),
which handles pagination, retries and rate limits (`scripts/github.ts`).
`npm ci` also installs Biome and the type checker for `npm run check` and
`npm run typecheck`. Run either script locally with
`GH_TOKEN=$(gh auth token)`; set `DRY_RUN=1` to see what it would change.

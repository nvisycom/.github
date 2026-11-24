# nvisycom/.github

Organization-wide defaults and automation for Nvisy's open-source repositories.

- **Issue forms and pull request template** (`.github/`): used by every
  repository that has none of its own. The forms set the organization's issue
  types (Bug, Feature, Task).
- **Project sync** (`scripts/project-sync.mjs`, every 15 minutes): adds every
  open issue and human pull request in a public repository to the
  [Nvisy OSS](https://github.com/orgs/nvisycom/projects/7) project. Status
  after that is kept by the project's built-in workflows.
- **Labels** (`labels.yml`): the labels every public repository shares,
  synced on change. Repositories keep their own area labels alongside.

Both workflows authenticate as the organization's project app: its id in the
`PROJECT_APP_ID` variable and its key in the `PROJECT_APP_PRIVATE_KEY` secret.
Run either script locally with `GH_TOKEN=$(gh auth token)`; set `DRY_RUN=1` on
the project sync to see what it would add.

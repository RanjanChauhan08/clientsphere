# Assessment 10 — Git Collaboration

**Objective:** Feature branches, PR reviews, protected branches, code ownership, test requirements, reviewed migrations.

## What was built
- A real Git repository (this one), with history built as small, meaningful
  commits per concern (schema → backend core → automation → python service
  → frontend → docker/CI → docs) rather than one giant commit — see
  `git log --oneline`.
- `.github/CODEOWNERS` assigns review ownership per area (backend, frontend,
  intelligence-service, database migrations) so a PR touching a migration
  always requests a review from whoever owns `database/`.
- `docs/CONTRIBUTING.md` documents the intended workflow: feature branch →
  PR → CI must pass (`.github/workflows/ci.yml`) → at least one approving
  review → squash-merge to `main`.

## Known limitation — disclosed, not hidden
Branch protection rules, required-reviewer settings, and CODEOWNERS
enforcement are **configured in the GitHub repository's own Settings UI**
(or via the GitHub API), not in a file this project can create and have
take effect on its own — they only *apply* once this repo is pushed to an
actual GitHub remote and the branch-protection settings are turned on
there. `docs/deployment.md` lists the exact settings to enable
(required status checks = the CI job names above, required approving
reviews = 1, require CODEOWNERS review) so you can turn them on in under a
minute once this is pushed to GitHub.

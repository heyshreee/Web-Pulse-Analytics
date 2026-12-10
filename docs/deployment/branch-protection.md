# Branch Protection & GitHub Ruleset Configuration for `main`

> **Target Branch:** `main` (`refs/heads/main`)<br/>
> **Aggregate CI Check:** `CI` (defined in [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml))<br/>
> **Status:** Administrative configuration runbook (cannot be applied via git commits)

---

## 1. Overview

Direct pushes to `main` bypass automated checks and risk destabilizing production deployments. Configure GitHub Rulesets or Branch Protection Rules on `main` (and `development`) so every change arrives via a reviewed pull request with passing CI.

### Target Governance Rules

- **Block direct pushes and deletions:** Code enters `main` exclusively through a Pull Request.
- **Block force pushes:** Preserve immutable production history.
- **Require linear history:** Require squash or rebase merges.
- **Require status checks:** Require the aggregate `CI` job (`ci` in `.github/workflows/ci.yml`) to pass on up-to-date branches.
- **Require PR reviews:**
  - **Team:** Require `1` approving review.
  - **Solo maintainer:** Set `required_approving_review_count` to `0` while keeping the Pull Request and `CI` status check requirements active.

---

## 2. Option A: GitHub Ruleset (Recommended)

### 2.1 Import via GitHub CLI (`gh`)

```bash
gh api --method POST repos/heyshreee/Web-Pulse-Analytics/rulesets \
  --input - << 'EOF'
{
  "name": "Protect main branch",
  "target": "branch",
  "enforcement": "active",
  "conditions": {
    "ref_name": {
      "include": [
        "refs/heads/main"
      ],
      "exclude": []
    }
  },
  "rules": [
    {
      "type": "deletion"
    },
    {
      "type": "non_fast_forward"
    },
    {
      "type": "required_linear_history"
    },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 1,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": true
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": true,
        "required_status_checks": [
          {
            "context": "CI"
          }
        ]
      }
    }
  ],
  "bypass_actors": []
}
EOF
```

### 2.2 Manual Web UI Setup for Rulesets

1. Go to repository **Settings** → **Rules** → **Rulesets** → **New branch ruleset**.
2. Set **Ruleset Name** to `Protect main branch` and **Enforcement status** to **Active**.
3. Under **Target branches**, include the default branch (`main`).
4. Enable:
   - **Restrict deletions**
   - **Block force pushes**
   - **Require linear history**
   - **Require a pull request before merging** (`1` approval for teams, `0` for solo maintainer; dismiss stale reviews on push; require conversation resolution)
   - **Require status checks to pass** (strict up-to-date branches; add **`CI`**)
5. Save changes.

---

## 3. Option B: Classic Branch Protection Rules

1. Navigate to **Settings** → **Branches** → **Add rule** for `main`.
2. Enable **Require a pull request before merging**, **Require status checks to pass before merging** (with **Require branches to be up to date** and status check **`CI`**), **Require linear history**, **Do not allow force pushes**, and **Do not allow deletions**.

---

## 4. Status Check Reference

The `CI` aggregate job in [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) gates all 7 workspace jobs:

```yaml
jobs:
  ci:
    name: CI
    needs: [repo-checks, tracker, shared, server, marketing, v1, v2]
    if: always()
    runs-on: ubuntu-latest
```

Requiring `CI` ensures all of the following pass with zero silent skips:
- `repo-checks` (`verify-workspace.js`, `check-env.js --mode=example`, `check:syntax`, `check:migrations`)
- `tracker` (`@webpulse/tracker` `build`, `lint`, `typecheck`, `test`)
- `shared` (`@webpulse/types`, `@webpulse/constants`, `@webpulse/utilities` `lint`, `typecheck`, `test`)
- `server` (`@webpulse/server` `lint`, `typecheck`, `test`)
- `marketing` (`webpulse-marketing` `lint`, `typecheck`, `test`, `build`)
- `v1` (`webpulse-v1` `lint`, `typecheck`, `test`, `build`)
- `v2` (`webpulse-v2` `lint`, `typecheck`, `test`, `build`)

---

## 5. Verification

1. Attempt a direct push to `main` — GitHub must reject it with a protected-branch error.
2. Open a PR targeting `main` — confirm `CI` appears in the status checks and blocks merging until green.

# Pre-production security checks

Before publishing the game, hub or redirect Worker, run `bun run security:release` from `hosting/`. It checks for a successful [Pre-production security](../.github/workflows/security.yml) run on the exact commit on `main`. A green result on a feature branch or an earlier commit does not cover the release.

## What runs

GitHub Actions checks every branch push, pull request and merge queue candidate. To check the same commit again, open **Actions > Pre-production security > Run workflow** and select the branch. The workflow never deploys.

| Check | Coverage |
| --- | --- |
| Dependency advisories (hosting) | Runtime and development packages in [hosting/bun.lock](bun.lock) |
| Dependency advisories (scene) | Runtime and development packages in [scene/bun.lock](../scene/bun.lock) |
| Offline hosting, multiplayer and browser tests | Authentication, sessions, private profiles, city consent and activity, protected assets, redirects, flight data privacy, QR pairing and multiplayer rooms |

Each advisory check gives a separate container only the committed `package.json` and `bun.lock`. [Bun audit](https://bun.sh/docs/pm/cli/audit) sends the dependency names and versions to the registry. An advisory of any severity or a failed registry request blocks the check. Inspect both jobs, update affected packages and their locks, then push the fix. When the newest parent package still brings the affected version, set the repaired one under `overrides` in `package.json`. This is why `ws` is there: miniflare, which only local Workers use, pins 8.23.1. Remove the line when Wrangler brings 8.23.4 or later. For a registry outage, rerun the failed jobs after service recovers.

The [test image](security/Dockerfile) installs both frozen dependency trees with install scripts disabled before copying in the [selected project files](security/Dockerfile.dockerignore). The [test runner](security/test.sh) starts a non-root container with a read-only filesystem, bounded memory, CPU, process count and runtime. It needs loopback for local Workers and WebSockets. Docker disables external networking. Temporary files go to in-memory storage under `/tmp` and `hosting/ocs/.build`. Accounts, mail, databases and storage use test fixtures. The test process receives no repository credentials, production bindings or host mounts.

To reproduce the regression suite with Docker and BuildKit, run `bash hosting/security/test.sh` from the repository root. The build needs registry access on a cold cache. Run `bash hosting/security/browser-test.sh` for the isolated Chromium check. Both commands run in CI. The latter starts two local Workers with simulated mail and disposable D1 state. It verifies that the same driver can launch the game, read private assets and join a multiplayer drive, then signs out and checks that all three permissions and the linked hub profile are gone. It checks each city’s game file and confirms a second driver retains access. CI uses small placeholder game files. With both sites staged locally, pass `--staged` to check the actual game assets. This login test skips the renderer. See [game verification](README.md#verification) for the separate rendering tests.

## Requiring the result

The `deploy`, `publish:game`, `deploy:hub` and `deploy:www` scripts call [the release check](release-security.mjs). It uses an authenticated GitHub CLI to compare the clean checkout with the remote main commit and verify the latest eligible push or manual run, including its **Security gate** job. Direct Wrangler commands and dashboard deployments operate outside this check. A repository administrator can also require **Security gate** on merges through a branch ruleset. The gate passes only when both dependency checks and the offline suite succeed. Skipped, cancelled and failed prerequisites cannot produce a passing gate. The workflow itself grants checkout jobs read access to repository contents and grants the summary job no repository permissions.

Review changes to the workflow, test runner, Dockerfile and file allowlist before merging. When changing Bun versions, update the image digest in both the workflow and Dockerfile. Keep the checkout action pinned to a reviewed full commit SHA.

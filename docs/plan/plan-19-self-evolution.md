# Plan 19 — Self-evolution (`moco-evolve`, the evolver, `agent-harness-evolve`)

Design: `design.md` §6.17 (and §5.5, §6.9.12, §8, §19 phase 4, open questions 17–20). Platform:
`moco-core/docs/self-evolving-runtime.md`. Overview: [plan-00](plan-00-overview.md).

## 1. Scope

The agent evaluates itself, responds to user feedback, builds / tests / registers / publishes
workflows to extend its capabilities (its own harness included), and files plain-language requests
when the runtime must grow. The moco runtime is the agent's body. The operations that change it
are already workflows (`sys.run_test`, `sys.deploy.package.publish`, `sys.deploy.package.release`),
so this plan adds **tools and a few harness modules, not a new subsystem**:

- **`moco-evolve`** toolkit package: tool workflows over those sys workflows (§6.17.1).
- **The platform as tools** (built 2026-12-03, F80): toolset `moco-platform` (§6.9.13) lets an agent
  search, describe and run any activity its tier allows and every workflow shared to all. It is
  the *use* half of evolution; `moco-evolve` is the *change* half, and its search tool is
  `moco_search`.
- **The evolver**: `agent.moco-evolver`, an agent with that toolset (§6.17.2).
- **`agent-harness-evolve`**: the evaluation and bookkeeping it reads and writes: quality counters,
  the consented feedback pool, eval, proposals, capability requests, the catalog watcher (§6.17.6).
- **Tool plumbing**: workflow tools for claude profiles (F75), a `side_effects` floor for workflow
  tools.
- **UI**: an Evolution area.
- **Harness self-improvement** (L2): harness-lint, the protected core, gates, `evolve/` branches.

Out of scope: the platform items P-1 … P-6 (moco-core; tracked in the platform doc; P-1–P-3 were
built alongside 4b, 2026-12-03), and L3, writing activity or engine code (the agent only files the
request).

## 2. wfspecs to create

| Package / wfspec | Role | Status |
| --- | --- | --- |
| **`moco-evolve`** (`toolkits/moco-evolve/`, not an `agent-harness*` package) | main `moco-evolve` | built 0.1.0 |
| ~~`evolve.search_capabilities`~~ | replaced by `moco_search` (toolset `moco-platform`, §6.9.13, F80): activities by tier, workflows shared to all, the agent's own builds | dropped |
| `evolve.validate` | `builtin.wfspec.validate` (P-1) | built |
| `evolve.read_package` | `wfspec.get` + `get_latest_package` / `package.get` + `get_files`; asserts `view_wfspec_source` | built |
| `evolve.run_tests` | `sys.run_test` with the files as content; side effects `external` (unmocked activities run) | built |
| `evolve.eval` | `eval-run` | not yet |
| `evolve.build` | async tool; starts the builder job (moco-assistant's `subagent.builder`, generalised) | not yet (needs F75) |
| `evolve.publish` | validate → wfspec row (`sys.deploy.wfspec`) → version bump → `sys.deploy.package.publish`, private to the caller; provenance `manifest.origin {agent_id, user_id, via, at}`; refuses `agent-harness*` and `moco-evolve` until 4d's gates | built |
| `evolve.release` | `sys.deploy.package.release`: `deploy`, `add_targets`, `remove_targets`, `undeploy` (= rollback), `list` | built (rollback folded in) |
| `evolve.register` | `tool-provider update` | not yet; optional, `moco_search` lists own builds |
| `evolve.propose`, `evolve.request`, `evolve.save_config` | `evolution-store`, `capability-request`, `agent-admin save_config scope: agent` | 4b step 9 / 4c |
| **`agent-harness-evolve`** (`workflow/evolve/`) | main `agent-harness-evolve` | built (4a) |
| `eval-store`, `eval-run`, `eval-run-all` | eval cases and runs (§6.17.6) | built (4a) |
| `evolution-store` | proposal rows + state machine | 4c |
| `capability-request` | request rows + state machine | 4b step 9 |
| `evolve-scan`, `catalog-watch` | daily schedules | 4c / 4b step 9 |
| `harness-lint` | the CLAUDE.md invariants as checks | 4d |
| **`agent-harness-prompts`** | `qset.eval.judge` (built), `prompt.evolve.request`, `prompt.evolve.scan-digest` | partly |
| **`agent-moco-evolver`** (`agents/moco-evolver/`) | `agent.moco-evolver`, persona prompt, toolset data, schedule install | 4c |
| **`agent-harness-tools`** (built, tools 0.16.x) | `tool-platform` (search / describe / resolve), the four `moco-platform` built-ins, per-call permission in `tool-executor`; `tool.run-workflow` passes `caller_agent_id` | built |
| changes | `session-store` (`quality`, `feedback-pool`), `agent-session` (`decided_by` counters, `limits.profile_budget_sec`), `agent-cli` (`answer_timeout_sec`), `memory` (F71), `tool-registry` (activity tiers and denylist; workflow-tool floor still open), `tool-selector` (embed pre-selection, open), the claude bridge (F75, open), `subagent.builder`, `agent-schedules`, `admin.evolution`, UI (Tools → Platform access) | partly |

## 3. Dependencies

- Harness plans 03 (conformance kit), 07 (curator, promotion pattern), 10 (tool providers,
  `tool.run-workflow`, policy), 12 (HITL approvals), 13 (job manager, `tool-job`), 14 (session-store,
  feedback), 16 (agent-admin, UI), 17 (schedules), 18 (builder, answer set, decision model eval step 9).
- Platform (`moco-core/docs/self-evolving-runtime.md`): **P-1** `builtin.wfspec.validate`, **P-2**
  server-side manifest extraction (both F76) and **P-3** deploy authorization (F74) are built and
  deployed (2026-12-03). **P-4** sandbox activity policy blocks `auto` publishing (4c). P-5 and P-6
  belong to 4e.
- Activities: `builtin.activity.list_manifests`, `builtin.deploy.query.list_shared_workflows` (new,
  with P-3), `builtin.deploy.query.get_user_deployments`, `builtin.wfspec.validate`,
  `llama_index.embed` (premium/admin callers), `builtin.schedule.*`.
- DB: `moco-db/upgrade/2026-12-shared-deployments.sql` (function `get_shared_deployments`).

## 4. Reuse

| From | To |
| --- | --- |
| `memory-promote` proposal rows and admin approve/reject ops | `evolution-store` rows and `admin.evolution` |
| `eval/answers/answer-set.yaml`, `scripts/answer-eval.sh` scoring | `eval-store` seed, `eval-run` deterministic checks |
| `tool-stats-rollup` (`flag: failing`) | probation trigger |
| `subagent.builder` (plan → review → implement, artifact envelope, F57 transcript rule) | `evolve.build` |
| `tool-provider` kind `workflow` + `header.metadata.tool` | importing `moco-evolve` and agent-built tools |
| `tool-selector` word-overlap scoring | `moco_search` ranking (embedding ranking can replace it later) |
| `tool.run-workflow` | `moco_run_workflow`'s binding, and `caller_agent_id` for provenance |
| `memory-vector` embed model config (`models.embedding`) | the similarity layer |
| `scripts/check-packages.py` rules | `harness-lint` |
| session overrides (config tier, §6.1) | counterfactual eval |

## 5. Implementation steps

**4a — observe and evaluate** (no new trust surface). **Built** (harness 0.16.1, `agent-harness-evolve` 0.1.1, 2026-11-30).
1. F71: implicit strength `delta` uses the real strength. F73: the UI sends the 👎 comment, with a
   "share to improve" checkbox.
2. F72: `decided_by` counters into `meta.usage`; the degraded flag in `usage_report`.
3. Quality counters merge per route into the existing `usage_day:<day>:<uid>` row (agent-session,
   no extra read or write); `submit_feedback` writes `feedback_day:<day>:<uid>` counters and, with
   `share: true`, `case:<uid>:<sid>:<turn>` to the feedback pool; `session-store list_shared` (admin).
   `agent-cli eval_run` marks eval sessions (not curated, not counted in quality).
4. `eval-store` (seeded from `agent-<id>/evals.<id>`), `eval-run` (eval sessions through agent-cli,
   answer-set rules + `qset.eval.judge`, one request per answered case), `eval-run-all` on the
   nightly `agent-harness.eval` schedule (installed paused). Embedding similarity and candidate-config
   scoring move to 4c (F79).
5. `admin.evolution` (quality_report, eval cases/runs, run_eval, shared feedback → eval case) and UI
   Activity → Health (admins): quality, eval runs, shared feedback.

**4b — the toolkit** (every write on `approve`)

6. `moco-evolve` package, imported by a `workflow` provider into toolset `moco-evolve`.
   **Built (0.1.0, 2026-12-03):** `evolve.validate`, `evolve.read_package`, `evolve.run_tests`,
   `evolve.publish`, `evolve.release` (rollback = `undeploy` / `remove_targets`); 12 tests. Search is
   `moco_search` (F80), and an agent's own builds (`manifest.origin.agent_id`) are listed there at
   once, so `evolve.register` is optional. **Open:** `evolve.eval`, `evolve.build`, `evolve.register`.
6a. **Built (tools 0.16.x, 2026-12-03, F80):** the `moco-platform` toolset (§6.9.13): activity tiers
   `standard` / `extended` / `full` (`tools.platform.activity_access`), shared workflows, per-call
   permission from the target; UI Tools → Platform access. Verified live on the dev stage.
7. F75: claude profiles receive auto, credential-free workflow tools. The builder calls
   `evolve.validate` / `evolve.run_tests` in its implement phase instead of offline `moco validate` only.
   **Open**; it blocks `evolve.build`.
8. A `side_effects` floor for workflow tools wrapping deploy (`tool-registry`). **Open.** Until then
   the declarations hold the line: `evolve.publish` and `evolve.release` declare `write`, and a
   provider can only tighten them.
9. `capability-request` + `evolve.request`; builder `VERDICT: infeasible` and "no tool matched" file
   requests; `catalog-watch`; UI Requests. **Open.**

**4c — autonomy**
10. `evolution-store` + `evolve.propose`; `evolve-scan` daily digest → evolver task turn.
11. `agent.moco-evolver` package; `evolve.save_config` with counterfactual eval before apply,
    `prior` snapshot, auto-rollback after a regressing nightly eval.
12. Lifecycle: canary via `release` targeting → `eval` on the canary → `add_targets` → `register` →
    probation (`flag: failing` → `rollback` + repair proposal). Rate limits
    `evolution.max_publishes_per_day`, `max_evolved_tools`; kill switch `evolution.enabled`.
13. `policy.allow_agent_auto` in `tool-policy resolve` (agent-tier override may make a write tool `auto` only with the manifest flag); the `moco-evolve` write tools set it. The admin may then set build, publish, release and register to `auto` (UI Tools → Agent toolsets).
    `auto` build skips plan_review.
14. UI Proposals, Capabilities (stage, provenance, probation), weekly changelog.

**4d — harness self-improvement**
15. `harness-lint`; the protected-core list checked inside `evolve.publish`.
16. Harness gates (lint → touched packages' suites → conformance kit → evals → canary → promote →
    rollback); `evolve/<proposal_id>` commits and merge on green through a git-host tool (open
    question 18).
17. First targets: F63 thresholds from the step-9 decision model eval; `check_output` (F46); prompt A/B by
    canary.

**4e — grow**
18. Composites run as content under P-5; draft → trial → registered; the tool-chain → workflow
    compiler (clustered `tool_audit` sequences); retirement of unused packages; repair proposals from
    platform run telemetry (P-6). Started 2026-12-14: the `moco-diagnose` toolkit lets an agent read
    the caller's own Langfuse traces (`diagnose_list_runs`, `diagnose_get_run`), so a repair
    can start from the failing step; turning failures into proposals without a user asking is still open.

## 6. Tests

- Every row state machine (`evolution-store`, `capability-request`, `eval-store` runs): each legal
  and illegal transition (`invalid_state`).
- `quality` / `feedback-pool`: counters add up; no content without `share: true`; a guest cannot share.
- `eval-run`: deterministic checks per case kind; the judge is mocked by `task_name`; session
  overrides reach the run.
- `moco-evolve` tools: unit tests with the sys workflows mocked; `evolve.publish` refuses a
  protected-core package without approval, and a lint failure stops it before tests run.
  **Built:** `toolkits/moco-evolve/tests/` (publish 6, release 4, test 2): protected and malformed
  packages, validation stops a publish, new package needs a namespace, version bump, main wfspec
  first, provenance; rollback; deploy of the latest version.
- `moco-platform`: **built**, `tool-platform.test.yaml` (17: tiers, outside-tier note, browse,
  shared workflows, agent/harness packages excluded, pre-P-2 packages) and
  `tool-executor.platform.test.yaml` (10: per-call permission, overrides only tighten, approval
  binding, dispatch with the target's input).
- Conformance-kit cases for the new extension points (workflow tools in claude profiles).
- Platform negative tests (P-3, must fail at the platform): a user without `wfspec:create` calling
  `evolve.publish`, or `builtin.deploy.package.create_with_files` directly. **Built in moco-core**
  (`test_deploy_write_authz_unit.py`: a direct deploy write from a non-sys workflow, or a
  user-published `sys.*` name, is refused; bundled sys workflows and admins pass). An end-to-end run
  as a non-admin user through `evolve.publish` is still to do.

## 7. Phase split

| Sub-phase | Contents | Platform needed |
| --- | --- | --- |
| 4a | steps 1–5 | none |
| 4b | steps 6–9 (6, 6a built; 7–9 open) | P-1, P-2, P-3 (done) |
| 4c | steps 10–14 | P-4 before any tool is set to `auto` |
| 4d | steps 15–17 | git-host tool |
| 4e | step 18 | P-5, P-6 |

## 8. Risks & open issues

- **Over-confident judging.** The CPU decision model is weak (F63); an eval that cannot separate good from
  bad turns would drive wrong changes. The 4a eval must show it separates on the labelled set
  before 4c lets proposals apply automatically.
- **Privilege laundering through schedules**: they run as the installer even after the installer loses
  rights (plan-17 §8). The evolve tools re-check the privilege at call time: `evolve.publish` and
  `evolve.release` go through the sys workflows, which assert it via `sys.deploy.authorize` (P-3).
- **The `full` tier** reaches deploy, secrets, state, schedules, shell and the coding agents. Each
  such call asks for approval and runs as the user under P-3, but an approving user grants exactly
  what they could do themselves; for an admin user that includes direct deploy writes, outside the
  `moco-evolve` toolset. Admins pick the tier per agent; `extended` is the sensible default for most
  agents.
- **Shared workflows without a `tool` declaration** count as `external` and ask for approval on every
  call. Authors who want agents to call them freely declare read-only side effects.
- **The injection screen and catalog data**: the CPU decision model scored JSON tool results as
  instruction-like (0.44–0.52 vs the 0.35 threshold), so `moco_search` answers in plain text. It still
  misfires occasionally; F63 (decision model tuning) covers the threshold.
- **Runaway growth**: rate limits, probation and retirement (4e).
- **Drift from git** for harness changes: publish only from an `evolve/` commit (4d).
- **Privacy**: the feedback pool holds content only with per-case consent; it is global, so every user
  of the agent can read it (writer implies reader, §6.16): the UI must say so at the checkbox.
- **Premium activity**: `llama_index.embed` needs a premium/admin caller; for others, search falls
  back to lexical ranking.
- **Decided (2026-11-29):** an agent admin may set write tools to `auto` when the manifest carries
  `policy.allow_agent_auto: true` (design §6.9.7, §6.17.1); the `moco-evolve` write tools carry it.
- Open questions 17 (eval user), 18 (git host), 19 (retirement), 20 (cross-agent capabilities).
- Findings: F71–F77, F80 (plan-00 §6).

## 9. Done when

- **4a**: a consented 👎 becomes an eval case and appears in the next nightly run; the Health page
  shows quality trends.
- **4b**: with `moco-evolve` on `approve`, "build a tool that fetches X" goes build → validate → test →
  an approval card → publish → canary → register, and the tool is usable the next turn. With the
  toolset off, the agent cannot publish. The P-3 negative tests fail at the platform.
  *Progress (2026-12-03):* validate → test → publish → release work as tools and the published
  package is found by `moco_search` the next turn; `moco_run_workflow` refuses `moco-evolve`, so
  without that toolset the agent cannot publish (one exception: under the `full` tier an *admin*
  user may approve a direct `builtin.deploy.*` call, since P-3 lets admin accounts write); the P-3
  negative tests pass in moco-core. Missing:
  `build` (F75) and an end-to-end run on the dev stage.
- **4c**: an injected bad threshold is found by the scan and fixed with eval evidence, then verified; a
  forced regression is rolled back automatically. With build/publish/release/register on `auto`,
  the same tool is delivered with no human step.
- **4d**: an F63 threshold change goes `evolve/` branch → gates green → canary → promote → merged. A
  change touching `guard`/`access` stops for approval; one that breaks layering is rejected by
  harness-lint.
- **E4**: asking for a Slack-post workflow with no Slack activity files a request with a contract
  draft; adding the activity and regenerating the catalog marks it delivered.

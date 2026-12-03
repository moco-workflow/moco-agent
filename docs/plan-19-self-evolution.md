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
- **The evolver**: `agent.moco-evolver`, an agent with that toolset (§6.17.2).
- **`agent-harness-evolve`**: the evaluation and bookkeeping it reads and writes: quality counters,
  the consented feedback pool, eval, proposals, capability requests, the catalog watcher (§6.17.6).
- **Tool plumbing**: workflow tools for claude profiles (F75), a `side_effects` floor for workflow
  tools.
- **UI**: an Evolution area.
- **Harness self-improvement** (L2): harness-lint, the protected core, gates, `evolve/` branches.

Out of scope: the platform items P-1 … P-6 (moco-core; tracked in the platform doc), and L3, writing
activity or engine code (the agent only files the request).

## 2. wfspecs to create

| Package / wfspec | Role |
| --- | --- |
| **`moco-evolve`** (new top-level package beside the harness) | main `moco-evolve` |
| `evolve.search_capabilities` | `list_manifests` + `get_user_deployments` → embed (cached per listing hash) → top-k |
| `evolve.read_package`, `evolve.validate`, `evolve.test`, `evolve.eval` | read tools over `get_files`, `builtin.wfspec.validate` (P-1), `sys.run_test`, `eval-run` |
| `evolve.build` | async tool; starts the builder job (moco-assistant's `subagent.builder`, generalised) |
| `evolve.publish` | `sys.deploy.package.publish` + version bump + provenance in `manifest`; harness gates and the protected-core check for `agent-harness*` targets |
| `evolve.release`, `evolve.register`, `evolve.rollback` | `sys.deploy.package.release`; `tool-provider update`; re-target / undeploy / disable |
| `evolve.propose`, `evolve.request`, `evolve.save_config` | `evolution-store`, `capability-request`, `agent-admin save_config scope: agent` |
| **`agent-harness-evolve`** (`workflow/evolve/`) | main `agent-harness-evolve` |
| `eval-store`, `eval-run` | eval cases and runs (§6.17.6) |
| `evolution-store` | proposal rows + state machine |
| `capability-request` | request rows + state machine |
| `evolve-scan`, `catalog-watch` | daily schedules |
| `harness-lint` | the CLAUDE.md invariants as checks (phase 4d) |
| **`agent-harness-prompts`** | `qset.eval.judge`, `prompt.evolve.request`, `prompt.evolve.scan-digest` |
| **`agent-moco-evolver`** (`agents/moco-evolver/`) | `agent.moco-evolver`, persona prompt, toolset data, schedule install |
| changes | `session-store` (`quality`, `feedback-pool` modes in `commit_turn` / `submit_feedback`), `agent-session` (`decided_by` counters, use `turn_trace`), `memory` (F71), `tool-registry` / `tool-selector` (workflow-tool floor, embed pre-selection), the claude bridge (F75), `subagent.builder` (validate/test as tools, `VERDICT: infeasible` → request, plan_review skipped when `auto`), `agent-schedules` (new jobs), `admin.evolution`, UI |

## 3. Dependencies

- Harness plans 03 (conformance kit), 07 (curator, promotion pattern), 10 (tool providers,
  `tool.run-workflow`, policy), 12 (HITL approvals), 13 (job manager, `tool-job`), 14 (session-store,
  feedback), 16 (agent-admin, UI), 17 (schedules), 18 (builder, answer set, classifier eval step 9).
- Platform (`moco-core/docs/self-evolving-runtime.md`): **P-1** `builtin.wfspec.validate`, **P-2**
  server-side manifest extraction (both F76), **P-3** deploy authorization (F74): these block 4b. **P-4** sandbox
  activity policy blocks `auto` publishing (4c). P-5 and P-6 belong to 4e.
- Activities: `llama_index.embed` (premium/admin callers), `builtin.activity.list_manifests`,
  `builtin.deploy.query.get_user_deployments`, `builtin.schedule.*`.

## 4. Reuse

| From | To |
| --- | --- |
| `memory-promote` proposal rows and admin approve/reject ops | `evolution-store` rows and `admin.evolution` |
| `eval/answers/answer-set.yaml`, `scripts/answer-eval.sh` scoring | `eval-store` seed, `eval-run` deterministic checks |
| `tool-stats-rollup` (`flag: failing`) | probation trigger |
| `subagent.builder` (plan → review → implement, artifact envelope, F57 transcript rule) | `evolve.build` |
| `tool-provider` kind `workflow` + `header.metadata.tool` | importing `moco-evolve` and agent-built tools |
| `memory-vector` embed model config (`models.embedding`) | the similarity layer |
| `scripts/check-packages.py` rules | `harness-lint` |
| session overrides (config tier, §6.1) | counterfactual eval |

## 5. Implementation steps

**4a — observe and evaluate** (no new trust surface)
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
6. `moco-evolve` package: read tools first (search, read_package, validate, test, eval), then build,
   publish, release, register, rollback. A `workflow` provider imports it into toolset `moco-evolve`.
7. F75: claude profiles receive auto, credential-free workflow tools. The builder calls
   `evolve.validate` / `evolve.test` in its implement phase instead of offline `moco validate` only.
8. A `side_effects` floor for workflow tools wrapping deploy (`tool-registry`).
9. `capability-request` + `evolve.request`; builder `VERDICT: infeasible` and "no tool matched" file
   requests; `catalog-watch`; UI Requests.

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
17. First targets: F63 thresholds from the step-9 classifier eval; `check_output` (F46); prompt A/B by
    canary.

**4e — grow**
18. Composites run as content under P-5; draft → trial → registered; the tool-chain → workflow
    compiler (clustered `tool_audit` sequences); retirement of unused packages; repair proposals from
    platform run telemetry (P-6).

## 6. Tests

- Every row state machine (`evolution-store`, `capability-request`, `eval-store` runs): each legal
  and illegal transition (`invalid_state`).
- `quality` / `feedback-pool`: counters add up; no content without `share: true`; a guest cannot share.
- `eval-run`: deterministic checks per case kind; the judge is mocked by `task_name`; session
  overrides reach the run.
- `moco-evolve` tools: unit tests with the sys workflows mocked; `evolve.publish` refuses a
  protected-core package without approval, and a lint failure stops it before tests run.
- Conformance-kit cases for the new extension points (workflow tools in claude profiles).
- Platform negative tests (P-3, must fail at the platform): a user without `wfspec:create` calling
  `evolve.publish`, or `builtin.deploy.package.create_with_files` directly.

## 7. Phase split

| Sub-phase | Contents | Platform needed |
| --- | --- | --- |
| 4a | steps 1–5 | none |
| 4b | steps 6–9 | P-1, P-2, P-3 |
| 4c | steps 10–14 | P-4 before any tool is set to `auto` |
| 4d | steps 15–17 | git-host tool |
| 4e | step 18 | P-5, P-6 |

## 8. Risks & open issues

- **Over-confident judging.** The CPU classifier is weak (F63); an eval that cannot separate good from
  bad turns would drive wrong changes. The 4a eval must show it separates on the labelled set
  before 4c lets proposals apply automatically.
- **Privilege laundering through schedules**: they run as the installer even after the installer loses
  rights (plan-17 §8). The evolve tools re-check the privilege at call time (P-3).
- **Runaway growth**: rate limits, probation and retirement (4e).
- **Drift from git** for harness changes: publish only from an `evolve/` commit (4d).
- **Privacy**: the feedback pool holds content only with per-case consent; it is global, so every user
  of the agent can read it (writer implies reader, §6.16): the UI must say so at the checkbox.
- **Premium activity**: `llama_index.embed` needs a premium/admin caller; for others, search falls
  back to lexical ranking.
- **Decided (2026-11-29):** an agent admin may set write tools to `auto` when the manifest carries
  `policy.allow_agent_auto: true` (design §6.9.7, §6.17.1); the `moco-evolve` write tools carry it.
- Open questions 17 (eval user), 18 (git host), 19 (retirement), 20 (cross-agent capabilities).
- Findings: F71–F77 (plan-00 §6).

## 9. Done when

- **4a**: a consented 👎 becomes an eval case and appears in the next nightly run; the Health page
  shows quality trends.
- **4b**: with `moco-evolve` on `approve`, "build a tool that fetches X" goes build → validate → test →
  an approval card → publish → canary → register, and the tool is usable the next turn. With the
  toolset off, the agent cannot publish. The P-3 negative tests fail at the platform.
- **4c**: an injected bad threshold is found by the scan and fixed with eval evidence, then verified; a
  forced regression is rolled back automatically. With build/publish/release/register on `auto`,
  the same tool is delivered with no human step.
- **4d**: an F63 threshold change goes `evolve/` branch → gates green → canary → promote → merged. A
  change touching `guard`/`access` stops for approval; one that breaks layering is rejected by
  harness-lint.
- **E4**: asking for a Slack-post workflow with no Slack activity files a request with a contract
  draft; adding the activity and regenerating the catalog marks it delivered.

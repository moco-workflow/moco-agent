# moco-agent — agent harness

An **agent harness** built entirely from moco wfspecs: the machinery every conversational agent
needs (config, models, prompts, memory, knowledge, context, routing, agent loop, tools, HITL,
jobs, guardrails). An *agent* is a declarative definition (`agent.<agent_id>`) plus a few
extensions on top of it. The first agent, `moco-assistant`, replaces
`moco-examples-internal/moco-agent` (5.8.0) and is how the harness is validated.

**Status (harness 0.15.0, 2026-11-09): phases 0-3 implemented; UI steps 1-3 done; the harness is split into one package per module and sessions stop on idle (F66); moco activities and deployed workflows are tools (F67, F68), and admins pick an agent's toolsets in the UI; first-run setup is guided (F70); no harness workflow touches another user's state (F50 closed, 0.15.0).** The authoritative status block
is at the top of `docs/plan/plan-00-overview.md`; per phase:

- **Phase 0** (0.2.1, 2026-10-05): walking skeleton (`agent-cli → agent-session → agent-loop →
  llm-invoke`), M1–M6 measured and folded into the design (plan-00a §9).
- **Phase 1** (0.3.1, 2026-10-06): access, prompts, model layer, registry + profile library,
  config tiers, guard, knowledge (pgvector), router, context builder, the `chat` / `rag` loop,
  session turn pipeline with compaction and titles, agent-cli / agent-admin, agents
  `moco-assistant` and `ops-assistant`. moco-assistant 12/12 on the answer set. Left:
  `move_source`.
- **Phase 2** (0.5.0, 2026-10-12): tools manager and tool loop, HITL, memory (store, curator,
  recall, `memory` profile), hooks, guard checks, cost limits, feedback, handoff, `kind: wfspec`
  profiles (claude), wfspec sources, custom context providers and routers, janitor + stats
  rollup, admin areas, conformance kit. Open: decision model evaluation, memory caps/decay,
  turn-page archive, agent-cli overrides.
- **Phase 3** (0.6.2 → 0.9.7, 2026-10-14 → 16): job manager (`job-store`, `job-manager`,
  `job-entity`, `job-signal`) wired into the session, async tools, moco-assistant's
  `builder` (1.5.1), all verified live. Platform schedules replace the `agent-scheduler`
  entity (`agent-schedules`, 0.6.3). `package-catalog` and the (since removed) `deployed-version` use the light
  deploy activities (`list_files`, `exclude_files`; 0.6.4–0.6.5); an empty
  `knowledge.pgvector_secret_key` falls back to the worker's `MOCO_PGVECTOR_CONN` (0.6.6).
  **0.7.0–0.7.1**: knowledge refresh that keeps the source serving (shadow table `kb_` ⇄ `kbr_`,
  F58; hourly `knowledge-refresh` schedule) and episodic memory (`memory record_episode` on
  retire, detached `memory-episode`); verified live on the dev stage (0.7.1).
  **0.8.0–0.9.0**: memory promotion (`memory-promote`, daily `memory-promote-all`, admin
  proposal ops) on a `memory-store` admin `owner_user_id`, which also gave the janitor memory
  caps and decay; per-user tool preferences; MCP tool providers (`tool-provider`,
  `tool.mcp-call`, hourly `tool-provider-sync`); the five deferred hook events; the progress
  channel (`progress#`); `knowledge-migrate-legacy`; vector recall (`memory-vector`, on the new
  moco-core `llama_index.index_texts` / `delete_docs`, off by default). Verified live, the five deferred hook
  events since 2026-10-27 (moco-assistant's observe-only `hook.moco.trace`; that run found F69). `plan_execute` stays
  deferred (no consumer). **0.9.4–0.9.7 + UI step 1**: progress relayed per turn through
  agent-cli and shown in the chat; knowledge refresh controls; a Memory page; delete-triggered
  retire skips curation (F62). UI steps 2-3: chat approvals and 👍/👎, memory proposals,
  Tools (preferences, MCP providers) and Activity (jobs, usage) pages. Next: F63 (decision model
  tuning). **0.10.0**: the harness split into 11 `agent-harness*` packages (F66
  phase 1). **0.11.0**: the session entity stops 10 min after going idle (row stays `active`,
  the janitor retires it), replacing upgrade-on-idle (F66 phase 2). **0.12.0** (session,
  memory, foundation): a session delete retires memory no remaining session backs (F65);
  `deployed-version` removed. Tool providers gained kinds `activity` (moco activities) and
  `workflow` (deployed workflows declaring `header.metadata.tool`), F67 (`docs/agent-tools.md`); activity tools are held to a per-type minimum
  side effect kept beside the allowlist in `tool-registry` (F68). **0.13.0** (tools 0.14.0): an
  admin sets an agent's toolsets in UI Tools → Agent toolsets (agent tier, no republish), and
  `tool-provider update` edits a provider in place (both browser-verified 2026-10-27).
  **F69** (foundation 0.13.1): hook-runner runs a bare hook name as `agent-<agent_id>/<name>`;
  before it, tool.before/tool.after hooks never ran from the agent loop. Open: guard custom
  checks use the same bare-name call from the loop; the UI job actions are not browser-verified.
  **0.14.0** (F70): `model-readiness` / `get_readiness`, a setup answer (and `setup` reply
  field) for a turn that failed because a model is not set up, the decision model off unless
  stated, and a UI setup checklist that stores a missing key in place.
- **0.15.0** (F50 closed): moco-core rejects `:` in a state namespace, so the admin
  `owner_user_id` store override is gone. Per-user hygiene runs as the user (`session-housekeep`
  at each idle stop: reaping, retention, memory caps; `job-manager reconcile`: stuck jobs);
  cross-user aggregates read global rows keyed by user, control data only (usage, tool audit,
  the opt-in `memory.long_term.promotion` pool). The janitor is only the cost rollup.
- **Phase 4a built (harness 0.16.1, `agent-harness-evolve` 0.1.1, 2026-11-30)**: quality counters in the
  `usage_day` row, `decided_by` / `decision_degraded` (F72), feedback counters and the opt-in feedback
  pool, `agent-cli eval_run`, `eval-store` / `eval-run` / `eval-run-all` (nightly schedule installed
  paused), `qset.eval.judge`, `admin.evolution`, UI 👎 form and Activity → Health. Next: 4b (the
  `moco-evolve` toolkit, since built), F78 (protect the evolve namespaces), F79.
- **Platform toolset and 4b toolkit (tools 0.16.0, `moco-evolve` 0.1.0, 2026-12-03, F80)**: toolset
  `moco-platform` (design §6.9.13): `moco_search` / `moco_describe` / `moco_run_activity` /
  `moco_run_workflow` over `tool-platform`, activity tiers (`tools.platform.activity_access`), workflows
  shared to all, per-call permission from the target; UI Tools → Platform access. Platform P-1–P-3
  built and deployed in moco-core (`builtin.wfspec.validate`, server-side manifest, deploy
  authorization), so 4b is unblocked: `toolkits/moco-evolve/` (validate, read_package, test, publish,
  release). Verified live on the dev stage: routing to `react`, search, the outside-tier note, shared
  workflows. Next: `evolve.build` (F75), register.
- **Phase 4 designed (2026-11-29): self-evolution** (design §6.17, `docs/plan/plan-19-self-evolution.md`,
  platform side `moco-core/docs/self-evolving-runtime.md`). Build/test/publish/release are moco
  workflows (`sys.run_test`, `sys.deploy.package.*`) exposed as the `moco-evolve` toolset an admin
  enables per agent, each tool `auto` or `approve`, run as the caller. New package
  `agent-harness-evolve`; the evolver agent; harness self-improvement behind gates and a protected
  core. Findings F71–F77; platform P-1–P-3 (F74, F76) are done.
- **Personal assistant (agent-personal-assistant 0.1.0, 2026-12-09, plan-20 G0)**: the generic agent
  (design §6.17.7): any request on the solve ladder (answer → use → compose → build → request),
  `moco-platform` + `moco-evolve`, yolo allowed. Verified live on the dev stage (chat, a catalog
  check). **G1** (tools 0.19.0, moco-evolve 0.1.1, 0.2.0): `moco_assess` (toolset `moco-solve`),
  the `ax-` prefix (F82), the workflow-tool side-effects floor; F75 narrowed (the builder validates
  through its caller). **G2** (moco-evolve 0.3.1, foundation 0.21.1, 0.3.0): `evolve.compose`,
  `evolve.run_draft`, save-as-tool, the shared builder `moco-evolve/evolve.build` (moved from
  moco-assistant; yolo skips plan review); verified live up to the builder, which needs a stored
  `MY_CLAUDE_APIKEY` (the dev stage uses `MY_LLM_TOKEN` through an agent-tier override).
  `scripts/dev-stage.sh evolve-provider <agent>` imports the toolkit. **G4** (evolve 0.2.0):
  `capability-request`, `evolve.request`, `catalog-watch` (daily). **G6** (evolve 0.2.1): eval kinds
  `tool` / `build`, ladder cases; docs answers cite via `knowledge_search` pinned in `moco-solve`
  (eval 10/10, 2026-12-10). UI: Activity → Requests. Next: G3 (F74) → G5 (autonomy).
- **Hierarchical knowledge retrieval (agent-harness 0.22.0, knowledge 0.12.1, 2026-12-20, F86)**: each
  source gets a generated (or admin-locked) summary, and one description document per source sits in
  `source-index` (`kbd_<embedding-model checksum>`). `knowledge select` searches it before any
  source's chunks; the router (every sources route) and `knowledge_search` use it, and System One no
  longer scores sources (`source_min_p` removed). Design §6.5.3. Verified live on the dev stage (2026-12-20).
- **Open findings** (plan-00 §6): F63 (decision model tuning), F64,
  F75 (narrowed), F78, F79. F47 (one dev worker's concurrency) and F46
  (local decision model latency) are Low: dev-machine limits, solved by more worker instances or a
  faster decision model backend.

`ui/` is the harness UI (React, a port of `moco-apps/moco-agent-ui`; plan-16 step 9). Browser-test
it headless with the local Chrome for Testing (see the root CLAUDE.md, "Browser testing"); never
download a browser. Vite does not watch `/mnt/c`, so restart `npm run dev` after edits.

## Document map

`docs/` holds high-level, abstract descriptions of moco-agent's concepts; `docs/plan/` holds the
implementation plans and ledgers (design, build order, findings, per-module plans).

| File | What it is | Authority |
| --- | --- | --- |
| `docs/agent-overview.md` | How moco-agent works, in plain terms: the ideas it is built on and how a conversation flows through it | Summary only: design.md wins |
| `docs/plan/design.md` | The design (draft v4.3): Part I harness, Part II reference agent, Part III delivery. The "Changes from …" sections at the top summarise v4.3 (measurements), v4.2 (DSL v2) and v4.1 (phase 0) | **Source of truth** for behaviour and contracts |
| `docs/plan/plan-00-overview.md` | Build order, phase cross-walk, shared conventions, **review findings F1–F80** (with status; F35–F41 from phase 0, F42–F43 from the DSL v2 migration, F44–F47 from plans 05, 09, 14 and 18, F48 namespace admins, F49–F53 from phase 2, F54–F65 from phase 3, F66–F70 since, F71–F77 from the phase-4 design, F78–F79 from phase 4a, F80 the platform toolset), simplifications S1–S14 | Source of truth for build order and open findings |
| `docs/plan/plan-00a-walking-skeleton.md` | Phase 0: walking skeleton + measurements | Where work starts |
| `docs/plan/plan-01` … `docs/plan/plan-21` | One implementation plan per top-level module, numbered in build (dependency) order. `plan-15` is only a pointer (telemetry was folded into `plan-14`); `plan-19` is phase 4, self-evolution; `plan-20` the personal assistant (generic agent, design §6.17.7); `plan-21` A2A inbound (proposed) | Per-module roadmap |
| `docs/agent-permission.md` | Reader's guide to roles and permissions (denied / guest / user / admin, namespace admins), summarising design §6.13 | Summary only: design.md wins |
| `docs/agent-tools.md` | Reader's guide to tools: what ships, how a turn uses them, how to enable and control them, summarising design §6.9 | Summary only: design.md wins |
| `docs/proposal-namespace-admin.md` | The proposal behind F48 (namespace admins as agent admins) | Historical: the decision is in design §6.13 |

Design sections are cited as `design.md §x.y`; findings as `F<n>` (defined in plan-00 §6).

**Keep them in sync.** A decision that resolves a finding goes into `design.md` first. Then set
the finding's status in plan-00 §6 and update every plan that lists it under "Risks & open
issues". When a module's scope changes, update its plan and the plan-00 cross-walk. Every module
plan (and `plan-00a`) keeps the same nine sections (Scope, wfspecs to create, Dependencies,
Reuse, Implementation steps, Tests, Phase split, Risks & open issues, Done when) — don't add or
drop sections in one file only.

**Before adding machinery, check plan-00 §7.** v4 deliberately removed router strategies, the
loop `strategy` field, session facts, the memory weight rules, HITL statuses, implicit handoff,
the circuit breaker, generated dispatch tables and five hook events. Re-adding any of them needs
a reason that wasn't known then, usually a phase-0 measurement.

## Layout (see plan-00 §4)

```
moco-agent/
├── docs/                      # concept guides: agent-overview, agent-tools, agent-permission
│   └── plan/                  # design.md, plan-00, plan-00a, plan-01 … plan-20
├── workflow/<pkg>/            # the harness: one package per module (plan-00 §4)
│   ├── moco.json              # harness → agent-harness, tools → agent-harness-tools, ...
│   ├── src/*.yaml             # flat within the package; main: <package>.yaml
│   └── tests/*.test.yaml      # <wfspec>.test.yaml / <wfspec>.unit.test.yaml
│   (harness/tests/fixtures/{src,tests}/: test-only wfspecs, never published)
├── agents/skeleton/           # package: agent-skeleton (phase 0)
├── agents/moco-assistant/     # package: agent-moco-assistant (plan-18)
├── agents/ops-assistant/      # package: agent-ops-assistant (plan-18)
├── agents/personal-assistant/ # package: agent-personal-assistant (plan-20: the generic agent)
├── eval/measure/              # package: agent-harness-measure (M1–M6 drivers, dev stage only)
├── toolkits/moco-evolve/      # package: moco-evolve (phase 4b tool workflows; not agent-harness*)
├── toolkits/moco-diagnose/    # package: moco-diagnose (read the caller's Langfuse traces; self-diagnosis)
├── ui/                        # harness UI: React/Vite, `npm run dev` on :3004 (see ui/README.md)
└── scripts/                   # dev-stage.sh (publish/deploy/chat), measure.sh, check-packages.py
```

The packages: `agent-harness` (agent-cli, agent-admin), `-admin` (admin.*), `-foundation`
(access, namespace-admin, agent-config, agent-harness-defaults, agent-registry, package-catalog,
prompt-render, llm-invoke, decide, hook-runner, claude-capabilities), `-prompts` (prompt.*,
qset.*, profile.*), `-session` (agent-session, session-store, conversation-compactor, hitl,
session-probe, profile-availability), `-loop` (agent-loop, context-builder,
query-router, guard), `-tools`, `-knowledge`, `-memory`, `-jobs`, `-ops` (janitor, schedules,
keep-warm, conformance-kit), `-evolve` (eval-store, eval-run, eval-run-all; phase 4). The engine loads a whole package per resolved wfspec, and every
break-away child starts empty: that is why the harness is split (F66).

**Refs across packages.** A bare name resolves only inside packages already loaded in the run,
otherwise it is looked up as a package. So a call into another harness package is written
`agent-harness-<pkg>/<wfspec>`, and a call inside the caller's own package stays **bare** (in
`moco test` a qualified ref to the own package would hit the deployed copy). Names built in
expressions follow the same rule. A new wfspec goes into its module's package; run
`scripts/check-packages.py` after any change that adds a wfspec or a ref -- it exits non-zero
on drift. Inside a package `src/` stays flat: the CLI bundler and test runner only look beside
the file (F41).

**Publish order.** `scripts/dev-stage.sh harness` publishes `prompts` before `foundation`:
prompt-render's catalog names every harness prompt, and agent-registry refuses every agent whose
catalog names one not yet deployed. A new prompt or qset must reach the stage before its catalog entry.

**Versions.** Each harness package has its own `moco.json` version; bump only the packages that
changed (a re-publish of an existing version is silently ignored). The harness version is
`agent-harness`'s (`harness_version`, an agent's `harness:` range); bump it when a cross-package
contract changes. A live session picks up any redeploy at its next idle stop, so no package
needs bumping just to reach live sessions.

Harness and agent packages deploy into the **same namespace**, so extensions referenced by name
resolve at runtime. Every package needs a main wfspec named after it, and package names cannot
contain dots. Agent packages are therefore `agent-<agent_id>`, and the definition
`agent.<agent_id>` is loaded package-qualified: `agent-<agent_id>/agent.<agent_id>` (F40).
Entry points run as `agent-harness/agent-cli` and `agent-harness/agent-admin`; the rest as
`agent-harness-<pkg>/<wfspec>` (seed-tools in `-tools`, seed-memory in `-memory`).

## Rules that must not be broken

These are the design's load-bearing invariants. A change that violates one is a design change —
raise it, don't just code it.

- **Layering** (design §4.1): a module calls only its own layer or below
  (Interface → Orchestration → Agent → Foundation). Only `agent-session` calls into every layer.
  The Agent layer never calls the Orchestration layer: anything that needs the session or the job
  manager is *returned* (`job_request`, tool `audit` records, `pending_action`) and the session
  acts on it. `access` is Foundation; `guard` is Agent.
- **One owner per storage layout** (§4.3, §8). Only the owning wfspec calls `builtin.state` for
  its keys; everyone else calls the owner with a `mode`. This is the lesson of the old agent,
  where three copies of the session key layout drifted apart.
- **Call envelope** (§4.3): `input: {mode, agent_id, ...}` →
  `output: {ok, data, error: null | {code, message, retryable}}`. Expected failures return
  `ok: false`; raise only for bugs and misconfiguration.
- **Authority** comes from `__user_info__.user_id`, never from an input. Admins are
  `access.admin_user_ids` plus the namespace admins (`<ns>:manage_ns` holders, F48), whose
  per-caller flag `access.caller_is_namespace_admin` only `agent-config resolve` may write.
- **Row state machines**: every transitioning mode checks the current status first; an illegal
  transition returns `ok: false, code: invalid_state`, never a silent overwrite.
- **One live writer per row** (§4.3, no compare-and-set): the session entity writes its session
  rows, the job entity its job row; others send it an event. Background jobs only touch rows of
  retired sessions, or long-term memory items.
- **`schema_version`** on every persisted row; readers accept the current and previous version.
- **Model access**: only `llm-invoke` calls `openai.chat.completions`; only `decide` calls
  `typesafe.system_one`. System One is the **self-hosted moco-systemone** (worker default
  `TYPESAFE_DEFAULT_BASE_URL=http://localhost:8002`, `qwen3:0.6b`). The decision model is OFF
  unless stated (F70): `models.decision.base_url`, or `worker_default: true` at the agent tier
  (the dev stage's agents have it). Never point it at the hosted TypeSafe model. It runs on CPU and is
  slow; when every decision degrades, check that the moco-systemone container is up (F60).
  Every label / probability / score decision goes to System One, not a chat model.
- **Secrets**: store secret *names*, never values; long-lived entities never cache a secret.
  Pass a secret known to be static by name (`*_secret_key`). Where a field takes a static key or
  an acquired token alike (http / mcp `encrypted_auth_token`), pass the encrypted, short-lived output
  of `builtin.secret.get`; never a plaintext value.
- **Extensions tighten, never loosen**: hooks, guard checks and user/agent config can restrict
  permissions but cannot grant them. `deny` always wins. The single exception is admin-gated
  yolo mode (F81, design §6.11.1): `hitl.allow_yolo` (agent tier) plus a per-session switch makes
  `tool-executor` approve without asking. It never lifts a deny, a limit or a guest restriction,
  and `config.hitl.yolo_active` is computed by the session only.
- **Memory is not knowledge**: memory is never citable, and conversations never write the
  `agent` scope (only human-approved promotion does).

## Platform facts to design around (design §3)

- No Temporal query/update is exposed: synchronous reads go through `agent-admin` against
  persist_state, never the live entity.
- `checkpoint_policy` only works when the `state_machine` *is* the body — hence one state
  machine in `agent-session`, and the agent loop as a child.
- **A turn runs beside the session (F85).** `running` starts `profile-runner` `async` and waits
  for its `profile_result` (by `run_id`) while handling events: a mid-turn message is answered
  `turn_running` and deferred, `stop_turn` cancels the run (`builtin.workflow.cancel`, own
  descendants only) and answers `cancelled`, a 15 s tick reminds every `limits.turn_remind_sec`
  and stops the turn past `limits.turn_budget_sec` (default 1800). The UI starts agent-cli async
  (`/api/workflow/start`) and takes `turn_result#` from the event stream, so no HTTP request
  waits on a turn. Blocking callers (CLI, `dev-stage.sh chat`, eval) still wait ≤ 300 s per
  request: `answer_timeout_sec` defaults to 120 (`MOCO_ANSWER_TIMEOUT`), then "still running".
  Profiles keep their own `budget_sec` (react 90 ...): `limits.profile_budget_sec` extends them for
  long work. Work that should outlive the conversation is still a job.
- `mode: detached` falls back to inline when a *file* is run, and the CLI bundler only
  follows literal `workflow.ref` references. So develop against a **dev stage**: publish
  the harness and agent packages and run entry points by name. `moco run <file>` is only for leaf
  wfspecs, and tests mock dynamic children by `task_name`.
- Continue-as-new re-passes the original boot args and carries state over; it does **not** pick
  up a newly deployed wfspec. Live sessions pick it up by stopping 10 min after going idle (§4.3).
- `wait_for.event.match_expression` filters by event data — that is how `agent-cli` matches its
  own `message_id`.
- Offline jobs are **platform schedules** (P13): `agent-schedules install` (called by `seed-tools`
  at deploy) upserts one per job, running as the installing admin, and keeps an admin's
  pause/resume across redeploys. Operate them with the moco UI (Schedules) or `moco schedule`;
  there is no harness scheduler entity. Schedules live in Temporal: a reset Temporal dev
  server loses them, so re-run `agent-schedules install` after one (`scripts/dev-stage.sh
  schedules [install|status]`). `llama_index.embed` returns
  vectors for arbitrary text (stateless, ≤ 500 per call, premium); use it to retrieve, cluster and
  pre-filter, never to decide (design §6.17.5). `builtin.state.set_state` has compare-and-set (P15, resolved):
  `expected_version` from `get_state_with_ts`'s `version` (0 = create only); a mismatch is an
  `{ok: false, code: conflict}` *output*, not an error. Use it, with a bounded re-read/re-plan
  `loop` (`memory-store` `item-cas`, `agent-config` `write-tier`), wherever a row has two
  writers. Entity-owned rows keep the one-live-writer rule, and `source-registry patch`'s
  `if_refreshing` guard field still works. MCP tools can be listed with `mcp.list_tools`
  (P14), hashes included.
- **One event at a time (P17).** A state machine reads the next event only after the whole
  transition chain has finished, and automatic chains refuse to revisit a state -- an internal
  transition counts its state as visited, which is why a deferred message is re-sent to the
  entity rather than taken in the same chain. An event no transition from the current state
  matches is **dropped**: a waiting state (`running`, `handing_off`) needs a handler for every
  event type. Messages that arrive during the automatic turn states wait in Temporal's signal
  buffer; queue depth for those is enforced from `sent_at` timestamps.
- **A state's timer `timeout_sec` is evaluated once, when the machine is built** (from the seeded
  context), not when the state is entered: it cannot follow the resolved config. Use a fixed tick
  and compare elapsed time in the handler (`plan-tick`). The idle timers use their seed values.
- **A failing transition action ends the entity.** Give every `set` step in a transition action
  an `on_error` fallback (see `apply-profile-result`).
- **Pinning (P18).** The entity and its `inline` children stay on the package version they
  started with -- every package they loaded. `sync`/`async`/`detached` children resolve
  afresh. That is why the entity stops 10 min after going idle (`session.idle_stop_sec`, no
  active job): the next message boots the deployed packages (§4.3).
- **`sync` timeouts raise in the parent (P19)**, at the calling task. Give every budgeted `sync`
  call `on_error: {catch: true}` on that task (see `profile-runner`): it catches the parent-side
  timeout too. No guard function is needed in DSL v2. A cancelled activity or child surfaces the
  same way, so a cancelled workflow may still run on and report: match a run id.
- **P20 (resolved 2026-12-08).** The chat activity returns the message plus `finish_reason` and
  `usage` (`null` when the endpoint reports none; `llm-invoke` then estimates), and
  `tool_choice`, like every enum field, takes an expression. Activity `retry_policy` fields (`timeout_sec`, `max_attempts`,
  ...) take expressions: bound a call by the config / remaining budget directly.

## Writing wfspecs here

- **DSL v2 only** (`header` / `main`; `moco-core/docs/dsl/spec.md`). No `wfspec_version`: the
  package version in `moco.json` is the version, and `__sys_info__.wfspec_version` reports it.
  The `moco-developing-workflows` skill covers the syntax.
- Validate after every change: `moco validate <file>`; run with `moco run <file> --debug`.
  `#`-suffixed variables are logged to the CLI.
- Scratch values inside one `set` are task-local `_name`; **a value any later task reads must be a
  plain context name** -- a task-local read later is a NameError (hit three times in phase 1:
  `decide`, `query-router` twice). `_name@` is invalid in v2 (`_` task-local, `@` container).
- A state-machine wfspec declares its result in the top-level `output`: it reads the context the
  state callbacks wrote.
- `inline` children get a fresh context and no Temporal child: use them for data and store calls.
  Put `on_error: {catch: true}` on any task whose failure must become data. An activity task
  catches its own failure; no wrapper function is needed.
- Never bind a lambda to a variable: a function value in the workflow context will not survive
  serialisation. Apply it inside the one expression that needs it.
- `now()` is timezone-aware. Strip tzinfo before subtracting a parsed ISO timestamp.
- A `loop` over a `tasks` body collects, per item, the list of each task's result.
- **qsets must sort** the keys of `state` and `questions` before returning. Temporal serialises
  activity input with sorted keys while `--in-memory` keeps authoring order, and System One gives
  different probabilities for the two.
- Every System One question needs `instructions`.
- **The state is the thing being judged** (F44): to judge N items send N requests
  (`decide_many`), never one state with a question per item, which makes every item score alike.
- In a `>-` folded expression, a **more-indented** continuation line keeps its newline, and the
  v2 schema's expression pattern does not match across lines: a typed activity field (e.g.
  `messages`) is then rejected. Build such values in a `set` task and pass the variable.
- A `#` inside a `>-` folded expression is a *Python* comment and silently eats the rest of the
  expression.
- A value is evaluated as one *typed* expression only if it holds exactly one `{{`. A second `{{`
  anywhere, even inside a string literal (`s.count('{{')`), turns it into string interpolation:
  a list comes back as `"[]"`. Build braces with `chr(123) * 2` (see `tool-registry`). `type` is
  not a sandbox builtin either: use `x is None or isinstance(x, str)`.
- `skip_if`, `raise.if` and an assert must evaluate to a real `bool`: `or some_list` is a
  `ConditionTypeError` / a failed assert, not falsy. Wrap with `bool(...)`.
- The sandbox's `uuid4()` returns a **string** (`str(uuid4()).replace('-', '')`), not a UUID.
- `event` is a reserved name: an input key `event` is **dropped silently** (hook-runner takes
  `hook_event`). A key inside data (a hook entry's `event:`) is fine.
- `claude_agent.query`'s `result` is the agent's LAST message, which can be a reply to a
  background command's notice rather than the answer (F57). Ask for `include_transcript` and take
  the last assistant text that has the marker you asked for (see `moco-evolve/evolve.build`).
- An activity's typed nested fields (e.g. claude_agent `capabilities.moco_tools`) cannot each be
  an expression; build the whole mapping in a `set` task and pass `field: "{{ var }}"`.
- To evaluate a data template (a manifest's `{{ }}` strings) with a restricted scope, run
  `tool-render` inline: a value's second `|python` pass applies to strings only.
- Port from the old agent where a plan's Reuse section says so. It was removed from the tree
  (commit da0ce1f): read it from history, `git show da0ce1f^:moco-examples-internal/moco-agent/src/<file>`
  (its tests under `.../moco-agent/tests/` are the parity baseline). That code is DSL v1: convert
  it first (`python -m scripts.dsl_convert --to v2 <file>` from the repo root), then edit.
- A literal `workflow.ref` cycle is rejected by the CLI bundler; where the design needs one (the
  job path, F56), name the target by expression and mock the wfspec that holds it.
- A child accepts input keys it does not declare (they are readable, verified 2026-10-16), so a
  caller may pass an extra key to every child of a kind (tool-executor's `binding`).
- No wfspec FILE may be named `*.test.yaml`: publish and the test runner take it for a suite
  (F84: `evolve.test.yaml` was never published).
- `import` (or any Python keyword) cannot be an input name: expressions cannot reference it
  (`tool-provider` takes `import_spec`). And never build wfspec text with Python f-strings: they
  halve `{{ }}` into `{ }`.

## Testing

Develop and test in the default **workflow** mode (Temporal): it is part of the dev environment and
gives history and traceview. `--in-memory` is a runtime for low-latency and desktop deployments,
not a dev shortcut, and it behaves differently: raw pydantic activity outputs, no continue-as-new,
no real `sync` children. If a run times out, fix the cause rather than switching modes.

```bash
scripts/dev-stage.sh harness             # deploy first: a test sees only its own package
cd workflow/<pkg> && moco test            # one package's suites on Temporal (run in the background)
moco test tests/<wfspec>.test.yaml        # one suite
scripts/dev-stage.sh && scripts/dev-stage.sh chat "hello"    # deployed, by name
```

- Assert on **bare variables** — `__OUTPUT__` is never bound, so asserts against it silently
  pass as None.
- Mock `typesafe.system_one` and dynamic children **by `task_name`** (`classify`,
  `run-profile`, `render-prompt`); the mocked raw output is `_`. Only `activity` and `workflow`
  tasks can be mocked, not `emit_event` or `wait_for`. To drive an `on_error` path, give
  the mock a value that fails to evaluate (`_: "{{ 1 / 0 }}"`): that is a real task error. The
  same mock is the sentinel proving a step did NOT run (a run would fail the case).
- **Integration-test `input` is never evaluated**: `"{{ 'x' * 5000 }}"` arrives as that literal
  string (v2 does not evaluate a declared `input`). Write fixtures out literally. Unit-test
  input is evaluated, because the runner wraps it in a `set`: one map, so its keys cannot read
  each other, and a fixture holding `{{ }}` templates needs `name|literal`. The unit runner does
  load the wfspec's `context` and `input` defaults, but you must pass the step's `skip_if` names.
- **No YAML merge keys** (`<<: *anchor`) in test files: the loader passes `<<` through as a
  key (`WorkflowSpecError: context:`). Spell fixtures out.
- **"expect X, but got None" for every output field means the workflow RAISED.** Probe it with
  `expect: {error: {error_type: XXX, error_message: XXX}}`: the mismatch message shows the real
  error (most often a task-local `_name` read by a later task).
- To see an internal value in a **unit** test, expect it: `expect: {output: [{name: X}]}` -- the
  mismatch message prints the real value (an assert only prints True/False).
- Asserts see only the wfspec's **output** keys, never its internal variables. Put a value in
  the output, or unit-test the step that computes it.
- `agent-session` cannot be driven by events in a test: its decisions live in named `set` tasks
  (`classify-message`, `decide-tick`, ...) and are unit-tested.
- **A mock sees the workflow's context, not the activity's input.** `_: "{{ ... if key == 'x' ... }}"`
  on an activity task raises NameError for `key` / `value` / `namespace` unless the workflow has a
  context variable by that name. Check the value the workflow built (`new_row`, a loop variable).
  And a failing mock on a task with `on_error: {catch: true}` proves nothing: the error is swallowed.
  Pin such a task's value in a unit test of the `set` step that builds it.
- Every row-state-machine module tests each legal *and* illegal transition.
- Extension points get a conformance-kit case (plan-03).
- `moco test` and `moco run <file>` report tier `dev` on the local server, so stage-gated
  deploy-DB reads (`package-catalog`, `namespace-admin`) run for real unless mocked.
- `token authentication failure for principal …` from the LLM gateway means the local
  `MY_LLM_TOKEN` is stale — not a wfspec bug.
- One suite file is ONE MCP request (default 300 s, `moco test -t <sec>`): a unit suite that grows
  past ~60 cases of a big wfspec times out as a whole ("MCP error -32001"). Split it by area
  (`agent-session.unit` / `agent-session.jobs.unit`) rather than raising the timeout.
- An **integration** suite sends every `*.yaml` in its package's `src/` with it. A child in
  another package resolves to the version **deployed on the stage**, not your local file:
  publish the changed packages before testing a caller against them, or mock the calling task.
  `413 Request Entity Too Large` is nginx's body limit (16m), not the suite.
- After `make gen-catalog && make gen-schema`, run `moco schema update`: the CLI validates
  against a schema cached in `~/.moco`, which otherwise does not know the new activities. The
  running workers and server also need a restart to load them.
- Never edit `src/` while a long `moco test` runs: a suite that reads a half-written file fails
  to load (`while parsing a block mapping`), which looks like a real failure.

# Plan 20 — The personal assistant (a generic agent on the solve ladder)

Design: `design.md` §6.17.7 (and §6.9.13, §6.11.1, §6.17.1–§6.17.6). Builds on
[plan-19](plan-19-self-evolution.md). Overview: [plan-00](plan-00-overview.md).

## 1. Scope

`agent.personal-assistant` takes any request, decides whether the moco platform can serve it,
and uses the cheapest rung that works: answer → use an existing tool → compose a one-off workflow
and run it → build and publish a reusable workflow tool → file a capability request. It changes
only the caller's own capabilities (L1, private to the caller); changing other agents stays the
evolver's job (§6.17.2), and moco-assistant stays the moco expert.

Decided (2026-12-09, user):
- a new agent, not a rewrite of moco-assistant;
- writes are `approve` first, staged `auto` later (G5); **yolo mode skips every approval**,
  `plan_review` included;
- one-off drafts run **in the normal runtime, as the caller, with no sandbox** for now (platform
  P-4 / P-5 deferred);
- the builder is tiered: the native loop composes small workflows, the claude builder handles
  complex ones.

Out of scope: the sandbox (P-4 / P-5), harness self-improvement (plan-19 4d), changing other agents.

## 2. wfspecs to create

| Package / wfspec | Role | Phase | Status |
| --- | --- | --- | --- |
| **`agent-personal-assistant`** (`agents/personal-assistant/`) | main wfspec, describes the package | G0 | built 0.2.0 |
| `agent.personal-assistant` | definition: react by default (10 steps, 10 tools), `moco-platform` + `moco-solve` + `moco-evolve`, `allow_yolo`, extended activity tier | G0 | built |
| `prompt.persona.personal-assistant` | persona: the solve ladder, honesty about limits, yolo behaviour | G0 | built |
| `evals.personal-assistant` | eval seed spanning the rungs (answer / decline / chat now; tool / build kinds in G6) | G0 / G6 | seed built |
| ~~`evolve.assess`~~ | replaced by the built-in `moco_assess` (below): only the harness knows the agent's tier | G1 | dropped |
| `evolve.compose` | the DSL guide + skeleton; draft checks (validate, output, tool header, `ax-` name, declared inputs) | G2 | built 0.2.0 |
| `evolve.run_draft` | run validated files as content (`contents_yaml`, sync), static guard, `external` | G2 | built 0.2.0 |
| `evolve.build` | `subagent.builder` moved here; yolo skips `plan_review`; platform validation + one fix run; `ax-` naming | G2 | built 0.3.1 (live run blocked: no claude key on the dev stage) |
| `evolve.request` | file a `capability-request` (resolves the caller agent's config) | G4 | built 0.4.0 |
| `evolve.publish` (change) | `ax-<agent_id>-` prefix (F82, 0.1.1); default namespace for a new package (0.2.0) | G1 / G2 | built |
| **`agent-harness-tools`** (changes) | `tool-platform` mode `assess` + built-in `moco_assess` in toolset `moco-solve`; own-build cases (F82); workflow-tool `side_effects` floor (`workflow_min_side_effects`); `allow_agent_auto` in `tool-policy` (G5) | G1 / G5 | G1 built 0.19.0 |
| ~~`agent-harness-foundation` `claude-capabilities` (F75)~~ | not needed: `evolve.build` validates and tests in its own wfspec (F75 narrowed) | G1 | dropped |
| ~~`agent-harness-prompts` `prompt.evolve.compose`~~ | the guide is `evolve.compose` data instead: no prompt-catalog change | G2 | dropped |
| **`agent-harness-foundation`** `agent-registry` (change) | a package-qualified extension outside the harness is checked against its own package's catalog | G2 | built 0.21.1 |
| `evolve.run_tests` | renamed from `evolve.test`: `evolve.test.yaml` matched the `*.test.yaml` suite pattern and was never published (F84) | G2 | built 0.2.1 |
| `profile.personal-assistant.builder` | `/build` → `moco-evolve/evolve.build` | G2 | built 0.3.0 |
| **`agent-harness-evolve`** | `capability-request` (rows, state machine, CAS), `catalog-watch` (daily schedule `catalog_watch`); `eval-store` / `eval-run` kinds `tool` / `build` | G4 / G6 | built 0.2.1 |
| `admin.evolution` / `agent-admin` | `list_requests`, `set_request_status`; `save_eval_case` (edit a stored case: a re-seed never changes one) | G4 / G6 | built (admin 0.15.3) |

## 3. Dependencies

- plan-19: `moco-evolve` 0.1.0 (validate, read_package, test, publish, release), `moco-platform`
  (F80), eval-store / eval-run (4a).
- plan-10 (tool providers, `tool.run-workflow`, policy), plan-12 (HITL, yolo F81), plan-13 (jobs),
  plan-18 (`subagent.builder`).
- Platform: P-1–P-3 (built). F74's remaining unchecked `sys.deploy.*` writes must close before
  any `auto` (G3). P-4 / P-5 only for the later sandbox.

## 4. Reuse

| From | To |
| --- | --- |
| `agent.moco-assistant` definition shape | `agent.personal-assistant` |
| library `react` profile + `profile_overrides` | the solve profile (no new loop) |
| `sys.run_test.integration` `contents_yaml` run | `evolve.run_draft` |
| `subagent.builder` (plan → review → implement, F57 transcript rule, artifact envelope) | `evolve.build` |
| `tool-platform` resolve (tier, credentials, side effects) | `evolve.assess` |
| `evals.moco-assistant` / `eval-run` | `evals.personal-assistant`, the tool / build kinds |
| devkit `moco-developing-workflows` skill, KB `rules.yaml` | `prompt.evolve.compose` |

## 5. Implementation steps

**G0 — the agent** (no new trust surface). **Built (agent-personal-assistant 0.1.0, 2026-12-09).**
1. Package `agents/personal-assistant/`: definition, persona, eval seed, tests; `dev-stage.sh
   personal-assistant`. Profiles `chat, rag, react, memory`; `react` is the default and its route
   covers any request to do, fetch, automate or check something. Toolsets `harness-builtin,
   moco-platform, moco-evolve`; `tools.platform.activity_access: extended`; `hitl.allow_yolo: true`.
   The `moco-evolve` toolset is filled by an admin-registered `workflow` provider (plan-19 step 6);
   until then the agent runs at rungs 0–1.

**G1 — tool gaps.** **Built (tools 0.19.0, moco-evolve 0.1.1, agent-personal-assistant 0.2.0,
2026-12-09).**
2. F82: `evolve.publish` refuses an agent's package outside `ax-<agent_id>-`; `tool-platform`
   resolves an own `ax-` build, an `agent-` one stays hidden.
3. F75 narrowed instead of built: `evolve.build` (step 9) validates and tests in its own wfspec
   and feeds findings back to claude; no claude bridge change.
4. Workflow-tool `side_effects` floor in `tool-registry`: `workflow_min_side_effects` by target
   ref (publish / release / build / request `write`, run_draft / test `external`), clamped on
   every read and enforced by `validate`.
5. `moco_assess`: `tool-platform` mode `assess`, a built-in in its own toolset `moco-solve`
   (pinned tools count towards `max_selected`, so pinning it in `moco-platform` would cost
   moco-assistant a slot); the agent raises react's `max_selected` to 10.
6. Found live: a typed "yes" was misrouted by the decision model (F83); `query-router` now fast-paths
   the approval prompt's own replies (loop 0.12.1). Verified live: approve → the fetch ran; a
   three-step plan with a Slack step came back `NOT_FEASIBLE`, and the agent offered an
   `http.request` webhook instead.

**G2 — compose and build.** **Built (moco-evolve 0.3.1, foundation 0.21.1, agent-personal-assistant
0.3.0, agent-moco-assistant 1.10.0, 2026-12-09).** Verified live: compose → one approval →
the draft ran ("Example Domain"); "save it as a tool" → `evolve_publish` (default namespace) →
a new session found `ax-personal-assistant-fetch-title` with `moco_search` and ran it. The
`/build` job reached the builder in yolo mode and failed on the stage's missing
`MY_CLAUDE_APIKEY` secret: the live build is still to do. `dev-stage.sh evolve-provider <agent>`
is the admin step that imports the toolkit.
6. `evolve.compose` (+ `prompt.evolve.compose`), bounded compose ↔ validate rounds in the loop.
7. `evolve.run_draft`: `workflow` task, `contents_yaml: '{{ draft }}'`, `mode: sync`,
   `on_error: {catch: true}`; static guard; long runs as a job (`tool-job`).
8. Save-as-tool: `evolve.publish` takes draft files.
9. `evolve.build` from `subagent.builder`; after the implement phase the wfspec runs
   `evolve.validate` / `evolve.run_tests` and sends findings back to claude (bounded rounds, F75); `plan_review` skipped when `config.hitl.yolo_active`. Add `builder` / `claude`
   profiles to the agent.

**G3 — platform hardening** (moco-core): F74's remaining writes assert the caller's privilege.

**G4 — infeasible path.** **Built (agent-harness-evolve 0.2.0, moco-evolve 0.4.0, admin 0.15.2,
ops 0.13.2, 2026-12-09)**: `capability-request`, `evolve.request`, `catalog-watch` + its daily
schedule, admin `list_requests` / `set_request_status`. Verified live: "send SMS, we have no
gateway" in a yolo session → `moco_assess` → `evolve_request` filed `sms-send` (draft contract
`sms.send`, inputs to/message/from/connection, `external`); `catalog-watch` reconciled the four
agents against 237 activities. **UI (2026-12-10)**: Activity → Requests (`requests-panel.tsx`):
a user sees the requests they filed or voted for, an admin all of them, with the draft contract,
user stories, evidence, a status filter and the legal moves of the state machine (with a note).
Browser-verified headless against the dev stage as the admin: open → triaged with a note, the
filter, the moves offered per status. **Open**: System One / embedding dedup.

Yolo build verified live (moco-evolve 0.4.1): `/build` in a yolo session went plan → auto-approved →
implement → platform-valid with no human step (`ax-personal-assistant-text-word-stats`).

**G5 — staged autonomy**: `policy.allow_agent_auto`, publish `auto` for private builds (after G3),
rate limits, kill switch, probation. `run_draft` stays `approve` until the sandbox.

**G6 — evaluation.** **Built (agent-harness-evolve 0.2.1, agent-personal-assistant 0.4.1)**: kinds
`tool` (route, statuses, keywords over the answer + the pending action's summary) and `build`
(routed to `builder`, job started) in `eval-store` and `eval-run`; five ladder cases in
`evals.personal-assistant`. An eval session never auto-approves, so a rung that reaches an
approve tool is scored at `needs_approval`, and a build case costs one planning run.
Live (2026-12-09): run 1 6/10, run 2 7/10 after a persona tweak and a case fix
(`save_eval_case`). All five ladder cases pass (tool 4/4, build 1/1; rung1 reused the agent's
own `fetch_title` build). **Open**: the docs cases (2 answer, 1 decline) fail -- `react` answers
moco questions from `evolve_compose`'s guide instead of `knowledge_search`, so nothing is cited,
and its "search returned no results" misses eval-run's decline pattern. **Fixed (tools 0.19.2,
agent-personal-assistant 0.4.3)**: toolset `moco-solve` pins `knowledge_search` beside
`moco_assess`, the persona says to cite the docs for moco questions (not `evolve_compose`'s guide)
and to say "the documentation does not cover that", and `react`'s route excludes conceptual moco
questions (the decision model still picks `react`; the pinned search covers it). Run 3: **10/10**
(docs cases cite 3-5 sources).

**Later — sandbox**: P-4 / P-5; `run_draft` switches to `sys.run_draft`, same contract.

## 6. Tests

- `agent.personal-assistant.test.yaml`: the definition's profiles, toolsets, default route, yolo
  allowed, slash targets exist. `prompt.persona.personal-assistant.test.yaml`: one system message
  naming the ladder.
- Each new `moco-evolve` tool: unit tests with sys workflows and activities mocked by `task_name`;
  `run_draft` refuses each guarded prefix; `assess` verdicts for a fit, a gap and an unknown type.
- `capability-request`: every legal and illegal transition.
- End to end on the dev stage, one chat per rung (§9).

## 7. Phase split

| Phase | Contents | Platform needed |
| --- | --- | --- |
| G0 | step 1 | none |
| G1–G2 | steps 2–9 | none |
| G3 | F74 | moco-core |
| G4, G6 | capability requests, evals | none |
| G5 | autonomy | G3 |
| later | sandbox | P-4, P-5 |

## 8. Risks & open issues

- **No sandbox.** A draft runs with the caller's full rights; the static scan misses dynamic
  activity types and refs. Mitigated by `approve` on `run_draft` and by authority being the
  caller's. Under yolo the user has accepted that risk for the session.
- **Model-authored YAML quality**: bounded compose ↔ validate rounds; escalate to `evolve.build`.
- **Runaway growth** of `ax-` packages: G5 rate limits; retirement (open question 19).
- **The `moco-evolve` toolset needs an admin step** (a workflow provider); without it the agent stops
  at rung 1 and says so.
- Findings: F75 (narrowed), F82 (resolved) (plan-00 §6).

## 9. Done when

- **G0**: the agent deploys, answers a chat and a docs question, and runs a shared workflow via
  `moco_run_workflow`.
- **G2**: "fetch this URL and summarise it" composes a draft, runs it after one approval (none in
  yolo) and offers to keep it; kept, `moco_search` lists it next turn.
- **G4**: "post to Slack" with no Slack activity files a capability request.
- **G6**: the tool / build eval cases pass; moco-assistant's answer set stays 12/12.

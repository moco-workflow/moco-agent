# Plan 21 — A2A inbound: moco agents as A2A servers

Design: `design.md` §6.15 (interface layer), §11.4 (progress), §6.11 (HITL), §20 Q4
(agent-to-agent). Overview: [plan-00](plan-00-overview.md). Status: **proposed** (2026-12-19),
nothing built; §20 Q4 stays open until phase C.

## 1. Scope

Expose every opted-in agent (`agent.<id>`) as an **A2A server** (Agent2Agent protocol, pinned
spec version, JSON-RPC 2.0 over HTTP + SSE). An A2A client (another framework, an enterprise
hub, later a moco agent) can discover it, send messages, stream progress, answer its approval
questions and cancel.

In scope: Agent Card, `message/send`, `message/stream`, `tasks/get`, `tasks/cancel`,
`tasks/resubscribe`, `input-required` ↔ HITL, auth with the existing OAuth2 JWT / API key.

Out of scope: push notifications, gRPC / REST bindings, file parts (text and data parts only),
jobs as A2A tasks, the authenticated extended card (all §7), outbound A2A (phase B), cross-agent
profiles (phase C).

**Decisions**

| Decision | Choice | Why |
| --- | --- | --- |
| Where | Optional router in **moco-server** under `/a2a/`, off unless `MOCO_A2A_ENABLED=true` | Reuses auth, `start_workflow`, the stream event bus and nginx/Helm routing; no new deployable. The harness contract lives in one module, so the server stays agent-agnostic elsewhere |
| Protocol library | Official **`a2a-sdk`** (Python), pinned | Conformant types, JSON-RPC dispatch, SSE framing and card schema as the spec moves; we implement only `AgentExecutor` + `TaskStore` |
| Entry point | Deployed **`agent-harness/agent-cli`**, contract unchanged | Already does start-or-signal, `message_id` correlation (P16), `progress#` / `turn_result#`, `action` replies, `answer_timeout_sec` ≤ 7200 (§6.15.1) |
| Identity | `contextId` = `session_id`; `taskId` = one **turn** (minted, stored); each agent-cli run = one attempt of that task | A turn has the lifecycle; an `input-required` reply continues the same task with a new agent-cli run |
| Task store | New moco-db table **`a2a_task`** behind the SDK's `TaskStore` | Shared across server replicas; `get_workflow_status` has no ownership check, so `tasks/get` checks the stored owner. The SDK's own DB store would create schema outside moco-db's migrations |
| Exposure | **Opt-in** per agent: `definition.a2a.enabled: true` | Offering an agent to other agents is an admin decision, like enabling a toolset |
| Run-as | The **caller** (bearer token → moco user) | Same permission model as UI/CLI: wfspec resolution, toolsets, HITL and per-user state stay per user. Authority from `__user_info__`, never an input |

## 2. wfspecs to create

No new wfspec; two harness changes (bump the touched packages):

| wfspec | Change |
| --- | --- |
| `agent-registry` (`-foundation`) | `validate` accepts an optional `a2a` block: `{enabled: bool, description: str, skills?: [{id, name, description, examples?, tags?}]}` |
| `admin.agents` (`-admin`) + `agent-admin` dispatcher table | op `a2a_card {agent_id}` → `{enabled, display_name, description, version, skills}`; skills derived from routable profiles' `route_description` when `a2a.skills` is absent; `enabled: false` → `ok: false, code: not_found` |
| `agent.ops-assistant`, then `agent.moco-assistant` | add `a2a: {enabled: true, description: ...}` |

Code outside the harness (platform; findings marked "platform" in plan-00 §6):

- **moco-server** `src/moco/server/`:
  - `api/routers/a2a.py`: the SDK's JSON-RPC app per agent under `/a2a/{agent_id}/`, plus the
    card route; registered in `api/__init__.py` only when enabled.
  - `common/a2a/executor.py`: `MocoAgentExecutor`.
  - `common/a2a/harness_contract.py`: the only module that knows agent-cli's input/output and
    the §5.3 table. Pure functions.
  - `common/a2a/task_store.py`: `TaskStore` over `a2a_task`, every read filtered by
    `owner_user_id`.
  - `config.py`: `a2a_config {enabled, blocking_wait_sec (≤ 240), default_turn_budget_sec, entry_workflow}`.
  - `requirements.txt`, then `make lock`.
- **moco-db**: `db/NN_a2a_task.sql` + `upgrade/` script. Columns: `a2a_task(task_id pk,
  context_id, agent_id, owner_user_id, state, runs jsonb [{workflow_id, trace_id, message_id}],
  pending_action jsonb, result jsonb, schema_version, created_at, updated_at)`. Index on
  `(owner_user_id, context_id)`. Then `make helm-sync-db`.
- **Deploy**: nginx `locations.conf` and the Helm ingress route `/a2a/` to the server with
  `proxy_buffering off`. Helm value `server.a2a.enabled`; `make helm-check`.
- **Docs**: `moco-core/docs/a2a.md` (internal), and a `moco-docs` guide "Call a moco agent over
  A2A".

## 3. Dependencies

- `agent-cli` async use (§6.15.1) and per-turn progress (§11.4, 0.9.4): built.
- The HITL `pending_reply` fast path and `action {pending_id, decision, feedback}` (plan-12):
  built. `stop_turn` (F85): built.
- RabbitMQ stream bus for live progress (P10). Without it, streaming falls back to polling (§5.2).
- `a2a-sdk` on PyPI with py3.14 wheels for amd64 and arm64 (checked in step 1).
- moco-db migration runner (Helm hook Job) for the new table.

## 4. Reuse

| From | To |
| --- | --- |
| `moco-server/.../api/deps.py` `require_user_info` (Bearer JWT / ApiKey, `AuthUtil._BEARER_SCHEMES`) | every A2A route, including the card when credentials are sent |
| `common/workflow.start_workflow`, `get_workflow_status`, `cancel_workflow` | executor and `tasks/get` refresh |
| `common/event_stream.stream_event_feed`, `is_terminal` | factor out an async iterator of raw events (today it yields SSE strings) and use it in the executor; the `/api/workflow/events` endpoint keeps its behaviour and tests |
| `engine/workflow_util.resolve_trace_id` | mint the trace id before subscribing, as the UI does |
| `admin.agents` `agent-registry load` path | `a2a_card` |
| The harness UI's turn flow (`ui/`: subscribe → start → `progress#` → `turn_result#`) | the executor follows the same order |

## 5. Implementation steps

1. **Spike (½ day)**: pin `a2a-sdk`, mount its server app under a FastAPI sub-path with our auth
   dependency, confirm `AgentExecutor` + `TaskStore` are the only seams needed, record the spec
   version in `moco-core/docs/a2a.md`.
2. **moco-db** table, upgrade script, `helm-sync-db`.
3. **`harness_contract.py`** with the tables in §5.1–5.3, unit-tested row by row.
4. **`task_store.py`**, then the event-iterator refactor in `event_stream.py`.
5. **`executor.py`, `a2a.py`, config flag.**
6. **Harness**: `a2a` block in `agent-registry validate`, `a2a_card` op, tests. Publish with
   `scripts/dev-stage.sh harness`, run `scripts/check-packages.py`.
7. **Opt in ops-assistant**; nginx/Helm routing.
8. **Live verification** (§6), then the docs, the design (§6.15 gains an "A2A" subsection) and the plan-00 status line.

### 5.1 Agent Card

`GET /a2a/{agent_id}/.well-known/agent-card.json`, from `agent-admin a2a_card` run as the caller:

| Card field | Source |
| --- | --- |
| `name`, `description` | `display_name`, `a2a.description` |
| `url`, `preferredTransport` | public base URL (`mcp_resource_server_url`) + `/a2a/{agent_id}/`, `JSONRPC` |
| `version` | the agent package version |
| `capabilities` | `{streaming: true, pushNotifications: false, stateTransitionHistory: false}` |
| `defaultInputModes` / `defaultOutputModes` | `["text/plain", "application/json"]` |
| `skills` | from `a2a_card` |
| `securitySchemes`, `security` | `bearer` (JWT or API key), `oauth2` authorizationCode + PKCE URLs from the auth config |

Identity for the card fetch: the caller's credentials if sent. Otherwise the guest user when
guest mode is on. Otherwise 401 with `WWW-Authenticate: Bearer`. A disabled or unknown agent
returns 404, so the response does not reveal whether it exists. Cards are cached per
(agent_id, user) for 60 s.

### 5.2 Methods

| A2A method | moco |
| --- | --- |
| `message/send` (new task) | mint `taskId`, `message_id`, `trace_id`; insert `a2a_task`; subscribe to `{trace_id}:events`; `start_workflow(agent-cli, {agent_id, message, session_id: contextId or a minted `a2a-…` id, message_id, answer_timeout_sec: turn budget + margin}, {trace_id})`. Blocking (default): wait ≤ `blocking_wait_sec` (under nginx's 300 s) for `turn_result#`, else return the task `working` |
| `message/send`, `blocking: false` | same, return at once |
| `message/stream` | same start; SSE of status updates (§5.3) until terminal or `input-required` |
| send / stream on an `input-required` task | new agent-cli run on the same session. A `DataPart {decision: approve\|reject\|revise, feedback?}` becomes `action {pending_id, ...}`; plain text goes as `message` (the session's `pending_reply` path). Append the run to `runs` |
| send on a terminal task | error "task is terminal"; same `contextId` without `taskId` = next turn |
| `tasks/get` | owner check; stored state, refreshed from `get_workflow_status(latest run)` if non-terminal |
| `tasks/cancel` | agent-cli `action {decision: stop_turn}` on the session (F85), `canceled` when the turn answers `cancelled`; fallback `cancel_workflow(latest run)` |
| `tasks/resubscribe` | re-open the stream on the latest run's `trace_id` |
| push-notification methods | `PushNotificationNotSupportedError` |

Without the stream bus (`EventBus.default(STREAMING)` is None), poll `get_workflow_status` every
2 s and send `working` heartbeats without stage text.

### 5.3 Status mapping (agent-cli → A2A `TaskState`)

| agent-cli | A2A | Payload |
| --- | --- | --- |
| started, `progress {stage}` | `working` | status message = stage label (`routed`, `searching`, `calling <tool>`), `final: false` |
| `ok` | `completed` | artifact `answer`: `TextPart(answer)` + `DataPart {sources, route, turn}` |
| `declined` | `rejected` | answer as status message |
| `needs_approval` | `input-required` | `pending_action.summary` + `DataPart {pending_action, options: [approve, reject, revise]}` |
| `clarify` | `input-required` | `DataPart {clarify: {options}}` |
| `async_started` | `completed` | answer + `DataPart {job}` |
| `busy`, `progress {stage: turn_running}` | `working` | — |
| `cancelled` | `canceled` | — |
| `error`, run failed | `failed` | error text; `setup` (F70) as a `DataPart` |
| `answer_timeout_sec` expired | `failed` | `workflow_id` in metadata (see §8) |

## 6. Tests

- **moco-server (pytest)**: every §5.3 row; executor against a fake runtime and the in-memory
  event bus (progress → `working`; `ok` → `completed` with artifact; `needs_approval` →
  `input-required`; the continuation sends `action`); owner isolation (user B gets "task not
  found" for user A's task); a disabled agent → 404 card; the bus-less polling path; the existing
  `/api/workflow/events` tests stay green.
- **Harness (`moco test`)**: `admin.agents` `a2a_card` (explicit skills, derived skills,
  disabled → `not_found`); `agent-registry validate` rejects a malformed `a2a` block;
  `agent-admin` routes the new op.
- **Conformance**: the A2A project's TCK against the dev stage, for the implemented methods.
- **Live, dev stage**, with the SDK's client and an API key:
  1. fetch ops-assistant's card;
  2. `message/send` "hello" → `completed`;
  3. `message/stream` "list pods" → `working` stages, then `completed`;
  4. a tool needing approval → `input-required`, then `{decision: approve}` on the same task → `completed`;
  5. `tasks/cancel` during a long turn → `canceled`;
  6. a second user cannot `tasks/get` the first user's task;
  7. two tasks on one `contextId` share the conversation;
  8. step 3 again with RabbitMQ off.

## 7. Phase split

- **A1 (this plan)**: everything above, on ops-assistant, then moco-assistant.
- **A2**: push notifications (webhook config per task, signed), jobs as long-lived A2A tasks
  (`async_started` stays `working` until the job relays its result), the authenticated extended
  card, file parts, a UI badge with the card URL on the agent page.
- **B** (own plan): outbound. A moco-core `a2a.send_message` / `a2a.get_task` activity
  (`make gen-catalog && make gen-schema`) and a tool-provider kind `a2a` in `tool-registry`, so a
  remote agent's skills become tools, credentialed like MCP providers (F49).
- **C** (own plan): profile `kind: agent` (a local or remote A2A peer). It resolves §20 Q4 in
  `design.md` first, including the cross-agent session and memory rules.

## 8. Risks & open issues

- **Spec churn**: the SDK is pinned and the card states the protocol version; only one module
  needs updating when the spec changes.
- **Volume from LLM callers**: guard `screen_content` stays on and cost limits apply per moco
  user. Consider `a2a.max_turns_per_hour` per agent.
- **Guests**: guest turns are throwaway sessions (F25), so `contextId` continuity ends at the
  throwaway retire window. Document it, or refuse guests on A2A.
- **Blocking `message/send` vs nginx 300 s**: capped at `blocking_wait_sec`. Long turns return
  `working`, and the client then polls or streams.
- **Late answers**: a turn that finishes after `answer_timeout_sec` leaves the task `failed`
  while the answer still lands in the transcript. A2A can reconcile it from `agent-admin
  get_session`.
- **Shared sessions**: a `contextId` equal to one of the user's UI session ids joins that
  conversation. That is the same user, so acceptable. Minted ids get the `a2a-` prefix so they
  are recognisable in the UI.
- **Server knows the harness contract**: confined to `harness_contract.py` and the
  `entry_workflow` setting. If a second harness appears, make the contract pluggable then, not now.

## 9. Done when

ops-assistant and moco-assistant are reachable over A2A on the dev stage. The eight live checks
in §6 pass, and the TCK reports no failures for the implemented methods. `moco-core/docs/a2a.md`,
the moco-docs guide, design §6.15 and plan-00's status line are updated.

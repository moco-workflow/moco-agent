#!/usr/bin/env bash
# ==============================================================================
# Publish the agent-harness packages to a stage and target them to one user
# (design §5.6, plan-00a step 1). Extensions are referenced by name and only
# resolve against DEPLOYED packages (P7), so the walking skeleton runs by name:
#
#   scripts/dev-stage.sh                 # publish + deploy every package
#   scripts/dev-stage.sh harness         # the 12 harness packages (workflow/*/)
#   scripts/dev-stage.sh harness tools memory   # only these harness packages
#   scripts/dev-stage.sh skeleton        # one agent package: skeleton | measure |
#                                        #   moco-assistant | ops-assistant | personal-assistant
#   scripts/dev-stage.sh demo-tools      # demo workflow tools (header.metadata.tool)
#   scripts/dev-stage.sh moco-evolve     # the moco-evolve toolkit (validate/test/publish/release tools)
#   scripts/dev-stage.sh moco-diagnose   # the moco-diagnose toolkit (read the caller's Langfuse traces)
#   scripts/dev-stage.sh chat "hello"    # one turn on a throwaway session
#   scripts/dev-stage.sh chat "hello" my-session-1
#   scripts/dev-stage.sh seed ops-assistant   # install an agent's tool manifests and memory,
#                                        #   and (re)install the harness schedules
#   scripts/dev-stage.sh schedules       # (re)install the harness schedules only (agent-schedules
#                                        #   install): idempotent, keeps admin pause/resume
#   scripts/dev-stage.sh schedules status   # list the harness schedules and next fire times
#   scripts/dev-stage.sh evolve-provider personal-assistant   # import the moco-evolve tools into
#                                        #   that agent's moco-evolve toolset (admin; plan-19 step 6)
#   scripts/dev-stage.sh diagnose-provider personal-assistant # the same for moco-diagnose
#   MOCO_AGENT=ops-assistant scripts/dev-stage.sh chat "list pods"
#
# Env: MOCO_STAGE (default dev), MOCO_USER_ID (default: $USER), MOCO_ANSWER_TIMEOUT (chat:
# agent-cli's wait for the answer, 30..280 s, default 120).
#
# A package version can be published once: bump wfspec_package_version in the
# package's moco.json before publishing again (DSL v2 wfspecs carry no version of
# their own). Re-publishing an unchanged version is a no-op, so `harness` is safe to
# re-run. The harness packages version independently; a live session picks up a
# redeploy when it stops, 10 minutes after going idle (design §4.3).
# ==============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGE="${MOCO_STAGE:-dev}"
USER_ID="${MOCO_USER_ID:-${USER}}"

# The harness packages (plan-00 §4). Runtime resolution is lazy; `harness` (the
# harness version) goes last so a version check sees the rest deployed. `prompts`
# goes before `foundation`: prompt-render's catalog names every harness prompt, and
# agent-registry refuses an agent whose catalog names one not yet deployed.
HARNESS_DIRS=(prompts admin foundation session loop tools knowledge memory jobs ops evolve harness)

declare -A DIRS=(
  [skeleton]="$ROOT/agents/skeleton"
  [measure]="$ROOT/eval/measure"
  [moco-assistant]="$ROOT/agents/moco-assistant"
  [ops-assistant]="$ROOT/agents/ops-assistant"
  [personal-assistant]="$ROOT/agents/personal-assistant"
  [demo-tools]="$ROOT/eval/demo-tools"
  [moco-evolve]="$ROOT/toolkits/moco-evolve"
  [moco-diagnose]="$ROOT/toolkits/moco-diagnose"
)

pkg_id() {  # <dir> -> name:version from moco.json
  python3 -c 'import json,sys; d=json.load(open(sys.argv[1]+"/moco.json")); print(d["wfspec_package_name"]+":"+d["wfspec_package_version"])' "$1"
}

publish_and_deploy() {
  local dir="$1" id
  id="$(pkg_id "$dir")"
  echo "==> publish $id"
  local out
  # Publishing a version that is already deployed fails in its auto-deploy with a
  # duplicate: the package is there, nothing to do.
  if ! out="$(moco publish "$dir" 2>&1)"; then
    if grep -q "Duplicate deployment" <<<"$out"; then
      echo "    already published"
    else
      echo "$out" >&2
      return 1
    fi
  fi
  echo "==> deploy $id to stage '$STAGE' for user '$USER_ID'"
  # On a dev server, publishing may already deploy the package for its owner;
  # the release then reports a duplicate, which means there is nothing to do.
  if ! out="$(moco run sys.deploy.package.release --tier "$STAGE" -i "$(python3 -c '
import json,sys; print(json.dumps({"operator":"deploy","package_id":sys.argv[1],"stage_id":sys.argv[2],"target_user_ids":[sys.argv[3]]}))' "$id" "$STAGE" "$USER_ID")" 2>&1)"; then
    if grep -q "Duplicate deployment" <<<"$out"; then
      echo "    already deployed"
    else
      echo "$out" >&2
      return 1
    fi
  fi
}

publish_harness() {  # [dir...] -> those harness packages, in HARNESS_DIRS order
  local want=" ${*:-${HARNESS_DIRS[*]}} " d
  for d in "${HARNESS_DIRS[@]}"; do
    [[ "$want" == *" $d "* ]] && publish_and_deploy "$ROOT/workflow/$d"
  done
  return 0
}

seed() {  # agent-<id>/tools.<id> and agent-<id>/memory.<id> (harness seed-tools, seed-memory)
  echo "==> seed tools for $1"
  moco run agent-harness-tools/seed-tools --tier "$STAGE" -i "{\"agent_id\": \"$1\"}"
  echo "==> seed memory for $1"
  moco run agent-harness-memory/seed-memory --tier "$STAGE" -i "{\"agent_id\": \"$1\"}"
}

toolkit_provider() {  # <agent_id> <package> <wfspec...> -> a workflow provider named <package>,
  # at agent scope, importing those tool workflows into toolset <package>
  local agent="$1" pkg="$2" input out; shift 2
  input="$(python3 -c '
import json,sys
agent,pkg=sys.argv[1:3]; tools=sys.argv[3:]
print(json.dumps({"op":"register_provider","agent_id":agent,"name":pkg,"scope":"agent","kind":"workflow",
  "import_spec":{"include":[pkg+"/"+t for t in tools],"defaults":{"toolsets":[pkg]}}}))' "$agent" "$pkg" "$@")"
  # agent-admin resolves the agent's access lists; an existing provider is updated instead.
  out="$(moco run agent-harness/agent-admin --tier "$STAGE" -i "$input" 2>&1)" || true
  if grep -q "already" <<<"$out"; then
    out="$(moco run agent-harness/agent-admin --tier "$STAGE" -i "${input/register_provider/update_provider}" 2>&1)" || true
  fi
  echo "$out" | sed -n '/^Result:/,$p'
}

case "${1:-all}" in
  all)
    # The harness first: the agent package references it, not the reverse.
    publish_harness
    for k in skeleton measure moco-assistant ops-assistant personal-assistant; do publish_and_deploy "${DIRS[$k]}"; done
    moco run agent-harness --tier "$STAGE"
    seed ops-assistant
    ;;
  harness)
    shift
    publish_harness "$@"
    ;;
  skeleton|measure|moco-assistant|personal-assistant|demo-tools|moco-evolve|moco-diagnose)
    publish_and_deploy "${DIRS[$1]}"
    ;;
  ops-assistant)
    publish_and_deploy "${DIRS[$1]}"
    seed ops-assistant
    ;;
  seed)
    seed "${2:?usage: dev-stage.sh seed <agent_id>}"
    ;;
  schedules)
    # The harness's offline jobs are platform schedules held in Temporal, running as whoever
    # installs them: run this as an admin, and again after a Temporal dev server reset.
    mode="${2:-install}"
    case "$mode" in install|status) ;; *) echo "usage: dev-stage.sh schedules [install|status]" >&2; exit 2 ;; esac
    echo "==> agent-schedules $mode on stage '$STAGE'"
    moco run agent-harness-ops/agent-schedules --tier "$STAGE" -i "{\"mode\": \"$mode\"}"
    ;;
  evolve-provider)
    # A workflow provider over the deployed moco-evolve package, at agent scope. Each tool's
    # permission follows its declared side effects (none/read auto, write/external approve);
    # tool-registry's workflow_min_side_effects keeps deploy and draft runs at write/external.
    toolkit_provider "${2:?usage: dev-stage.sh evolve-provider <agent_id>}" moco-evolve \
      evolve.validate evolve.compose evolve.run_draft evolve.run_tests evolve.read_package evolve.publish evolve.release evolve.request
    ;;
  diagnose-provider)
    # The same over moco-diagnose: two read-only tools over the caller's own Langfuse traces
    # (the workers need LANGFUSE_* and MOCO_OTEL_ENABLE_LANGFUSE=true).
    toolkit_provider "${2:?usage: dev-stage.sh diagnose-provider <agent_id>}" moco-diagnose \
      diagnose.list_runs diagnose.get_run
    ;;
  chat)
    msg="${2:?usage: dev-stage.sh chat <message> [session_id]}"
    input="$(python3 -c '
import json,sys; d={"message":sys.argv[1]}
if len(sys.argv) > 2 and sys.argv[2]: d["session_id"]=sys.argv[2]
if len(sys.argv) > 3 and sys.argv[3]: d["agent_id"]=sys.argv[3]
if len(sys.argv) > 4 and sys.argv[4]: d["answer_timeout_sec"]=int(sys.argv[4])
print(json.dumps(d))' "$msg" "${3:-}" "${MOCO_AGENT:-}" "${MOCO_ANSWER_TIMEOUT:-}")"
    # --trace: export the turn to Langfuse like a UI chat, so moco-diagnose can read it back.
    moco run agent-harness/agent-cli --tier "$STAGE" --debug --trace -i "$input"
    ;;
  *)
    echo "unknown command: $1 (all | harness | skeleton | measure | moco-assistant | ops-assistant | personal-assistant | demo-tools | moco-evolve | moco-diagnose | seed | schedules | evolve-provider | diagnose-provider | chat)" >&2
    exit 2
    ;;
esac

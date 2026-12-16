import { config } from './config';

/** A blocking agent-cli call: its default 120s wait_for, with a little headroom. Chat turns
 * start agent-cli async instead (startWorkflow). */
export const CHAT_TIMEOUT_MS = 130_000;

const EXECUTE_MODES = ['in-memory', 'standalone-activity', 'workflow'] as const;
export type ExecuteMode = (typeof EXECUTE_MODES)[number];

export interface ExecuteOptions {
  /** Defaults to CHAT_TIMEOUT_MS. Admin calls should pass something much lower. */
  timeoutMs?: number;
  /** Defaults to VITE_EXECUTE_MODE, else the server's choice. */
  executeMode?: ExecuteMode;
  /** Defaults to VITE_ENABLE_OTEL_TRACE, else the server's choice (off). */
  enableOtelTrace?: boolean;
  /** Caller cancellation, e.g. an effect cleanup on unmount. */
  signal?: AbortSignal;
  /** Run under this trace id; its streamed events (`#` variables, activity progress) go to
   * /events/{traceId}. Streaming is always on and needs no debugMode. */
  traceId?: string;
  /** Debug mode: enables debug_info mocks and runs child workflows by content. Not needed for
   * streaming. */
  debugMode?: boolean;
}

/**
 * Chat turns always run as a real workflow and are always traced, whatever the
 * build defaults say, so one can be followed end-to-end across the server,
 * worker and activity spans in the OTel backend.
 */
export const CHAT_EXECUTE_OPTIONS = {
  executeMode: 'workflow',
  enableOtelTrace: true,
} as const satisfies ExecuteOptions;

/**
 * agent-admin always runs as a real workflow too. Its ops reach the session and job
 * entities (cancel_job, answer_job: an entity start-or-signal) and start detached
 * children (run_eval, knowledge refresh, memory): a standalone-activity run has no
 * break-away child client, so an entity start fails ("break_away_child_workflow_client
 * is required for entity child workflows") and a detached child silently runs inline.
 */
export const ADMIN_EXECUTE_OPTIONS = {
  executeMode: 'workflow',
} as const satisfies ExecuteOptions;

/**
 * Build-wide default execute options, from VITE_EXECUTE_MODE and
 * VITE_ENABLE_OTEL_TRACE -- mirrors moco-ui/src/lib/api/workflows.ts.
 *
 * Only set keys are sent: an absent key leaves the choice to the server
 * (`workflow` mode, tracing off). An unrecognised value is a configuration bug
 * -- say so rather than let the server reject every call.
 */
const getDefaultExecuteOptions = (): Record<string, unknown> => {
  const defaults: Record<string, unknown> = {};

  const mode = import.meta.env.VITE_EXECUTE_MODE;
  if (mode && (EXECUTE_MODES as readonly string[]).includes(mode)) {
    defaults.execute_mode = mode;
  } else if (mode) {
    console.error(
      `[Workflow] VITE_EXECUTE_MODE="${mode}" is not recognised ` +
        `(expected one of ${EXECUTE_MODES.join(', ')}); leaving it to the server.`
    );
  }

  const trace = import.meta.env.VITE_ENABLE_OTEL_TRACE;
  if (trace === 'true' || trace === 'false') {
    defaults.enable_otel_trace = trace === 'true';
  } else if (trace) {
    console.error(
      `[Workflow] VITE_ENABLE_OTEL_TRACE="${trace}" is not recognised ` +
        '(expected "true" or "false"); leaving it to the server.'
    );
  }

  return defaults;
};

const DEFAULT_EXECUTE_OPTIONS = getDefaultExecuteOptions();

function buildRequestBody(
  name: string,
  inputData: Record<string, unknown>,
  options?: ExecuteOptions
): string {
  return JSON.stringify({
    wfspec_info: { name },
    input_data: inputData,
    // Build defaults first; anything the caller pins (CHAT_EXECUTE_OPTIONS)
    // wins.
    options: {
      ...DEFAULT_EXECUTE_OPTIONS,
      ...(options?.executeMode !== undefined && { execute_mode: options.executeMode }),
      ...(options?.enableOtelTrace !== undefined && {
        enable_otel_trace: options.enableOtelTrace,
      }),
      ...(options?.traceId && { trace_id: options.traceId }),
      ...(options?.debugMode !== undefined && { debug_mode: options.debugMode }),
    },
  });
}

/** fetch with a timeout and an optional caller signal; returns the response text. */
async function fetchText(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`API error ${res.status}: ${text}`);
    }
    return text;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

function requestHeaders(token?: string | null, json = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

export async function executeWorkflow(
  name: string,
  inputData: Record<string, unknown>,
  token?: string | null,
  options?: ExecuteOptions
): Promise<unknown> {
  // A blocking call that needs ~130s is rare now (chat turns start async), and
  // settings and polls need far less: at that ceiling a hung save freezes the form
  // for over two minutes, and a 5s poll against a stalled backend piles up ~26
  // in-flight requests.
  const text = await fetchText(
    `${config.apiBaseUrl}/api/workflow/execute`,
    { method: 'POST', headers: requestHeaders(token), body: buildRequestBody(name, inputData, options) },
    options?.timeoutMs ?? CHAT_TIMEOUT_MS,
    options?.signal
  );
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** How long starting a workflow may take; the run itself is not waited on. */
const START_TIMEOUT_MS = 30_000;

/**
 * Start a workflow without waiting for it (POST /api/workflow/start) and return its
 * workflow id. Follow it with the event stream of `options.traceId` and/or
 * {@link getWorkflowStatus}: no HTTP request is held open for the run.
 */
export async function startWorkflow(
  name: string,
  inputData: Record<string, unknown>,
  token?: string | null,
  options?: ExecuteOptions
): Promise<string> {
  const text = await fetchText(
    `${config.apiBaseUrl}/api/workflow/start`,
    { method: 'POST', headers: requestHeaders(token), body: buildRequestBody(name, inputData, options) },
    options?.timeoutMs ?? START_TIMEOUT_MS,
    options?.signal
  );
  const parsed = JSON.parse(text) as { workflow_id?: unknown };
  if (typeof parsed.workflow_id !== 'string' || !parsed.workflow_id) {
    throw new Error(`Unexpected response from /api/workflow/start: ${text.slice(0, 200)}`);
  }
  return parsed.workflow_id;
}

/** GET /api/workflow/status: `status` is running | completed | failed | cancelled | terminated | ... */
export interface WorkflowStatus {
  workflow_id: string;
  status: string;
  result?: unknown;
  error?: unknown;
}

export async function getWorkflowStatus(
  workflowId: string,
  token?: string | null,
  signal?: AbortSignal
): Promise<WorkflowStatus> {
  const text = await fetchText(
    `${config.apiBaseUrl}/api/workflow/status/${encodeURIComponent(workflowId)}`,
    { method: 'GET', headers: requestHeaders(token, false) },
    10_000,
    signal
  );
  return JSON.parse(text) as WorkflowStatus;
}

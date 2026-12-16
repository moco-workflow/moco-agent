import { useCallback, useEffect, useRef, useState } from 'react';
import {
  asCliResult,
  getSession,
  HarnessCallError,
  answerTimeoutSec,
  sendTurn,
  submitFeedback,
  waitForTurnResult,
  type FeedbackDetail,
} from '@/lib/agent-api';
import { mintTraceId, openProgressStream, type TurnProgress } from '@/lib/progress-stream';
import { useAuth } from '@/lib/auth/auth-context';
import { useAgent } from '@/lib/agent-context';
import type { AgentCliResult, ChatMessage, PendingDecision } from '@/types/chat';
import type { SessionTurn } from '@/types/admin';

/** session-store pages the transcript; a long conversation needs a few reads. */
const MAX_TRANSCRIPT_PAGES = 10;

interface UseChatOptions {
  /** The conversation to show and to send into. Owned by useSessions. */
  sessionId: string;
  /** Called after a turn completes, so the sidebar can pick up title and count. */
  onTurnComplete?: () => void;
}

interface UseChatReturn {
  messages: ChatMessage[];
  isLoading: boolean;
  /** True while the stored transcript for a newly-selected conversation loads. */
  isHydrating: boolean;
  sendMessage: (text: string) => Promise<void>;
  /**
   * Answer a pending action with a button: approve / reject / ... for the last answer,
   * stop_turn / keep_turn for a message sent while an earlier turn runs.
   */
  respond: (decision: PendingDecision) => Promise<void>;
  /** Stop the turn in flight (the session cancels its run and answers it "Stopped."). */
  stopTurn: () => Promise<void>;
  /** Rate an answer; resolves once the server has it, throws if it refused. */
  rate: (messageId: string, rating: 'up' | 'down') => Promise<void>;
  /** The latest stage of the turn in flight (null before the first, and when idle). */
  progress: TurnProgress | null;
  /** Ask again the question an answer replied to (after fixing the setup it named). */
  retry: (messageId: string) => Promise<void>;
  /**
   * Yolo mode (F81): the agent allows it (hitl.allow_yolo) and this caller may
   * use it (no guest). The toggle renders only then.
   */
  allowYolo: boolean;
  /** This conversation's yolo switch; sent with every turn while allowed. */
  yolo: boolean;
  setYolo: (on: boolean) => void;
}

/** What the user bubble says for a button reply. */
const DECISION_LABELS: Record<PendingDecision, string> = {
  approve: 'Approved',
  approve_session: 'Approved for this session',
  reject: 'Rejected',
  stop_turn: 'Stop the current turn',
  keep_turn: 'Let it finish',
};

/** Decisions about the turn in flight: sent at once, rendered as no bubble. */
const TURN_CONTROLS = new Set<PendingDecision>(['stop_turn', 'keep_turn']);

/**
 * Turns in flight, kept per conversation in sessionStorage so a reload reattaches to
 * them (the stream of their trace, and a /status poll) instead of losing the answer.
 */
interface InflightTurn {
  workflowId: string;
  traceId: string;
  messageId: string;
  text: string;
  startedAt: number;
  answerTimeout: number;
}

function inflightKey(agentId: string, sessionId: string): string {
  return `moco-agent.inflight.${agentId}.${sessionId}`;
}

function readInflight(agentId: string, sessionId: string): InflightTurn[] {
  try {
    const raw = sessionStorage.getItem(inflightKey(agentId, sessionId));
    const list = raw ? (JSON.parse(raw) as InflightTurn[]) : [];
    // A turn past its own wait is over one way or the other: the transcript has it.
    return list.filter((t) => Date.now() - t.startedAt < (t.answerTimeout + 60) * 1000);
  } catch {
    return [];
  }
}

function writeInflight(agentId: string, sessionId: string, list: InflightTurn[]): void {
  try {
    if (list.length) sessionStorage.setItem(inflightKey(agentId, sessionId), JSON.stringify(list));
    else sessionStorage.removeItem(inflightKey(agentId, sessionId));
  } catch {
    // Storage full or disabled: only reattaching after a reload is lost.
  }
}

function addInflight(agentId: string, sessionId: string, turn: InflightTurn): void {
  writeInflight(agentId, sessionId, [...readInflight(agentId, sessionId).filter((t) => t.messageId !== turn.messageId), turn]);
}

function dropInflight(agentId: string, sessionId: string, messageId: string): void {
  writeInflight(agentId, sessionId, readInflight(agentId, sessionId).filter((t) => t.messageId !== messageId));
}

/** The answer bubble for an agent-cli result. */
function answerMessage(result: AgentCliResult): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role: 'agent',
    content: result.answer,
    sources: result.sources ?? [],
    timestamp: Date.now(),
    turn: result.turn ?? undefined,
    route: result.route ?? null,
    status: result.status,
    workflowId: result.workflow_id,
    pendingAction: result.status === 'needs_approval' ? result.pending_action ?? { kind: 'tool_call' } : null,
    pendingKind: result.status === 'needs_approval' ? result.pending_action?.kind ?? 'tool_call' : undefined,
    setup: result.setup ?? null,
  };
}

/**
 * The stored transcript as this UI renders it. Every entry carries its turn
 * number, and the assistant entry keeps its sources, route, status and the
 * agent-cli run id, so a restored answer looks like a live one, trace link included.
 */
export function turnsToMessages(turns: SessionTurn[]): ChatMessage[] {
  const messages: ChatMessage[] = turns.map((t, i) => ({
    id: `restored-${t.turn}-${t.role}-${i}`,
    role: t.role === 'user' ? 'user' : 'agent',
    content: t.content,
    timestamp: t.ts ? Date.parse(t.ts) || 0 : 0,
    turn: t.turn,
    ...(t.role === 'assistant' && {
      sources: t.sources ?? [],
      route: t.route ?? null,
      status: t.status,
      pendingKind: t.pending_kind ?? undefined,
      workflowId: t.workflow_id ?? undefined,
      setup: t.setup ?? null,
    }),
  }));
  // A conversation that stopped on an approval or a question still waits on it: the
  // transcript keeps only the action's kind, so the last answer stands in for it (the
  // session itself says so if the action has expired meanwhile). Entries from before
  // pending_kind was stored count as approvals.
  const last = messages[messages.length - 1];
  if (last && last.role === 'agent' && last.status === 'needs_approval') {
    messages[messages.length - 1] = { ...last, pendingAction: { kind: last.pendingKind || 'tool_call' } };
  }
  return messages;
}

/** Matches agent-cli's message_id check, `^[A-Za-z0-9_.-]{1,64}$`. */
function mintMessageId(): string {
  return `m-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function useChat({ sessionId, onTurnComplete }: UseChatOptions): UseChatReturn {
  const { getAuthToken } = useAuth();
  const { agentId, agentConfig, readOnly } = useAgent();
  const turnBudgetSec = (agentConfig?.config.limits as { turn_budget_sec?: number } | undefined)?.turn_budget_sec;
  const allowYolo =
    readOnly === false && (agentConfig?.config.hitl as { allow_yolo?: boolean } | undefined)?.allow_yolo === true;
  const [yolo, setYolo] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Turns in flight: several, when the user writes while one runs (the session
  // answers the newer one after it, or after the user stops it).
  const [inflight, setInflight] = useState(0);
  const isLoading = inflight > 0;
  const [isHydrating, setIsHydrating] = useState(false);
  const [progress, setProgress] = useState<TurnProgress | null>(null);
  // Bumped on a conversation switch: a turn of the conversation left behind must not
  // write into the one now shown.
  const generation = useRef(0);

  /**
   * Follow one started turn to its answer: progress into the typing indicator,
   * `turn_running` (it waits behind an earlier turn) as a note with Stop / Let it finish,
   * and the answer as a bubble that replaces the note.
   */
  const followTurn = useCallback(
    async (
      turn: { messageId: string; traceId: string; answerTimeout: number },
      start: (streamResult: Promise<unknown>) => Promise<AgentCliResult>,
      userMessageId?: string
    ) => {
      const gen = generation.current;
      const noteId = `note-${turn.messageId}`;
      setInflight((n) => n + 1);
      let stream: { close: () => void } | null = null;
      try {
        const token = await getAuthToken();
        let resolveResult: (value: unknown) => void = () => {};
        const streamResult = new Promise<unknown>((resolve) => {
          resolveResult = resolve;
        });
        // Progress (design §11.4): subscribe to this turn's trace before it starts.
        // Best effort -- a stream that never says ready only delays the start by 2 s.
        const progressStream = openProgressStream(
          turn.traceId,
          token,
          (p) => {
            if (gen !== generation.current) return;
            if (p.stage === 'turn_running') {
              setMessages((prev) =>
                prev.some((m) => m.id === noteId)
                  ? prev
                  : [
                      ...prev,
                      {
                        id: noteId,
                        role: 'agent',
                        content: p.answer ?? 'An earlier message is still being answered.',
                        timestamp: Date.now(),
                        status: 'turn_running',
                        pendingAction: { kind: 'turn_running' },
                      },
                    ]
              );
              return;
            }
            setProgress(p);
          },
          (r) => resolveResult(r)
        );
        stream = progressStream;
        await progressStream.ready;
        const result = await start(streamResult);
        if (gen !== generation.current) return;
        setMessages((prev) => [
          ...prev
            .filter((m) => m.id !== noteId)
            .map((m) => (userMessageId && m.id === userMessageId ? { ...m, turn: result.turn ?? undefined } : m)),
          answerMessage(result),
        ]);
        onTurnComplete?.();
      } catch (err) {
        if (gen !== generation.current) return;
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== noteId),
          {
            id: crypto.randomUUID(),
            role: 'agent',
            content: '',
            timestamp: Date.now(),
            error: err instanceof Error ? err.message : 'Network error',
          },
        ]);
      } finally {
        stream?.close();
        dropInflight(agentId, sessionId, turn.messageId);
        setInflight((n) => Math.max(0, n - 1));
        if (gen === generation.current) setProgress(null);
      }
    },
    [agentId, sessionId, getAuthToken, onTurnComplete]
  );

  // `cancelled` guards the async gap: switching conversations twice in quick
  // succession must not let the first transcript land on the second.
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    generation.current += 1;
    setInflight(0);
    setProgress(null);

    async function hydrate() {
      setMessages([]);
      setYolo(false);
      setIsHydrating(true);
      try {
        const token = await getAuthToken();
        const turns: SessionTurn[] = [];
        let page: number | null = 0;
        for (let n = 0; page !== null && n < MAX_TRANSCRIPT_PAGES; n += 1) {
          const result = await getSession(agentId, sessionId, token, {
            page,
            signal: controller.signal,
          });
          turns.push(...(result.turns ?? []));
          if (n === 0 && !cancelled) setYolo(result.meta?.yolo === true);
          page = result.next_page;
        }
        if (!cancelled) setMessages(turnsToMessages(turns));
      } catch (err) {
        // not_found is the normal answer for a freshly minted id. Any other
        // failure must not block asking a new question either.
        if (!cancelled && !(err instanceof HarnessCallError && err.code === 'not_found')) {
          console.warn('[chat] could not load the transcript', err);
        }
        if (!cancelled) setMessages([]);
      } finally {
        if (!cancelled) setIsHydrating(false);
      }
      if (cancelled) return;
      // Reattach to turns still in flight before a reload: their question, then their
      // answer when it comes (the transcript has neither until the turn is committed).
      for (const turn of readInflight(agentId, sessionId)) {
        const userMessageId = `inflight-${turn.messageId}`;
        setMessages((prev) => [
          ...prev,
          { id: userMessageId, role: 'user', content: turn.text, timestamp: turn.startedAt },
        ]);
        void followTurn(
          turn,
          async (streamResult) => {
            const token = await getAuthToken();
            const left = turn.answerTimeout * 1000 - (Date.now() - turn.startedAt) + 30_000;
            return asCliResult(
              await waitForTurnResult(turn.workflowId, token, { streamResult, deadlineMs: Math.max(30_000, left) })
            );
          },
          userMessageId
        );
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // followTurn changes with the conversation, which this effect already keys on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, sessionId, getAuthToken]);

  const runTurn = useCallback(
    async (text: string, action?: { decision: string }) => {
      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: action ? DECISION_LABELS[action.decision as PendingDecision] ?? action.decision : text,
        timestamp: Date.now(),
      };

      // Whatever the last answer waited on is answered now (by a button or a typed reply).
      // A note about a turn in flight keeps its buttons: that turn still runs.
      setMessages((prev) => [
        ...prev.map((m) => (m.pendingAction && m.pendingAction.kind !== 'turn_running' ? { ...m, pendingAction: null } : m)),
        userMessage,
      ]);
      const traceId = mintTraceId();
      const messageId = mintMessageId();
      const answerTimeout = answerTimeoutSec(turnBudgetSec);
      const request = {
        agentId,
        sessionId,
        message: action ? '' : text,
        messageId,
        action,
        // Every turn, so an entity that stopped on idle gets the switch back at once.
        ...(allowYolo && { yolo }),
      };
      await followTurn(
        { messageId, traceId, answerTimeout },
        async (streamResult) =>
          sendTurn(request, await getAuthToken(), {
            traceId,
            answerTimeout,
            streamResult,
            onStarted: (workflowId) =>
              addInflight(agentId, sessionId, {
                workflowId,
                traceId,
                messageId,
                text: userMessage.content,
                startedAt: Date.now(),
                answerTimeout,
              }),
          }),
        userMessage.id
      );
    },
    [agentId, sessionId, getAuthToken, followTurn, turnBudgetSec, allowYolo, yolo]
  );

  /**
   * stop_turn / keep_turn: sent at once, no bubbles. The session answers this call
   * right away; a stopped turn's own answer ("Stopped.") arrives on that turn.
   */
  const controlTurn = useCallback(
    async (decision: 'stop_turn' | 'keep_turn') => {
      // The choice is made: the note's buttons go (Stop stays on the typing indicator).
      setMessages((prev) =>
        prev.map((m) => (m.pendingAction?.kind === 'turn_running' ? { ...m, pendingAction: null } : m))
      );
      try {
        await sendTurn(
          { agentId, sessionId, message: '', messageId: mintMessageId(), action: { decision } },
          await getAuthToken(),
          { traceId: mintTraceId(), answerTimeout: 60 }
        );
      } catch (err) {
        console.warn(`[chat] ${decision} failed`, err);
      }
    },
    [agentId, sessionId, getAuthToken]
  );

  const sendMessage = useCallback((text: string) => runTurn(text), [runTurn]);
  const respond = useCallback(
    (decision: PendingDecision) =>
      TURN_CONTROLS.has(decision)
        ? controlTurn(decision as 'stop_turn' | 'keep_turn')
        : runTurn('', { decision }),
    [runTurn, controlTurn]
  );
  const stopTurn = useCallback(() => controlTurn('stop_turn'), [controlTurn]);

  const rate = useCallback(
    async (messageId: string, rating: 'up' | 'down', detail?: FeedbackDetail) => {
      const message = messages.find((m) => m.id === messageId);
      if (!message || message.turn === undefined) return;
      const token = await getAuthToken();
      await submitFeedback(agentId, { sessionId, turn: message.turn, rating, ...detail }, token);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback: rating } : m)));
    },
    [agentId, sessionId, messages, getAuthToken]
  );

  const retry = useCallback(
    async (messageId: string) => {
      const at = messages.findIndex((m) => m.id === messageId);
      const asked = messages.slice(0, Math.max(at, 0)).reverse().find((m) => m.role === 'user');
      if (asked?.content) await runTurn(asked.content);
    },
    [messages, runTurn]
  );

  return { messages, isLoading, isHydrating, sendMessage, respond, stopTurn, rate, progress, retry, allowYolo, yolo, setYolo };
}

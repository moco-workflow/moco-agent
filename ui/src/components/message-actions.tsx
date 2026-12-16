import { useState } from 'react';
import { ExternalLink, ThumbsDown, ThumbsUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FeedbackDetail } from '@/lib/agent-api';
import { isTraceableWorkflowId, traceviewUrl } from '@/lib/traceview';

/**
 * Statuses worth a word under the answer. `ok` says nothing a reader needs; the
 * answer text of the others already explains itself, the badge only labels it.
 */
const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  declined: { label: 'declined', className: 'bg-amber-950 text-amber-300' },
  clarify: { label: 'needs clarification', className: 'bg-blue-950 text-blue-300' },
  busy: { label: 'busy', className: 'bg-amber-950 text-amber-300' },
  error: { label: 'error', className: 'bg-red-950 text-red-300' },
  needs_approval: { label: 'needs approval', className: 'bg-blue-950 text-blue-300' },
  // needs_approval on an ask_user question (pending kind user_input): no approval asked.
  needs_input: { label: 'waiting for your answer', className: 'bg-blue-950 text-blue-300' },
  async_started: { label: 'running in background', className: 'bg-blue-950 text-blue-300' },
  // Stopped by the user, or out of turn budget (the answer says which).
  cancelled: { label: 'stopped', className: 'bg-gray-800 text-gray-300' },
  // A note: this message waits behind a turn still running.
  turn_running: { label: 'waiting', className: 'bg-blue-950 text-blue-300' },
};

const SETUP_BADGE = { label: 'setup needed', className: 'bg-amber-950 text-amber-300' };

interface MessageActionsProps {
  /** Which profile answered: chat, rag, ... */
  route?: string | null;
  status?: string;
  /** The open pending action's kind on a needs_approval answer: `user_input` is a question. */
  pendingKind?: string;
  /** The agent-cli run behind the answer. No id, no trace link -- never a guessed one. */
  workflowId?: string;
  /** Rate the answer; absent when this answer cannot be rated (no turn, guest, ...). */
  onRate?: (rating: 'up' | 'down', detail?: FeedbackDetail) => Promise<void>;
  /** The rating already given in this browser session. */
  feedback?: 'up' | 'down';
  /** The turn failed because a model is not set up (F70): labelled as such, not "error". */
  setupNeeded?: boolean;
}

/**
 * The row under an answer: which profile answered, any non-ok status, thumbs (a 👎
 * also lowers the memory items the answer used) and the trace link. A 👍 is sent at
 * once; a 👎 first asks what was wrong and whether to share the exchange (F73,
 * design §6.17.6): shared exchanges are readable by every user of the agent.
 */
export function MessageActions({ route, status, pendingKind, workflowId, onRate, feedback, setupNeeded }: MessageActionsProps) {
  const canTrace = isTraceableWorkflowId(workflowId);
  const shownStatus = status === 'needs_approval' && pendingKind === 'user_input' ? 'needs_input' : status;
  const badge = setupNeeded ? SETUP_BADGE : shownStatus ? STATUS_LABELS[shownStatus] : undefined;
  const [sending, setSending] = useState<'up' | 'down' | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState('');
  const [share, setShare] = useState(false);

  if (!route && !badge && !canTrace && !onRate) return null;

  const rate = async (rating: 'up' | 'down', detail?: FeedbackDetail) => {
    if (!onRate || feedback) return;
    setSending(rating);
    setRateError(null);
    try {
      await onRate(rating, detail);
      setAsking(false);
    } catch (err) {
      setRateError(err instanceof Error ? err.message : 'Could not send feedback');
    } finally {
      setSending(null);
    }
  };

  const click = (rating: 'up' | 'down') => {
    if (rating === 'down') setAsking((open) => !open);
    else void rate('up');
  };

  const sendDown = () => {
    const text = comment.trim();
    void rate('down', { ...(text && { comment: text }), ...(share && { share: true }) });
  };

  return (
    <>
    <div className="mt-2 flex items-center gap-1.5 border-t border-gray-700/60 pt-2">
      {route && (
        <span
          className="rounded bg-gray-700/60 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-gray-400"
          title="The profile that answered"
        >
          {route}
        </span>
      )}
      {badge && (
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide',
            badge.className
          )}
        >
          {badge.label}
        </span>
      )}
      {onRate && (
        <div className="ml-auto flex items-center gap-0.5">
          {(['up', 'down'] as const).map((r) => {
            const Icon = r === 'up' ? ThumbsUp : ThumbsDown;
            const chosen = feedback === r;
            return (
              <button
                key={r}
                type="button"
                disabled={Boolean(feedback) || sending !== null}
                onClick={() => click(r)}
                aria-label={r === 'up' ? 'Good answer' : 'Bad answer'}
                aria-pressed={chosen || (r === 'down' && asking)}
                aria-expanded={r === 'down' ? asking : undefined}
                title={feedback ? 'Thanks for the feedback' : r === 'up' ? 'Good answer' : 'Bad answer'}
                className={cn(
                  'rounded-md p-1 transition-colors disabled:cursor-default',
                  chosen && r === 'up' && 'text-green-400',
                  chosen && r === 'down' && 'text-red-400',
                  !chosen &&
                    'text-gray-500 hover:bg-gray-700/50 hover:text-gray-200 disabled:opacity-40 disabled:hover:bg-transparent',
                  sending === r && 'animate-pulse'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
          {rateError && <span className="ml-1 text-[11px] text-red-300">{rateError}</span>}
        </div>
      )}
      {canTrace && (
        <a
          href={traceviewUrl(workflowId)}
          target="_blank"
          // noopener matters here: the viewer is same-origin behind nginx and
          // would otherwise be handed a live `window.opener`.
          rel="noopener noreferrer"
          className={cn(
            'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-400 transition-colors hover:bg-gray-700/50 hover:text-gray-200',
            !onRate && 'ml-auto'
          )}
        >
          <ExternalLink className="h-3 w-3" aria-hidden />
          View trace
        </a>
      )}
    </div>
    {asking && onRate && !feedback && (
      <div className="mt-2 space-y-2 rounded-md border border-gray-700 bg-gray-900/60 p-2" role="group" aria-label="Feedback on this answer">
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={1000}
          rows={2}
          placeholder="What was wrong? (optional)"
          aria-label="What was wrong with this answer"
          className="w-full resize-y rounded-md border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-gray-200 placeholder:text-gray-500 focus:border-gray-500 focus:outline-none"
        />
        <label className="flex items-start gap-2 text-[11px] text-gray-400">
          <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="mt-0.5" />
          <span>
            Share this question and answer to help improve the agent.{' '}
            <span className="text-gray-500">Every user of this agent can see shared exchanges.</span>
          </span>
        </label>
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setAsking(false)}
            disabled={sending !== null}
            className="rounded-md px-2 py-1 text-xs text-gray-400 hover:bg-gray-700/50 hover:text-gray-200"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={sendDown}
            disabled={sending !== null}
            className={cn('rounded-md bg-red-900/70 px-2 py-1 text-xs text-red-100 hover:bg-red-800', sending === 'down' && 'animate-pulse')}
          >
            Send feedback
          </button>
        </div>
      </div>
    )}
    </>
  );
}

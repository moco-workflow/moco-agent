import { SessionRow } from './session-row';
import { useSessions } from '@/hooks/use-sessions';
import { useAgent } from '@/lib/agent-context';

/**
 * The agent's conversations, inside the sidebar's History group. Picking one
 * calls `onPick`, which also takes the user to the chat.
 */
export function SessionList({
  onPick,
  highlightActive,
}: {
  onPick: (sessionId: string) => void;
  /** Mark the open conversation (only while the chat is on screen). */
  highlightActive: boolean;
}) {
  const { sessions, activeSessionId, isLoading, error, renameSession, removeSession } = useSessions();
  // null until get_config says; a row merely gates a control, so `?? true`.
  const { readOnly } = useAgent();

  return (
    <nav className="space-y-0.5" aria-label="Conversations">
      {sessions.map((session) => (
        <SessionRow
          key={session.session_id}
          session={session}
          isActive={highlightActive && session.session_id === activeSessionId}
          readOnly={readOnly ?? true}
          onSelect={onPick}
          onRename={renameSession}
          onDelete={removeSession}
        />
      ))}

      {isLoading && sessions.length === 0 && (
        <p className="px-2 py-1.5 text-xs text-gray-600">Loading…</p>
      )}
      {!isLoading && !error && sessions.length === 0 && (
        <p className="px-2 py-1.5 text-xs text-gray-600">No conversations yet.</p>
      )}
      {error && <p className="px-2 py-1.5 text-xs text-red-400">{error}</p>}
      {readOnly === true && (
        <p className="px-2 py-1.5 text-[11px] leading-snug text-gray-500">
          Guest sessions share one identity, so conversations here are read-only.
        </p>
      )}
    </nav>
  );
}

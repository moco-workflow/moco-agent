import { useEffect, useRef } from 'react';
import { MessageBubble } from './message-bubble';
import { TypingIndicator } from './typing-indicator';
import type { ChatMessage, PendingDecision } from '@/types/chat';
import type { TurnProgress } from '@/lib/progress-stream';
import type { FeedbackDetail } from '@/lib/agent-api';

interface MessageListProps {
  messages: ChatMessage[];
  isLoading: boolean;
  /** The turn in flight's latest stage, for the typing indicator. */
  progress?: TurnProgress | null;
  onRespond?: (decision: PendingDecision) => Promise<void>;
  onRate?: (messageId: string, rating: 'up' | 'down', detail?: FeedbackDetail) => Promise<void>;
  /** Ask a setup-failed question again (F70). */
  onRetry?: (messageId: string) => Promise<void>;
  /** Stop the turn in flight (offered on the typing indicator when it runs long). */
  onStop?: () => Promise<void>;
}

export function MessageList({ messages, isLoading, progress = null, onRespond, onRate, onRetry, onStop }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isLoading]);

  if (messages.length === 0 && !isLoading) {
    return null;
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4">
      {messages.map((msg, i) => (
        <MessageBubble
          key={msg.id}
          message={msg}
          // The last answer's action, once nothing runs; a `turn_running` note's
          // Stop / Let it finish, exactly while its turn runs.
          onRespond={
            (i === messages.length - 1 && !isLoading) || (msg.pendingAction?.kind === 'turn_running' && isLoading)
              ? onRespond
              : undefined
          }
          onRate={onRate ? (rating, detail) => onRate(msg.id, rating, detail) : undefined}
          onRetry={onRetry && !isLoading ? () => onRetry(msg.id) : undefined}
        />
      ))}
      {isLoading && <TypingIndicator progress={progress} onStop={onStop} />}
      <div ref={endRef} />
    </div>
  );
}

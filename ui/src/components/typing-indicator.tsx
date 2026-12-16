import { Square } from 'lucide-react';
import { describeProgress, type TurnProgress } from '@/lib/progress-stream';

interface TypingIndicatorProps {
  /** The turn's latest stage; null shows the plain "Thinking...". */
  progress?: TurnProgress | null;
  /**
   * Stop the turn in flight. Offered once the session says the turn is taking long
   * (progress `long_running`, every limits.turn_remind_sec).
   */
  onStop?: () => Promise<void>;
}

export function TypingIndicator({ progress = null, onStop }: TypingIndicatorProps) {
  const canStop = Boolean(onStop && progress?.stage === 'long_running' && progress.can_stop !== false);
  return (
    <div className="flex items-center gap-1 px-4 py-3" aria-live="polite">
      <div className="flex gap-1">
        <span className="h-2 w-2 rounded-full bg-gray-500 animate-bounce [animation-delay:0ms]" />
        <span className="h-2 w-2 rounded-full bg-gray-500 animate-bounce [animation-delay:150ms]" />
        <span className="h-2 w-2 rounded-full bg-gray-500 animate-bounce [animation-delay:300ms]" />
      </div>
      <span className="ml-2 text-xs text-gray-500">{describeProgress(progress)}</span>
      {canStop && (
        <button
          type="button"
          onClick={() => void onStop?.()}
          className="ml-3 inline-flex items-center gap-1 rounded-md border border-gray-700 px-2 py-0.5 text-xs text-gray-300 transition-colors hover:bg-gray-800"
          title="Stop this turn; what it did so far is kept"
        >
          <Square className="h-3 w-3" /> Stop
        </button>
      )}
    </div>
  );
}

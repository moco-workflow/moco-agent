import { useCallback } from 'react';
import { Zap } from 'lucide-react';

interface YoloToggleProps {
  yolo: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}

const CONFIRM_TEXT =
  'Turn on YOLO mode for this conversation?\n\n' +
  'Tool calls will run without asking for your approval, including ones that write or ' +
  'change things outside this chat. Tools the agent denies stay denied.';

/**
 * Yolo mode (F81) for the open conversation. Rendered only where the agent allows
 * it (hitl.allow_yolo) and the caller is no guest. Turning it on asks first.
 * Turning it off needs no confirmation.
 */
export function YoloToggle({ yolo, onChange, disabled }: YoloToggleProps) {
  const toggle = useCallback(() => {
    if (yolo) onChange(false);
    else if (window.confirm(CONFIRM_TEXT)) onChange(true);
  }, [yolo, onChange]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={yolo}
      aria-label="YOLO mode"
      onClick={toggle}
      disabled={disabled}
      title={yolo ? 'YOLO mode is on: tool calls run without approval. Click to turn off.' : 'Run tool calls without asking for approval'}
      className={`flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
        yolo
          ? 'border-amber-500 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
          : 'border-gray-700 bg-gray-800 text-gray-400 hover:border-gray-600 hover:text-gray-200'
      }`}
    >
      <Zap className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">YOLO</span>
    </button>
  );
}

/** The banner above the input while yolo mode is on. */
export function YoloBanner() {
  return (
    <div
      role="status"
      className="border-t border-amber-900/60 bg-amber-950/40 px-4 py-1.5 text-center text-xs text-amber-300"
    >
      <Zap className="mr-1 inline h-3 w-3" />
      YOLO mode is on: tool calls run without asking for approval.
    </div>
  );
}

import {
  useCallback,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

/*
 * A resizable sidebar width, in two files: this hook owns the width (clamped,
 * persisted in localStorage) and the drag/keyboard handlers; `sidebar-resize-handle.tsx`
 * is the handle. Both are copied into moco-agent/ui, moco-ui and
 * moco-apps/moco-playground-ui (separate Vite builds, no shared package); only the
 * handle's colour classes differ.
 */

export interface SidebarWidthOptions {
  storageKey: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
}

/** Keyboard nudge per arrow key press on the handle. */
const WIDTH_STEP = 16;

export function useSidebarWidth({ storageKey, defaultWidth, minWidth, maxWidth }: SidebarWidthOptions) {
  const clamp = useCallback(
    (w: number) => Math.min(Math.max(Math.round(w), minWidth), maxWidth),
    [minWidth, maxWidth]
  );
  const [width, setWidthState] = useState(() => {
    try {
      const stored = Number(localStorage.getItem(storageKey));
      return stored ? clamp(stored) : defaultWidth;
    } catch {
      return defaultWidth;
    }
  });
  const [resizing, setResizing] = useState(false);

  const setWidth = useCallback(
    (next: number) => {
      const clamped = clamp(next);
      setWidthState(clamped);
      try {
        localStorage.setItem(storageKey, String(clamped));
      } catch {
        /* private mode: the width just does not persist */
      }
    },
    [clamp, storageKey]
  );

  // Pointer capture keeps the drag going wherever the pointer goes; callers turn
  // their width transition off while `resizing`.
  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const handle = event.currentTarget;
      const startX = event.clientX;
      const startWidth = width;
      handle.setPointerCapture(event.pointerId);
      setResizing(true);
      const onMove = (move: PointerEvent) => setWidth(startWidth + move.clientX - startX);
      const onEnd = () => {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onEnd);
        handle.removeEventListener('pointercancel', onEnd);
        if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
        setResizing(false);
      };
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onEnd);
      handle.addEventListener('pointercancel', onEnd);
    },
    [width, setWidth]
  );

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        setWidth(width + (event.key === 'ArrowRight' ? WIDTH_STEP : -WIDTH_STEP));
      } else if (event.key === 'Home') {
        event.preventDefault();
        setWidth(defaultWidth);
      }
    },
    [width, setWidth, defaultWidth]
  );

  return {
    width,
    resizing,
    handleProps: {
      width,
      minWidth,
      maxWidth,
      resizing,
      onPointerDown,
      onKeyDown,
      onReset: () => setWidth(defaultWidth),
    },
  };
}

export type SidebarResizeHandleProps = ReturnType<typeof useSidebarWidth>['handleProps'];

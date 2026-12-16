import { cn } from '@/lib/utils';
import type { SidebarResizeHandleProps } from './use-sidebar-width';

/**
 * The drag handle, absolutely placed on the sidebar's right border (the sidebar
 * must be positioned: `relative` or `fixed`). A 6px grab target with a 2px line on hover/drag.
 * Double-click or Home resets; ←/→ resize from the keyboard.
 */
export function SidebarResizeHandle({
  width,
  minWidth,
  maxWidth,
  resizing,
  onPointerDown,
  onKeyDown,
  onReset,
}: SidebarResizeHandleProps) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuenow={width}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={onReset}
      className={cn(
        'absolute inset-y-0 -right-[3px] z-10 w-1.5 cursor-col-resize touch-none',
        'after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:transition-colors',
        'hover:after:bg-blue-500/70 focus-visible:outline-none focus-visible:after:bg-blue-500',
        resizing && 'after:bg-blue-500'
      )}
    />
  );
}

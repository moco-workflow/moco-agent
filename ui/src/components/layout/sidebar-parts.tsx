import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The app's two top-level pages. */
export type NavTarget = 'chat' | 'settings';

const itemClass =
  'group relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50';

/** The blue rail moco-ui marks the active item with. */
function ActiveRail({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-blue-500 transition-opacity',
        active ? 'opacity-100' : 'opacity-0'
      )}
    />
  );
}

/** A top-level sidebar button (New chat), icon only when the sidebar is collapsed. */
export function SidebarButton({
  label,
  Icon,
  collapsed,
  onClick,
}: {
  label: string;
  Icon: LucideIcon;
  collapsed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        itemClass,
        'border border-gray-800 text-gray-200 hover:border-gray-700 hover:bg-gray-900 hover:text-white',
        collapsed && 'justify-center px-0'
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
    </button>
  );
}

/** A link inside a sidebar group (a Settings section). */
export function SidebarLink({
  to,
  label,
  Icon,
  active,
  onNavigate,
}: {
  to: string;
  label: string;
  Icon: LucideIcon;
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        itemClass,
        'py-1.5 font-normal',
        active ? 'bg-gray-800/80 text-white' : 'text-gray-400 hover:bg-gray-900 hover:text-white'
      )}
    >
      <ActiveRail active={active} />
      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-blue-400' : 'text-gray-500 group-hover:text-white')} />
      <span className="truncate">{label}</span>
    </Link>
  );
}

const groupKey = (id: string) => `moco-agent.sidebar-group.${id}`;

/**
 * Open/closed state of a sidebar group: closed by default, and kept for the tab
 * (sessionStorage) so a navigation, which remounts the shell, does not fold it again.
 */
export function useGroupOpen(id: string): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(() => {
    try {
      return sessionStorage.getItem(groupKey(id)) === '1';
    } catch {
      return false;
    }
  });
  const setOpen = (next: boolean) => {
    setOpenState(next);
    try {
      sessionStorage.setItem(groupKey(id), next ? '1' : '0');
    } catch {
      /* private mode: the state just does not persist */
    }
  };
  return [open, setOpen];
}

/**
 * A collapsible sidebar group (History, Settings). Collapsed sidebar: just the
 * icon, which `onExpandSidebar` answers by widening the sidebar with the group open.
 */
export function SidebarGroup({
  label,
  Icon,
  open,
  onOpenChange,
  active,
  collapsed,
  onExpandSidebar,
  className,
  children,
}: {
  label: string;
  Icon: LucideIcon;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The current page belongs to this group. */
  active: boolean;
  collapsed: boolean;
  onExpandSidebar: () => void;
  className?: string;
  children: ReactNode;
}) {
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => {
          onOpenChange(true);
          onExpandSidebar();
        }}
        aria-label={label}
        title={label}
        className={cn(
          itemClass,
          'justify-center px-0',
          active ? 'bg-gray-800/80 text-white' : 'text-gray-400 hover:bg-gray-900 hover:text-white'
        )}
      >
        <ActiveRail active={active} />
        <Icon className={cn('h-4 w-4', active ? 'text-blue-400' : 'text-gray-500')} />
      </button>
    );
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        className={cn(itemClass, 'shrink-0 text-gray-300 hover:bg-gray-900 hover:text-white')}
      >
        <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-blue-400' : 'text-gray-500')} />
        <span className="flex-1 truncate text-left">{label}</span>
        <ChevronRight
          className={cn('h-4 w-4 shrink-0 text-gray-500 transition-transform', open && 'rotate-90')}
        />
      </button>
      {open && <div className="mt-1 min-h-0 overflow-y-auto pl-3">{children}</div>}
    </div>
  );
}

/** A small uppercase heading in the sidebar. */
export function SidebarLabel({ children }: { children: ReactNode }) {
  return (
    <p className="px-2.5 pb-1 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-gray-500">
      {children}
    </p>
  );
}

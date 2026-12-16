import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { History, Menu, PanelLeftClose, PanelLeftOpen, Plus, Settings, X } from 'lucide-react';
import { BrandLockup, BrandMark } from '@/components/brand-mark';
import { SessionList } from '@/components/session-list';
import { useSessions } from '@/hooks/use-sessions';
import {
  SidebarButton,
  SidebarGroup,
  SidebarLabel,
  SidebarLink,
  useGroupOpen,
  type NavTarget,
} from './sidebar-parts';
import { SETTINGS_SECTIONS, type SettingsSection } from './settings-sections';
import { SidebarResizeHandle } from './sidebar-resize-handle';
import { useSidebarWidth } from './use-sidebar-width';
import { SiteSwitcher } from '@/components/site-switcher';
import { UserMenu } from '@/components/user-menu';
import { cn } from '@/lib/utils';

const COLLAPSE_KEY = 'moco-agent.sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The app shell, laid out as moco-ui's: a left sidebar (brand, New chat, and the
 * History and Settings groups) that collapses to icons on desktop (the toggle sits
 * in the brand row's right corner) and becomes a drawer
 * below `lg`, opened by the menu button; and a top bar with the page title on the
 * left and the Moco app links and account menu on the right. Below `lg` the app
 * links move into the drawer.
 *
 * `children` fill the remaining height; each page owns its own scrolling.
 */
export function AppShell({
  current,
  section,
  title,
  children,
}: {
  current: NavTarget;
  /** The open Settings section, on a settings page. */
  section?: SettingsSection;
  title?: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const { width, resizing, handleProps } = useSidebarWidth({
    storageKey: 'moco-agent.sidebar-width',
    defaultWidth: 256, // w-64
    minWidth: 208,
    maxWidth: 480,
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pathname } = useLocation();

  // Any navigation leaves the drawer closed. Adjusted during render rather than
  // in an effect, so the new route never paints with the drawer still open.
  const [drawerPathname, setDrawerPathname] = useState(pathname);
  if (pathname !== drawerPathname) {
    setDrawerPathname(pathname);
    setDrawerOpen(false);
  }

  const setCollapsedPersisted = useCallback((next: boolean) => {
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* private mode: the preference just does not persist */
    }
  }, []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  return (
    <div className="flex h-dvh bg-gray-950">
      <aside
        style={collapsed ? undefined : { width }}
        className={cn(
          'relative hidden shrink-0 border-r border-gray-800 lg:block',
          !resizing && 'transition-[width] duration-200',
          collapsed && 'w-[4.5rem]'
        )}
      >
        <AppSidebar
          current={current}
          section={section}
          collapsed={collapsed}
          onCollapsedChange={setCollapsedPersisted}
        />
        {!collapsed && <SidebarResizeHandle {...handleProps} />}
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={closeDrawer} aria-hidden />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-gray-800 shadow-2xl">
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="Close navigation"
              className="absolute right-2 top-3.5 z-10 rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <AppSidebar
              current={current}
              section={section}
              collapsed={false}
              onCollapsedChange={setCollapsedPersisted}
              onNavigate={closeDrawer}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-gray-800 bg-gray-950/80 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            className="-ml-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-800 hover:text-white lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          {/* The brand lives in the sidebar on desktop; below lg the bar carries it. */}
          <Link to="/" className="shrink-0 rounded-md lg:hidden" aria-label="Moco Agent home">
            <BrandLockup />
          </Link>
          {title && (
            <div className="hidden min-w-0 truncate text-sm font-medium text-white lg:block">{title}</div>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <SiteSwitcher current="agent" className="hidden lg:flex" />
            <span aria-hidden className="mx-1 hidden h-4 w-px bg-gray-800 lg:block" />
            <UserMenu />
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}

function AppSidebar({
  current,
  section,
  collapsed,
  onCollapsedChange,
  onNavigate,
}: {
  current: NavTarget;
  section?: SettingsSection;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** Set inside the mobile drawer: closes it after an action. */
  onNavigate?: () => void;
}) {
  const isDrawer = onNavigate !== undefined;
  const isCollapsed = collapsed && !isDrawer;
  const navigate = useNavigate();
  const { newSession, selectSession } = useSessions();
  const [historyOpen, setHistoryOpen] = useGroupOpen('history');
  const [settingsOpen, setSettingsOpen] = useGroupOpen('settings');

  const toChat = () => {
    if (current !== 'chat') navigate('/');
    onNavigate?.();
  };
  const expand = () => onCollapsedChange(false);

  return (
    <div className="flex h-full flex-col bg-gray-950">
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-gray-800',
          isCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-4'
        )}
      >
        {isCollapsed ? (
          <Link
            to="/"
            aria-label="Moco Agent home"
            className="flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
          >
            <BrandMark className="h-8 w-8" />
          </Link>
        ) : (
          <>
            <Link
              to="/"
              onClick={onNavigate}
              aria-label="Moco Agent home"
              className="flex min-w-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
            >
              <BrandLockup />
            </Link>
            {/* In the drawer the shell's close button takes this corner. */}
            {!isDrawer && (
              <button
                type="button"
                onClick={() => onCollapsedChange(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="shrink-0 rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
          </>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1 px-3 py-5">
        {/* Collapsed, the rail is too narrow for the toggle beside the mark, so it
            goes first under it. */}
        {isCollapsed && (
          <button
            type="button"
            onClick={() => onCollapsedChange(false)}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="mb-2 flex w-full shrink-0 items-center justify-center rounded-lg py-2 text-gray-500 transition-colors hover:bg-gray-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}
        <div className="mb-3 shrink-0">
          <SidebarButton
            label="New chat"
            Icon={Plus}
            collapsed={isCollapsed}
            onClick={() => {
              newSession();
              toChat();
            }}
          />
        </div>

        <SidebarGroup
          label="History"
          Icon={History}
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          active={false}
          collapsed={isCollapsed}
          onExpandSidebar={expand}
          // History can be long: it shrinks to the spare height and scrolls inside it.
          className={historyOpen ? 'flex-initial' : 'shrink-0'}
        >
          <SessionList
            highlightActive={current === 'chat'}
            onPick={(id) => {
              selectSession(id);
              toChat();
            }}
          />
        </SidebarGroup>

        <SidebarGroup
          label="Settings"
          Icon={Settings}
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          active={current === 'settings'}
          collapsed={isCollapsed}
          onExpandSidebar={expand}
          className="shrink-0"
        >
          <nav aria-label="Settings sections" className="space-y-0.5">
            {SETTINGS_SECTIONS.map(({ id, label, Icon }) => (
              <SidebarLink
                key={id}
                to={`/settings/${id}`}
                label={label}
                Icon={Icon}
                active={current === 'settings' && id === section}
                onNavigate={onNavigate}
              />
            ))}
          </nav>
        </SidebarGroup>
      </div>

      {isDrawer && (
        <div className="shrink-0 space-y-1 border-t border-gray-800 p-3">
          <SidebarLabel>Moco</SidebarLabel>
          <SiteSwitcher current="agent" orientation="vertical" />
        </div>
      )}
    </div>
  );
}

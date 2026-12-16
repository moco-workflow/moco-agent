import { Routes, Route, Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { SessionsProvider } from '@/hooks/use-sessions';
import { ProtectedRoute } from '@/routes/protected-route';
import { getCallbackRoutePath } from '@/lib/auth/oauth-client';
import { LoginPage } from '@/pages/login-page';
import { CallbackPage } from '@/pages/callback-page';
import { ChatPage } from '@/pages/chat-page';
import { SettingsPage } from '@/pages/settings-page';
import { KnowledgePage } from '@/pages/knowledge-page';
import { MemoryPage } from '@/pages/memory-page';
import { ToolsPage } from '@/pages/tools-page';
import { ActivityPage } from '@/pages/activity-page';

/** Redirect to `to`, keeping the query string (pages keep their tab in `?tab=`). */
function Redirect({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

const SECTION_PAGES = {
  general: SettingsPage,
  knowledge: KnowledgePage,
  memory: MemoryPage,
  tools: ToolsPage,
  activity: ActivityPage,
} as const;

/** `/settings/:section`; an unknown section falls back to General. */
function SettingsSectionRoute() {
  const { section } = useParams();
  const Page = SECTION_PAGES[section as keyof typeof SECTION_PAGES];
  return Page ? <Page /> : <Navigate to="/settings/general" replace />;
}

/** Signed-in pages share one conversation list (the sidebar's History is on all of them). */
function SessionsLayout() {
  return (
    <SessionsProvider>
      <Outlet />
    </SessionsProvider>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* In a deployed build the console owns the registered callback and
          bounces us home, so this route only serves local dev. */}
      <Route path={getCallbackRoutePath()} element={<CallbackPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<SessionsLayout />}>
          <Route index element={<ChatPage />} />
          <Route path="settings" element={<Redirect to="/settings/general" />} />
          <Route path="settings/:section" element={<SettingsSectionRoute />} />
          {/* The pages that used to sit in the header, for old links and bookmarks. */}
          {(['knowledge', 'memory', 'tools', 'activity'] as const).map((s) => (
            <Route key={s} path={s} element={<Redirect to={`/settings/${s}`} />} />
          ))}
        </Route>
      </Route>
    </Routes>
  );
}

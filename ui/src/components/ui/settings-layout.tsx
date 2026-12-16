import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import type { SettingsSection } from '@/components/layout/settings-sections';

export type { SettingsSection };

/**
 * Layout for every settings page: the app shell (its sidebar marks the section),
 * and the page as a scrolling column with its title on top.
 */
export function SettingsLayout({
  section,
  title,
  subtitle,
  children,
}: {
  section: SettingsSection;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AppShell
      current="settings"
      section={section}
      title={
        <>
          <span className="text-gray-400">Settings</span>
          <span className="mx-2 text-gray-600">/</span>
          {title}
        </>
      }
    >
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:mx-0 lg:px-10 lg:py-8">
          <header className="mb-6">
            <h1 className="text-xl font-semibold tracking-tight text-white">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm leading-relaxed text-gray-400">{subtitle}</p>}
          </header>
          {children}
        </div>
      </main>
    </AppShell>
  );
}

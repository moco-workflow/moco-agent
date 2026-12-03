import { useSearchParams } from 'react-router-dom';
import { Activity, BarChart3, HeartPulse, ListChecks } from 'lucide-react';
import { PageShell } from '@/components/ui/page-shell';
import { Tabs, type TabItem } from '@/components/ui/tabs';
import { JobsPanel } from '@/components/activity/jobs-panel';
import { UsagePanel } from '@/components/activity/usage-panel';
import { HealthPanel } from '@/components/activity/health-panel';
import { useAgent } from '@/lib/agent-context';

type ActivityTab = 'jobs' | 'usage' | 'health';

/**
 * Background jobs and usage, both the caller's own; for admins also Health (quality
 * and eval for everyone, design §6.17.6). `?tab=usage` / `?tab=health` keeps the tab.
 */
export function ActivityPage() {
  const { readOnly, role } = useAgent();
  const [params, setParams] = useSearchParams();
  const isAdmin = role === 'admin';
  const asked = params.get('tab');
  const tab: ActivityTab = asked === 'usage' ? 'usage' : asked === 'health' && isAdmin ? 'health' : 'jobs';
  const tabs: TabItem<ActivityTab>[] = [
    { id: 'jobs', label: 'Jobs', Icon: ListChecks },
    { id: 'usage', label: 'Usage', Icon: BarChart3 },
    ...(isAdmin ? [{ id: 'health' as const, label: 'Health', Icon: HeartPulse }] : []),
  ];
  return (
    <PageShell current="activity" title="Activity" Icon={Activity}>
      <Tabs tabs={tabs} value={tab} onChange={(id) => setParams(id === 'jobs' ? {} : { tab: id }, { replace: true })} />
      {readOnly === true ? (
        <p className="text-sm text-gray-500">Guests share one identity, so there is no activity to show.</p>
      ) : tab === 'usage' ? (
        <UsagePanel />
      ) : tab === 'health' ? (
        <HealthPanel />
      ) : (
        <JobsPanel />
      )}
    </PageShell>
  );
}

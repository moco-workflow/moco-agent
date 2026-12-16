import { useSearchParams } from 'react-router-dom';
import { BarChart3, HeartPulse, Lightbulb, ListChecks } from 'lucide-react';
import { SettingsLayout } from '@/components/ui/settings-layout';
import { Tabs, type TabItem } from '@/components/ui/tabs';
import { JobsPanel } from '@/components/activity/jobs-panel';
import { UsagePanel } from '@/components/activity/usage-panel';
import { HealthPanel } from '@/components/activity/health-panel';
import { RequestsPanel } from '@/components/activity/requests-panel';
import { useAgent } from '@/lib/agent-context';

type ActivityTab = 'jobs' | 'usage' | 'requests' | 'health';

/**
 * Background jobs and usage, both the caller's own; capability requests (the caller's,
 * or every request for an admin, plan-20 G4); for admins also Health (quality and eval
 * for everyone, design §6.17.6). `?tab=usage|requests|health` keeps the tab.
 */
export function ActivityPage() {
  const { readOnly, role } = useAgent();
  const [params, setParams] = useSearchParams();
  const isAdmin = role === 'admin';
  const asked = params.get('tab');
  const tab: ActivityTab =
    asked === 'usage' ? 'usage' : asked === 'requests' ? 'requests' : asked === 'health' && isAdmin ? 'health' : 'jobs';
  const tabs: TabItem<ActivityTab>[] = [
    { id: 'jobs', label: 'Jobs', Icon: ListChecks },
    { id: 'usage', label: 'Usage', Icon: BarChart3 },
    { id: 'requests', label: 'Requests', Icon: Lightbulb },
    ...(isAdmin ? [{ id: 'health' as const, label: 'Health', Icon: HeartPulse }] : []),
  ];
  return (
    <SettingsLayout section="activity" title="Activity" subtitle="Your background jobs, usage and capability requests.">
      <Tabs tabs={tabs} value={tab} onChange={(id) => setParams(id === 'jobs' ? {} : { tab: id }, { replace: true })} />
      {readOnly === true ? (
        <p className="text-sm text-gray-500">Guests share one identity, so there is no activity to show.</p>
      ) : tab === 'usage' ? (
        <UsagePanel />
      ) : tab === 'requests' ? (
        <RequestsPanel />
      ) : tab === 'health' ? (
        <HealthPanel />
      ) : (
        <JobsPanel />
      )}
    </SettingsLayout>
  );
}

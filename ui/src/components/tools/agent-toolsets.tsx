import { useEffect, useMemo, useState } from 'react';
import { OwnershipBadge } from '@/components/ui/field';
import { ErrorNote, SettingsCard, primaryButton, secondaryButton } from '@/components/ui/settings-card';
import { useAgentConfig } from '@/hooks/use-agent-config';
import { useAgent } from '@/lib/agent-context';
import type { ToolManifest } from '@/types/admin';

/**
 * Which toolsets the agent offers (config.toolsets, design §6.9.6), for the agent's
 * admins. Saved to the agent tier, so a provider's toolset can be attached without
 * republishing the agent. Lists replace on merge, so the whole list is saved.
 * The choices are the toolsets the deployment's tools name, plus any the config
 * already holds (a toolset with no enabled tool offers nothing, but stays removable).
 */
export function AgentToolsets({ tools }: { tools: ToolManifest[] }) {
  const { agentConfig } = useAgent();
  const { busy, error, save, reset } = useAgentConfig();
  const current = useMemo(
    () => (agentConfig?.config.toolsets as string[] | undefined) ?? [],
    [agentConfig]
  );
  const [draft, setDraft] = useState<string[]>(current);

  // A reload (after a save, or another admin's) replaces the draft.
  useEffect(() => setDraft(current), [current]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of tools) for (const s of t.toolsets ?? []) c[s] = (c[s] ?? 0) + 1;
    return c;
  }, [tools]);
  const names = useMemo(
    () => [...new Set([...Object.keys(counts), ...current])].sort(),
    [counts, current]
  );

  if (!agentConfig) return null;
  const isOwn = 'toolsets' in (agentConfig.tiers.agent ?? {});
  const dirty = draft.length !== current.length || draft.some((s) => !current.includes(s));
  const disabled = busy !== null;

  const toggle = (name: string, on: boolean) =>
    setDraft((prev) => (on ? [...prev, name] : prev.filter((s) => s !== name)));

  return (
    <SettingsCard
      title="Agent toolsets"
      description="The toolsets every user of this agent is offered. Attach a provider's toolset here; tools added to it later are picked up without a change."
      badge={<OwnershipBadge isOwn={isOwn} tier="agent" />}
      footer={
        <>
          {isOwn && (
            <button
              type="button"
              onClick={() => void reset('agent', 'toolsets', 'toolsets-reset').catch(() => {})}
              disabled={disabled}
              className={secondaryButton}
            >
              {busy === 'toolsets-reset' ? 'Resetting…' : 'Reset to definition'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void save('agent', { toolsets: names.filter((n) => draft.includes(n)) }, 'toolsets').catch(() => {})}
            disabled={disabled || !dirty}
            className={primaryButton}
          >
            {busy === 'toolsets' ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {names.length === 0 ? (
        <p className="text-xs text-gray-500">No tool names a toolset yet.</p>
      ) : (
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {names.map((name) => (
            <label key={name} className="flex items-center gap-1.5 text-xs text-gray-300">
              <input
                type="checkbox"
                checked={draft.includes(name)}
                disabled={disabled}
                onChange={(e) => toggle(name, e.target.checked)}
              />
              <span className="font-mono">{name}</span>
              <span className="text-gray-500">
                {counts[name] ? `${counts[name]} tool${counts[name] === 1 ? '' : 's'}` : 'no enabled tools'}
              </span>
            </label>
          ))}
        </div>
      )}
    </SettingsCard>
  );
}

type ActivityAccess = 'standard' | 'extended' | 'full';

const ACCESS_CHOICES: { value: ActivityAccess; label: string; detail: string }[] = [
  { value: 'standard', label: 'Standard', detail: 'Only the curated activity allowlist (http, sql, gdrive, llama_index, typesafe, k8s reads).' },
  {
    value: 'extended',
    label: 'Extended',
    detail: 'Every activity except deploy, secrets, state, schedules, shell and coding agents.',
  },
  {
    value: 'full',
    label: 'Full',
    detail: 'Every activity, including deploy, secrets, state, schedules, shell and coding agents. Those always ask for approval.',
  },
];

/**
 * How much of the moco platform the moco-platform toolset reaches (design §6.9.13):
 * config.tools.platform.activity_access, agent tier, admins only. Writes the one key, so
 * tools.overrides and tools.config are untouched (dicts merge field by field).
 * Shared workflows are always reachable; the tier governs activities only.
 */
export function PlatformAccess() {
  const { agentConfig } = useAgent();
  const { busy, error, save } = useAgentConfig();
  const tools = (agentConfig?.config.tools ?? {}) as { platform?: { activity_access?: string } };
  const current = (tools.platform?.activity_access as ActivityAccess | undefined) ?? 'standard';
  const [draft, setDraft] = useState<ActivityAccess>(current);
  useEffect(() => setDraft(current), [current]);

  if (!agentConfig) return null;
  const enabled = ((agentConfig.config.toolsets as string[] | undefined) ?? []).includes('moco-platform');
  const agentTools = (agentConfig.tiers.agent?.tools ?? {}) as { platform?: unknown };
  const isOwn = agentTools.platform !== undefined;
  const disabled = busy !== null;

  return (
    <SettingsCard
      title="Platform access"
      description={
        enabled
          ? 'Which moco activities the moco-platform toolset may search and run, as the chatting user. Write and external activities always ask for approval.'
          : 'Enable the moco-platform toolset above to let this agent search and run moco activities and shared workflows.'
      }
      badge={<OwnershipBadge isOwn={isOwn} tier="agent" />}
      footer={
        <button
          type="button"
          onClick={() =>
            void save('agent', { tools: { platform: { activity_access: draft } } }, 'platform').catch(() => {})
          }
          disabled={disabled || draft === current}
          className={primaryButton}
        >
          {busy === 'platform' ? 'Saving…' : 'Save'}
        </button>
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex flex-col gap-2">
        {ACCESS_CHOICES.map((c) => {
          return (
            <label key={c.value} className="flex items-start gap-2 text-xs text-gray-300">
              <input
                type="radio"
                name="activity-access"
                value={c.value}
                checked={draft === c.value}
                disabled={disabled}
                onChange={() => setDraft(c.value)}
                className="mt-0.5"
              />
              <span>
                <span className="font-medium">{c.label}</span>
                <span className="ml-2 text-gray-500">{c.detail}</span>
              </span>
            </label>
          );
        })}
      </div>
    </SettingsCard>
  );
}

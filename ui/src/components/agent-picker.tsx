import { Bot, ChevronDown } from 'lucide-react';
import { useAgent } from '@/lib/agent-context';

/**
 * Which deployed agent this UI talks to, on Settings → General. Conversations,
 * settings and the knowledge catalog are all per agent, so switching changes every
 * page. Rendered whether or not the current agent's config loaded: a broken agent
 * is exactly when the user needs to pick another.
 */
export function AgentPicker() {
  const { agents, agentId, selectAgent, displayName } = useAgent();

  // Until list_agents answers (or if it fails) the current agent is the only
  // choice there is. A remembered agent that is no longer deployed stays listed,
  // so the card shows what is actually in use rather than silently another.
  const listed = agents.some((a) => a.agent_id === agentId);
  const rows: { id: string; label: string; note: string | null; disabled: boolean }[] = [
    ...(listed
      ? []
      : [{
          id: agentId,
          label: agents.length ? agentId : displayName,
          note: agents.length ? 'not deployed' : null,
          disabled: false,
        }]),
    ...agents.map((a) => ({
      id: a.agent_id,
      label: a.display_name || a.agent_id,
      note: a.version === null ? 'broken' : null,
      disabled: a.version === null,
    })),
  ];

  return (
    <section className="mb-6 flex flex-col gap-3 rounded-xl border border-gray-800 bg-gray-900/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-white">Agent</h2>
        <p className="mt-1 text-xs leading-relaxed text-gray-500">
          Conversations, settings, knowledge and memory are kept per agent.
        </p>
      </div>
      <label className="relative flex shrink-0 items-center sm:w-64">
        <span className="sr-only">Agent</span>
        <Bot className="pointer-events-none absolute left-3 h-4 w-4 text-gray-500" />
        <select
          value={agentId}
          onChange={(e) => selectAgent(e.target.value)}
          className="h-10 w-full appearance-none truncate rounded-lg border border-gray-700 bg-gray-900 pl-9 pr-9 text-sm text-gray-100 transition-colors hover:border-gray-600 focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
        >
          {rows.map((a) => (
            <option key={a.id} value={a.id} disabled={a.disabled && a.id !== agentId}>
              {a.label}
              {a.note ? ` (${a.note})` : ''}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-gray-500" />
      </label>
    </section>
  );
}

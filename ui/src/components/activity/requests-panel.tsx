import { useEffect, useState } from 'react';
import { RefreshCw, ThumbsUp } from 'lucide-react';
import { listRequests, setRequestStatus } from '@/lib/agent-api';
import { useAuth } from '@/lib/auth/auth-context';
import { useAgent } from '@/lib/agent-context';
import { cn } from '@/lib/utils';
import { REQUEST_TRANSITIONS, type CapabilityRequest, type RequestStatus } from '@/types/admin';

const STATUSES: RequestStatus[] = ['open', 'triaged', 'accepted', 'declined', 'delivered'];

const STATUS_STYLE: Record<RequestStatus, string> = {
  open: 'border-sky-800 text-sky-300',
  triaged: 'border-violet-800 text-violet-300',
  accepted: 'border-amber-800 text-amber-300',
  declined: 'border-gray-700 text-gray-400',
  delivered: 'border-green-800 text-green-300',
};

/**
 * Capabilities the platform lacks, filed by the agent when a request could not be done
 * (design §6.17.6, plan-20 G4). A user sees the requests they filed or voted for; an admin
 * sees every request and moves it along its state machine. A request becomes `delivered`
 * by itself when its proposed activity appears in the catalog (catalog-watch, daily).
 */
export function RequestsPanel() {
  const { getAuthToken } = useAuth();
  const { agentId, displayName, role } = useAgent();
  const isAdmin = role === 'admin';
  const [status, setStatus] = useState<RequestStatus | ''>('');
  const [requests, setRequests] = useState<CapabilityRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    void (async () => {
      try {
        const r = await listRequests(agentId, status || null, await getAuthToken(), controller.signal);
        if (!controller.signal.aborted) setRequests(r.requests);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load the requests');
      }
    })();
    return () => controller.abort();
  }, [agentId, getAuthToken, status, reload]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-500">
          {isAdmin
            ? `Capabilities ${displayName} could not provide, filed for an operator to add. Most votes first.`
            : `Capabilities ${displayName} could not provide that you asked for. They are delivered when an operator adds them.`}
        </p>
        <div className="flex items-center gap-2">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as RequestStatus | '')}
            aria-label="Status filter"
            className="rounded-md border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-gray-200"
          >
            <option value="">all statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-400 hover:bg-gray-800 hover:text-white"
          >
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">{error}</div>
      ) : !requests ? (
        <p className="text-xs text-gray-500">Loading…</p>
      ) : requests.length === 0 ? (
        <p className="text-xs text-gray-500">
          {status ? `No ${status} requests.` : 'No capability requests yet.'}
        </p>
      ) : (
        <ul className="space-y-2" aria-label="Capability requests">
          {requests.map((r) => (
            <RequestCard key={r.slug} item={r} isAdmin={isAdmin} onChanged={() => setReload((n) => n + 1)} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** One request: what is missing, the draft contract, the evidence, and (admins) the status moves. */
function RequestCard({ item, isAdmin, onChanged }: { item: CapabilityRequest; isAdmin: boolean; onChanged: () => void }) {
  const { getAuthToken } = useAuth();
  const { agentId } = useAgent();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const contract = item.proposed_contract ?? ({} as CapabilityRequest['proposed_contract']);
  const fields = Object.entries(contract.input_schema?.properties ?? {});
  const required = new Set(contract.input_schema?.required ?? []);
  const moves = REQUEST_TRANSITIONS[item.status] ?? [];

  const move = async (to: RequestStatus) => {
    setBusy(true);
    setMessage(null);
    try {
      await setRequestStatus(agentId, item.slug, to, note.trim() || undefined, await getAuthToken());
      setNote('');
      onChanged();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not change the status');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-lg border border-gray-800 bg-gray-900/40 p-3 text-xs" data-slug={item.slug}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-3 text-left">
        <span className={cn('mt-0.5 rounded-full border px-2 py-0.5 text-[11px]', STATUS_STYLE[item.status])}>
          {item.status}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-gray-100">{item.title}</span>
          <span className="mt-0.5 block text-gray-500">
            {contract.activity_type ? <span className="font-mono text-gray-400">{contract.activity_type}</span> : 'no activity type proposed'}
            {contract.side_effects && <> · side effects {contract.side_effects}</>} · filed {item.created_at?.slice(0, 10)}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-gray-400" title={`${item.votes} vote(s)`}>
          <ThumbsUp className="h-3 w-3" /> {item.votes}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-gray-800 pt-3">
          <p className="whitespace-pre-wrap text-gray-300">{item.problem}</p>

          {fields.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] uppercase tracking-wide text-gray-500">Proposed input</p>
              <table className="w-full">
                <tbody className="text-gray-300">
                  {fields.map(([name, spec]) => (
                    <tr key={name} className="border-t border-gray-800">
                      <td className="py-1 pr-2 font-mono">
                        {name}
                        {required.has(name) && <span className="text-amber-300">*</span>}
                      </td>
                      <td className="py-1 pr-2 text-gray-500">{spec?.type ?? ''}</td>
                      <td className="py-1 text-gray-400">{spec?.description ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {item.user_stories.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] uppercase tracking-wide text-gray-500">User stories</p>
              <ul className="list-disc space-y-0.5 pl-4 text-gray-400">
                {item.user_stories.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          {item.evidence.length > 0 && (
            <p className="text-[11px] text-gray-500">Evidence: {item.evidence.join(' · ')}</p>
          )}
          {item.note && <p className="text-amber-200/80">Note: {item.note}</p>}
          {item.delivered_at && <p className="text-green-300">Delivered {item.delivered_at.slice(0, 10)}.</p>}

          {isAdmin && moves.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="note for the requesters (optional)"
                aria-label="Status note"
                className="min-w-[14rem] flex-1 rounded-md border border-gray-700 bg-gray-800 px-2 py-1 text-gray-200 placeholder:text-gray-500"
              />
              {moves.map((to) => (
                <button
                  key={to}
                  type="button"
                  disabled={busy}
                  onClick={() => void move(to)}
                  className="rounded-md bg-gray-700 px-2 py-1 text-gray-100 hover:bg-gray-600 disabled:opacity-40"
                >
                  Mark {to}
                </button>
              ))}
            </div>
          )}
          {message && <p className="text-[11px] text-red-300">{message}</p>}
        </div>
      )}
    </li>
  );
}

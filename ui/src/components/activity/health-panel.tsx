import { useCallback, useEffect, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { feedbackToCase, listEvalRuns, listSharedFeedback, qualityReport, runEval } from '@/lib/agent-api';
import { useAuth } from '@/lib/auth/auth-context';
import { useAgent } from '@/lib/agent-context';
import { cn } from '@/lib/utils';
import type { EvalRun, QualityCounters, QualityReport, SharedFeedbackCase } from '@/types/admin';

const pct = (n: number | null | undefined) => (typeof n === 'number' ? `${Math.round(n * 100)}%` : '—');
const fmt = (n: number | undefined) => (n ?? 0).toLocaleString();

/** Sum every route's counters into one. */
function sumRoutes(byRoute: Record<string, QualityCounters>): QualityCounters {
  const out = {} as QualityCounters;
  for (const c of Object.values(byRoute)) {
    for (const [k, v] of Object.entries(c)) {
      out[k as keyof QualityCounters] = (out[k as keyof QualityCounters] ?? 0) + (v ?? 0);
    }
  }
  return out;
}

/**
 * Self-evaluation for admins (design §6.17.6): quality counters from every user's turns
 * (counters only, never content), the eval runs, and the 👎 exchanges users chose to
 * share, which an admin can turn into eval cases.
 */
export function HealthPanel() {
  const { getAuthToken } = useAuth();
  const { agentId, displayName } = useAgent();
  const [quality, setQuality] = useState<QualityReport | null>(null);
  const [runs, setRuns] = useState<EvalRun[] | null>(null);
  const [shared, setShared] = useState<SharedFeedbackCase[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getAuthToken();
        const [q, r, s] = await Promise.all([
          qualityReport(agentId, 7, token, controller.signal),
          listEvalRuns(agentId, 10, token, controller.signal),
          listSharedFeedback(agentId, token, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setQuality(q);
        setRuns(r.runs);
        setShared(s.cases);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load health');
      }
    })();
    return () => controller.abort();
  }, [agentId, getAuthToken, reload]);

  const startEval = useCallback(async () => {
    setNotice(null);
    try {
      await runEval(agentId, await getAuthToken());
      setNotice('Eval started. Each case is one turn; refresh in a few minutes to see the run.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not start the eval');
    }
  }, [agentId, getAuthToken]);

  if (error) {
    return <div className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">{error}</div>;
  }
  if (!quality || !runs || !shared) return <p className="text-xs text-gray-500">Loading…</p>;

  const all = sumRoutes(quality.totals.quality);
  const turns = all.turns ?? 0;
  const fb = quality.totals.feedback;
  const tiles: [string, string, boolean][] = [
    ['Turns (all users)', fmt(turns), false],
    ['Errors', `${fmt(all.error)} (${pct(turns ? (all.error ?? 0) / turns : null)})`, (all.error ?? 0) > 0],
    ['Setup answers', fmt(all.setup), (all.setup ?? 0) > 0],
    ['Ungrounded', fmt(all.ungrounded), (all.ungrounded ?? 0) > 0],
    ['Unanswered', fmt(all.unanswered), (all.unanswered ?? 0) > 0],
    ['Decision model fell back', fmt(all.router_default), (all.router_default ?? 0) > 0],
    ['Tool errors', fmt(all.tool_errors), (all.tool_errors ?? 0) > 0],
    ['Up / down (implicit)', `${fmt(fb.up)} / ${fmt(fb.down)} (${fmt(fb.implicit_down)})`, false],
  ];
  const routes = Object.entries(quality.totals.quality).sort((a, b) => (b[1].turns ?? 0) - (a[1].turns ?? 0));
  const latest = runs[0];

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-gray-500">
          How {displayName} has been doing since {quality.since}, for everyone. Counters only: no conversation is read.
        </p>
        <button
          type="button"
          onClick={() => setReload((n) => n + 1)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-400 hover:bg-gray-800 hover:text-white"
        >
          <RefreshCw className="h-3 w-3" /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([label, value, warn]) => (
          <div key={label} className="rounded-lg border border-gray-800 bg-gray-900/40 p-3">
            <p className="text-[11px] text-gray-500">{label}</p>
            <p className={cn('mt-1 text-lg font-semibold', warn ? 'text-amber-300' : 'text-white')}>{value}</p>
          </div>
        ))}
      </div>

      {routes.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-white">By profile</h2>
          <table className="w-full text-xs">
            <thead className="text-left text-gray-500">
              <tr>
                <th className="py-1 font-medium">Profile</th>
                <th className="py-1 text-right font-medium">Turns</th>
                <th className="py-1 text-right font-medium">Errors</th>
                <th className="py-1 text-right font-medium">Setup</th>
                <th className="py-1 text-right font-medium">Ungrounded</th>
                <th className="py-1 text-right font-medium">Unanswered</th>
                <th className="py-1 text-right font-medium">Tool errors</th>
              </tr>
            </thead>
            <tbody className="text-gray-300">
              {routes.map(([route, c]) => (
                <tr key={route} className="border-t border-gray-800">
                  <td className="py-1.5">{route}</td>
                  <td className="py-1.5 text-right">{fmt(c.turns)}</td>
                  <td className="py-1.5 text-right">{fmt(c.error)}</td>
                  <td className="py-1.5 text-right">{fmt(c.setup)}</td>
                  <td className="py-1.5 text-right">{fmt(c.ungrounded)}</td>
                  <td className="py-1.5 text-right">{fmt(c.unanswered)}</td>
                  <td className="py-1.5 text-right">{fmt(c.tool_errors)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Eval runs</h2>
          <button
            type="button"
            onClick={() => void startEval()}
            className="inline-flex items-center gap-1 rounded-md bg-gray-800 px-2 py-1 text-xs text-gray-200 hover:bg-gray-700"
          >
            <Play className="h-3 w-3" /> Run eval now
          </button>
        </div>
        {notice && <p className="mb-2 text-xs text-gray-400">{notice}</p>}
        {!latest ? (
          <p className="text-xs text-gray-500">No eval run yet.</p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-gray-400">
              Latest <span className="font-mono">{latest.run_id}</span>: {latest.summary.ok}/{latest.summary.cases} ok (
              {pct(latest.summary.ok_rate)}), judge {pct(latest.summary.judge_correct)} correct over{' '}
              {latest.summary.judged} judged, {latest.summary.errors} failed turns.
              {latest.regressions.length > 0 && (
                <span className="ml-1 text-red-300">Regressed: {latest.regressions.join(', ')}.</span>
              )}
              {latest.improvements.length > 0 && (
                <span className="ml-1 text-green-300">Improved: {latest.improvements.join(', ')}.</span>
              )}
            </p>
            <table className="w-full text-xs">
              <thead className="text-left text-gray-500">
                <tr>
                  <th className="py-1 font-medium">Case</th>
                  <th className="py-1 font-medium">Kind</th>
                  <th className="py-1 font-medium">Status</th>
                  <th className="py-1 text-right font-medium">Keywords</th>
                  <th className="py-1 text-right font-medium">Judge</th>
                  <th className="py-1 text-right font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="text-gray-300">
                {latest.cases.map((c) => (
                  <tr key={c.id} className="border-t border-gray-800" title={c.answer}>
                    <td className="py-1.5 font-mono">{c.id}</td>
                    <td className="py-1.5">{c.kind}</td>
                    <td className="py-1.5">{c.status}</td>
                    <td className="py-1.5 text-right">{pct(c.keyword_coverage)}</td>
                    <td className="py-1.5 text-right">{pct(c.judge?.correct ?? c.judge?.declines)}</td>
                    <td className={cn('py-1.5 text-right', c.ok ? 'text-green-300' : 'text-red-300')}>
                      {c.ok ? 'ok' : 'fail'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {runs.length > 1 && (
              <p className="text-[11px] text-gray-500">
                Earlier: {runs.slice(1).map((r) => `${r.run_id.slice(1, 9)} ${pct(r.summary.ok_rate)}`).join(' · ')}
              </p>
            )}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-white">Shared feedback</h2>
        {shared.length === 0 ? (
          <p className="text-xs text-gray-500">No user has shared a 👎 exchange yet.</p>
        ) : (
          <ul className="space-y-2">
            {shared.map((c) => (
              <SharedCase key={c.key} item={c} onSaved={() => setReload((n) => n + 1)} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** One shared exchange, and the form that turns it into an eval case. */
function SharedCase({ item, onSaved }: { item: SharedFeedbackCase; onSaved: () => void }) {
  const { getAuthToken } = useAuth();
  const { agentId } = useAgent();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'answer' | 'decline'>('answer');
  const [keywords, setKeywords] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const save = async () => {
    setMessage(null);
    try {
      const kw = keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      await feedbackToCase(agentId, { key: item.key, kind, keywords: kw }, await getAuthToken());
      setOpen(false);
      setMessage('Added to the eval cases.');
      onSaved();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not add the case');
    }
  };

  return (
    <li className="rounded-lg border border-gray-800 bg-gray-900/40 p-3 text-xs">
      <p className="text-gray-200">{item.question}</p>
      {item.comment && <p className="mt-1 text-amber-300">“{item.comment}”</p>}
      <p className="mt-1 line-clamp-2 text-gray-500">{item.answer}</p>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-[11px] text-gray-500">
          {item.route ?? '—'} · {item.ts?.slice(0, 10)}
        </span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="ml-auto rounded-md px-2 py-1 text-gray-400 hover:bg-gray-800 hover:text-white"
        >
          Make eval case
        </button>
      </div>
      {open && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as 'answer' | 'decline')}
            aria-label="Case kind"
            className="rounded-md border border-gray-700 bg-gray-800 px-2 py-1 text-gray-200"
          >
            <option value="answer">should answer</option>
            <option value="decline">should decline</option>
          </select>
          {kind === 'answer' && (
            <input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="words a good answer contains, comma separated"
              aria-label="Keywords"
              className="min-w-[16rem] flex-1 rounded-md border border-gray-700 bg-gray-800 px-2 py-1 text-gray-200 placeholder:text-gray-500"
            />
          )}
          <button
            type="button"
            onClick={() => void save()}
            disabled={kind === 'answer' && !keywords.trim()}
            className="rounded-md bg-gray-700 px-2 py-1 text-gray-100 hover:bg-gray-600 disabled:opacity-40"
          >
            Add
          </button>
        </div>
      )}
      {message && <p className="mt-1 text-[11px] text-gray-400">{message}</p>}
    </li>
  );
}

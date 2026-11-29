import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PhoneCall, PhoneIncoming, PhoneOutgoing, Search } from 'lucide-react';
import VoiceTabs, { cardCls, inputCls, primaryBtn } from '../../components/voice/VoiceTabs';
import { CallStatusBadge, OutcomeBadge } from '../../components/voice/VoiceBadges';
import CallContactModal from '../../components/voice/CallContactModal';
import EmptyState from '../../components/ui/EmptyState';
import Pagination from '../../components/ui/Pagination';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { useToastStore } from '../../stores/toast.store';
import { LANGUAGES, OUTCOME_LABELS, apiError, displayPhone, formatDuration, listCalls, type CallRow } from '../../api/voice';

const STATUSES: Array<[string, string]> = [
  ['', 'All statuses'], ['queued', 'Queued'], ['in_progress', 'On call'], ['completed', 'Completed'],
  ['no_answer', 'No answer'], ['busy', 'Busy'], ['failed', 'Failed'], ['canceled', 'Cancelled'],
];
const LIVE = new Set(['queued', 'dialing', 'ringing', 'in_progress']);

export function callerName(c: Pick<CallRow, 'first_name' | 'last_name' | 'direction' | 'from_e164' | 'to_e164'>) {
  const name = [c.first_name, c.last_name].filter(Boolean).join(' ');
  return name || displayPhone(c.direction === 'inbound' ? c.from_e164 : c.to_e164);
}

export default function VoiceCallsPage() {
  const addToast = useToastStore((s) => s.addToast);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<CallRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState(params.get('search') || '');
  const [calling, setCalling] = useState(false);

  const page = Number(params.get('page') || 1);
  const status = params.get('status') || '';
  const outcome = params.get('outcome') || '';
  const direction = params.get('direction') || '';
  const q = params.get('search') || '';

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };

  const load = useCallback(async () => {
    try {
      const res = await listCalls({ page, per_page: 25, status: status || undefined, outcome: outcome || undefined, direction: direction || undefined, search: q || undefined });
      setRows(res.data);
      setTotal(res.total);
    } catch (err) {
      addToast(apiError(err, 'Could not load calls'), 'error');
      setRows([]);
    }
  }, [page, status, outcome, direction, q, addToast]);

  useEffect(() => { load(); }, [load]);

  const hasLive = rows?.some((r) => LIVE.has(r.status));
  useEffect(() => {
    if (!hasLive) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [hasLive, load]);

  useEffect(() => {
    const t = setTimeout(() => { if (search !== q) setParam('search', search.trim()); }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const filtered = Boolean(status || outcome || direction || q);
  return (
    <div>
      <VoiceTabs title="Call log" subtitle="Every AI call with its status, outcome and transcript"
        actions={<button onClick={() => setCalling(true)} className={primaryBtn}><PhoneCall className="h-4 w-4" /> New call</button>} />

      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className={`${inputCls} pl-9`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone or summary" />
        </div>
        <select className={`${inputCls} w-auto`} value={status} onChange={(e) => setParam('status', e.target.value)}>
          {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select className={`${inputCls} w-auto`} value={outcome} onChange={(e) => setParam('outcome', e.target.value)}>
          <option value="">All outcomes</option>
          {Object.entries(OUTCOME_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select className={`${inputCls} w-auto`} value={direction} onChange={(e) => setParam('direction', e.target.value)}>
          <option value="">In and out</option>
          <option value="outbound">Outgoing</option>
          <option value="inbound">Incoming</option>
        </select>
      </div>

      {rows === null ? <TableSkeleton /> : rows.length === 0 ? (
        <div className={cardCls}>
          <EmptyState icon={PhoneCall} title={filtered ? 'No calls match these filters' : 'No calls yet'}
            description={filtered ? 'Try clearing a filter.' : 'Place a test call to your own phone to hear your agent.'}
            action={filtered ? undefined : { label: 'Make a test call', onClick: () => setCalling(true) }} />
        </div>
      ) : (
        <div className={`${cardCls} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-500 border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3 hidden lg:table-cell">Summary</th>
                <th className="px-4 py-3">Length</th>
                <th className="px-4 py-3 hidden md:table-cell">Agent / campaign</th>
                <th className="px-4 py-3">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {rows.map((c) => (
                <tr key={c.id} onClick={() => navigate(`/calls/log/${c.id}`)} className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {c.direction === 'inbound' ? <PhoneIncoming className="h-4 w-4 text-sky-500" /> : <PhoneOutgoing className="h-4 w-4 text-violet-500" />}
                      <div>
                        <div className="font-medium text-gray-900 dark:text-gray-100">{callerName(c)}</div>
                        {c.language && <div className="text-xs text-gray-500">{LANGUAGES[c.language] || c.language}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3"><CallStatusBadge status={c.status} />{c.attempt > 1 && <span className="ml-1 text-xs text-gray-400">try {c.attempt}</span>}</td>
                  <td className="px-4 py-3"><OutcomeBadge outcome={c.outcome} /></td>
                  <td className="px-4 py-3 hidden lg:table-cell max-w-sm"><p className="truncate text-gray-600 dark:text-gray-300">{c.summary || c.error || ''}</p></td>
                  <td className="px-4 py-3 tabular-nums text-gray-600 dark:text-gray-300">{c.duration_s ? formatDuration(c.duration_s) : '–'}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-600 dark:text-gray-300">
                    {c.agent_name || '–'}
                    {c.campaign_name && c.campaign_id && (
                      <Link to={`/calls/campaigns/${c.campaign_id}`} onClick={(e) => e.stopPropagation()} className="block text-xs text-violet-600 hover:underline">{c.campaign_name}</Link>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{new Date(c.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3"><Pagination page={page} total={total} perPage={25} onPageChange={(p) => setParam('page', String(p))} /></div>
        </div>
      )}

      <CallContactModal open={calling} onClose={() => setCalling(false)} />
    </div>
  );
}

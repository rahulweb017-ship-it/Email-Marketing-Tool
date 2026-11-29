import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Megaphone, Plus } from 'lucide-react';
import VoiceTabs, { cardCls, primaryBtn } from '../../components/voice/VoiceTabs';
import { VoiceCampaignBadge } from '../../components/voice/VoiceBadges';
import CampaignEditor from '../../components/voice/CampaignEditor';
import EmptyState from '../../components/ui/EmptyState';
import Pagination from '../../components/ui/Pagination';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { useToastStore } from '../../stores/toast.store';
import { apiError, listVoiceCampaigns, type VoiceCampaign } from '../../api/voice';

const ACTIVE = new Set(['queued', 'running']);

export default function VoiceCampaignsPage() {
  const addToast = useToastStore((s) => s.addToast);
  const navigate = useNavigate();
  const [rows, setRows] = useState<VoiceCampaign[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await listVoiceCampaigns({ page, per_page: 20 });
      setRows(res.data); setTotal(res.total);
    } catch (err) { addToast(apiError(err, 'Could not load campaigns'), 'error'); setRows([]); }
  }, [page, addToast]);
  useEffect(() => { load(); }, [load]);

  const anyActive = rows?.some((r) => ACTIVE.has(r.state));
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [anyActive, load]);

  return (
    <div>
      <VoiceTabs title="Call campaigns" subtitle="Let an AI agent call a whole list, with retries and calling hours handled for you"
        actions={<button onClick={() => setCreating(true)} className={primaryBtn}><Plus className="h-4 w-4" /> New campaign</button>} />

      {rows === null ? <TableSkeleton /> : rows.length === 0 ? (
        <div className={cardCls}>
          <EmptyState icon={Megaphone} title="No call campaigns yet" description="Pick an agent and a contact list, and the AI calls everyone on it."
            action={{ label: 'Create a campaign', onClick: () => setCreating(true) }} />
        </div>
      ) : (
        <div className={`${cardCls} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-500 border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Progress</th>
                <th className="px-4 py-3">Answered</th>
                <th className="px-4 py-3">Interested</th>
                <th className="px-4 py-3">Minutes</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {rows.map((c) => {
                const answered = Number(c.answered || 0);
                const done = answered + Number(c.unanswered || 0) + Number(c.failed || 0);
                const pct = c.stat_total ? Math.round((done / c.stat_total) * 100) : 0;
                return (
                  <tr key={c.id} onClick={() => navigate(`/calls/campaigns/${c.id}`)} className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-900 dark:text-gray-100">{c.name}</div>
                      <div className="text-xs text-gray-500">{c.agent_name || 'No agent'}{c.call_type === 'promotional' ? ' · promotional' : ''}</div>
                    </td>
                    <td className="px-4 py-3"><VoiceCampaignBadge state={c.state} /></td>
                    <td className="px-4 py-3 min-w-[140px]">
                      {c.stat_total ? (
                        <>
                          <div className="h-1.5 bg-gray-100 dark:bg-gray-700 rounded-full"><div className="h-full bg-violet-500 rounded-full" style={{ width: `${pct}%` }} /></div>
                          <div className="text-xs text-gray-500 mt-1">{done.toLocaleString('en-IN')} / {c.stat_total.toLocaleString('en-IN')}</div>
                        </>
                      ) : <span className="text-xs text-gray-400">–</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{done ? `${Math.round((answered / done) * 100)}%` : '–'}</td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{Number(c.interested || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{Number(c.minutes || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{new Date(c.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="p-3"><Pagination page={page} total={total} perPage={20} onPageChange={setPage} /></div>
        </div>
      )}

      <CampaignEditor open={creating} campaign={null} onClose={() => setCreating(false)}
        onSaved={(c) => { setCreating(false); navigate(`/calls/campaigns/${c.id}`); }} />
    </div>
  );
}

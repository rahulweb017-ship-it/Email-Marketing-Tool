// Super admin: the automatic website blog (2 AI posts a day), its keyword queue and published posts.
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Eye, EyeOff, Loader2, Newspaper, RotateCcw, Sparkles } from 'lucide-react';
import { blogAdminApi, type BlogAdmin } from '../../api/blog';
import { useToastStore } from '../../stores/toast.store';

const CATEGORIES = ['WhatsApp', 'Email', 'Leads & sales', 'Pharma', 'Industries', 'Payments', 'AI'];
const errMsg = (err: any, fallback: string) => err?.response?.data?.message || err?.response?.data?.error || fallback;
const card = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800';

export default function BlogAdminPage() {
  const addToast = useToastStore((s) => s.addToast);
  const [d, setD] = useState<BlogAdmin | null>(null);
  const [busy, setBusy] = useState('');
  const [keywords, setKeywords] = useState('');
  const [category, setCategory] = useState('WhatsApp');
  const [region, setRegion] = useState<'in' | 'intl'>('in');

  const load = useCallback(() => blogAdminApi.get().then(setD).catch((e) => addToast(errMsg(e, 'Could not load the blog'), 'error')), [addToast]);
  useEffect(() => { load(); }, [load]);

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) addToast(ok, 'success'); await load(); }
    catch (e) { addToast(errMsg(e, 'Something went wrong'), 'error'); }
    finally { setBusy(''); }
  };

  if (!d) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>;
  const today = d.posts.filter((p) => p.source === 'ai' && new Date(p.published_at).toDateString() === new Date().toDateString()).length;

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 dark:text-white"><Newspaper className="h-6 w-6" /> Blog</h1>
        <p className="mt-1 text-sm text-gray-500">The website writes and publishes 2 posts a day by itself (9:30 and 17:30 India time), from the keyword queue below.</p>
      </div>

      <div className={`${card} flex flex-wrap items-center gap-4`}>
        <label className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-200">
          <input type="checkbox" checked={d.settings.enabled} onChange={(e) => run('set', () => blogAdminApi.settings({ enabled: e.target.checked }), e.target.checked ? 'Automatic posts on' : 'Automatic posts paused')} />
          Publish 2 posts a day automatically
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          International posts (USA/UK/Canada/Australia):
          <select value={d.settings.intl_share} onChange={(e) => run('set', () => blogAdminApi.settings({ intl_share: Number(e.target.value) }), 'Saved')}
            className="rounded-lg border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-900">
            <option value={0}>None (India only)</option><option value={0.2}>20%</option><option value={0.4}>40%</option><option value={0.6}>60%</option>
          </select>
        </label>
        <span className="text-sm text-gray-500">Today: {today} of 2 · {d.queued} keywords in the queue</span>
        <button onClick={() => run('write', blogAdminApi.writeNow, 'Post written and published')} disabled={!!busy}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {busy === 'write' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {busy === 'write' ? 'Writing (2–4 min)…' : 'Write one now'}
        </button>
      </div>

      {d.queued < 15 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Only {d.queued} keywords left (about {Math.floor(d.queued / 2)} days). Add more below.</div>}

      <div className="grid gap-5 md:grid-cols-2">
        <div className={card}>
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Add keywords</p>
          <p className="mt-1 text-xs text-gray-500">One per line, the search phrase you want to rank for. New keywords are written first.</p>
          <textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} rows={5} placeholder={'whatsapp templates for clinics\nhow to follow up indiamart leads'}
            className="mt-3 w-full rounded-lg border border-gray-300 p-2 text-sm dark:border-gray-600 dark:bg-gray-900" />
          <div className="mt-2 flex gap-2">
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-gray-300 px-2 text-sm dark:border-gray-600 dark:bg-gray-900">
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select value={region} onChange={(e) => setRegion(e.target.value as 'in' | 'intl')} className="rounded-lg border border-gray-300 px-2 text-sm dark:border-gray-600 dark:bg-gray-900">
              <option value="in">India</option><option value="intl">International</option>
            </select>
            <button disabled={!!busy || !keywords.trim()} onClick={() => run('add', async () => { const r = await blogAdminApi.addTopics(keywords, category, region); setKeywords(''); addToast(`${r.added} added`, 'success'); })}
              className="ml-auto rounded-lg bg-gray-900 px-4 py-1.5 text-sm text-white disabled:opacity-50 dark:bg-gray-600">Add</button>
          </div>
        </div>
        <div className={card}>
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Next up</p>
          <ul className="mt-2 space-y-1 text-sm text-gray-700 dark:text-gray-300">
            {d.next.map((t) => <li key={t.id}>{t.keyword} <span className="text-xs text-gray-400">· {t.category}{t.region === 'intl' ? ' · intl' : ''}</span></li>)}
          </ul>
          {d.failed.length > 0 && (
            <>
              <p className="mt-4 text-sm font-semibold text-red-700">Failed 3 times</p>
              <ul className="mt-1 space-y-1 text-xs text-gray-600 dark:text-gray-400">
                {d.failed.map((t) => (
                  <li key={t.id} className="flex items-start gap-2">
                    <button title="Try again" onClick={() => run('retry', () => blogAdminApi.retry(t.id), 'Back in the queue')}><RotateCcw className="h-3.5 w-3.5" /></button>
                    <span><b>{t.keyword}</b>: {t.last_error}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <div className={card}>
        <p className="mb-3 text-sm font-semibold text-gray-900 dark:text-white">Posts ({d.posts.length})</p>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
            {d.posts.map((p) => (
              <tr key={p.id} className={p.status === 'hidden' ? 'opacity-50' : ''}>
                <td className="py-2 pr-3">
                  <a href={`/blog/${p.slug}`} target="_blank" rel="noreferrer" className="font-medium text-gray-900 hover:text-primary-600 dark:text-gray-100">{p.title} <ExternalLink className="inline h-3 w-3" /></a>
                  <div className="text-xs text-gray-500">{p.category}{p.region === 'intl' ? ' · international' : ''} · {p.words} words · {p.source === 'ai' ? 'AI' : 'hand-written'}{p.keyword ? ` · "${p.keyword}"` : ''}</div>
                </td>
                <td className="whitespace-nowrap py-2 pr-3 text-xs text-gray-500">{new Date(p.published_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td className="py-2 text-right">
                  <button onClick={() => run(p.id, () => blogAdminApi.setStatus(p.id, p.status === 'hidden' ? 'published' : 'hidden'))} disabled={!!busy}
                    className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-primary-600 dark:text-gray-300">
                    {p.status === 'hidden' ? <><Eye className="h-3.5 w-3.5" /> Show</> : <><EyeOff className="h-3.5 w-3.5" /> Hide</>}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

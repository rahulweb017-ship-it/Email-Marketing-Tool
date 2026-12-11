import { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import {
  Rocket, Server, Globe, CheckCircle2, AlertTriangle, XCircle, RefreshCw, Trash2, ChevronDown,
  Info, Mail, ArrowRight, Clock,
} from 'lucide-react';
import api from '../../api/client';
import Badge from '../ui/Badge';
import CopyButton from '../ui/CopyButton';
import ConfirmDialog from '../ui/ConfirmDialog';
import { ButtonSpinner } from '../ui/Spinner';
import { ListSkeleton } from '../ui/Skeleton';
import { useToastStore } from '../../stores/toast.store';
import WarmUpCard from './WarmUpCard';

type RecordStatus = 'ok' | 'missing' | 'wrong' | 'warning';
interface RecordCheck { status: RecordStatus; message: string; found: string[] }
interface DnsRecord {
  key: 'spf' | 'dkim' | 'dmarc';
  type: 'TXT';
  host: string;
  fqdn: string;
  value: string;
  required: boolean;
  purpose: string;
}
interface SendingDomain {
  id: string;
  domain: string;
  status: 'pending' | 'verified' | 'failed';
  dkim_selector: string;
  checks: { spf: RecordCheck | null; dkim: RecordCheck | null; dmarc: RecordCheck | null };
  note: string | null;
  last_checked_at: string | null;
  verified_at: string | null;
  records: DnsRecord[];
}
interface ServerInfo { hostname: string | null; ip: string | null; ready: boolean }

const errMsg = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

const RECORD_LABEL: Record<DnsRecord['key'], string> = { spf: 'SPF', dkim: 'DKIM', dmarc: 'DMARC' };

/** Where to add a TXT record at the registrars our customers use most. */
const DNS_HOSTS: { name: string; steps: string }[] = [
  { name: 'GoDaddy', steps: 'My Products → next to your domain click DNS → Add New Record. Type: TXT, Name: the Host below, Value: the Value below. Leave TTL as default.' },
  { name: 'Hostinger', steps: 'hPanel → Domains → your domain → DNS / Nameservers → Manage DNS records. Type: TXT, Name: the Host below, TXT value: the Value below → Add record.' },
  { name: 'Cloudflare', steps: 'Dashboard → your domain → DNS → Records → Add record. Type: TXT, Name: the Host below, Content: the Value below → Save.' },
  { name: 'BigRock / ResellerClub', steps: 'My Account → Manage Orders → your domain → DNS Management → Manage DNS → TXT Records → Add TXT Record. For Host "@" leave the Host Name box empty.' },
  { name: 'Namecheap', steps: 'Domain List → Manage → Advanced DNS → Add New Record → TXT Record. Host: the Host below, Value: the Value below → tick to save.' },
  { name: 'Squarespace / Google Domains', steps: 'Domains → your domain → DNS → Custom records → Add record. Host: the Host below, Type: TXT, Data: the Value below → Save.' },
];

function StatusPill({ check, required }: { check: RecordCheck | null; required: boolean }) {
  if (!check) return <Badge variant="neutral">Not checked</Badge>;
  if (check.status === 'ok') return <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Done</Badge>;
  if (check.status === 'warning' || !required) return <Badge variant="warning"><AlertTriangle className="h-3 w-3" /> Recommended</Badge>;
  if (check.status === 'missing') return <Badge variant="neutral"><Clock className="h-3 w-3" /> Not found yet</Badge>;
  return <Badge variant="danger"><XCircle className="h-3 w-3" /> Needs a fix</Badge>;
}

function DomainStatusBadge({ status }: { status: SendingDomain['status'] }) {
  if (status === 'verified') return <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Verified, ready to send</Badge>;
  if (status === 'failed') return <Badge variant="danger"><XCircle className="h-3 w-3" /> Stopped: records changed</Badge>;
  return <Badge variant="warning" pulse>Waiting for DNS records</Badge>;
}

function DomainCard({ d, onChanged, onDelete }: { d: SendingDomain; onChanged: (d: SendingDomain) => void; onDelete: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [open, setOpen] = useState(d.status !== 'verified');
  const [checking, setChecking] = useState(false);

  const verify = async () => {
    setChecking(true);
    try {
      const { data } = await api.post<SendingDomain>(`/sending-domains/${d.id}/verify`);
      onChanged(data);
      if (data.status === 'verified') {
        addToast(d.status === 'verified' ? `${d.domain} is still set up correctly` : `${d.domain} is verified. You can send from it now!`, 'success');
        setOpen(false);
      } else {
        addToast('Not all records are in place yet. See the notes next to each record.', 'warning');
        setOpen(true);
      }
    } catch (err) {
      addToast(errMsg(err, 'Could not check DNS. Please try again.'), 'error');
    } finally {
      setChecking(false);
    }
  };

  const checkFor = (key: DnsRecord['key']) => d.checks[key];

  return (
    <div className={clsx(
      'border rounded-xl overflow-hidden',
      d.status === 'verified' ? 'border-green-200 dark:border-green-900/50' : d.status === 'failed' ? 'border-red-200 dark:border-red-900/50' : 'dark:border-gray-700',
    )}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className={clsx('p-2 rounded-lg', d.status === 'verified' ? 'bg-green-100 dark:bg-green-900/30' : 'bg-gray-100 dark:bg-gray-700')}>
            <Globe className={clsx('h-5 w-5', d.status === 'verified' ? 'text-green-600 dark:text-green-400' : 'text-gray-500 dark:text-gray-300')} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold dark:text-gray-100 truncate">{d.domain}</h3>
              <DomainStatusBadge status={d.status} />
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {d.last_checked_at ? `Last checked ${new Date(d.last_checked_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Not checked yet'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={verify} disabled={checking}
            className={clsx('flex items-center gap-2 px-4 py-2 rounded-lg text-sm disabled:opacity-50',
              d.status === 'verified'
                ? 'border dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 dark:text-gray-300'
                : 'bg-primary-600 text-white hover:bg-primary-700')}>
            {checking ? <ButtonSpinner /> : <RefreshCw className="h-4 w-4" />}
            {d.status === 'verified' ? 'Check again' : 'Verify'}
          </button>
          <button onClick={() => setOpen((o) => !o)}
            className="flex items-center gap-1 px-3 py-2 border dark:border-gray-600 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-700 dark:text-gray-300">
            DNS records <ChevronDown className={clsx('h-4 w-4 transition-transform', open && 'rotate-180')} />
          </button>
          <button onClick={onDelete} title="Remove domain"
            className="p-2 text-gray-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {d.status === 'verified' && (
        <div className="mx-4 mb-4 p-3 rounded-lg bg-green-50 dark:bg-green-900/20 text-sm text-green-800 dark:text-green-300 flex gap-2">
          <Mail className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            You can send from <b>any address @{d.domain}</b>, for example <b>offers@{d.domain}</b> or <b>info@{d.domain}</b>.
            In a campaign, pick <b>Rabbit Growth Mail</b> as the provider.
          </span>
        </div>
      )}
      {d.note && (
        <div className="mx-4 mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-sm text-red-700 dark:text-red-300">{d.note}</div>
      )}

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }} className="overflow-hidden">
            <div className="border-t dark:border-gray-700 p-4 space-y-4 bg-gray-50/60 dark:bg-gray-900/30">
              <ol className="grid sm:grid-cols-3 gap-3 text-sm">
                {[
                  ['Open your domain\'s DNS', 'Sign in where you bought the domain (GoDaddy, Hostinger, BigRock…) and open DNS settings / Manage DNS.'],
                  ['Add the records below', 'Add each one as a TXT record. Copy the Host and Value exactly with the copy buttons.'],
                  ['Click Verify', 'Changes usually show within minutes, but can take up to 24 hours. You can come back later.'],
                ].map(([title, text], i) => (
                  <li key={title} className="flex gap-3 p-3 rounded-lg bg-white dark:bg-gray-800 border dark:border-gray-700">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white text-xs font-bold">{i + 1}</span>
                    <span><b className="block dark:text-gray-100">{title}</b><span className="text-gray-500 dark:text-gray-400 text-xs">{text}</span></span>
                  </li>
                ))}
              </ol>

              <div className="space-y-3">
                {d.records.map((r) => {
                  const check = checkFor(r.key);
                  const showProblem = check && check.status !== 'ok';
                  return (
                    <div key={r.key} className="rounded-lg bg-white dark:bg-gray-800 border dark:border-gray-700 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm dark:text-gray-100">{RECORD_LABEL[r.key]}</span>
                          {!r.required && <span className="text-xs text-gray-400">(recommended)</span>}
                          <StatusPill check={check} required={r.required} />
                        </div>
                        <span className="text-xs text-gray-500 dark:text-gray-400">{r.purpose}</span>
                      </div>
                      <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm items-start">
                        <span className="text-xs uppercase tracking-wider text-gray-400 pt-1">Type</span>
                        <span className="font-mono dark:text-gray-200 pt-0.5">TXT</span>
                        <span className="text-xs uppercase tracking-wider text-gray-400 pt-1">Host / Name</span>
                        <span className="flex items-center gap-2 min-w-0">
                          <code className="font-mono bg-gray-100 dark:bg-gray-900 dark:text-gray-200 px-2 py-0.5 rounded break-all">{r.host}</code>
                          <CopyButton text={r.host} />
                        </span>
                        <span className="text-xs uppercase tracking-wider text-gray-400 pt-1">Value</span>
                        <span className="flex items-start gap-2 min-w-0">
                          <code className="font-mono text-xs bg-gray-100 dark:bg-gray-900 dark:text-gray-200 px-2 py-1 rounded break-all flex-1 max-h-24 overflow-auto">{r.value}</code>
                          <CopyButton text={r.value} />
                        </span>
                      </div>
                      {r.key === 'spf' && (
                        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                          A domain can have only <b>one</b> SPF record. If you already have a TXT record that starts with <code>v=spf1</code>, <b>edit it</b> and
                          replace its value with this one (it keeps what you already had). Don't add a second one.
                        </p>
                      )}
                      {r.key === 'dkim' && (
                        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                          Some DNS panels add your domain to the Host by themselves. If yours shows <code>{r.fqdn}.{d.domain}</code> after saving, change the Host to just <code>{r.host}</code>.
                        </p>
                      )}
                      {showProblem && (
                        <div className={clsx('mt-3 p-2.5 rounded-md text-xs',
                          check!.status === 'wrong' ? 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-300')}>
                          {check!.message}
                          {check!.found.length > 0 && (
                            <div className="mt-1.5 font-mono break-all opacity-80">We found: {check!.found.map((f) => `"${f.length > 90 ? f.slice(0, 90) + '…' : f}"`).join('  ·  ')}</div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2 p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-sm text-blue-800 dark:text-blue-300">
                <Info className="h-4 w-4 mt-0.5 shrink-0" />
                <span><b>Don't change your MX records.</b> These records only let us send for you. Your existing inbox (Gmail, Outlook, Zoho…) keeps working as before.</span>
              </div>

              <details className="group rounded-lg bg-white dark:bg-gray-800 border dark:border-gray-700">
                <summary className="cursor-pointer list-none flex items-center justify-between p-3 text-sm font-medium dark:text-gray-100">
                  Where do I add these? Steps for GoDaddy, Hostinger, Cloudflare and others
                  <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                </summary>
                <div className="px-3 pb-3 grid sm:grid-cols-2 gap-3">
                  {DNS_HOSTS.map((h) => (
                    <div key={h.name} className="text-xs p-3 rounded-md bg-gray-50 dark:bg-gray-900/40">
                      <b className="block text-sm mb-1 dark:text-gray-100">{h.name}</b>
                      <span className="text-gray-600 dark:text-gray-400">{h.steps}</span>
                    </div>
                  ))}
                  <p className="sm:col-span-2 text-xs text-gray-500 dark:text-gray-400">
                    If your panel doesn't accept <code>@</code> as a Host, leave the Host empty. Not sure where your domain is managed? Look it up on <a className="text-primary-600 underline" href={`https://lookup.icann.org/en/lookup?name=${encodeURIComponent(d.domain)}`} target="_blank" rel="noreferrer">ICANN Lookup</a> (see "Registrar").
                  </p>
                </div>
              </details>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function EmailSetupPanel({ onUseOwnProvider }: { onUseOwnProvider: () => void }) {
  const addToast = useToastStore((s) => s.addToast);
  const [domains, setDomains] = useState<SendingDomain[]>([]);
  const [server, setServer] = useState<ServerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SendingDomain | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<{ data: SendingDomain[]; server: ServerInfo }>('/sending-domains');
      setDomains(data.data);
      setServer(data.server);
    } catch (err) {
      addToast(errMsg(err, 'Could not load your domains'), 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => { load(); }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setAdding(true);
    try {
      const { data } = await api.post<SendingDomain>('/sending-domains', { domain: input });
      setDomains((list) => [...list, data]);
      setInput('');
      addToast(data.status === 'verified' ? `${data.domain} is already set up. You can send now!` : `${data.domain} added. Now add the DNS records below.`, 'success');
    } catch (err) {
      addToast(errMsg(err, 'Could not add the domain'), 'error');
    } finally {
      setAdding(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/sending-domains/${deleteTarget.id}`);
      setDomains((list) => list.filter((x) => x.id !== deleteTarget.id));
      addToast(`${deleteTarget.domain} removed`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      addToast(errMsg(err, 'Could not remove the domain'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const verifiedCount = domains.filter((d) => d.status === 'verified').length;

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm p-6">
        <h2 className="text-lg font-semibold dark:text-gray-100">How do you want to send email?</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Most businesses use Rabbit Growth Mail. There are no passwords to manage: just prove you own your domain.</p>
        <div className="grid md:grid-cols-2 gap-4 mt-4">
          <div className="relative p-4 rounded-xl border-2 border-primary-500 bg-primary-50/50 dark:bg-primary-900/10">
            <span className="absolute -top-2.5 right-4 px-2 py-0.5 text-[11px] font-semibold rounded-full bg-primary-600 text-white">Recommended</span>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-gradient-to-br from-primary-500 to-primary-700"><Rocket className="h-5 w-5 text-white" /></div>
              <div>
                <p className="font-semibold dark:text-gray-100">Rabbit Growth Mail</p>
                <p className="text-xs text-gray-600 dark:text-gray-400">Send through our mail servers from your own domain. Included in your plan.</p>
              </div>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-gray-600 dark:text-gray-300">
              <li className="flex gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-green-600 shrink-0 mt-px" /> Add 3 DNS records once, takes about 10 minutes</li>
              <li className="flex gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-green-600 shrink-0 mt-px" /> Signed with DKIM so mail lands in the inbox, not spam</li>
              <li className="flex gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-green-600 shrink-0 mt-px" /> Your existing inbox keeps working</li>
            </ul>
          </div>
          <button type="button" onClick={onUseOwnProvider}
            className="text-left p-4 rounded-xl border dark:border-gray-700 hover:border-gray-400 dark:hover:border-gray-500 transition-colors">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700"><Server className="h-5 w-5 text-gray-600 dark:text-gray-300" /></div>
              <div className="flex-1">
                <p className="font-semibold dark:text-gray-100">Use your own provider</p>
                <p className="text-xs text-gray-600 dark:text-gray-400">Already pay for SMTP, SendGrid, Amazon SES, Mailgun or Postmark? Connect it instead.</p>
              </div>
              <ArrowRight className="h-4 w-4 text-gray-400" />
            </div>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold dark:text-gray-100">Your sending domains</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              {verifiedCount > 0
                ? `${verifiedCount} verified. You can send from any address on ${verifiedCount === 1 ? 'it' : 'them'}.`
                : 'Add the domain you want to send from: the part after @ in your From address.'}
            </p>
          </div>
        </div>

        {server && !server.ready && (
          <div className="mt-4 flex gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-sm text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> Sending through Rabbit Growth isn't switched on for this server yet. Please contact support.
          </div>
        )}

        <form onSubmit={add} className="mt-4 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Globe className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="yourshop.in"
              className="w-full pl-9 pr-3 py-2.5 border dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
          </div>
          <button type="submit" disabled={adding || !input.trim() || (server ? !server.ready : false)}
            className="flex items-center justify-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-medium disabled:opacity-50">
            {adding && <ButtonSpinner />} Add domain
          </button>
        </form>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
          Example: to send as <b>offers@yourshop.in</b>, enter <b>yourshop.in</b>. Gmail, Yahoo and other free addresses can't be used for bulk email.
        </p>

        <div className="mt-6 space-y-4">
          {loading ? <ListSkeleton count={2} /> : domains.length === 0 ? (
            <div className="text-center py-10 border-2 border-dashed dark:border-gray-700 rounded-xl">
              <Globe className="h-8 w-8 mx-auto text-gray-300 dark:text-gray-600" />
              <p className="mt-2 text-sm font-medium dark:text-gray-200">No domain yet</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Add your domain above and we'll show you exactly what to paste into your DNS.</p>
            </div>
          ) : domains.map((d) => (
            <DomainCard key={d.id} d={d}
              onChanged={(nd) => setDomains((list) => list.map((x) => (x.id === nd.id ? nd : x)))}
              onDelete={() => setDeleteTarget(d)} />
          ))}
        </div>
      </div>

      <WarmUpCard />

      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={remove}
        title="Remove domain"
        message={`Stop sending from ${deleteTarget?.domain}? Campaigns from addresses on this domain will not send. You can add it again later, but you'll need to update the DKIM record.`}
        confirmLabel="Remove"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}

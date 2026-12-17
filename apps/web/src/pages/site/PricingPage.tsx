import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowRight, Check, ChevronDown, Loader2, Minus } from 'lucide-react';
import SiteLayout from '../../components/site/SiteLayout';
import { GradientText, PageHero, Reveal, SectionHeading, usePageTitle } from '../../components/site/ui';
import { MODULE_ICONS } from '../../components/billing/PlanPicker';
import {
  MODULE_ORDER, billingApi, cheaperBundle, formatCount, formatINR, isFreePlan, isUnlimited, priceOf, quote,
  type Cycle, type ModuleKey, type Plan,
} from '../../api/billing';

const FAQ = [
  { q: 'Is the 14-day trial really free?', a: 'Yes. Pick any plan, or your own set of modules, and use it free for 14 days. No card or payment is needed to start. During the trial, WhatsApp is capped at 500 messages, AI calling at 15 minutes and AI at 200 credits.' },
  { q: 'What happens when the trial ends?', a: 'If you haven\'t chosen a paid plan, your account is paused. Nothing is deleted: your contacts, campaigns, chats and settings stay exactly as they were, and everything comes back as soon as you pay.' },
  { q: 'How do I pay?', a: 'Choose a plan in Settings → Plan & billing and click Pay now: UPI, cards, netbanking or wallets through Razorpay, and your plan starts as soon as the payment goes through. You can also pay by bank transfer and enter the transaction ID; we then switch your plan on within a few hours on working days.' },
  { q: 'Does it renew automatically?', a: 'No. Nothing is charged automatically. We remind you 3 days and 1 day before your plan ends, and you renew when you want to. Renewing early adds the new period after the current one.' },
  { q: 'Can I change plans later?', a: 'Yes. Move up, move down, or add modules whenever you like from Plan & billing.' },
  { q: 'What is "Build your own"?', a: 'Pay only for the modules you need: Email, WhatsApp, Social media or AI calling. Leads, Copilot, contacts, lists and segments come with every plan. If a bundle works out cheaper, we\'ll tell you.' },
  { q: 'What about GST and invoices?', a: 'Add your GST number in the note when you choose your plan and we\'ll send a proper invoice.' },
  { q: 'Do WhatsApp and AI calling charges include Meta or telecom fees?', a: 'The plan covers using Rabbit Growth. If you connect the official WhatsApp Cloud API, Meta bills its own conversation charges to your Meta account.' },
  { q: 'What if I run out of AI credits or calling minutes?', a: 'Buy a top-up from Plan & billing: 1,000 AI credits for ₹299, 5,000 for ₹999, 100 AI calling minutes for ₹600 (₹700 on Starter) or 500 minutes for ₹3,000 (₹3,500 on Starter). A top-up adds to that month\'s allowance as soon as your payment is confirmed.' },
  { q: 'Is there a free plan?', a: 'Yes. The Free plan is ₹0 forever: 500 contacts, 2,000 emails a month, email campaigns, automations and the leads pipeline. Upgrade any time for WhatsApp, AI calling and higher limits.' },
  { q: 'Who do I talk to about plans or payments?', a: 'Email sales@rabbitgrowth.si. We help with choosing a plan, GST invoices and bank or UPI payments.' },
];

type Row = { label: string; get: (p: Plan) => string | boolean };
const COMPARE: Row[] = [
  { label: 'Contacts', get: (p) => formatCount(p.max_contacts) },
  { label: 'Emails a month', get: (p) => formatCount(p.max_emails_per_month) },
  { label: 'WhatsApp numbers', get: (p) => (p.features?.whatsapp === false ? false : formatCount(p.max_whatsapp_accounts)) },
  { label: 'WhatsApp messages a month', get: (p) => (p.features?.whatsapp === false ? false : formatCount(p.max_whatsapp_messages_per_month)) },
  { label: 'Social media posting', get: (p) => p.features?.social !== false },
  { label: 'AI calling minutes a month', get: (p) => (p.features?.voice === false || !p.max_call_minutes_per_month ? false : formatCount(p.max_call_minutes_per_month)) },
  { label: 'Calls at once', get: (p) => (p.features?.voice === false || !p.max_concurrent_calls ? false : String(p.max_concurrent_calls)) },
  { label: 'AI credits a month', get: (p) => formatCount(p.max_ai_credits_per_month) },
  { label: 'Team members', get: (p) => formatCount(p.max_users) },
  { label: 'Automations', get: (p) => p.features?.automations !== false },
  { label: 'Leads pipeline and Copilot', get: () => true },
  { label: 'API keys', get: (p) => p.features?.api_keys !== false },
  { label: 'Webhooks', get: (p) => p.features?.webhooks !== false },
];

function Cell({ v }: { v: string | boolean }) {
  if (v === true) return <Check className="mx-auto h-4 w-4 text-green-600" />;
  if (v === false) return <Minus className="mx-auto h-4 w-4 text-slate-300" />;
  return <span>{v}</span>;
}

export default function PricingPage() {
  usePageTitle('Pricing');
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [cycle, setCycle] = useState<Cycle>('monthly');
  const [mods, setMods] = useState<ModuleKey[]>(['email', 'whatsapp']);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => { billingApi.plans().then(setPlans).catch(() => setFailed(true)); }, []);

  const bundles = useMemo(() => (plans || []).filter((p) => p.kind === 'bundle'), [plans]);
  const modulePlans = useMemo(
    () => MODULE_ORDER.map((k) => (plans || []).find((p) => p.kind === 'module' && p.module_key === k)).filter(Boolean) as Plan[],
    [plans],
  );
  const per = cycle === 'yearly' ? '/year' : '/month';
  const total = plans ? quote(plans, { modules: mods }, cycle) : 0;
  const hint = plans ? cheaperBundle(plans, mods, cycle) : null;
  const toggle = (k: ModuleKey) => setMods((m) => MODULE_ORDER.filter((x) => (x === k ? !m.includes(k) : m.includes(x))));
  const signup = (q: string) => `/signup?${q}`;

  return (
    <SiteLayout>
      <PageHero
        eyebrow="Pricing"
        title={<>Simple prices, <GradientText>built for Indian businesses</GradientText></>}
        subtitle="Start with a 14-day free trial of any plan. No card needed. Pay by UPI or bank transfer only when you're happy."
      >
        <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 text-sm shadow-sm">
          {(['monthly', 'yearly'] as Cycle[]).map((c) => (
            <button key={c} type="button" onClick={() => setCycle(c)}
              className={clsx('rounded-full px-5 py-2 font-semibold transition-colors', cycle === c ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900')}>
              {c === 'monthly' ? 'Monthly' : 'Yearly'}
              {c === 'yearly' && <span className={clsx('ml-2 rounded-full px-2 py-0.5 text-xs', cycle === c ? 'bg-white/20' : 'bg-green-100 text-green-700')}>2 months free</span>}
            </button>
          ))}
        </div>
      </PageHero>

      <section className="px-6 pb-16">
        <div className="mx-auto max-w-7xl">
          {!plans ? (
            <div className="flex justify-center py-16">
              {failed
                ? <p className="text-slate-600">Prices couldn't be loaded. Please refresh, or <Link to="/contact" className="text-brand-700 underline">ask us</Link>.</p>
                : <Loader2 className="h-8 w-8 animate-spin text-slate-400" />}
            </div>
          ) : (
            <>
              <div className="grid gap-6 lg:grid-cols-3">
                {bundles.filter((b) => !isFreePlan(b)).map((b, i) => {
                  const popular = b.name === 'pro';
                  return (
                    <Reveal key={b.id} delay={i * 0.05}>
                      <div className={clsx('relative flex h-full flex-col rounded-3xl border bg-white p-8 shadow-sm',
                        popular ? 'border-brand-500 shadow-xl shadow-brand-600/10 ring-1 ring-brand-500' : 'border-slate-200')}>
                        {popular && <span className="absolute -top-3 left-8 rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white">Most popular</span>}
                        <h2 className="font-display text-xl font-bold text-slate-900">{b.display_name}</h2>
                        {b.tagline && <p className="mt-1 text-sm text-slate-600">{b.tagline}</p>}
                        <div className="mt-6 flex items-baseline gap-1">
                          <span className="font-display text-4xl font-extrabold text-slate-900">{formatINR(priceOf(b, cycle))}</span>
                          <span className="text-slate-500">{per}</span>
                        </div>
                        {cycle === 'yearly'
                          ? <p className="mt-1 text-xs text-green-700">That's {formatINR(Math.round(b.price_yearly / 12))} a month — you save {formatINR(b.price_monthly * 12 - b.price_yearly)}</p>
                          : <p className="mt-1 text-xs text-slate-500">or {formatINR(b.price_yearly)} a year (2 months free)</p>}
                        <Link to={signup(`plan=${b.name}`)}
                          className={clsx('group mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition',
                            popular ? 'bg-brand-600 text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700' : 'border border-slate-300 text-slate-800 hover:border-brand-300 hover:text-brand-700')}>
                          Start 14-day free trial <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                        </Link>
                        <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
                          {b.highlights.map((h) => (
                            <li key={h} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />{h}</li>
                          ))}
                        </ul>
                      </div>
                    </Reveal>
                  );
                })}
              </div>

              {bundles.filter(isFreePlan).map((f) => (
                <Reveal key={f.id} className="mt-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-4">
                    <div>
                      <span className="font-display text-lg font-bold text-slate-900">{f.display_name}: ₹0 forever</span>
                      <p className="text-sm text-slate-600">{f.highlights.slice(0, 4).join(' · ')}</p>
                    </div>
                    <Link to={signup(`plan=${f.name}`)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:border-brand-300 hover:text-brand-700">
                      Start free <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </Reveal>
              ))}

              <p className="mt-6 text-center text-sm text-slate-600">
                Paying for separate email and WhatsApp tools today? <Link to="/compare" className="font-semibold text-brand-700 hover:underline">See how we compare</Link>
              </p>

              {modulePlans.length > 0 && (
                <Reveal className="mt-10">
                  <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <h2 className="font-display text-2xl font-bold text-slate-900">Build your own</h2>
                        <p className="mt-1 text-slate-600">Only need one or two things? Pick the modules you want. Leads and Copilot are always included.</p>
                      </div>
                      <div className="text-right">
                        <div className="font-display text-3xl font-extrabold text-slate-900">{mods.length ? formatINR(total) : '—'}<span className="text-base font-normal text-slate-500">{mods.length ? per : ''}</span></div>
                        <Link to={mods.length ? signup(`modules=${mods.join(',')}`) : '#'}
                          aria-disabled={!mods.length}
                          className={clsx('group mt-2 inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700',
                            !mods.length && 'pointer-events-none opacity-50')}>
                          Start free trial <ArrowRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                    <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {modulePlans.map((m) => {
                        const key = m.module_key!;
                        const Icon = MODULE_ICONS[key];
                        const on = mods.includes(key);
                        return (
                          <button key={m.id} type="button" onClick={() => toggle(key)}
                            className={clsx('flex items-start gap-3 rounded-2xl border p-4 text-left transition',
                              on ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200 hover:border-slate-300')}>
                            <span className={clsx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border',
                              on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300')}>
                              {on && <Check className="h-3.5 w-3.5" />}
                            </span>
                            <span>
                              <span className="flex items-center gap-1.5 font-semibold text-slate-900"><Icon className="h-4 w-4 text-brand-600" />{m.display_name}</span>
                              <span className="block text-sm text-slate-700">{formatINR(priceOf(m, cycle))}{per}</span>
                              {m.tagline && <span className="mt-1 block text-xs text-slate-500">{m.tagline}</span>}
                              <span className="mt-2 block space-y-0.5">
                                {m.highlights.slice(0, 3).map((h) => <span key={h} className="block text-xs text-slate-500">· {h}</span>)}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {hint && (
                      <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                        Tip: <b>{hint.display_name}</b> is {formatINR(priceOf(hint, cycle))}{per} and includes all of these with higher limits.{' '}
                        <Link to={signup(`plan=${hint.name}`)} className="font-semibold underline">Try {hint.display_name} instead</Link>
                      </p>
                    )}
                  </div>
                </Reveal>
              )}

              <Reveal className="mt-16">
                <h2 className="text-center font-display text-2xl font-bold text-slate-900">Compare plans</h2>
                <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50">
                        <th className="px-4 py-3 text-left font-semibold text-slate-700" />
                        {bundles.map((b) => (
                          <th key={b.id} className="px-4 py-3 text-center font-semibold text-slate-900">
                            {b.display_name}
                            <div className="text-xs font-normal text-slate-500">{formatINR(priceOf(b, cycle))}{per}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {COMPARE.map((row) => (
                        <tr key={row.label} className="border-b border-slate-100 last:border-0">
                          <td className="px-4 py-2.5 text-slate-700">{row.label}</td>
                          {bundles.map((b) => <td key={b.id} className="px-4 py-2.5 text-center text-slate-800"><Cell v={row.get(b)} /></td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-center text-xs text-slate-500">
                  {bundles.some((b) => isUnlimited(b.max_contacts)) ? 'Unlimited means no fixed cap; fair use applies. ' : ''}
                  Need more than Enterprise? <Link to="/contact" className="text-brand-700 underline">Talk to us</Link>.
                </p>
              </Reveal>
            </>
          )}
        </div>
      </section>

      <section className="px-6 pb-24">
        <SectionHeading eyebrow="FAQ" title="Questions about pricing" />
        <div className="mx-auto mt-10 max-w-3xl divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {FAQ.map((f, i) => (
            <div key={f.q}>
              <button type="button" onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left font-semibold text-slate-900">
                {f.q}
                <ChevronDown className={clsx('h-5 w-5 shrink-0 text-slate-400 transition-transform', openFaq === i && 'rotate-180')} />
              </button>
              {openFaq === i && <p className="px-6 pb-5 text-sm leading-relaxed text-slate-600">{f.a}</p>}
            </div>
          ))}
        </div>
      </section>
    </SiteLayout>
  );
}

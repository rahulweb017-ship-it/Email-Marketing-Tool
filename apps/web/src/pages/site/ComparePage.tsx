import { Link } from 'react-router-dom';
import { ArrowRight, Check, Minus, X } from 'lucide-react';
import clsx from 'clsx';
import SiteLayout from '../../components/site/SiteLayout';
import { CtaBanner, GradientText, PageHero, Reveal, SectionHeading, usePageTitle } from '../../components/site/ui';
import { SITE } from '../../components/site/siteData';

/**
 * Rabbit Growth next to the tools Indian businesses usually combine. Competitor figures are approximate
 * public starting prices (December 2026) and change often: keep the "checked on" note and the vendor
 * caveat, and update this page when prices move. Only claims we can back up belong here.
 */
const CHECKED_ON = 'December 2026';

type Mark = true | false | 'partial';
const COLUMNS = ['Rabbit Growth', 'Mailchimp', 'Brevo', 'WhatsApp tools*'];

const FEATURES: { label: string; marks: Mark[]; note?: string }[] = [
  { label: 'Email campaigns and automations', marks: [true, true, true, false] },
  { label: 'WhatsApp campaigns and team inbox', marks: [true, false, 'partial', true], note: 'Brevo: on its top plans only' },
  { label: 'AI phone calls in Indian languages', marks: [true, false, false, false] },
  { label: 'Leads pipeline (sales stages, follow-ups)', marks: [true, 'partial', true, 'partial'] },
  { label: 'Shopify / WooCommerce COD confirmation on WhatsApp', marks: [true, false, false, true] },
  { label: 'UPI payment links in chats', marks: [true, false, false, 'partial'] },
  { label: 'Prices in rupees, pay by UPI or bank transfer', marks: [true, false, false, true] },
  { label: 'Free plan', marks: [true, true, true, 'partial'] },
];

const PRICES = [
  { tool: 'Rabbit Growth Starter', covers: 'Email + WhatsApp + AI + leads + social', price: '₹1,999 a month' },
  { tool: 'Mailchimp', covers: 'Email only', price: 'about $13–20 a month (₹1,100–1,700)' },
  { tool: 'Brevo', covers: 'Email; WhatsApp on top plans', price: 'about $9–18 a month (₹800–1,600)' },
  { tool: 'Interakt / WATI / AiSensy', covers: 'WhatsApp only', price: 'about ₹1,000–3,300 a month' },
];

function Cell({ v }: { v: Mark }) {
  if (v === true) return <Check className="mx-auto h-5 w-5 text-green-600" aria-label="Yes" />;
  if (v === 'partial') return <Minus className="mx-auto h-5 w-5 text-amber-500" aria-label="Partly" />;
  return <X className="mx-auto h-5 w-5 text-slate-300" aria-label="No" />;
}

export default function ComparePage() {
  usePageTitle('Compare');
  return (
    <SiteLayout>
      <PageHero
        eyebrow="Compare"
        title={<>One platform instead of <GradientText>two or three tools</GradientText></>}
        subtitle={`Most Indian businesses pay for an email tool and a separate WhatsApp tool that don't talk to each other. ${SITE.name} does both, plus AI calling and a leads pipeline, for one price in rupees.`}
      />

      <section className="px-6 pb-16">
        <div className="mx-auto max-w-6xl">
          <SectionHeading eyebrow="Features" title="What you get" />
          <Reveal className="mt-10 overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="px-5 py-4 text-left font-semibold text-slate-900"></th>
                  {COLUMNS.map((c, i) => (
                    <th key={c} className={clsx('px-5 py-4 text-center font-semibold', i === 0 ? 'bg-brand-50 text-brand-700' : 'text-slate-900')}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {FEATURES.map((f) => (
                  <tr key={f.label}>
                    <td className="px-5 py-3 text-slate-700">
                      {f.label}
                      {f.note && <span className="block text-xs text-slate-400">{f.note}</span>}
                    </td>
                    {f.marks.map((m, i) => (
                      <td key={i} className={clsx('px-5 py-3 text-center', i === 0 && 'bg-brand-50/60')}><Cell v={m} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
          <p className="mt-3 text-xs text-slate-500">
            * Interakt, WATI and AiSensy, which focus on WhatsApp. <Check className="inline h-3.5 w-3.5 text-green-600" /> included,{' '}
            <Minus className="inline h-3.5 w-3.5 text-amber-500" /> partly or on some plans, <X className="inline h-3.5 w-3.5 text-slate-300" /> not offered.
          </p>
        </div>
      </section>

      <section className="bg-slate-50 px-6 py-16">
        <div className="mx-auto max-w-5xl">
          <SectionHeading eyebrow="Price" title="What it costs each month" subtitle="Two separate tools for email and WhatsApp usually come to ₹3,000–4,000 a month. Rabbit Growth Starter covers both for ₹1,999." />
          <Reveal className="mt-10 grid gap-4 sm:grid-cols-2">
            {PRICES.map((p, i) => (
              <div key={p.tool} className={clsx('rounded-2xl border bg-white p-6', i === 0 ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200')}>
                <div className="font-display text-lg font-bold text-slate-900">{p.tool}</div>
                <div className="text-sm text-slate-500">{p.covers}</div>
                <div className="mt-3 font-display text-2xl font-extrabold text-slate-900">{p.price}</div>
              </div>
            ))}
          </Reveal>
          <p className="mt-4 text-xs text-slate-500">
            Other tools' prices are their approximate public starting prices as of {CHECKED_ON}, converted to rupees where they charge in dollars, and may have changed since: check each vendor's website.
            WhatsApp messages sent through Meta's official API also carry Meta's own per-message charge with every provider, including us.
          </p>
          <div className="mt-8 text-center">
            <Link to="/pricing" className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700">
              See our plans <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <CtaBanner title="Try it with your own customers" />
    </SiteLayout>
  );
}

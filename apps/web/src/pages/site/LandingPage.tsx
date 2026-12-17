// Keyword landing pages (/indiamart-lead-management, /pharma-crm, …). Content and SEO come from the API.
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check, Loader2, Minus, Plus, X } from 'lucide-react';
import SiteLayout from '../../components/site/SiteLayout';
import { Backdrop, CtaBanner, Eyebrow, PrimaryButton, Reveal, ScreenshotFrame, SecondaryButton, SectionHeading, usePageTitle } from '../../components/site/ui';
import { SCREENS } from '../../components/site/siteData';
import api from '../../api/client';

interface Landing {
  slug: string; eyebrow: string; h1: string; intro: string; screen: keyof typeof SCREENS; feature: string;
  stats: { value: string; label: string }[];
  pains: { title: string; text: string }[];
  steps: { title: string; text: string }[];
  features: { title: string; text: string }[];
  audience: string[];
  faq: { q: string; a: string }[];
  related: { slug: string; eyebrow: string; h1: string; description: string }[];
}

function Faq({ items }: { items: Landing['faq'] }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="mx-auto mt-10 max-w-3xl divide-y divide-slate-200 rounded-3xl border border-slate-200 bg-white">
      {items.map((f, i) => (
        <div key={f.q}>
          <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}
            className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left font-semibold text-slate-900">
            {f.q}
            {open === i ? <Minus className="h-5 w-5 shrink-0 text-brand-600" /> : <Plus className="h-5 w-5 shrink-0 text-brand-600" />}
          </button>
          {open === i && <p className="px-6 pb-6 leading-7 text-slate-600">{f.a}</p>}
        </div>
      ))}
    </div>
  );
}

export default function LandingPage() {
  const slug = useLocation().pathname.replace(/^\/|\/$/g, '');
  const [page, setPage] = useState<Landing | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setPage(undefined);
    api.get<Landing>(`/public/landing/${slug}`).then((r) => live && setPage(r.data)).catch(() => live && setPage(null));
    window.scrollTo(0, 0);
    return () => { live = false; };
  }, [slug]);
  usePageTitle(page?.eyebrow ?? '');

  if (page === undefined) return <SiteLayout><div className="flex justify-center pt-48 pb-32"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div></SiteLayout>;
  if (!page) return <SiteLayout><div className="pt-48 pb-32 text-center"><Link to="/features" className="font-semibold text-brand-700">See all features</Link></div></SiteLayout>;
  const shot = SCREENS[page.screen] || SCREENS.dashboard;

  return (
    <SiteLayout>
      {/* Hero */}
      <section className="relative overflow-hidden pt-32 pb-16 sm:pt-40 sm:pb-20">
        <Backdrop />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 lg:grid-cols-[1.1fr_1fr]">
          <Reveal>
            <Eyebrow>{page.eyebrow}</Eyebrow>
            <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">{page.h1}</h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">{page.intro}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <PrimaryButton to="/signup">Start free for 14 days</PrimaryButton>
              <SecondaryButton to="/register">Book a free demo</SecondaryButton>
            </div>
            <p className="mt-4 text-sm text-slate-500">No card needed · Plans in rupees · Set-up help included</p>
          </Reveal>
          <Reveal delay={0.1}><ScreenshotFrame shot={shot} eager /></Reveal>
        </div>
        <div className="relative mx-auto mt-14 grid max-w-5xl gap-4 px-6 sm:grid-cols-3">
          {page.stats.map((s) => (
            <div key={s.label} className="rounded-2xl border border-slate-200 bg-white/80 p-5 text-center shadow-sm backdrop-blur">
              <div className="font-display text-2xl font-extrabold text-brand-700">{s.value}</div>
              <div className="mt-1 text-sm text-slate-600">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Problem */}
      <section className="bg-slate-50 px-6 py-20">
        <div className="mx-auto max-w-6xl">
          <SectionHeading eyebrow="The problem" title="Why sales slip away today" />
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {page.pains.map((p, i) => (
              <Reveal key={p.title} delay={i * 0.05}>
                <div className="h-full rounded-2xl border border-slate-200 bg-white p-6">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-red-50 text-red-600"><X className="h-5 w-5" /></span>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900">{p.title}</h3>
                  <p className="mt-2 leading-relaxed text-slate-600">{p.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="px-6 py-20">
        <div className="mx-auto max-w-6xl">
          <SectionHeading eyebrow="How it works" title="Set up once. It runs every day." />
          <ol className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {page.steps.map((s, i) => (
              <Reveal key={s.title} delay={i * 0.05}>
                <li className="relative h-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 font-display text-lg font-bold text-white">{i + 1}</span>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.text}</p>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* Features + audience */}
      <section className="bg-slate-900 px-6 py-20 text-white">
        <div className="mx-auto max-w-6xl">
          <div className="text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-brand-300">What you get</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold sm:text-4xl">Everything in one place</h2>
          </div>
          <div className="mt-12 grid gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
            {page.features.map((f) => (
              <div key={f.title} className="flex gap-3">
                <Check className="mt-1 h-5 w-5 shrink-0 text-brand-400" />
                <div>
                  <h3 className="font-semibold">{f.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-300">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-14 rounded-3xl border border-white/10 bg-white/5 p-8">
            <p className="text-center font-display text-xl font-bold">Built for</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {page.audience.map((a) => <span key={a} className="rounded-full bg-white/10 px-4 py-2 text-sm">{a}</span>)}
            </div>
          </div>
          <div className="mt-10 text-center">
            <Link to={`/features/${page.feature}`} className="inline-flex items-center gap-1 font-semibold text-brand-300 hover:text-white">See the feature in detail <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="px-6 py-20">
        <SectionHeading eyebrow="FAQ" title="Questions people ask" />
        <Faq items={page.faq} />
      </section>

      {/* Related */}
      {page.related.length > 0 && (
        <section className="bg-slate-50 px-6 py-16">
          <div className="mx-auto max-w-6xl">
            <h2 className="font-display text-2xl font-bold text-slate-900">Also in Rabbit Growth</h2>
            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {page.related.map((r) => (
                <Link key={r.slug} to={`/${r.slug}`} className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
                  <span className="text-xs font-semibold uppercase tracking-wide text-brand-700">{r.eyebrow}</span>
                  <h3 className="mt-2 font-display text-lg font-bold text-slate-900 group-hover:text-brand-700">{r.h1}</h3>
                  <p className="mt-2 line-clamp-3 text-sm text-slate-600">{r.description}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
      <CtaBanner />
    </SiteLayout>
  );
}

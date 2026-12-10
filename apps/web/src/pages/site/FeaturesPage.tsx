import { Link } from 'react-router-dom';
import { ArrowUpRight, Check } from 'lucide-react';
import clsx from 'clsx';
import SiteLayout from '../../components/site/SiteLayout';
import { ComingSoonBadge, CtaBanner, GradientText, PageHero, PrimaryButton, Reveal, ScreenshotFrame, SecondaryButton, usePageTitle } from '../../components/site/ui';
import { FEATURES, FEATURE_SCREENS } from '../../components/site/siteData';

export default function FeaturesPage() {
  usePageTitle('Features');
  return (
    <SiteLayout>
      <PageHero
        eyebrow="Features"
        title={<>One AI-powered platform for <GradientText>all your marketing</GradientText></>}
        subtitle="Email, WhatsApp, AI calling, leads, online stores, social publishing, automation and analytics, with Rabbit AI built into every step. Pick a feature to see how it works."
      >
        <PrimaryButton to="/signup">Start free trial</PrimaryButton>
        <SecondaryButton to="/pricing">See pricing</SecondaryButton>
      </PageHero>

      <section className="px-6 pb-12">
        <div className="mx-auto max-w-7xl space-y-6">
          {FEATURES.map((f, i) => (
            <Reveal key={f.slug}>
              <div className={clsx(
                'group relative grid overflow-hidden rounded-3xl border border-slate-200 bg-white p-8 shadow-sm transition hover:border-brand-300 sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:gap-12',
              )}>
                <div aria-hidden className={clsx('absolute h-72 w-72 rounded-full bg-gradient-to-br opacity-20 blur-3xl', f.gradient, i % 2 ? '-left-24 -bottom-24' : '-right-24 -top-24')} />
                <div className="relative">
                  <span className={clsx('flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br shadow-lg', f.gradient)}>
                    <f.icon className="h-6 w-6 text-white" />
                  </span>
                  <p className="mt-5 text-sm font-medium text-brand-600">{f.name}</p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">{f.headline}</h2>
                  <p className="mt-4 max-w-xl leading-relaxed text-slate-600">{f.description}</p>
                  <Link to={`/features/${f.slug}`} className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-brand-800">
                    Explore {f.name} <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </Link>
                </div>
                <ul className="relative mt-8 grid content-center gap-3 sm:grid-cols-2 lg:mt-0 lg:grid-cols-1">
                  {f.highlights.map((h) => (
                    <li key={h} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                      <span className={clsx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br', f.gradient)}>
                        <Check className="h-3.5 w-3.5 text-white" />
                      </span>
                      {h}
                    </li>
                  ))}
                  {f.roadmap?.map((r) => (
                    <li key={r.title} className="flex items-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300" />
                      <span className="flex-1">{r.title}</span>
                      <ComingSoonBadge />
                    </li>
                  ))}
                </ul>
                {FEATURE_SCREENS[f.slug] && (
                  <Link to={`/features/${f.slug}`} aria-label={`See ${f.name}`} className="relative mt-8 block lg:col-span-2 lg:mt-10">
                    <div className="max-h-[22rem] overflow-hidden rounded-2xl [mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
                      <ScreenshotFrame shot={FEATURE_SCREENS[f.slug]} className="shadow-xl transition group-hover:-translate-y-1" />
                    </div>
                  </Link>
                )}
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <CtaBanner title="Try every feature free" subtitle="Start a 14-day free trial of any plan, or book a short demo and we will walk you through the features that matter to your business." />
    </SiteLayout>
  );
}

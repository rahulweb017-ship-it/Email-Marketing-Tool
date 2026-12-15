import { Sparkles, ShieldCheck, Heart, Lightbulb, Target, Users, Rocket, Globe } from 'lucide-react';
import SiteLayout from '../../components/site/SiteLayout';
import { CtaBanner, GradientText, PageHero, Reveal, SectionHeading, usePageTitle } from '../../components/site/ui';
import { SITE } from '../../components/site/siteData';

const VALUES = [
  { icon: Heart, title: 'Customers first', text: 'We build what our customers ask for and help them personally, from setup to their first sale.' },
  { icon: ShieldCheck, title: 'Privacy by design', text: 'Every business’s data is kept separate, and consent and opt-outs are respected everywhere.' },
  { icon: Sparkles, title: 'Responsible AI', text: 'AI should save you time, not take risks. It answers from your facts and hands over when unsure.' },
  { icon: Lightbulb, title: 'Keep it simple', text: 'Powerful tools are useless if nobody can use them. We remove steps wherever we can.' },
];

export default function AboutPage() {
  usePageTitle('About us');
  return (
    <SiteLayout>
      <PageHero
        eyebrow="About us"
        title={<>AI-powered marketing for <GradientText>every business</GradientText></>}
        subtitle={`${SITE.name} is an all-in-one marketing platform for Indian businesses. Email, WhatsApp, AI calling, leads, social and automation work together, with AI doing the heavy lifting.`}
      />

      <section className="px-6 py-16">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-2">
          <Reveal>
            <h2 className="font-display text-3xl font-bold text-slate-900">Our story</h2>
            <div className="mt-6 space-y-4 leading-relaxed text-slate-600">
              <p>
                {SITE.name} is a product of <a href={SITE.company.website} target="_blank" rel="noopener" className="font-medium text-brand-700 hover:underline">{SITE.company.name}</a>, an Indian software company. {SITE.company.name} builds, sells and supports {SITE.name}, and is the business you pay for your plan.
              </p>
              <p>
                We started {SITE.name} after watching small teams struggle with too many tools: one for email, another for WhatsApp, a third for social posts, a calling team that never caught up with the leads, and spreadsheets to hold it all together.
              </p>
              <p>
                So we built one place for all of it. Contacts, campaigns, chats, calls, leads and results live together. Rabbit AI, our built-in AI, writes in your brand voice, answers customers on WhatsApp and calls your leads in their own language, so your team can focus on the conversations that close sales.
              </p>
              <p>
                Today we help online stores, clinics, real estate and education teams, service businesses and agencies reply faster, follow up on every lead and grow without needing a marketing department, at prices that make sense for a growing Indian business.
              </p>
            </div>
          </Reveal>
          <Reveal delay={0.1} className="grid grid-cols-2 gap-4">
            {[
              { icon: Target, title: 'Our mission', text: 'Give every business the marketing power of a big company.' },
              { icon: Rocket, title: 'Our approach', text: 'One platform, AI in every step and real people when you need help.' },
              { icon: Users, title: 'Who we serve', text: 'Online stores, local and service businesses, sales teams and agencies.' },
              { icon: Globe, title: 'Where we work', text: 'Serving businesses across India and beyond.' },
            ].map((c) => (
              <div key={c.title} className="rounded-2xl border border-slate-200 bg-white p-5">
                <c.icon className="h-5 w-5 text-brand-600" />
                <h3 className="mt-3 font-semibold text-slate-900">{c.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{c.text}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <section className="px-6 py-20">
        <SectionHeading eyebrow="What we believe" title="Our values" />
        <div className="mx-auto mt-12 grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {VALUES.map((v, i) => (
            <Reveal key={v.title} delay={i * 0.06} className="h-full">
              <div className="h-full rounded-2xl border border-slate-200 bg-gradient-to-b from-white to-transparent p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-rose-500">
                  <v.icon className="h-5 w-5 text-white" />
                </span>
                <h3 className="mt-5 font-semibold text-slate-900">{v.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{v.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="px-6 py-16">
        <Reveal className="mx-auto max-w-4xl rounded-3xl border border-slate-200 bg-white p-8 text-center sm:p-12">
          <Sparkles className="mx-auto h-8 w-8 text-rose-600" />
          <h2 className="mt-4 font-display text-2xl font-bold text-slate-900 sm:text-3xl">How we use AI</h2>
          <p className="mx-auto mt-4 max-w-2xl leading-relaxed text-slate-600">
            Rabbit AI runs on leading AI models. It writes from the brand voice and business information you give it, never invents prices or offers, follows reply limits and passes any chat it is unsure about to your team. AI calling agents always offer a person or a call-back, and stop calling anyone who asks them to. Every plan includes a clear monthly AI credit allowance, and you can switch the WhatsApp bot off for any number at any time.
          </p>
        </Reveal>
      </section>

      <CtaBanner title="Let’s grow together" subtitle="Try Rabbit Growth free for 14 days, or tell us about your business and we will show you what it can do." />
    </SiteLayout>
  );
}

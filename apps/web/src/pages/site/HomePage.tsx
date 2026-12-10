import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Sparkles, Bot, CheckCheck, Upload, Palette, Workflow, TrendingUp, ShieldCheck, Gauge, HeartHandshake,
  ChevronDown, Mail, MessageCircle, Share2, ArrowUpRight, ArrowRight, UserCheck, Zap, PenLine, BarChart3, Flame,
  ImageIcon, MessagesSquare, Inbox, PhoneCall, PhoneOutgoing, ShoppingBag, Store, Building2, Megaphone, Check,
  Languages, ClipboardCheck, Rocket, IndianRupee, BadgePercent,
} from 'lucide-react';
import clsx from 'clsx';
import SiteLayout from '../../components/site/SiteLayout';
import {
  Backdrop, ComingSoonBadge, CtaBanner, Eyebrow, GradientText, PrimaryButton, Reveal, ScreenshotFrame, SecondaryButton, SectionHeading, Testimonials, usePageTitle,
} from '../../components/site/ui';
import { AI_ROADMAP, FEATURES, SCREENS, SITE } from '../../components/site/siteData';
import { billingApi, formatINR, type Plan } from '../../api/billing';

const CHATS = [
  {
    customer: 'Hi! Do you deliver to Pune? Any Diwali offer running?',
    reply: 'Yes, we deliver to Pune in 2 to 3 days. Our Diwali offer is 20% off everything until Sunday. Shall I send you the catalogue?',
  },
  {
    customer: 'Can I change the size of my order #4512?',
    reply: 'Of course. Your order has not shipped yet, so I can change it now. Which size would you like instead?',
  },
  {
    customer: 'What time does your store close today?',
    reply: 'We are open until 9 PM today. You can also order online any time and pick it up tomorrow.',
  },
];

function useTypewriter(text: string, active: boolean, speed = 22) {
  const [out, setOut] = useState('');
  useEffect(() => {
    if (!active) { setOut(''); return; }
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setOut(text.slice(0, i));
      if (i >= text.length) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [text, active, speed]);
  return out;
}

function AiChatDemo() {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'customer' | 'thinking' | 'reply'>('customer');
  const chat = CHATS[index];
  const typed = useTypewriter(chat.reply, phase === 'reply');

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    setPhase('customer');
    timers.push(setTimeout(() => setPhase('thinking'), 1100));
    timers.push(setTimeout(() => setPhase('reply'), 2600));
    timers.push(setTimeout(() => setIndex((i) => (i + 1) % CHATS.length), 2600 + chat.reply.length * 22 + 3200));
    return () => timers.forEach(clearTimeout);
  }, [index, chat.reply.length]);

  return (
    <div className="relative rounded-3xl border border-slate-200 bg-white p-1.5 shadow-2xl shadow-brand-900/10 backdrop-blur-xl">
      <div className="rounded-[20px] border border-slate-100 bg-gradient-to-b from-slate-50 to-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"><MessageCircle className="h-[18px] w-[18px]" /></span>
            <div>
              <p className="text-sm font-semibold text-slate-900">WhatsApp inbox</p>
              <p className="flex items-center gap-1.5 text-xs text-emerald-600"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> AI assistant is on</p>
            </div>
          </div>
          <span className="rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-700">Live demo</span>
        </div>

        <div className="h-[300px] space-y-3 overflow-hidden px-5 py-5 sm:h-[280px]">
          <AnimatePresence mode="wait">
            <motion.div key={index} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
              <motion.div initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} className="max-w-[85%] rounded-2xl rounded-tl-sm bg-slate-100 px-4 py-2.5 text-sm text-slate-800">
                {chat.customer}
              </motion.div>

              {phase === 'thinking' && (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="ml-auto flex w-fit items-center gap-2 rounded-2xl rounded-tr-sm border border-brand-400/20 bg-brand-500/10 px-4 py-3 text-xs text-brand-700">
                  <Sparkles className="h-3.5 w-3.5" /> Reading your knowledge base
                  <span className="flex gap-1">
                    {[0, 1, 2].map((d) => (
                      <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-brand-300" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1, repeat: Infinity, delay: d * 0.2 }} />
                    ))}
                  </span>
                </motion.div>
              )}

              {phase === 'reply' && (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-br from-brand-500 to-rose-600 px-4 py-2.5 text-sm text-white shadow-lg shadow-brand-500/20">
                  {typed}
                  {typed.length < chat.reply.length && <span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 animate-pulse bg-white/80" />}
                  {typed.length >= chat.reply.length && (
                    <span className="mt-1 flex items-center justify-end gap-1 text-[10px] text-brand-800/80">
                      <Bot className="h-3 w-3" /> Sent by AI <CheckCheck className="h-3 w-3" />
                    </span>
                  )}
                </motion.div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-3.5 text-xs text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Unsure questions are handed to your team automatically
        </div>
      </div>
    </div>
  );
}

function FloatingStat({ className, icon: Icon, title, value, tone }: {
  className: string; icon: typeof Mail; title: string; value: string; tone: string;
}) {
  return (
    <motion.div
      animate={{ y: [0, -8, 0] }}
      transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
      className={clsx('absolute hidden items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xl backdrop-blur-xl sm:flex', className)}
    >
      <span className={clsx('flex h-9 w-9 items-center justify-center rounded-xl', tone)}><Icon className="h-4 w-4 text-white" /></span>
      <span>
        <span className="block text-[11px] text-slate-600">{title}</span>
        <span className="block text-sm font-semibold text-slate-900">{value}</span>
      </span>
    </motion.div>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden pt-32 pb-20 sm:pt-40 lg:pb-28">
      <Backdrop />
      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-6 lg:grid-cols-[1.05fr_1fr]">
        <Reveal>
          <Link to="/features/ai-calling" className="group inline-flex">
            <Eyebrow>New: AI calling in 5 Indian languages <ArrowRight className="ml-1 inline h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></Eyebrow>
          </Link>
          <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
            Grow your business with <GradientText>one AI marketing team</GradientText>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
            Email, WhatsApp, AI calling, leads, social media and automation in one simple app. Rabbit AI writes your campaigns, replies to customers, calls your leads and tells you who is ready to buy.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <PrimaryButton to="/signup">Start {SITE.trialDays}-day free trial</PrimaryButton>
            <SecondaryButton to="/pricing">See pricing</SecondaryButton>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
            {['No card needed', `Plans from ${SITE.priceFrom}/month`, 'Pay by UPI', 'Set up in a day'].map((t) => (
              <li key={t} className="flex items-center gap-1.5"><Check className="h-4 w-4 text-emerald-600" /> {t}</li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-slate-500">
            Prefer a walkthrough? <Link to="/register" className="font-medium text-brand-700 underline-offset-2 hover:underline">Book a free demo</Link>
          </p>
        </Reveal>

        <Reveal delay={0.15} className="relative mx-auto w-full max-w-lg">
          <div aria-hidden className="absolute -inset-6 rounded-[40px] bg-gradient-to-tr from-brand-500/20 via-rose-500/10 to-amber-400/20 blur-2xl" />
          <AiChatDemo />
          <FloatingStat className="-left-12 bottom-20" icon={PhoneCall} title="AI call finished" value="Hot lead · Brochure sent" tone="bg-gradient-to-br from-rose-500 to-fuchsia-600" />
          <FloatingStat className="-right-6 -top-14" icon={ShoppingBag} title="COD order #4512" value="Confirmed on WhatsApp" tone="bg-gradient-to-br from-amber-500 to-orange-500" />
        </Reveal>
      </div>
    </section>
  );
}

function Channels() {
  const items = [
    { icon: Mail, label: 'Email', text: 'Drag-and-drop campaigns and A/B tests' },
    { icon: MessageCircle, label: 'WhatsApp', text: 'Campaigns, team inbox and chatbots' },
    { icon: PhoneCall, label: 'AI calling', text: 'Agents that call in 5 Indian languages' },
    { icon: Inbox, label: 'Leads', text: 'One pipeline from new to won' },
    { icon: ShoppingBag, label: 'Online stores', text: 'COD confirmation and abandoned carts' },
    { icon: Workflow, label: 'Automation', text: 'Email and WhatsApp journeys on autopilot' },
    { icon: Share2, label: 'Social', text: 'Plan posts for X, Facebook and LinkedIn' },
    { icon: Sparkles, label: 'Rabbit AI', text: 'Writes, replies and explains your results' },
  ];
  return (
    <section className="relative border-y border-slate-100 bg-slate-50">
      <div className="mx-auto grid max-w-7xl grid-cols-2 px-6 lg:grid-cols-4">
        {items.map((it, i) => (
          <Reveal key={it.label} delay={(i % 4) * 0.05} className="flex items-start gap-3 px-2 py-7 lg:px-5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
              <it.icon className="h-[18px] w-[18px] text-brand-600" />
            </span>
            <div>
              <p className="font-semibold text-slate-900">{it.label}</p>
              <p className="mt-0.5 text-sm text-slate-600">{it.text}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function FeatureGrid() {
  return (
    <section className="relative px-6 py-24 sm:py-28">
      <SectionHeading
        eyebrow="All-in-one"
        title={<>One login. <GradientText>Every channel. AI everywhere.</GradientText></>}
        subtitle="Stop paying for six different tools. Your contacts, campaigns, chats, calls, leads and results live together, with AI built into each one."
      />
      <div className="mx-auto mt-14 grid max-w-7xl gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f, i) => (
          <Reveal key={f.slug} delay={(i % 4) * 0.06}>
            <Link
              to={`/features/${f.slug}`}
              className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-1 hover:border-brand-300 hover:shadow-xl hover:shadow-brand-900/5"
            >
              <div aria-hidden className={clsx('absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br opacity-0 blur-2xl transition group-hover:opacity-30', f.gradient)} />
              <span className={clsx('flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br shadow-lg', f.gradient)}>
                <f.icon className="h-5 w-5 text-white" />
              </span>
              <h3 className="mt-5 font-semibold text-slate-900">{f.name}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{f.short}</p>
              <span className="mt-5 flex items-center gap-1 text-sm font-medium text-brand-600 group-hover:text-brand-700">
                Learn more <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </span>
            </Link>
          </Reveal>
        ))}
        <Reveal delay={0.18}>
          <Link to="/pricing" className="group flex h-full flex-col justify-between rounded-2xl bg-gradient-to-br from-brand-600 to-rose-700 p-6 text-white shadow-xl shadow-brand-900/20 transition hover:-translate-y-1">
            <div>
              <BadgePercent className="h-7 w-7" />
              <h3 className="mt-5 font-semibold">Pay only for what you use</h3>
              <p className="mt-2 text-sm leading-relaxed text-brand-50">Take a full plan, or build your own from single modules starting at {SITE.priceFrom} a month.</p>
            </div>
            <span className="mt-5 flex items-center gap-1 text-sm font-semibold">
              See pricing <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

const USE_CASES = [
  {
    key: 'store',
    label: 'Online stores & D2C',
    icon: ShoppingBag,
    title: 'Stop losing money on fake COD orders and abandoned carts',
    text: 'Connect Shopify or WooCommerce. Every cash-on-delivery order is confirmed on WhatsApp before you ship, and shoppers who leave are reminded with a link back to their cart.',
    points: ['COD confirm or cancel with one tap', 'Abandoned cart reminders on WhatsApp', 'Payment links inside the chat', 'Festive offers by email and WhatsApp'],
    links: [{ to: '/features/online-stores', label: 'Online stores' }, { to: '/features/whatsapp', label: 'WhatsApp' }],
  },
  {
    key: 'local',
    label: 'Clinics, salons & local services',
    icon: Store,
    title: 'Answer every enquiry, even after closing time',
    text: 'A WhatsApp chatbot and Rabbit AI answer questions about timings, prices and bookings day and night. Your AI agent picks up calls you would otherwise miss.',
    points: ['24/7 WhatsApp replies from your own FAQs', 'AI agent answers incoming calls', 'QR code at your counter to start a chat', 'Reminders and offers that send themselves'],
    links: [{ to: '/features/ai-calling', label: 'AI calling' }, { to: '/features/whatsapp', label: 'WhatsApp' }],
  },
  {
    key: 'sales',
    label: 'Real estate, education & B2B',
    icon: Building2,
    title: 'Call every lead in minutes, not days',
    text: 'Leads from ads, your website and WhatsApp land in one pipeline. The AI agent calls them in their language, asks your questions and marks who is hot, so your team only calls people who are ready.',
    points: ['AI calls in Hindi, English, Tamil, Telugu and Kannada', 'Budget, city and timeline captured on every call', 'Pipeline with owners and follow-up reminders', 'Brochures sent on WhatsApp during the call'],
    links: [{ to: '/features/leads', label: 'Leads & Pipeline' }, { to: '/features/ai-calling', label: 'AI calling' }],
  },
  {
    key: 'agency',
    label: 'Agencies & marketers',
    icon: Megaphone,
    title: 'Run every channel for every client from one place',
    text: 'Email, WhatsApp, social posts and automations in one dashboard, with AI that writes in each brand’s voice and plain-language reports after every campaign.',
    points: ['AI writer that learns each brand voice', 'Social calendar for X, Facebook and LinkedIn', 'A/B tests that pick the winner', 'Clear reports and AI campaign insights'],
    links: [{ to: '/features/ai-assistant', label: 'Rabbit AI' }, { to: '/features/email-campaigns', label: 'Email' }],
  },
];

const TOUR = [
  { key: 'dashboard', label: 'Dashboard', icon: BarChart3, shot: SCREENS.dashboard, to: '/features/analytics', text: 'Emails, WhatsApp, calls and new leads for today on one screen, with Rabbit AI telling you what needs attention.' },
  { key: 'email', label: 'Email', icon: Mail, shot: SCREENS.campaigns, to: '/features/email-campaigns', text: 'Every campaign with its sent, opened and clicked counts. Schedule the next one or A/B test a subject line.' },
  { key: 'whatsapp', label: 'WhatsApp inbox', icon: MessageCircle, shot: SCREENS.whatsapp, to: '/features/whatsapp', text: 'One shared inbox for your team. Assign chats, leave private notes, reply with saved answers and send payment links.' },
  { key: 'calls', label: 'AI calls', icon: PhoneCall, shot: SCREENS.aiCall, to: '/features/ai-calling', text: 'Every AI call with a summary, the full transcript and the details it picked up, like budget, location and visit date.' },
  { key: 'leads', label: 'Leads', icon: Flame, shot: SCREENS.leads, to: '/features/leads', text: 'Every enquiry from every channel on one board, from new to won, with follow-up reminders and deal values.' },
];

function ProductTour() {
  const [active, setActive] = useState(TOUR[0].key);
  const item = TOUR.find((t) => t.key === active)!;
  return (
    <section className="relative px-6 py-24 sm:py-28">
      <SectionHeading eyebrow="Take a look inside" title={<>Everything in <GradientText>one place</GradientText></>} subtitle="This is the real app, shown here with sample data from a made-up shop." />
      <div className="mx-auto mt-12 max-w-6xl">
        <div role="tablist" aria-label="Product screens" className="flex gap-2 overflow-x-auto pb-2 sm:justify-center">
          {TOUR.map((t) => (
            <button key={t.key} role="tab" aria-selected={active === t.key} type="button" onClick={() => setActive(t.key)}
              className={clsx('flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition',
                active === t.key ? 'border-brand-600 bg-brand-600 text-white shadow-lg shadow-brand-600/20' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300')}>
              <t.icon className="h-4 w-4" /> {t.label}
            </button>
          ))}
        </div>
        <p className="mx-auto mt-6 max-w-2xl text-center text-slate-600">
          {item.text}{' '}
          <Link to={item.to} className="inline-flex items-center gap-0.5 font-semibold text-brand-700 hover:underline">Learn more <ArrowUpRight className="h-4 w-4" /></Link>
        </p>
        <div className="relative mt-8">
          <div aria-hidden className="absolute -inset-x-10 -inset-y-6 rounded-[3rem] bg-gradient-to-br from-brand-200/50 via-fuchsia-100/40 to-sky-100/50 blur-3xl" />
          <AnimatePresence mode="wait">
            <motion.div key={item.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.25 }} className="relative">
              <ScreenshotFrame shot={item.shot} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

function UseCases() {
  const [active, setActive] = useState(USE_CASES[0].key);
  const uc = USE_CASES.find((u) => u.key === active)!;
  return (
    <section className="relative bg-slate-50 px-6 py-24 sm:py-28">
      <SectionHeading eyebrow="Made for your business" title={<>Built for how <GradientText>Indian businesses</GradientText> sell</>} subtitle="Pick your business and see how teams like yours use Rabbit Growth." />
      <div className="mx-auto mt-12 max-w-6xl">
        <div role="tablist" className="flex gap-2 overflow-x-auto pb-2 sm:justify-center">
          {USE_CASES.map((u) => (
            <button key={u.key} role="tab" aria-selected={active === u.key} type="button" onClick={() => setActive(u.key)}
              className={clsx('flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition',
                active === u.key ? 'border-brand-600 bg-brand-600 text-white shadow-lg shadow-brand-600/20' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300')}>
              <u.icon className="h-4 w-4" /> {u.label}
            </button>
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={uc.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}
            className="mt-8 grid gap-8 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <h3 className="font-display text-2xl font-bold text-slate-900 sm:text-3xl">{uc.title}</h3>
              <p className="mt-4 leading-relaxed text-slate-600">{uc.text}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <PrimaryButton to="/signup">Try it free</PrimaryButton>
                {uc.links.map((l) => (
                  <Link key={l.to} to={l.to} className="inline-flex items-center gap-1 rounded-xl px-3 py-3 text-sm font-semibold text-slate-700 hover:text-brand-700">
                    {l.label} <ArrowUpRight className="h-4 w-4" />
                  </Link>
                ))}
              </div>
            </div>
            <ul className="grid content-center gap-3">
              {uc.points.map((p) => (
                <li key={p} className="flex items-start gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-800">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100"><Check className="h-3.5 w-3.5 text-emerald-700" /></span>
                  {p}
                </li>
              ))}
            </ul>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}

const CALL_LINES: { who: 'agent' | 'caller'; text: string }[] = [
  { who: 'agent', text: 'Namaste Rohit ji, main Rabbit Realty se Priya bol rahi hoon. Aapne 2BHK ke baare mein enquiry ki thi. Abhi do minute baat kar sakte hain?' },
  { who: 'caller', text: 'Haan, boliye. Budget around 60 lakh hai, Whitefield side.' },
  { who: 'agent', text: 'Perfect. Whitefield mein 58 se 64 lakh ke teen options hain. Main brochure abhi aapke WhatsApp par bhej doon?' },
  { who: 'caller', text: 'Haan bhej dijiye. Saturday ko site visit ho sakta hai?' },
  { who: 'agent', text: 'Bilkul. Saturday 11 baje ka visit book kar rahi hoon. Brochure WhatsApp par bhej diya hai.' },
];

function CallDemo() {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const done = shown >= CALL_LINES.length;
    const t = setTimeout(() => setShown((n) => (done ? 0 : n + 1)), done ? 5000 : shown === 0 ? 700 : 1900);
    return () => clearTimeout(t);
  }, [shown]);
  const done = shown >= CALL_LINES.length;
  return (
    <div className="relative rounded-3xl border border-slate-200 bg-white p-1.5 shadow-2xl shadow-fuchsia-900/10">
      <div className="rounded-[20px] border border-slate-100 bg-gradient-to-b from-slate-50 to-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-fuchsia-100 text-fuchsia-700">
              <PhoneCall className="h-[18px] w-[18px]" />
              {!done && <span className="absolute inset-0 animate-ping rounded-full bg-fuchsia-300/40" />}
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">AI agent “Priya” · Hindi</p>
              <p className="text-xs text-slate-500">{done ? 'Call ended · 1:42' : 'On a call with Rohit · live'}</p>
            </div>
          </div>
          <span className="rounded-full border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-1 text-[11px] font-medium text-fuchsia-700">Example</span>
        </div>
        <div className="h-[330px] space-y-2.5 overflow-hidden px-5 py-5">
          {CALL_LINES.slice(0, shown).map((l, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className={clsx('max-w-[88%] rounded-2xl px-4 py-2 text-[13px] leading-relaxed',
                l.who === 'agent' ? 'rounded-tl-sm bg-fuchsia-50 text-slate-800' : 'ml-auto rounded-tr-sm bg-slate-100 text-slate-800')}>
              <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">{l.who === 'agent' ? 'AI agent' : 'Caller'}</span>
              {l.text}
            </motion.div>
          ))}
        </div>
        <AnimatePresence>
          {done && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="mx-4 mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
              <p className="font-semibold text-emerald-900">Interested · Hot lead</p>
              <p className="mt-1 text-emerald-800">Budget ₹60 lakh · Whitefield · Site visit Saturday 11 AM · Brochure sent on WhatsApp</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function AiCalling() {
  const points = [
    { icon: Languages, title: 'Talks like your customers', text: 'Hindi and Hinglish, Indian English, Tamil, Telugu and Kannada.' },
    { icon: PhoneOutgoing, title: 'Calls and answers', text: 'Calling campaigns to your lists, and an agent that picks up incoming calls.' },
    { icon: MessageCircle, title: 'WhatsApp mid-call', text: 'Sends brochures, prices or your location while the caller is on the line.' },
    { icon: ClipboardCheck, title: 'Every call summarised', text: 'Outcome, details collected and the next step, with the full conversation.' },
  ];
  return (
    <section className="relative overflow-hidden px-6 py-24 sm:py-28">
      <Backdrop variant="soft" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-2">
        <div>
          <SectionHeading
            center={false}
            eyebrow="New · AI calling"
            title={<>Your leads called back <GradientText>in minutes</GradientText>, in their language</>}
            subtitle="Most leads go cold because nobody calls them fast enough. Rabbit AI voice agents call every lead, ask your questions, book the next step and hand over to your team when someone wants to talk to a person."
          />
          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {points.map((p, i) => (
              <Reveal key={p.title} delay={i * 0.06} className="rounded-2xl border border-slate-200 bg-white p-5">
                <p.icon className="h-5 w-5 text-fuchsia-600" />
                <h3 className="mt-3 font-semibold text-slate-900">{p.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{p.text}</p>
              </Reveal>
            ))}
          </div>
          <Reveal delay={0.2} className="mt-8">
            <Link to="/features/ai-calling" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:text-brand-800">
              How AI calling works <ArrowUpRight className="h-4 w-4" />
            </Link>
          </Reveal>
        </div>
        <Reveal delay={0.1} className="relative mx-auto w-full max-w-lg">
          <div aria-hidden className="absolute -inset-6 rounded-[40px] bg-gradient-to-tr from-fuchsia-500/20 via-rose-500/10 to-amber-400/20 blur-2xl" />
          <CallDemo />
        </Reveal>
      </div>
    </section>
  );
}

function AiSection() {
  const points = [
    { icon: MessagesSquare, title: 'Your marketing copilot', text: 'Ask how things are going and get answers from your real numbers, plus drafts you create in one click.' },
    { icon: PenLine, title: 'Writes your campaigns', text: 'Emails, subject lines, WhatsApp messages and social posts from a one-line brief.' },
    { icon: ImageIcon, title: 'Creates your images', text: 'Describe a banner or post image and get it in seconds.' },
    { icon: Bot, title: 'Replies 24/7', text: 'Answers WhatsApp questions from your own FAQs, even at night and on holidays.' },
    { icon: Flame, title: 'Finds hot leads', text: 'Scores every lead and chat, so your team calls the right people first.' },
    { icon: BarChart3, title: 'Explains your results', text: 'Every campaign summarised in plain language, with what to try next.' },
  ];
  return (
    <section className="relative overflow-hidden bg-slate-50 px-6 py-24 sm:py-28">
      <div className="relative mx-auto grid max-w-7xl items-center gap-16 lg:grid-cols-2">
        <Reveal><AiOrb /></Reveal>
        <div>
          <SectionHeading
            center={false}
            eyebrow="AI at the core"
            title={<>Meet <GradientText>Rabbit AI</GradientText>, your AI marketing team</>}
            subtitle="Powered by Claude, Rabbit AI learns your brand voice once and works across email, WhatsApp, calls and social. When it is unsure, it hands over to your team."
          />
          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {points.map((p, i) => (
              <Reveal key={p.title} delay={i * 0.06} className="rounded-2xl border border-slate-200 bg-white p-5">
                <p.icon className="h-5 w-5 text-rose-600" />
                <h3 className="mt-3 font-semibold text-slate-900">{p.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{p.text}</p>
              </Reveal>
            ))}
          </div>
          <Reveal delay={0.2} className="mt-8">
            <Link to="/features/ai-assistant" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:text-brand-800">
              See everything Rabbit AI can do <ArrowUpRight className="h-4 w-4" />
            </Link>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { icon: Rocket, title: 'Start your free trial', text: `Pick a plan, or only the modules you need. Free for ${SITE.trialDays} days, no card.` },
    { icon: Upload, title: 'Bring your contacts', text: 'Upload a spreadsheet and connect your WhatsApp number. We help you set up.' },
    { icon: Palette, title: 'Create and automate', text: 'Rabbit AI drafts your emails, messages and call scripts. Set follow-ups once.' },
    { icon: TrendingUp, title: 'Watch leads come in', text: 'See replies, calls and hot leads in one place, then repeat what works.' },
  ];
  return (
    <section className="relative px-6 py-24 sm:py-28">
      <SectionHeading eyebrow="How it works" title="Up and running in a day" subtitle="No coding and no design skills needed. Most teams send their first campaign on day one." />
      <div className="relative mx-auto mt-16 grid max-w-6xl gap-8 md:grid-cols-4">
        <div aria-hidden className="absolute left-[12%] right-[12%] top-7 hidden h-px bg-gradient-to-r from-brand-500/0 via-brand-400/50 to-rose-500/0 md:block" />
        {steps.map((s, i) => (
          <Reveal key={s.title} delay={i * 0.08} className="relative text-center">
            <span className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-lg shadow-brand-500/10">
              <s.icon className="h-6 w-6 text-brand-700" />
              <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-rose-500 text-xs font-bold text-white">{i + 1}</span>
            </span>
            <h3 className="mt-5 font-semibold text-slate-900">{s.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.text}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function PricingTeaser() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  useEffect(() => { billingApi.plans().then(setPlans).catch(() => setPlans([])); }, []);
  const bundles = (plans || []).filter((p) => p.kind === 'bundle');
  const modules = (plans || []).filter((p) => p.kind === 'module');
  const cheapestModule = modules.length ? Math.min(...modules.map((m) => m.price_monthly)) : null;
  if (plans && !bundles.length) return null;
  return (
    <section className="relative px-6 py-24 sm:py-28">
      <SectionHeading eyebrow="Pricing" title={<>Simple prices in <GradientText>rupees</GradientText></>} subtitle={`Every plan starts with a ${SITE.trialDays}-day free trial. Pay by UPI or bank transfer, monthly or yearly. Nothing renews by itself.`} />
      <div className="mx-auto mt-12 grid max-w-5xl gap-5 md:grid-cols-3">
        {(plans ? bundles : [null, null, null]).map((b, i) => (
          <Reveal key={b?.id ?? i} delay={i * 0.06}>
            {b ? (
              <Link to={`/signup?plan=${b.name}`} className={clsx('group relative flex h-full flex-col rounded-2xl border bg-white p-6 transition hover:-translate-y-1',
                b.name === 'pro' ? 'border-brand-500 shadow-xl shadow-brand-600/10 ring-1 ring-brand-500' : 'border-slate-200 hover:border-brand-300')}>
                {b.name === 'pro' && <span className="absolute -top-3 left-6 rounded-full bg-brand-600 px-3 py-0.5 text-xs font-semibold text-white">Most popular</span>}
                <p className="font-semibold text-slate-900">{b.display_name}</p>
                <p className="mt-2"><span className="font-display text-3xl font-extrabold text-slate-900">{formatINR(b.price_monthly)}</span><span className="text-sm text-slate-500">/month</span></p>
                {b.tagline && <p className="mt-2 flex-1 text-sm text-slate-600">{b.tagline}</p>}
                <span className="mt-5 flex items-center gap-1 text-sm font-semibold text-brand-600">
                  Try {b.display_name} free <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ) : <div className="h-44 animate-pulse rounded-2xl bg-slate-100" />}
          </Reveal>
        ))}
      </div>
      <Reveal className="mx-auto mt-6 max-w-5xl text-center text-sm text-slate-600">
        {cheapestModule !== null && <>Need just one thing? Build your own from {formatINR(cheapestModule)} a month. </>}
        <Link to="/pricing" className="font-semibold text-brand-700 hover:underline">Compare all plans</Link>
      </Reveal>
    </section>
  );
}

function WhyUs() {
  const items = [
    { icon: IndianRupee, title: 'Made for India', text: 'Prices in rupees, UPI payments, Indian languages and WhatsApp-first selling.' },
    { icon: Gauge, title: 'Simple to use', text: 'A clean dashboard your whole team can learn in an afternoon. Switch off what you don’t need.' },
    { icon: ShieldCheck, title: 'Safe sending', text: 'Consent checks, STOP handling, pacing and auto-pause protect your numbers and your reputation.' },
    { icon: HeartHandshake, title: 'Real people to help', text: 'We help you set up, import your contacts and launch your first campaign.' },
  ];
  return (
    <section className="relative px-6 pb-24 sm:pb-28">
      <div className="mx-auto max-w-7xl rounded-3xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-8 sm:p-12">
        <SectionHeading eyebrow="Why Rabbit Growth" title="Built for growing businesses" subtitle="Powerful enough for agencies, simple enough for a shop owner." />
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((it, i) => (
            <Reveal key={it.title} delay={i * 0.06}>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50"><it.icon className="h-5 w-5 text-amber-600" /></span>
              <h3 className="mt-4 font-semibold text-slate-900">{it.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{it.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Roadmap() {
  return (
    <section className="relative px-6 pb-24 sm:pb-28">
      <SectionHeading eyebrow="What's next" title={<>More is <GradientText>coming soon</GradientText></>} subtitle="We ship new features every few weeks. Here is what we are building now." />
      <div className="mx-auto mt-12 grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {AI_ROADMAP.map((r, i) => (
          <Reveal key={r.title} delay={(i % 3) * 0.05} className="h-full">
            <div className="h-full rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold text-slate-900">{r.title}</h3>
                <ComingSoonBadge />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{r.text}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

const FAQS = [
  { q: 'What is Rabbit Growth?', a: 'An AI-powered all-in-one marketing platform for growing businesses. Email campaigns, WhatsApp, AI calling, a leads pipeline, social publishing and automation live in one place, and Rabbit AI writes content, replies to customers and calls your leads in your brand voice.' },
  { q: 'How much does it cost?', a: `Plans start at ₹1,999 a month for Starter, ₹4,999 for Pro and ₹9,999 for Enterprise, or build your own from single modules starting at ${SITE.priceFrom}. Yearly plans give you 2 months free. See the pricing page for everything included.` },
  { q: 'Is there a free trial?', a: `Yes. Pick any plan and use it free for ${SITE.trialDays} days, with no card needed. When the trial ends, choose a plan and pay by UPI or bank transfer. If you don’t, the account is paused and your data is kept.` },
  { q: 'Which languages can the AI calling agents speak?', a: 'Hindi (including Hinglish), Indian English, Tamil, Telugu and Kannada. The agent replies in the language the caller uses, can transfer the call to a person and sends a summary after every call.' },
  { q: 'Is WhatsApp sending safe for my number?', a: 'For bulk sending we recommend the official WhatsApp Business (Meta Cloud) API. You can also link a number by QR code, which is not official WhatsApp tooling and carries a risk of the number being restricted, so we add pacing, daily limits, quiet hours and auto-pause to reduce that risk.' },
  { q: 'Does it work with Shopify and WooCommerce?', a: 'Yes. Connect your store with one webhook link to confirm cash-on-delivery orders and recover abandoned carts on WhatsApp. Answers are written back to the order.' },
  { q: 'How does Rabbit AI work?', a: 'It uses Claude, an AI model by Anthropic, together with the brand voice and business information you give it. It never invents prices or offers, and hands sensitive or unclear chats to your team. Each plan includes monthly AI credits.' },
  { q: 'Can I bring my existing contacts?', a: 'Yes. Upload any CSV file. Columns are matched automatically, and contacts can have an email address, a phone number or both.' },
];

function AiOrb() {
  const orbit = [Mail, MessageCircle, PhoneCall, PenLine, Share2, UserCheck, Zap];
  return (
    <div className="relative mx-auto aspect-square w-full max-w-md">
      <div aria-hidden className="absolute inset-[18%] rounded-full bg-gradient-to-br from-brand-500 via-rose-500 to-amber-400 opacity-60 blur-3xl" />
      <motion.div
        className="absolute inset-[30%] flex items-center justify-center rounded-full border border-white/40 bg-gradient-to-br from-brand-500 via-brand-600 to-rose-600 shadow-[0_0_80px_rgba(204,0,0,0.35)]"
        animate={{ scale: [1, 1.05, 1] }}
        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <Sparkles className="h-14 w-14 text-white" />
      </motion.div>
      <div className="absolute inset-[8%] rounded-full border border-dashed border-slate-200" />
      <motion.div className="absolute inset-[8%]" animate={{ rotate: 360 }} transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}>
        {orbit.map((Icon, i) => {
          const angle = (i / orbit.length) * Math.PI * 2;
          return (
            <motion.span
              key={i}
              className="absolute flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-lg"
              style={{ left: `${50 + 50 * Math.cos(angle)}%`, top: `${50 + 50 * Math.sin(angle)}%` }}
              animate={{ rotate: -360 }}
              transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}
            >
              <Icon className="h-5 w-5 text-brand-700" />
            </motion.span>
          );
        })}
      </motion.div>
    </div>
  );
}

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="relative px-6 py-24 sm:py-28">
      <SectionHeading eyebrow="FAQ" title="Questions, answered" />
      <div className="mx-auto mt-12 max-w-3xl space-y-3">
        {FAQS.map((f, i) => (
          <Reveal key={f.q} delay={i * 0.04}>
            <div className="rounded-2xl border border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => setOpen(open === i ? null : i)}
                className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
                aria-expanded={open === i}
              >
                <span className="font-medium text-slate-900">{f.q}</span>
                <ChevronDown className={clsx('h-5 w-5 shrink-0 text-slate-600 transition-transform', open === i && 'rotate-180')} />
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <p className="px-6 pb-5 text-sm leading-relaxed text-slate-600">{f.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export default function HomePage() {
  usePageTitle('');
  return (
    <SiteLayout>
      <Hero />
      <Channels />
      <ProductTour />
      <FeatureGrid />
      <UseCases />
      <AiCalling />
      <AiSection />
      <HowItWorks />
      <Testimonials />
      <PricingTeaser />
      <WhyUs />
      <Roadmap />
      <Faq />
      <CtaBanner />
    </SiteLayout>
  );
}

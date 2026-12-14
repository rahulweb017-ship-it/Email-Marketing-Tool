// Blog posts for the public website (/blog). To add a post, add an entry here: newest date shows first.
// Keep posts practical and honest, with no claims about other companies we can't back up.

export type BlogBlock =
  | { type: 'h2'; text: string }
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'tip'; text: string };

export interface BlogPost {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  blocks: BlogBlock[];
  cta?: { text: string; label: string; to: string };
}

export const BLOG_CATEGORIES = ['Email', 'WhatsApp', 'Leads & sales', 'AI'];

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: 'get-your-emails-into-the-inbox',
    title: 'Why your emails go to spam, and 7 fixes that work',
    excerpt: 'Gmail and Outlook decide in a split second whether your email lands in the inbox. Here is what they look at, and what you can fix today.',
    category: 'Email',
    date: '2026-12-15',
    minutes: 6,
    blocks: [
      { type: 'p', text: 'Most businesses blame the subject line when emails land in spam. Usually the real reasons are simpler: the domain is not set up, the list is old, or too many emails go out on a new domain at once.' },
      { type: 'h2', text: '1. Set up SPF, DKIM and DMARC' },
      { type: 'p', text: 'These three DNS records prove an email really comes from your business. Since 2024 Gmail and Yahoo expect them from anyone sending in bulk. Without them, even good emails get filtered.' },
      { type: 'h2', text: '2. Clean your list before you send' },
      { type: 'p', text: 'Addresses that no longer exist cause bounces, and a high bounce rate tells mailbox providers you are not careful. Remove addresses that bounced before, obvious typos (gmial.com), and throwaway addresses.' },
      { type: 'h2', text: '3. Never buy lists' },
      { type: 'p', text: 'Bought lists are full of dead addresses and spam traps. One campaign to a bought list can damage your domain for months.' },
      { type: 'h2', text: '4. Warm up a new domain' },
      { type: 'p', text: 'Start with a few hundred emails a day to your most engaged contacts, then increase over a week or two. Sudden big sends from a new domain look like spam.' },
      { type: 'h2', text: '5. Stop emailing people who never open' },
      { type: 'p', text: 'If someone has not opened anything in six months, keep them out of regular campaigns. Fewer, engaged readers beat a big list that ignores you.' },
      { type: 'h2', text: '6. Make unsubscribing easy' },
      { type: 'p', text: 'A clear unsubscribe link is required, and it protects you: people who cannot leave press "Report spam" instead, which hurts far more.' },
      { type: 'h2', text: '7. Watch your numbers' },
      { type: 'list', items: ['Bounce rate: keep it under 2%', 'Spam complaints: keep them under 0.1%', 'Opens: a sudden drop usually means you are landing in spam'] },
      { type: 'tip', text: 'Rabbit Growth shows the exact DNS records to add, checks them for you, warms up new senders automatically and removes bounced addresses on its own.' },
    ],
    cta: { text: 'Send email campaigns that reach the inbox, free for up to 2,000 emails a month.', label: 'Start free', to: '/signup?plan=free' },
  },
  {
    slug: 'whatsapp-marketing-without-getting-banned',
    title: 'WhatsApp marketing without getting your number banned',
    excerpt: 'WhatsApp is the best channel to reach Indian customers, and the easiest to lose. A simple guide to consent, templates and safe sending.',
    category: 'WhatsApp',
    date: '2026-12-10',
    minutes: 5,
    blocks: [
      { type: 'p', text: 'Open rates on WhatsApp are far higher than email, which is why so many businesses rush to send offers there. But WhatsApp blocks numbers that customers report, and a blocked number takes your chats with it.' },
      { type: 'h2', text: 'Get permission first' },
      { type: 'p', text: 'Only message people who agreed to hear from you on WhatsApp: a tick box on your website form, a "message us" button, or a customer who wrote to you first. Keep a record of when they agreed.' },
      { type: 'h2', text: 'Use the official API for campaigns' },
      { type: 'p', text: 'The WhatsApp Business Platform (the official API from Meta) is built for sending to many people. Messages outside a 24-hour chat window must use approved templates, and Meta charges a small fee per message.' },
      { type: 'h2', text: 'Send slowly from a new number' },
      { type: 'p', text: 'Start with a small number of messages a day and grow from there. A new number that sends thousands of messages on day one gets flagged.' },
      { type: 'h2', text: 'Let people say STOP' },
      { type: 'p', text: 'Tell people they can reply STOP at any time, and honour it straight away. It costs you one contact; ignoring it can cost you the number.' },
      { type: 'h2', text: 'Make every message useful' },
      { type: 'list', items: ['Order updates and delivery messages', 'Offers for things the customer actually bought or looked at', 'Reminders they asked for, like a cart they left', 'Fewer messages, better timed'] },
      { type: 'tip', text: 'Rabbit Growth only sends WhatsApp campaigns to contacts who gave consent, skips anyone who replied STOP, paces messages per number and pauses a number if something looks wrong.' },
    ],
    cta: { text: 'Run WhatsApp campaigns, a shared team inbox and an AI assistant from one place.', label: 'See WhatsApp features', to: '/features' },
  },
  {
    slug: 'follow-up-leads-before-they-go-cold',
    title: 'Most leads are lost in the follow-up. Here is a simple system',
    excerpt: 'Leads from ads, WhatsApp and your website go cold within hours. A simple pipeline and a follow-up habit fix most of it.',
    category: 'Leads & sales',
    date: '2026-12-05',
    minutes: 4,
    blocks: [
      { type: 'p', text: 'A lead who enquired an hour ago is still thinking about you. By tomorrow they have spoken to two competitors. Speed and follow-up matter more than the perfect pitch.' },
      { type: 'h2', text: 'Put every lead in one place' },
      { type: 'p', text: 'Leads arrive in WhatsApp chats, website forms, email replies and phone calls. If they live in five places, some will be forgotten. Bring them into one list with an owner for each.' },
      { type: 'h2', text: 'Use a few clear stages' },
      { type: 'list', items: ['New: nobody has spoken to them yet', 'Contacted: first conversation done', 'Interested: they want a quote or demo', 'Negotiation: discussing price or terms', 'Won or lost, with the reason they said no'] },
      { type: 'h2', text: 'Always set the next follow-up date' },
      { type: 'p', text: 'Every open lead should have a date for the next call or message. When the date comes, someone gets a reminder. That one habit closes more deals than any script.' },
      { type: 'h2', text: 'Mark hot leads' },
      { type: 'p', text: 'Not every lead is equal. Mark the ones ready to buy as hot so the team calls them first.' },
      { type: 'tip', text: 'Rabbit Growth captures leads from WhatsApp replies, email clicks and AI calls, suggests hot, warm or cold, and reminds the owner on the follow-up date.' },
    ],
    cta: { text: 'Track every lead from first message to sale.', label: 'Start free', to: '/signup?plan=free' },
  },
  {
    slug: 'ai-for-small-business-marketing',
    title: 'Using AI in your marketing, without the hype',
    excerpt: 'AI can write your emails, answer WhatsApp chats and call leads. Here is where it really saves time, and where you still need a person.',
    category: 'AI',
    date: '2026-11-28',
    minutes: 5,
    blocks: [
      { type: 'p', text: 'AI tools are now good enough to do real work for a small business. The trick is to give them the right jobs and the right information.' },
      { type: 'h2', text: 'Where AI saves the most time' },
      { type: 'list', items: ['First drafts of emails, subject lines and social posts', 'Answering common customer questions at night and on holidays', 'Suggesting replies so your team answers faster', 'Calling leads to confirm interest and book a time'] },
      { type: 'h2', text: 'Give it your facts' },
      { type: 'p', text: 'AI writes well but does not know your prices, delivery areas or return policy. Give it your brand voice and business details once, and tell it never to invent offers.' },
      { type: 'h2', text: 'Keep a person in the loop' },
      { type: 'p', text: 'Complaints, refunds, big orders and anything unclear should go to a person. A good AI assistant knows when to hand over.' },
      { type: 'h2', text: 'Check it at the start' },
      { type: 'p', text: 'Read what the AI sends for the first week or two, correct it, and add missing facts. After that, spot checks are usually enough.' },
      { type: 'tip', text: 'Rabbit AI learns your brand voice once, uses it across email, WhatsApp, calls and social, and hands chats to your team when it is unsure.' },
    ],
    cta: { text: 'Try Rabbit AI on any plan, free for 14 days.', label: 'See pricing', to: '/pricing' },
  },
];

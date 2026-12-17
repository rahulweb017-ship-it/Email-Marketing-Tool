import type { LucideIcon } from 'lucide-react';
import { Mail, MessageCircle, Sparkles, Workflow, Users, BarChart3, Share2, Code2, Inbox, PhoneCall, ShoppingBag } from 'lucide-react';

/** Company details shown across the website. Replace the placeholders with your real details. */
export const SITE = {
  name: 'Rabbit Growth',
  tagline: 'The AI-powered all-in-one marketing platform',
  email: 'contact@rabbitgrowth.si',
  salesEmail: 'sales@rabbitgrowth.si',
  hours: 'Monday to Saturday, 10:00 to 19:00 IST',
  /** Cheapest plan (a single module), used in website copy. Keep in step with the plans in super-admin. */
  priceFrom: '₹499',
  trialDays: 14,
  /** The company that owns and sells Rabbit Growth (shown in the footer, About, Contact and policies). */
  company: {
    name: 'Softdeviser',
    website: 'https://www.softdeviser.com',
    /** Registered business address and phones: shown when filled in (payment gateways ask for both). */
    address: [
      'SOHO 316, Cabin No. 1, Third Floor, Block B',
      'VIP Road, Near Medi Square',
      'Ambala Chandigarh Highway Colony',
      'Zirakpur, District SAS Nagar',
      'Punjab 140603, India',
    ],
    phones: ['+91 88474 70616', '+91 83602 84690'],
  },
};

export interface Feature {
  slug: string;
  name: string;
  icon: LucideIcon;
  /** Tailwind gradient stops used for the icon tile and accents */
  gradient: string;
  short: string;
  headline: string;
  description: string;
  highlights: string[];
  details: { title: string; text: string }[];
  /** Planned capabilities, shown with a "Coming soon" badge */
  roadmap?: { title: string; text: string }[];
}

export const FEATURES: Feature[] = [
  {
    slug: 'email-campaigns',
    name: 'Email Campaigns',
    icon: Mail,
    gradient: 'from-brand-500 to-rose-500',
    short: 'Design beautiful emails with drag and drop, then send to the right people at the right time.',
    headline: 'Emails people actually open',
    description:
      'Build professional emails in minutes with a drag-and-drop editor, ready-made templates and your own media library. Schedule campaigns, test subject lines and let the winner send itself.',
    highlights: ['Drag-and-drop editor', 'AI email writer', 'AI subject lines', 'Send-time optimisation', 'A/B testing with auto-winner'],
    details: [
      { title: 'AI email writer', text: 'Describe your offer in a sentence and Rabbit AI drafts the whole email in your brand voice, ready to edit in the editor.' },
      { title: 'AI subject lines', text: 'Get five subject lines with a score and a reason for each, then send the best two into an A/B test.' },
      { title: 'Drag-and-drop editor', text: 'Headers, hero banners, images, buttons, columns, video thumbnails and footers. Double-click any text to edit it.' },
      { title: 'Media library', text: 'Upload images, videos and PDFs once and reuse them in every email. Paste or drag files straight in.' },
      { title: 'A/B testing', text: 'Test two subject lines or designs on a sample. The better version goes to everyone else automatically.' },
      { title: 'Personalisation', text: 'Insert names, custom fields and unsubscribe links so every email feels written for one person.' },
      { title: 'Scheduling', text: 'Pick a date and time and the campaign goes out on its own, with live progress while it sends.' },
      { title: 'Send-time optimisation', text: 'Each contact receives your email at the hour they usually open it, based on their own open history.' },
      { title: 'AI campaign insights', text: 'A plain-language summary after every campaign: what worked, what did not and what to try next.' },
    ],
  },
  {
    slug: 'whatsapp',
    name: 'WhatsApp Marketing',
    icon: MessageCircle,
    gradient: 'from-orange-500 to-red-600',
    short: 'Campaigns, chatbots, a team inbox and payment links, on the app your customers already use.',
    headline: 'Sell, support and follow up on WhatsApp',
    description:
      'Connect the official WhatsApp Business (Meta Cloud) API or link a number with a QR code. Send campaigns with safe pacing, answer chats as a team, let chatbots and Rabbit AI handle common questions, and collect payments right inside the chat.',
    highlights: ['Official Meta Cloud API or QR', 'Shared team inbox', 'No-code chatbots', 'AI replies 24/7', 'UPI and Razorpay payment links'],
    details: [
      { title: 'Two ways to connect', text: 'Use the official Meta Cloud API with approved templates, or link an existing number by scanning a QR code.' },
      { title: 'Safe bulk campaigns', text: 'Messages go out with natural gaps, daily warm-up limits and quiet hours. Sending pauses by itself if a number is logged out or starts failing.' },
      { title: 'Team inbox', text: 'Every chat in one place. Assign chats to teammates, leave private notes and reply in seconds with saved replies.' },
      { title: 'No-code chatbots', text: 'Draw a menu bot on a canvas: buttons, images, tags and list sign-ups, with a hand-over to a person whenever it is needed.' },
      { title: 'Keyword replies', text: 'Reply instantly to words like "price", "menu" or "location" with the message you set once.' },
      { title: 'AI replies', text: 'Rabbit AI answers from your products, prices and FAQs, day and night, and passes tricky chats to your team.' },
      { title: 'Payment links', text: 'Send a Razorpay or UPI payment link inside the chat. Paid chats are marked automatically and can get a thank-you message.' },
      { title: 'Click-to-chat links and QR codes', text: 'Short links, QR codes for your shop counter and a chat button for your website, with clicks counted.' },
      { title: 'Consent first', text: 'Campaigns reach only people who opted in. Anyone who replies STOP is removed straight away.' },
      { title: 'Delivery reports', text: 'Sent, delivered, read, replied and failed for every campaign, live as it sends.' },
    ],
  },
  {
    slug: 'ai-calling',
    name: 'AI Calling',
    icon: PhoneCall,
    gradient: 'from-rose-600 to-fuchsia-700',
    short: 'AI agents that call your leads and answer your phone in Hindi, English, Tamil, Telugu and Kannada.',
    headline: 'An AI calling team that speaks your customer\u2019s language',
    description:
      'Create an AI voice agent, tell it about your business and what to ask, and let it call your leads or answer incoming calls. It talks naturally, including Hinglish, sends WhatsApp messages during the call, and writes a summary and next step for your team after every call.',
    highlights: ['Hindi, English, Tamil, Telugu, Kannada', 'Outbound campaigns and inbound calls', 'Hands over to a person', 'Call summaries and outcomes', 'Updates your leads automatically'],
    details: [
      { title: 'Indian languages', text: 'Agents speak Hindi (including Hinglish), Indian English, Tamil, Telugu and Kannada, and switch when the caller does.' },
      { title: 'Calling campaigns', text: 'Call a list or segment within the hours you choose. People who were busy or did not answer are tried again later.' },
      { title: 'Answers your phone', text: 'Connect a number and the agent picks up incoming calls, answers questions and books the next step.' },
      { title: 'Hands over to a person', text: 'When a caller asks for a person, the agent transfers the call or schedules a call-back.' },
      { title: 'WhatsApp during the call', text: 'The agent can send your brochure, price list or location on WhatsApp while the caller is still on the line.' },
      { title: 'Summary after every call', text: 'Read a short summary, the outcome and the details the agent collected, such as budget or city, with the full transcript.' },
      { title: 'Leads updated for you', text: 'Interested callers become hot leads, and people who are not interested or asked not to be called are marked automatically.' },
      { title: 'Your own phone numbers', text: 'Use Plivo or Twilio numbers. You can also test any agent from your browser before it calls anyone.' },
    ],
  },
  {
    slug: 'online-stores',
    name: 'Online Stores',
    icon: ShoppingBag,
    gradient: 'from-amber-500 to-red-500',
    short: 'Shopify and WooCommerce: confirm COD orders and recover abandoned carts on WhatsApp.',
    headline: 'Fewer fake COD orders. More recovered carts.',
    description:
      'Connect your Shopify or WooCommerce store in minutes. Every cash-on-delivery order gets a WhatsApp message asking the customer to confirm or cancel, and shoppers who leave without paying get friendly reminders with a link back to their cart.',
    highlights: ['Shopify and WooCommerce', 'COD confirm or cancel on WhatsApp', 'Abandoned cart reminders', 'Answers written back to your store'],
    details: [
      { title: 'COD confirmation', text: 'A WhatsApp message with Confirm and Cancel buttons goes out for every cash-on-delivery order, so you stop shipping orders nobody wants.' },
      { title: 'Back in your store', text: 'The customer\u2019s answer is written back to the order as a Shopify tag or a WooCommerce note, ready for your shipping team.' },
      { title: 'Abandoned carts', text: 'Shoppers who leave without paying get up to a few reminders, timed by you, with a link straight back to their cart.' },
      { title: 'Your words, their details', text: 'Messages fill in the customer\u2019s name, order number, items and total automatically.' },
      { title: 'Easy, secure connection', text: 'Paste one webhook link into your store. Every update from the store is signature-checked.' },
      { title: 'Results you can see', text: 'See how many orders were confirmed or cancelled and how many carts came back.' },
    ],
  },
  {
    slug: 'ai-assistant',
    name: 'Rabbit AI',
    icon: Sparkles,
    gradient: 'from-rose-500 to-pink-600',
    short: 'AI in every channel: it writes your campaigns, replies on WhatsApp, makes calls and qualifies leads.',
    headline: 'AI in every part of your marketing',
    description:
      'Rabbit AI learns your brand voice once and uses it everywhere. It writes emails, subject lines, social posts and WhatsApp messages, suggests replies in the inbox and answers customers around the clock. When it is unsure, it hands the chat to a person.',
    highlights: ['AI marketing copilot', 'AI email and post writer', 'AI image generation', '24/7 WhatsApp replies', 'AI voice calls', 'Lead qualification'],
    details: [
      { title: 'AI marketing copilot', text: 'Ask "how did last month go?" or "help me win back quiet customers" and get answers from your real numbers, plus campaign, segment and automation drafts you create with one click.' },
      { title: 'Brand voice', text: 'Describe your business, products, audience and tone once. Every AI feature writes like your brand.' },
      { title: 'AI email writer', text: 'Turn a one-line brief into a complete email inside the drag-and-drop editor, then rewrite or shorten any text.' },
      { title: 'Subject line generator', text: 'Five subject lines with a score and a reason for each, ready to use or A/B test.' },
      { title: 'Social post writer', text: 'Write once and get versions sized for X, Facebook and LinkedIn, with hashtags.' },
      { title: 'AI image generation', text: 'Describe a banner or post image and Rabbit AI creates it in your chosen style, saved straight to your media library.' },
      { title: 'Lead qualification', text: 'Every new lead is scored, summarised and given a ready-to-send follow-up that asks for what is still missing.' },
      { title: 'Predictive scoring', text: 'Each contact gets a churn risk and a likelihood to engage, so you can target win-back campaigns before customers drift away.' },
      { title: 'Segment builder', text: 'Describe an audience in plain words and get segment rules you can check and save, with a live contact count.' },
      { title: 'Automation builder', text: 'Describe a customer journey and get a draft workflow on the canvas, with every email already written.' },
      { title: 'Campaign insights', text: 'Every sent campaign explained in plain language, compared with your previous results.' },
      { title: 'Smart inbox', text: 'WhatsApp conversations labelled by topic and mood, with hot leads flagged for your team.' },
      { title: 'WhatsApp replies', text: 'Draft WhatsApp messages, get reply suggestions in the inbox and let the bot answer common questions 24/7.' },
      { title: 'AI voice agents', text: 'AI agents call your leads and answer your phone in five Indian languages, then summarise every call.' },
      { title: 'Teach the AI', text: 'Add your products, prices, policies and FAQs. The AI answers from your information, not guesses.' },
      { title: 'Knows when to stop', text: 'Sensitive or unclear chats are flagged for a person, and reply limits keep the bot from over-messaging.' },
      { title: 'Monthly AI credits', text: 'Every plan includes AI credits, and you can see exactly how many you have used this month.' },
    ],
  },
  {
    slug: 'leads',
    name: 'Leads & Pipeline',
    icon: Inbox,
    gradient: 'from-red-600 to-amber-500',
    short: 'Every enquiry from WhatsApp, calls, email, your website and ads in one sales pipeline.',
    headline: 'Never lose a lead again',
    description:
      'Leads from every channel land in one pipeline. Mark a lead from any chat, contact or campaign in one click, move it from new to won, and let Rabbit AI score it, explain what the customer wants and draft your follow-up.',
    highlights: ['Pipeline from new to won', 'Hot, warm and cold', 'Captured automatically', 'Follow-up reminders', 'Lead automations'],
    details: [
      { title: 'A simple pipeline', text: 'New, contacted, interested, negotiation, then won or lost, with the reason why a deal was lost.' },
      { title: 'Mark leads anywhere', text: 'Turn a WhatsApp chat, a contact or everyone who replied to a campaign into leads in one click.' },
      { title: 'Captured automatically', text: 'Campaign replies, WhatsApp button taps, first email clicks and AI calls can create leads on their own.' },
      { title: 'Hot, warm or cold', text: 'Rabbit AI suggests how warm a lead is. Once your team sets it, the AI never overrides them.' },
      { title: 'Owners and reminders', text: 'Give every lead an owner and a follow-up date. Owners are reminded when it is time to call.' },
      { title: 'Lead automations', text: 'When a lead is created, turns hot or reaches a stage, start an automation that emails or WhatsApps them.' },
      { title: 'Website, ads and forms', text: 'Send leads from your website, Zapier, Make or ad forms to your private lead webhook.' },
      { title: 'Full timeline', text: 'Every stage change, note, message and call for a lead, in one history.' },
    ],
    roadmap: [
      { title: 'Direct lead ads', text: 'Connect Facebook, Instagram and Google lead ads directly, without Zapier or Make.' },
      { title: 'Social messages', text: 'Instagram and Facebook messages arriving in the leads inbox.' },
    ],
  },
  {
    slug: 'automation',
    name: 'Automation',
    icon: Workflow,
    gradient: 'from-amber-500 to-orange-600',
    short: 'Build welcome series, follow-ups and reminders on email and WhatsApp once, then let them run.',
    headline: 'Marketing that runs while you sleep',
    description:
      'Draw your customer journeys on a visual canvas. Choose a trigger, add waits, conditions and messages, and every new contact follows the path automatically.',
    highlights: ['Visual journey builder', 'Email and WhatsApp steps', 'AI automation builder', 'Lead triggers'],
    details: [
      { title: 'Visual builder', text: 'Drag steps onto a canvas and connect them. See the whole journey at a glance.' },
      { title: 'AI automation builder', text: 'Describe a journey in plain words and Rabbit AI drafts it on the canvas, emails included, ready for you to review.' },
      { title: 'Smart triggers', text: 'Start people from a list or segment, then move them forward after each step or when they open or click an email.' },
      { title: 'Waits and conditions', text: 'Wait hours or days, then take a different path for people who did or did not open or click, or by contact details.' },
      { title: 'Email and WhatsApp', text: 'Mix email and WhatsApp messages in the same journey. WhatsApp steps follow the same safe pacing and opt-outs.' },
      { title: 'Lead triggers', text: 'Start a journey when a lead is created, turns hot or moves to a new stage in your pipeline.' },
      { title: 'Welcome series', text: 'Greet new subscribers with a sequence that introduces your brand step by step.' },
      { title: 'Double opt-in', text: 'Confirm new subscribers by email to keep your list clean and compliant.' },
      { title: 'Always on', text: 'Automations are checked every 30 seconds, so the next step is never late.' },
    ],
  },
  {
    slug: 'contacts-segments',
    name: 'Contacts & Segments',
    icon: Users,
    gradient: 'from-brand-600 to-red-800',
    short: 'Import any spreadsheet, keep contacts tidy and target exactly the right audience.',
    headline: 'Know every customer',
    description:
      'Import contacts from any CSV, even messy ones. Keep email-only, phone-only or both, add your own fields and group people into segments that update themselves.',
    highlights: ['Smart CSV import', 'Email or phone contacts', 'Predictive scoring', 'Dynamic segments'],
    details: [
      { title: 'Smart CSV import', text: 'Columns are matched automatically and common mistakes in emails and phone numbers are fixed for you.' },
      { title: 'Email or phone', text: 'Keep contacts with an email, a phone number or both, ready for email and WhatsApp.' },
      { title: 'Custom fields', text: 'Store anything you need, such as city, plan or birthday, and use it in messages and segments.' },
      { title: 'Engagement scoring', text: 'Every contact gets a score based on opens and clicks, refreshed every hour.' },
      { title: 'Predictive scoring', text: 'See each contact\'s churn risk and how likely they are to engage next, and segment on them to win people back before they drift away.' },
      { title: 'Dynamic segments', text: 'Filter by details, tags, engagement and recent activity. The segment updates itself as contacts change.' },
      { title: 'AI segment builder', text: 'Type "engaged contacts who haven\'t opened in 60 days" and Rabbit AI builds the rules for you.' },
      { title: 'Consent records', text: 'Track who agreed to what and when, including blocked and unsubscribed contacts.' },
    ],
  },
  {
    slug: 'analytics',
    name: 'Analytics',
    icon: BarChart3,
    gradient: 'from-pink-500 to-rose-600',
    short: 'See opens, clicks and replies in real time and compare campaigns side by side.',
    headline: 'Every result, clearly explained',
    description:
      'Track opens, clicks, bounces and unsubscribes for every campaign. Compare campaigns side by side and find out which links and messages work best.',
    highlights: ['Live campaign stats', 'AI campaign insights', 'Click tracking', 'Campaign comparison'],
    details: [
      { title: 'Live stats', text: 'Numbers refresh every 30 seconds while a campaign is sending.' },
      { title: 'Click tracking', text: 'See which links were clicked and by whom. Tracking links are signed so they cannot be faked.' },
      { title: 'Compare campaigns', text: 'Put campaigns side by side to see what changed and what worked.' },
      { title: 'Contact timeline', text: 'Open any contact to see every email, click and message in one history.' },
      { title: 'WhatsApp reports', text: 'Sent, delivered, read and replied for every WhatsApp campaign.' },
      { title: 'Call outcomes', text: 'Answered, interested, call-back and not-interested counts for every AI calling campaign.' },
      { title: 'Social metrics', text: 'Likes, shares and reach for scheduled social posts, updated every 30 minutes.' },
      { title: 'AI campaign insights', text: 'Results explained in plain language, with clear suggestions for your next campaign.' },
    ],
  },
  {
    slug: 'social-media',
    name: 'Social Publishing',
    icon: Share2,
    gradient: 'from-orange-600 to-brand-600',
    short: 'Plan and schedule posts for X, Facebook and LinkedIn from the same place.',
    headline: 'All your social posts, one calendar',
    description:
      'Write a post once, pick your channels and schedule it. A content calendar shows everything planned, and results come back into the same dashboard.',
    highlights: ['X, Facebook, LinkedIn', 'AI post writer', 'Post scheduling', 'Content calendar'],
    details: [
      { title: 'AI post writer', text: 'Describe the post and Rabbit AI writes a version for each channel, sized to its character limit.' },
      { title: 'AI images', text: 'Create post images from a short description in the media library, in square, banner or portrait shapes.' },
      { title: 'Connect your accounts', text: 'Link X (Twitter), Facebook and LinkedIn securely with their official sign-in.' },
      { title: 'Compose once', text: 'Write one post and publish it to several channels at the same time.' },
      { title: 'Schedule ahead', text: 'Queue posts for the best time and let them publish automatically.' },
      { title: 'Content calendar', text: 'See every planned post in a calendar and move things around easily.' },
      { title: 'Engagement metrics', text: 'Likes, shares and reach come back into the same dashboard.' },
    ],
  },
  {
    slug: 'developers',
    name: 'API & Transactional',
    icon: Code2,
    gradient: 'from-red-700 to-rose-900',
    short: 'Send order and account emails through an API, with webhooks and your own domain.',
    headline: 'Built for developers too',
    description:
      'Send receipts, password resets and alerts through a simple API. Connect your own SMTP, SendGrid or Amazon SES, sign mail with DKIM and get webhook events back.',
    highlights: ['Transactional email API', 'API keys', 'Outgoing webhooks', 'SMTP, SendGrid, SES'],
    details: [
      { title: 'Transactional API', text: 'Trigger order confirmations and other one-to-one emails from your own app.' },
      { title: 'API keys', text: 'Create keys per integration and revoke them whenever you need to.' },
      { title: 'Webhooks', text: 'Get notified about sends, opens, clicks, bounces, new contacts and unsubscribes in your own systems.' },
      { title: 'Your sending setup', text: 'Use SMTP, SendGrid or Amazon SES, with DKIM signing for better inbox placement.' },
      { title: 'Signup forms', text: 'Embed forms on your website that add new subscribers straight to a list.' },
      { title: 'Multi-team ready', text: 'Every organisation’s data is kept separate, with plans and limits per team.' },
    ],
  },
];

export const ENQUIRY_INTERESTS: { value: string; label: string }[] = [
  { value: 'email_campaigns', label: 'Email campaigns' },
  { value: 'whatsapp', label: 'WhatsApp marketing' },
  { value: 'ai_assistant', label: 'Rabbit AI features' },
  { value: 'automation', label: 'Automation' },
  { value: 'social_media', label: 'Social publishing' },
  { value: 'transactional', label: 'Transactional email / API' },
  { value: 'analytics', label: 'Analytics' },
  { value: 'templates', label: 'Email templates' },
  { value: 'ai_calling', label: 'AI calling' },
  { value: 'leads', label: 'Leads and sales pipeline' },
  { value: 'stores', label: 'Shopify / WooCommerce' },
];

/** Features on the roadmap, shown on the home page with a "Coming soon" badge. */
export const AI_ROADMAP: { title: string; text: string }[] = [
  { title: 'Direct lead ads', text: 'Facebook, Instagram and Google lead ads flowing straight into your pipeline, without Zapier or Make.' },
  { title: 'Social messages inbox', text: 'Instagram and Facebook messages answered from the same inbox as WhatsApp.' },
  { title: 'AI lead follow-up on autopilot', text: 'Rabbit AI greets every new lead on WhatsApp within seconds and asks the qualifying questions for you.' },
];

/** Screenshot of the app. Taken with made-up sample data (a fictional shop), never a real customer's account. */
export interface Screenshot {
  src: string;
  alt: string;
  /** Short label shown in the browser frame's address bar */
  label: string;
}

export const SCREENS = {
  dashboard: { src: '/site/screens/dashboard.jpg', alt: 'Rabbit Growth dashboard with emails, WhatsApp, calls and leads at a glance', label: 'Dashboard' },
  campaigns: { src: '/site/screens/campaigns.jpg', alt: 'Email campaigns list with sent, opened and clicked counts', label: 'Email campaigns' },
  whatsapp: { src: '/site/screens/whatsapp-inbox.jpg', alt: 'WhatsApp team inbox with a customer chat, assignment and notes', label: 'WhatsApp inbox' },
  aiCall: { src: '/site/screens/ai-call.jpg', alt: 'AI call summary with the transcript and the details the AI picked up', label: 'AI call summary' },
  leads: { src: '/site/screens/leads.jpg', alt: 'Leads pipeline board from new to won', label: 'Leads pipeline' },
} satisfies Record<string, Screenshot>;

/** Which screenshot each feature shows. Features without one keep their icon card. */
export const FEATURE_SCREENS: Record<string, Screenshot> = {
  'email-campaigns': SCREENS.campaigns,
  whatsapp: SCREENS.whatsapp,
  'online-stores': SCREENS.whatsapp,
  'ai-calling': SCREENS.aiCall,
  leads: SCREENS.leads,
  'ai-assistant': SCREENS.dashboard,
  analytics: SCREENS.dashboard,
};

export interface Testimonial {
  quote: string;
  name: string;
  role: string;
  company: string;
  /** Optional photo or logo, e.g. /site/customers/acme.png */
  photo?: string;
}

/**
 * Real customer quotes only, each added with the customer's permission.
 * The testimonials section on the home page stays hidden while this list is empty.
 */
export const TESTIMONIALS: Testimonial[] = [];

/** Keyword landing pages (content comes from the API: /api/v1/public/landing/:slug). */
export const SOLUTIONS: { slug: string; label: string }[] = [
  { slug: 'indiamart-lead-management', label: 'IndiaMART lead management' },
  { slug: 'pharma-crm', label: 'Pharma CRM (PCD franchise)' },
  { slug: 'payment-reminder-software', label: 'Payment reminders' },
  { slug: 'whatsapp-marketing-software', label: 'WhatsApp marketing' },
  { slug: 'email-marketing-software', label: 'Email marketing' },
  { slug: 'ai-calling-software', label: 'AI calling' },
];

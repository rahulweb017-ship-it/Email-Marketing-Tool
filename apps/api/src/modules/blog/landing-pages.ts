// Keyword landing pages (docs/seo/keyword-map.md, section A). One source for the website page,
// its SEO tags, structured data and the plain-HTML copy search engines read.
// Only describe what the product really does; no claims about other companies.

export interface LandingPage {
  slug: string;
  keyword: string;
  title: string;          // <title>, under 60 characters where possible
  description: string;    // meta description, under 155 characters
  eyebrow: string;
  h1: string;
  intro: string;
  screen: 'whatsapp' | 'leads' | 'campaigns' | 'dashboard';
  stats: { value: string; label: string }[];
  pains: { title: string; text: string }[];
  steps: { title: string; text: string }[];
  features: { title: string; text: string }[];
  audience: string[];
  faq: { q: string; a: string }[];
  related: string[]; // other landing slugs
  feature: string;   // /features/<slug> for more detail
}

export const LANDING_PAGES: LandingPage[] = [
  {
    slug: 'indiamart-lead-management',
    keyword: 'indiamart lead management software',
    title: 'IndiaMART Lead Management Software | Auto Reply & CRM',
    description: 'Import IndiaMART leads every 5 minutes, reply on WhatsApp in seconds, share leads between salespeople and follow up automatically. Free 14-day trial.',
    eyebrow: 'IndiaMART lead management',
    h1: 'Reply to every IndiaMART lead before your competitors do',
    intro: 'Rabbit Growth pulls your IndiaMART enquiries every 5 minutes, sends each buyer a WhatsApp reply straight away, gives the lead to the next salesperson and keeps following up until they answer. No more leads lost in the IndiaMART app or a forgotten Excel sheet.',
    screen: 'leads',
    stats: [{ value: '5 min', label: 'New leads pulled automatically' }, { value: 'Seconds', label: 'First WhatsApp reply' }, { value: 'Day 1, 3, 7, 15', label: 'Follow-ups until they reply' }],
    pains: [
      { title: 'The first reply wins', text: 'The same buyer enquires with several suppliers. Whoever answers first, with prices on WhatsApp, usually gets the call back.' },
      { title: 'Leads sit unread', text: 'Enquiries come in at night, on Sundays and while the team is busy. By the time someone looks, the buyer has moved on.' },
      { title: 'Nobody follows up', text: 'Most buyers need several follow-ups. Without reminders, salespeople call once and the lead is forgotten.' },
    ],
    steps: [
      { title: 'Connect IndiaMART', text: 'Paste your IndiaMART CRM key in Leads. We check it and pull your recent enquiries straight away, then every 5 minutes.' },
      { title: 'Instant WhatsApp reply', text: 'Each new buyer gets your WhatsApp message in seconds, with your product list, catalogue or a question about their need.' },
      { title: 'Shared fairly, rated by AI', text: 'Leads go to your salespeople in turn. AI reads the enquiry, rates it hot, warm or cold, answers your questions and flags junk.' },
      { title: 'Follow-ups that stop on reply', text: 'Messages go out on day 1, 3, 7 and 15. The moment the buyer replies or you mark them interested, the follow-ups stop.' },
    ],
    features: [
      { title: 'Every enquiry in one pipeline', text: 'New, contacted, interested, negotiation, won and lost, with the full IndiaMART message, product and city on each lead.' },
      { title: 'Duplicate check', text: 'The same buyer enquiring twice goes to the same open lead, so two salespeople never call the same person.' },
      { title: 'AI calling', text: 'Optionally, an AI agent calls new leads in Hindi or English between 9 am and 8 pm and writes down their answers.' },
      { title: 'Team inbox on WhatsApp', text: 'Replies land in a shared WhatsApp inbox. Assign chats, add private notes and use saved replies.' },
      { title: 'Reports', text: 'See leads per day, reply time, who is following up and how many turned into orders.' },
      { title: 'Other portals and forms', text: 'TradeIndia, JustDial, your website form and Facebook leads can come in through a lead webhook into the same pipeline.' },
    ],
    audience: ['Pharma PCD franchise and third-party manufacturers', 'Manufacturers and exporters', 'Wholesalers and distributors', 'Industrial suppliers and machinery sellers', 'Chemical, packaging and textile companies'],
    faq: [
      { q: 'How does Rabbit Growth get my IndiaMART leads?', a: 'Through IndiaMART\'s official CRM integration. You generate a CRM key in your IndiaMART seller account and paste it into Rabbit Growth. New enquiries are pulled every 5 minutes, which is as often as IndiaMART allows.' },
      { q: 'Do I need a paid IndiaMART plan?', a: 'The CRM key is available to IndiaMART paid sellers. If you can see the CRM or Lead Manager API option in your IndiaMART account, you can connect it.' },
      { q: 'Can the first reply go out on WhatsApp automatically?', a: 'Yes. Choose the WhatsApp number and the message (or an approved template on the official WhatsApp API), and every new lead gets it within seconds, day or night.' },
      { q: 'How are leads shared between salespeople?', a: 'In turn: each new lead goes to the next person on your list, and they get a notification. You can change the owner of any lead at any time.' },
      { q: 'Will it work with TradeIndia or JustDial?', a: 'Leads from other portals, forms and ads can be sent to Rabbit Growth\'s lead webhook and go through the same instant reply and follow-up. IndiaMART is connected directly.' },
    ],
    related: ['pharma-crm', 'whatsapp-marketing-software', 'ai-calling-software'],
    feature: 'leads',
  },
  {
    slug: 'pharma-crm',
    keyword: 'crm for pcd pharma franchise',
    title: 'CRM for PCD Pharma Franchise & Third-Party Manufacturing',
    description: 'Pharma CRM for PCD franchise and third-party companies: IndiaMART leads, instant WhatsApp reply, AI qualification and day 1, 3, 7, 15 follow-ups.',
    eyebrow: 'Pharma CRM',
    h1: 'The CRM built for PCD pharma franchise and third-party companies',
    intro: 'Turn IndiaMART and website enquiries into franchise partners and manufacturing orders. Rabbit Growth replies on WhatsApp in seconds, asks the questions you always ask, sorts serious buyers from time-wasters and follows up on day 1, 3, 7 and 15.',
    screen: 'leads',
    stats: [{ value: '4', label: 'Ready-made follow-up messages' }, { value: '24×7', label: 'Instant replies, even on Sundays' }, { value: 'Hindi + English', label: 'AI calls to new enquiries' }],
    pains: [
      { title: 'Lots of enquiries, few real partners', text: 'Many PCD enquiries are students, job seekers or people just collecting price lists. Your team wastes hours calling them.' },
      { title: 'Distributors want answers fast', text: 'A pharmacist looking for monopoly rights in their district will sign with whoever sends the product list and terms first.' },
      { title: 'Follow-up depends on one person', text: 'When the sales manager is busy or on leave, leads go cold and nobody knows who was called.' },
    ],
    steps: [
      { title: 'Leads come in by themselves', text: 'Connect IndiaMART (pulled every 5 minutes) and your website form. Every enquiry lands in one pipeline.' },
      { title: 'Instant reply with your product list', text: 'A WhatsApp message goes out in seconds with your division, product range and a link to your catalogue.' },
      { title: 'The right questions, answered', text: 'AI reads each enquiry and the replies, and fills in what you need: district, investment budget, current business, drug licence and the products they want.' },
      { title: 'Pharma follow-up sequence', text: 'Day 1, 3, 7 and 15 messages are ready to use. They stop as soon as the buyer replies or your team marks them interested.' },
    ],
    features: [
      { title: 'Pharma questions built in', text: 'District or city, investment, existing business, drug licence and product interest are captured on every lead.' },
      { title: 'Junk filter', text: 'AI flags enquiries that are not buyers (job seekers, students, wrong numbers) and can move them out of the way automatically.' },
      { title: 'Hot, warm and cold', text: 'Each lead is rated so your team calls the serious partners first. A person\'s rating always overrides the AI.' },
      { title: 'Fair lead sharing', text: 'Leads go to your sales team in turn, with notifications and follow-up reminders on the dates they set.' },
      { title: 'Payment reminders', text: 'Upload outstanding bills from distributors and send polite WhatsApp reminders with a UPI payment link before and after the due date.' },
      { title: 'Campaigns to your network', text: 'Send new launches, schemes and price changes to all your distributors on WhatsApp or email.' },
    ],
    audience: ['PCD pharma franchise companies', 'Third-party (contract) pharma manufacturers', 'Ayurvedic and nutraceutical brands', 'Veterinary and derma divisions', 'Pharma distributors and C&F agents'],
    faq: [
      { q: 'What is a pharma CRM?', a: 'A pharma CRM is software that keeps every enquiry from distributors, franchise partners and third-party clients in one place, with who is following up, what they asked and what happens next. Rabbit Growth adds instant WhatsApp replies, AI qualification and automatic follow-ups.' },
      { q: 'Is the follow-up sequence ready for pharma?', a: 'Yes. Choose "Use pharma follow-ups" and you get messages for day 1, 3, 7 and 15 written for PCD franchise enquiries. You can edit every message.' },
      { q: 'Can it tell me which enquiries are serious?', a: 'AI reads the enquiry and any replies, rates the lead hot, warm or cold, answers your questions (district, investment, licence) and can mark obvious junk as lost.' },
      { q: 'Does it work with IndiaMART?', a: 'Yes. Paste your IndiaMART CRM key and enquiries are imported every 5 minutes, then replied to and followed up automatically.' },
      { q: 'How much does it cost?', a: 'Plans start with a free plan; WhatsApp and lead automation are on Starter at Rs 1,999 a month and above. Every paid plan has a 14-day free trial.' },
    ],
    related: ['indiamart-lead-management', 'payment-reminder-software', 'whatsapp-marketing-software'],
    feature: 'leads',
  },
  {
    slug: 'payment-reminder-software',
    keyword: 'payment reminder software india',
    title: 'Payment Reminder Software India | WhatsApp & UPI Link',
    description: 'Upload your outstanding bills and send automatic WhatsApp payment reminders with a UPI or Razorpay link, before and after the due date. Get paid faster.',
    eyebrow: 'Payment reminders',
    h1: 'Get paid on time with automatic WhatsApp payment reminders',
    intro: 'Upload your outstanding bills from Tally, Excel or any sheet. Rabbit Growth sends each customer a polite WhatsApp reminder with a UPI or Razorpay payment link, a few days before the due date and again after it, until the bill is paid.',
    screen: 'whatsapp',
    stats: [{ value: '-3 to +15', label: 'Days around the due date' }, { value: '10:00 IST', label: 'Reminders sent at a polite time' }, { value: 'UPI + Razorpay', label: 'Pay links in every message' }],
    pains: [
      { title: 'Chasing payments is awkward', text: 'Nobody likes calling customers about money, so reminders get delayed and the outstanding list keeps growing.' },
      { title: 'Manual reminders are missed', text: 'Sending messages one by one from a phone works for 10 bills, not for 200.' },
      { title: 'Paying is not easy enough', text: 'If the customer has to ask for your bank details, they put it off. A pay link in the message gets paid sooner.' },
    ],
    steps: [
      { title: 'Upload your bills', text: 'Upload a sheet with customer name, phone, invoice number, amount and due date. Any common column names and Indian dates work. The same invoice number updates the bill.' },
      { title: 'Choose your days', text: 'For example 3 days before, on the due date, and 3, 7 and 15 days after. Reminders go out at 10:00 in the morning.' },
      { title: 'Customers pay from the message', text: 'Each reminder carries the amount, invoice number and a UPI or Razorpay payment link.' },
      { title: 'Paid bills stop by themselves', text: 'When a Razorpay link is paid, the bill closes and the reminders stop. UPI payments are marked paid with one click.' },
    ],
    features: [
      { title: 'Works with any sheet', text: 'Export outstanding from Tally, Busy, Vyapar or Excel and upload it as CSV. Or add bills by hand.' },
      { title: 'Official or QR WhatsApp', text: 'Use an approved template on the official WhatsApp API, or a plain message on a QR-linked number.' },
      { title: 'STOP is respected', text: 'If a customer replies STOP, their reminders pause. You can pause or resume any bill yourself.' },
      { title: 'AI call for long overdue bills', text: 'Optionally, an AI agent calls customers when a bill is a set number of days overdue.' },
      { title: 'Clear status', text: 'See open, due today, overdue and paid amounts at a glance, with every reminder sent.' },
      { title: 'Thank-you message', text: 'When a payment link is paid, the customer can get an automatic thank-you on WhatsApp.' },
    ],
    audience: ['Distributors and wholesalers', 'Pharma companies collecting from distributors', 'Schools and coaching institutes (fees)', 'CA firms and consultants', 'Gyms, clinics and service businesses', 'Manufacturers with credit customers'],
    faq: [
      { q: 'How do automatic payment reminders work?', a: 'You upload your unpaid bills with the customer\'s phone, amount and due date. Rabbit Growth sends a WhatsApp reminder on the days you choose, with a payment link, and stops when the bill is paid, paused or cancelled.' },
      { q: 'Which payment links can I use?', a: 'A UPI link (your UPI ID, opens any UPI app) or a Razorpay payment link if you connect your Razorpay account. Razorpay payments close the bill automatically.' },
      { q: 'Can I upload bills from Tally?', a: 'Yes. Export your outstanding list to Excel or CSV and upload it. The app recognises common column names and Indian day-first dates.' },
      { q: 'Will customers be annoyed?', a: 'Reminders go out at 10 am on the days you pick, missed days are combined into one message, and anyone who replies STOP is paused. Polite, well-timed reminders get paid faster without hurting relationships.' },
      { q: 'Do I need the official WhatsApp Business API?', a: 'No. You can use a QR-linked WhatsApp number. On the official API, you need an approved "Utility" template for the reminder.' },
    ],
    related: ['whatsapp-marketing-software', 'pharma-crm', 'ai-calling-software'],
    feature: 'whatsapp',
  },
  {
    slug: 'whatsapp-marketing-software',
    keyword: 'whatsapp marketing software india',
    title: 'WhatsApp Marketing Software India | Bulk WhatsApp & API',
    description: 'Send bulk WhatsApp campaigns safely, reply from a shared team inbox, use AI replies, payment links and reminders. Official WhatsApp API or QR. Free trial.',
    eyebrow: 'WhatsApp marketing software',
    h1: 'WhatsApp marketing software for Indian businesses',
    intro: 'Send campaigns to your customers on WhatsApp, answer every chat from one team inbox, let AI reply when you are busy, and collect payments with UPI links. Use the official WhatsApp Business API or link your existing number with a QR code.',
    screen: 'whatsapp',
    stats: [{ value: 'Official API + QR', label: 'Both kinds of numbers' }, { value: 'Team inbox', label: 'Many people, one number' }, { value: 'Rs 999', label: 'WhatsApp module from, per month' }],
    pains: [
      { title: 'Broadcast lists are too small', text: 'The WhatsApp Business app limits broadcasts and only reaches people who saved your number.' },
      { title: 'Numbers get banned', text: 'Sending hundreds of messages at once from a normal number is the fastest way to lose it.' },
      { title: 'One phone, many staff', text: 'When the whole team shares one phone, chats are missed and nobody knows who replied.' },
    ],
    steps: [
      { title: 'Connect your number', text: 'Use the official Meta WhatsApp Cloud API with approved templates, or link a number by scanning a QR code.' },
      { title: 'Import contacts', text: 'Upload any sheet. Phone numbers are cleaned to the right format and people who said STOP are always left out.' },
      { title: 'Send a campaign', text: 'Pick a template or message, personalise it with names and fields, and send. Sends are paced and warmed up to protect your number.' },
      { title: 'Reply and sell', text: 'Answers land in the shared inbox. Assign chats, use saved replies, let AI answer, and send payment links.' },
    ],
    features: [
      { title: 'Safe bulk sending', text: 'Gaps between messages, a daily warm-up limit, quiet hours and auto-pause on errors keep QR numbers safe.' },
      { title: 'Shared team inbox', text: 'Every chat in one place, with assignment, private notes and /shortcut saved replies.' },
      { title: 'AI replies', text: 'AI answers common questions from your business details and hands over to a person when needed.' },
      { title: 'Payment links and reminders', text: 'Send UPI or Razorpay links in chat, and automatic payment reminders for outstanding bills.' },
      { title: 'Shopify and WooCommerce', text: 'COD order confirmation and abandoned-cart reminders on WhatsApp for online stores.' },
      { title: 'Click-to-WhatsApp links and API', text: 'Short links, a website chat widget, and an API to send messages from your own software.' },
    ],
    audience: ['Retail shops and showrooms', 'D2C and Shopify brands', 'Clinics and diagnostic centres', 'Coaching institutes and schools', 'Real estate and travel agents', 'Distributors and manufacturers'],
    faq: [
      { q: 'What is WhatsApp marketing software?', a: 'Software that lets a business send WhatsApp messages to many customers, reply to chats as a team and automate follow-ups, beyond what the WhatsApp Business app allows.' },
      { q: 'Is bulk WhatsApp messaging allowed?', a: 'Yes, to people who agreed to hear from you. On the official API, marketing messages must use templates approved by Meta. Rabbit Growth always leaves out people who replied STOP.' },
      { q: 'Official WhatsApp API or QR number: which should I use?', a: 'The official API is the safe choice for large campaigns and gives you templates and higher limits; Meta charges per conversation. A QR-linked number is quick to start and free from Meta, but carries a risk of being banned, so we pace sends carefully.' },
      { q: 'How much does it cost?', a: 'The WhatsApp module is Rs 999 a month, or get it in the Starter (Rs 1,999), Pro (Rs 4,999) and Enterprise (Rs 9,999) plans with email, leads and more. Meta bills its own charges for the official API.' },
      { q: 'Can several people use the same WhatsApp number?', a: 'Yes. The team inbox lets any number of your users answer chats on the same number, with assignment and notes.' },
    ],
    related: ['payment-reminder-software', 'indiamart-lead-management', 'email-marketing-software'],
    feature: 'whatsapp',
  },
  {
    slug: 'email-marketing-software',
    keyword: 'email marketing software india',
    title: 'Email Marketing Software India | Bulk Email in INR',
    description: 'Bulk email campaigns from your own domain: drag-and-drop newsletters, automation, A/B tests and SPF, DKIM, DMARC set-up so emails reach the inbox. Free plan.',
    eyebrow: 'Email marketing software',
    h1: 'Email marketing software that lands in the inbox',
    intro: 'Design newsletters with drag and drop, send them from your own domain, and follow up automatically. Rabbit Growth sets up the records that keep you out of spam, warms up new domains and removes bounced addresses for you, all priced in rupees.',
    screen: 'campaigns',
    stats: [{ value: 'Free plan', label: '2,000 emails a month' }, { value: 'SPF · DKIM · DMARC', label: 'Guided domain set-up' }, { value: 'Rs 799', label: 'Email module from, per month' }],
    pains: [
      { title: 'Emails go to spam', text: 'Without the right domain records and a warm-up, even good emails end up in the spam folder.' },
      { title: 'Dollar pricing adds up', text: 'Tools priced in dollars get expensive fast for Indian businesses as the list grows.' },
      { title: 'Lists go stale', text: 'Old, bounced and uninterested addresses hurt your sender reputation every time you send.' },
    ],
    steps: [
      { title: 'Add your domain', text: 'We show the SPF, DKIM and DMARC records to add, check them live and tell you when they pass.' },
      { title: 'Import your list', text: 'Upload any sheet. Bounced, complained and unsubscribed addresses are kept out automatically.' },
      { title: 'Design and send', text: 'Drag-and-drop editor, AI writing help, A/B tests for subject lines, and scheduled sending.' },
      { title: 'Follow up automatically', text: 'Welcome series, follow-ups and reminders run by themselves, on email and WhatsApp.' },
    ],
    features: [
      { title: 'Deliverability built in', text: 'Domain checks, gradual warm-up for Gmail, Yahoo and Outlook, bounce and spam-complaint handling.' },
      { title: 'Drag-and-drop newsletters', text: 'Build good-looking emails without code, or write them with AI.' },
      { title: 'Automation', text: 'Welcome emails, birthday wishes, follow-ups and drip series triggered by sign-ups, tags or lead events.' },
      { title: 'Segments', text: 'Target by tags, fields, engagement and lists. Skip people who have not opened in months.' },
      { title: 'Sign-up forms', text: 'Embed forms on your website with double opt-in.' },
      { title: 'Transactional API', text: 'Send order and account emails from your app through the same domain.' },
    ],
    audience: ['Small businesses and startups', 'D2C and e-commerce brands', 'Coaching and education', 'Agencies managing clients', 'B2B companies and SaaS'],
    faq: [
      { q: 'Why do my marketing emails go to spam?', a: 'Usually because the sending domain is not set up (SPF, DKIM, DMARC), the list has old or bought addresses, or too many emails go out from a new domain at once. Rabbit Growth checks your records, warms up new domains and removes bad addresses.' },
      { q: 'Is there a free plan?', a: 'Yes. The Free plan is Rs 0 forever with 500 contacts and 2,000 emails a month, including automations.' },
      { q: 'Can I send from my own domain?', a: 'Yes. Add your domain, add the records we show you, and send as you@yourcompany.com. Emails are signed with your own DKIM key.' },
      { q: 'Is it a Mailchimp alternative for India?', a: 'It covers email campaigns, automation and forms like other email tools, priced in rupees, and adds WhatsApp, a leads pipeline and AI calling in the same app.' },
    ],
    related: ['whatsapp-marketing-software', 'indiamart-lead-management', 'ai-calling-software'],
    feature: 'email-campaigns',
  },
  {
    slug: 'ai-calling-software',
    keyword: 'ai calling software india',
    title: 'AI Calling Software India | AI Voice Agent for Leads',
    description: 'AI voice agents that call your leads in Hindi and English, ask your questions, rate them hot or cold and save the answers. Call every lead within minutes.',
    eyebrow: 'AI calling software',
    h1: 'AI calling that qualifies every lead in minutes',
    intro: 'An AI voice agent calls each new lead in Hindi or English, introduces your business, asks your qualifying questions and writes the answers and a summary into the lead. Your sales team only calls the people who are ready.',
    screen: 'dashboard',
    stats: [{ value: 'Hindi + English', label: 'And other Indian languages' }, { value: '9 am – 8 pm', label: 'Calls only at sensible hours' }, { value: 'Every answer', label: 'Saved to the lead' }],
    pains: [
      { title: 'Too many leads to call', text: 'When hundreds of enquiries come in, salespeople cannot call them all on the same day.' },
      { title: 'Calls without notes', text: 'Even when a call happens, what the customer said is rarely written down for the next person.' },
      { title: 'Time spent on non-buyers', text: 'A large share of enquiries are not real buyers, but someone still has to call to find out.' },
    ],
    steps: [
      { title: 'Create your agent', text: 'Describe your business, choose the language and voice, and list the questions to ask.' },
      { title: 'Connect a number', text: 'Use a calling number set up in the app for outgoing calls.' },
      { title: 'Calls go out by themselves', text: 'New leads are called within minutes (9 am to 8 pm IST), or call a list as a campaign.' },
      { title: 'Answers in your pipeline', text: 'The transcript, summary and answers are saved on the lead, rated hot, warm or cold.' },
    ],
    features: [
      { title: 'Natural conversations', text: 'The agent listens, answers simple questions about your business and handles "call me later".' },
      { title: 'Your questions answered', text: 'Budget, location, timeline, product interest: whatever you need, captured as fields on the lead.' },
      { title: 'Recordings and transcripts', text: 'Listen to any call and read the full conversation.' },
      { title: 'Works with leads and reminders', text: 'Call new IndiaMART leads, or customers with overdue bills.' },
      { title: 'Campaign calling', text: 'Upload a list and call it with limits on calls at once.' },
      { title: 'Clear minutes', text: 'Minutes are included in plans, with top-ups when you need more.' },
    ],
    audience: ['Companies buying IndiaMART or JustDial leads', 'Real estate developers and brokers', 'Education and coaching', 'Insurance and financial services', 'Clinics and hospitals', 'Pharma franchise companies'],
    faq: [
      { q: 'What is AI calling?', a: 'AI calling uses a voice agent that talks to customers on the phone like a person: it speaks, listens and answers, then saves what was said. It is used to qualify leads, remind customers and answer simple questions.' },
      { q: 'Which languages does the AI speak?', a: 'Hindi and English, and other Indian languages such as Tamil, Telugu and Kannada.' },
      { q: 'When does it call?', a: 'New leads are called within minutes during calling hours, 9 am to 8 pm India time. Leads that arrive at night are called the next morning.' },
      { q: 'How much does it cost?', a: 'AI calling minutes are included in Starter (30 minutes), Pro (300) and Enterprise plans, the AI calling module is Rs 2,499 a month, and extra minutes can be bought as top-ups.' },
    ],
    related: ['indiamart-lead-management', 'pharma-crm', 'whatsapp-marketing-software'],
    feature: 'ai-calling',
  },
];

export const landingBySlug = (slug: string) => LANDING_PAGES.find((p) => p.slug === slug) || null;

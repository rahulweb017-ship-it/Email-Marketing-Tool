// Seed topic queue for the automatic blog, from docs/seo/keyword-map.md (sections C and E).
// Each row: [main keyword, category, region, money page to link]. Inserted once by the seeder
// (new rows added here are picked up on the next run; existing keywords are never duplicated).

export type Region = 'in' | 'intl';
export const BLOG_CATEGORIES = ['WhatsApp', 'Email', 'Leads & sales', 'Pharma', 'Industries', 'Payments', 'AI'] as const;
type Row = [string, (typeof BLOG_CATEGORIES)[number], Region, string];

// Existing feature pages for now; switch to the dedicated landing pages in the keyword map once built.
const WA = '/features/whatsapp';
const EM = '/features/email-campaigns';
const LD = '/features/leads';
const IM = '/features/leads';
const PH = '/features/leads';
const PR = '/features/whatsapp';
const AI = '/features/ai-calling';

export const TOPIC_SEED: Row[] = [
  // WhatsApp, India
  ['whatsapp payment reminder message templates', 'WhatsApp', 'in', PR],
  ['how to send bulk whatsapp messages without getting banned', 'WhatsApp', 'in', WA],
  ['whatsapp business api vs whatsapp business app', 'WhatsApp', 'in', WA],
  ['how to get whatsapp message templates approved by meta', 'WhatsApp', 'in', WA],
  ['whatsapp marketing for small business in india', 'WhatsApp', 'in', WA],
  ['whatsapp vs sms marketing cost in india', 'WhatsApp', 'in', WA],
  ['diwali whatsapp marketing messages for business', 'WhatsApp', 'in', WA],
  ['whatsapp order confirmation message for cod orders', 'WhatsApp', 'in', WA],
  ['abandoned cart recovery on whatsapp for shopify india', 'WhatsApp', 'in', WA],
  ['click to whatsapp ads guide for indian businesses', 'WhatsApp', 'in', WA],
  ['whatsapp opt in rules and consent in india', 'WhatsApp', 'in', WA],
  ['how to get green tick on whatsapp business', 'WhatsApp', 'in', WA],
  ['whatsapp follow up message after sending quotation', 'WhatsApp', 'in', WA],
  ['whatsapp broadcast list vs whatsapp campaign', 'WhatsApp', 'in', WA],
  ['whatsapp chatbot for business in india', 'WhatsApp', 'in', WA],
  ['whatsapp team inbox for sales teams', 'WhatsApp', 'in', WA],
  ['whatsapp marketing for real estate agents', 'Industries', 'in', WA],
  // Email, India
  ['email marketing for small business in india', 'Email', 'in', EM],
  ['how to set up spf dkim and dmarc for your domain', 'Email', 'in', EM],
  ['gmail bulk sender requirements explained', 'Email', 'in', EM],
  ['email open rate benchmarks for indian businesses', 'Email', 'in', EM],
  ['newsletter ideas for indian small businesses', 'Email', 'in', EM],
  ['festive email campaign ideas diwali holi new year', 'Email', 'in', EM],
  ['dpdp act rules for email and whatsapp marketing', 'Email', 'in', EM],
  ['how to warm up a new email domain', 'Email', 'in', EM],
  ['how to clean your email list and reduce bounces', 'Email', 'in', EM],
  ['email subject lines that get opened', 'Email', 'in', EM],
  ['welcome email series for new customers', 'Email', 'in', EM],
  ['mailchimp alternative for indian businesses', 'Email', 'in', EM],
  // Leads & sales, India
  ['how to manage indiamart leads', 'Leads & sales', 'in', IM],
  ['how to reply to indiamart buy leads fast', 'Leads & sales', 'in', IM],
  ['indiamart crm api integration guide', 'Leads & sales', 'in', IM],
  ['tradeindia and justdial lead management', 'Leads & sales', 'in', LD],
  ['lead follow up sequence that converts', 'Leads & sales', 'in', LD],
  ['why you should reply to leads within 5 minutes', 'Leads & sales', 'in', LD],
  ['lead scoring for small businesses', 'Leads & sales', 'in', LD],
  ['sales pipeline stages for indian smes', 'Leads & sales', 'in', LD],
  ['how to share leads between sales team members', 'Leads & sales', 'in', LD],
  ['how to find junk leads before calling them', 'Leads & sales', 'in', LD],
  ['lead management software for small business india', 'Leads & sales', 'in', LD],
  // Pharma, India
  ['how to get pcd pharma franchise leads', 'Pharma', 'in', PH],
  ['third party pharma manufacturing leads', 'Pharma', 'in', PH],
  ['crm for pcd pharma franchise companies', 'Pharma', 'in', PH],
  ['follow up with pharma distributors on whatsapp', 'Pharma', 'in', PH],
  ['questions to ask a pcd franchise enquiry', 'Pharma', 'in', PH],
  ['monopoly rights in pcd pharma franchise explained for sales teams', 'Pharma', 'in', PH],
  ['pharma marketing ideas for small companies', 'Pharma', 'in', PH],
  // Industries, India
  ['whatsapp appointment reminders for clinics', 'Industries', 'in', WA],
  ['marketing automation for coaching institutes', 'Industries', 'in', WA],
  ['whatsapp marketing for d2c brands', 'Industries', 'in', WA],
  ['marketing for travel agents on whatsapp and email', 'Industries', 'in', WA],
  ['client reminders for ca firms', 'Industries', 'in', PR],
  ['school fee reminders on whatsapp', 'Industries', 'in', PR],
  ['restaurant marketing on whatsapp', 'Industries', 'in', WA],
  ['gym membership renewal reminders', 'Industries', 'in', PR],
  ['jewellery shop marketing on whatsapp', 'Industries', 'in', WA],
  ['marketing for manufacturers and wholesalers in india', 'Industries', 'in', LD],
  // Payments, India
  ['how to collect overdue payments from customers politely', 'Payments', 'in', PR],
  ['payment reminder message format', 'Payments', 'in', PR],
  ['upi payment links for small businesses', 'Payments', 'in', PR],
  ['how to reduce outstanding payments in business', 'Payments', 'in', PR],
  ['invoice follow up email and whatsapp templates', 'Payments', 'in', PR],
  // AI, India
  ['ai calling for lead qualification', 'AI', 'in', AI],
  ['ai voice agent for indian businesses', 'AI', 'in', AI],
  ['ai for small business marketing in india', 'AI', 'in', AI],
  ['ai whatsapp chatbot vs human replies', 'AI', 'in', AI],
  ['how to write marketing emails with ai', 'AI', 'in', EM],
  // International (picked ~40% of the time once enabled)
  ['whatsapp marketing for small business uk', 'WhatsApp', 'intl', WA],
  ['whatsapp business api for small business', 'WhatsApp', 'intl', WA],
  ['sms vs whatsapp marketing', 'WhatsApp', 'intl', WA],
  ['gdpr rules for email marketing', 'Email', 'intl', EM],
  ['can-spam act checklist for email marketing', 'Email', 'intl', EM],
  ['casl rules for email marketing in canada', 'Email', 'intl', EM],
  ['email deliverability checklist', 'Email', 'intl', EM],
  ['klaviyo alternative for small business', 'Email', 'intl', EM],
  ['mailchimp alternative for small business', 'Email', 'intl', EM],
  ['lead follow up for marketing agencies', 'Leads & sales', 'intl', LD],
  ['ai receptionist for clinics', 'AI', 'intl', AI],
  ['ai voice agent for small business', 'AI', 'intl', AI],
  ['review requests on whatsapp', 'WhatsApp', 'intl', WA],
  ['whatsapp marketing for australian businesses', 'WhatsApp', 'intl', WA],
];

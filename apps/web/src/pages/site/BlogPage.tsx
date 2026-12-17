import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Clock, Link2, ListOrdered, Loader2, Search, X } from 'lucide-react';
import clsx from 'clsx';
import SiteLayout from '../../components/site/SiteLayout';
import { CtaBanner, PageHero, usePageTitle } from '../../components/site/ui';
import { blogApi, coverUrl, type BlogBlock, type BlogList, type BlogListItem, type BlogPost } from '../../api/blog';

const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const PER_PAGE = 12;

function Cover({ slug, title, className }: { slug: string; title: string; className?: string }) {
  return <img src={coverUrl(slug)} alt={title} loading="lazy" width={1200} height={630} className={clsx('aspect-[1200/630] w-full object-cover', className)} />;
}

function PostCard({ post }: { post: BlogListItem }) {
  return (
    <Link to={`/blog/${post.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:border-brand-300 hover:shadow-lg">
      <div className="overflow-hidden"><Cover slug={post.slug} title={post.title} className="transition duration-500 group-hover:scale-105" /></div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-semibold text-brand-700">{post.category}</span>
          {post.region === 'intl' && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">Global</span>}
        </div>
        <h3 className="mt-3 font-display text-lg font-bold leading-snug text-slate-900 group-hover:text-brand-700">{post.title}</h3>
        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-600">{post.excerpt}</p>
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span>{fmtDate(post.published_at)}</span>
          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {post.minutes} min read</span>
        </div>
      </div>
    </Link>
  );
}

function FeaturedCard({ post }: { post: BlogListItem }) {
  return (
    <Link to={`/blog/${post.slug}`}
      className="group grid items-center overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:shadow-xl md:grid-cols-2">
      <div className="overflow-hidden md:m-5 md:rounded-2xl"><Cover slug={post.slug} title={post.title} className="transition duration-500 group-hover:scale-105" /></div>
      <div className="flex flex-col justify-center p-7 sm:p-10">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
          <span className="text-brand-700">Latest</span><span className="text-slate-300">·</span><span className="text-slate-500">{post.category}</span>
        </div>
        <h2 className="mt-3 font-display text-2xl font-extrabold leading-tight text-slate-900 group-hover:text-brand-700 sm:text-3xl">{post.title}</h2>
        <p className="mt-3 leading-relaxed text-slate-600">{post.excerpt}</p>
        <div className="mt-5 flex items-center gap-4 text-sm text-slate-500">
          <span>{fmtDate(post.published_at)}</span>
          <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" /> {post.minutes} min read</span>
        </div>
        <span className="mt-6 inline-flex items-center gap-2 font-semibold text-brand-700">Read the guide <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
      </div>
    </Link>
  );
}

/** Page numbers with gaps: 1 … 4 5 6 … 12 */
function pageList(page: number, pages: number): (number | '…')[] {
  const want = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  sorted.forEach((n, i) => { if (i && n - sorted[i - 1] > 1) out.push('…'); out.push(n); });
  return out;
}

function Pagination({ page, pages, href }: { page: number; pages: number; href: (n: number) => string }) {
  if (pages <= 1) return null;
  const btn = 'inline-flex h-10 min-w-10 items-center justify-center rounded-xl border px-3 text-sm font-medium transition';
  return (
    <nav aria-label="Blog pages" className="mt-12 flex flex-wrap items-center justify-center gap-2">
      {page > 1
        ? <Link to={href(page - 1)} className={clsx(btn, 'border-slate-200 bg-white text-slate-700 hover:border-brand-300')}><ChevronLeft className="h-4 w-4" /> Newer</Link>
        : <span className={clsx(btn, 'border-slate-100 text-slate-300')}><ChevronLeft className="h-4 w-4" /> Newer</span>}
      {pageList(page, pages).map((n, i) => n === '…'
        ? <span key={`g${i}`} className="px-1 text-slate-400">…</span>
        : <Link key={n} to={href(n)} aria-current={n === page ? 'page' : undefined}
            className={clsx(btn, n === page ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300')}>{n}</Link>)}
      {page < pages
        ? <Link to={href(page + 1)} className={clsx(btn, 'border-slate-200 bg-white text-slate-700 hover:border-brand-300')}>Older <ChevronRight className="h-4 w-4" /></Link>
        : <span className={clsx(btn, 'border-slate-100 text-slate-300')}>Older <ChevronRight className="h-4 w-4" /></span>}
    </nav>
  );
}

export default function BlogPage() {
  usePageTitle('Blog');
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const region = params.get('region') || '';
  const sort = params.get('sort') || 'new';
  const q = params.get('q') || '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [search, setSearch] = useState(q);
  const [data, setData] = useState<BlogList | null>(null);
  const [loading, setLoading] = useState(true);
  const filtered = !!(category || region || q || sort !== 'new');
  const showFeatured = !filtered && page === 1;

  useEffect(() => { setSearch(q); }, [q]);
  useEffect(() => {
    let live = true;
    setLoading(true);
    blogApi.list({ category: category || undefined, region: region || undefined, q: q || undefined, sort, page, limit: showFeatured ? PER_PAGE + 1 : PER_PAGE })
      .then((d) => live && setData(d))
      .catch(() => live && setData({ posts: [], total: 0, page: 1, pages: 1, limit: PER_PAGE, all: 0, categories: [] }))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [category, region, q, sort, page, showFeatured]);

  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v && !(k === 'sort' && v === 'new') ? next.set(k, v) : next.delete(k)));
    if (!('page' in changes)) next.delete('page');
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const href = (n: number) => {
    const next = new URLSearchParams(params);
    if (n > 1) next.set('page', String(n)); else next.delete('page');
    const s = next.toString();
    return `/blog${s ? `?${s}` : ''}`;
  };
  const onSearch = (e: FormEvent) => { e.preventDefault(); set({ q: search.trim() }); };

  const [featured, rest] = useMemo(() => {
    if (!data) return [null, [] as BlogListItem[]];
    return showFeatured && data.posts.length ? [data.posts[0], data.posts.slice(1)] : [null, data.posts];
  }, [data, showFeatured]);

  const select = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-400 focus:outline-none';
  return (
    <SiteLayout>
      <PageHero
        eyebrow="Rabbit Growth blog"
        title="Grow with WhatsApp, email and AI"
        subtitle="Practical guides for Indian businesses: selling on WhatsApp, landing in the inbox, following up leads and collecting payments. New posts every day."
      >
        <form onSubmit={onSearch} className="relative w-full max-w-xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search guides, e.g. payment reminder, IndiaMART, spam"
            aria-label="Search the blog"
            className="w-full rounded-2xl border border-slate-200 bg-white py-4 pl-12 pr-28 text-base shadow-sm focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-100" />
          <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">Search</button>
        </form>
      </PageHero>

      <section className="px-6 pb-20">
        <div className="mx-auto max-w-6xl">
          {featured && <div className="mb-12"><FeaturedCard post={featured} /></div>}

          <div className="sticky top-20 z-10 -mx-2 mb-8 rounded-2xl border border-slate-200 bg-white/90 p-3 shadow-sm backdrop-blur">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-1 gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                {[{ name: '', count: data?.all ?? 0 }, ...(data?.categories || [])].map((c) => (
                  <button key={c.name || 'all'} type="button" onClick={() => set({ category: c.name })}
                    className={clsx('shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition',
                      category === c.name ? 'bg-brand-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-brand-50 hover:text-brand-700')}>
                    {c.name || 'All'} <span className={clsx('ml-1 text-xs', category === c.name ? 'text-white/80' : 'text-slate-400')}>{c.count}</span>
                  </button>
                ))}
              </div>
              <select aria-label="Region" value={region} onChange={(e) => set({ region: e.target.value })} className={select}>
                <option value="">All regions</option><option value="in">India</option><option value="intl">Global</option>
              </select>
              <select aria-label="Sort" value={sort} onChange={(e) => set({ sort: e.target.value })} className={select}>
                <option value="new">Newest first</option><option value="old">Oldest first</option><option value="short">Quick reads</option>
              </select>
            </div>
          </div>

          {data && filtered && (
            <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span><b className="text-slate-900">{data.total}</b> {data.total === 1 ? 'guide' : 'guides'}{category && <> in <b>{category}</b></>}{q && <> matching “<b>{q}</b>”</>}</span>
              <button onClick={() => setParams(new URLSearchParams())} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium hover:bg-slate-200">
                <X className="h-3.5 w-3.5" /> Clear filters
              </button>
            </div>
          )}

          {!data || loading && !data.posts.length ? (
            <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
          ) : rest.length === 0 && !featured ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white py-16 text-center">
              <p className="font-display text-xl font-bold text-slate-900">No guides found</p>
              <p className="mt-2 text-slate-600">Try another word or category.</p>
              <button onClick={() => setParams(new URLSearchParams())} className="mt-5 font-semibold text-brand-700 hover:underline">See all guides</button>
            </div>
          ) : (
            <div className={clsx('grid gap-6 sm:grid-cols-2 lg:grid-cols-3 transition-opacity', loading && 'opacity-50')}>
              {rest.map((p) => <PostCard key={p.slug} post={p} />)}
            </div>
          )}
          {data && <Pagination page={data.page} pages={data.pages} href={href} />}
        </div>
      </section>
      <CtaBanner />
    </SiteLayout>
  );
}

// ---------- One post ----------

const anchor = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function Block({ b }: { b: BlogBlock }) {
  switch (b.type) {
    case 'h2': return <h2 id={anchor(b.text)} className="mt-12 scroll-mt-28 font-display text-2xl font-bold text-slate-900 sm:text-[1.7rem]">{b.text}</h2>;
    case 'h3': return <h3 className="mt-8 font-display text-xl font-bold text-slate-900">{b.text}</h3>;
    case 'p': return <p className="mt-5 text-[1.05rem] leading-8 text-slate-700">{b.text}</p>;
    case 'list': return (
      <ul className="mt-5 space-y-3">
        {b.items.map((it, i) => (
          <li key={i} className="flex gap-3 text-[1.05rem] leading-7 text-slate-700">
            <Check className="mt-1 h-5 w-5 shrink-0 text-brand-600" /><span>{it}</span>
          </li>
        ))}
      </ul>
    );
    case 'steps': return (
      <ol className="mt-6 space-y-4">
        {b.items.map((it, i) => (
          <li key={i} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-[1.05rem] leading-7 text-slate-700">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span><span>{it}</span>
          </li>
        ))}
      </ol>
    );
    case 'tip': return (
      <div className="mt-8 rounded-2xl border-l-4 border-brand-500 bg-brand-50 p-5 leading-7 text-brand-900">
        <b>Tip: </b>{b.text}
      </div>
    );
    case 'link': return (
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <p className="text-slate-700">{b.text}</p>
        {b.to.startsWith('/') && <Link to={b.to} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">{b.label} <ArrowRight className="h-4 w-4" /></Link>}
      </div>
    );
    default: return null;
  }
}

function ReadingProgress() {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    const on = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      setPct(max > 0 ? Math.min(100, (h.scrollTop / max) * 100) : 0);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return <div className="fixed inset-x-0 top-0 z-[60] h-1 bg-transparent"><div className="h-full bg-brand-600 transition-[width]" style={{ width: `${pct}%` }} /></div>;
}

function Share({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window !== 'undefined' ? window.location.href : '';
  const enc = encodeURIComponent;
  const links = [
    { label: 'WhatsApp', href: `https://wa.me/?text=${enc(`${title} ${url}`)}`, cls: 'bg-[#25D366] text-white' },
    { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`, cls: 'bg-[#0A66C2] text-white' },
    { label: 'X', href: `https://twitter.com/intent/tweet?text=${enc(title)}&url=${enc(url)}`, cls: 'bg-slate-900 text-white' },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((l) => <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className={clsx('rounded-lg px-3 py-1.5 text-xs font-semibold hover:opacity-90', l.cls)}>{l.label}</a>)}
      <button type="button" onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand-300">
        {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Link2 className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
}

export function BlogPostPage() {
  const { slug } = useParams();
  const [post, setPost] = useState<BlogPost | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setPost(undefined);
    blogApi.get(String(slug)).then((p) => live && setPost(p)).catch(() => live && setPost(null));
    window.scrollTo(0, 0);
    return () => { live = false; };
  }, [slug]);
  usePageTitle(post ? post.title : 'Blog');
  const toc = useMemo(() => (post?.blocks || []).filter((b): b is { type: 'h2'; text: string } => b.type === 'h2'), [post]);

  if (post === undefined) return <SiteLayout><div className="flex justify-center pt-48 pb-32"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div></SiteLayout>;
  if (!post) {
    return (
      <SiteLayout>
        <PageHero eyebrow="Blog" title="Post not found" subtitle="It may have moved. Have a look at our other guides." />
        <div className="pb-20 text-center"><Link to="/blog" className="font-semibold text-brand-700 hover:underline">All guides</Link></div>
      </SiteLayout>
    );
  }
  return (
    <SiteLayout>
      <ReadingProgress />
      <header className="px-6 pt-32 sm:pt-40">
        <div className="mx-auto max-w-6xl">
          <nav className="flex items-center gap-2 text-sm text-slate-500" aria-label="Breadcrumb">
            <Link to="/" className="hover:text-brand-700">Home</Link><span>/</span>
            <Link to="/blog" className="hover:text-brand-700">Blog</Link><span>/</span>
            <Link to={`/blog?category=${encodeURIComponent(post.category)}`} className="hover:text-brand-700">{post.category}</Link>
          </nav>
          <h1 className="mt-5 max-w-4xl font-display text-3xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-5xl">{post.title}</h1>
          <p className="mt-5 max-w-3xl text-lg leading-relaxed text-slate-600">{post.excerpt}</p>
          <div className="mt-5 flex flex-wrap items-center gap-4 text-sm text-slate-500">
            <span className="font-medium text-slate-700">Rabbit Growth team</span>
            <span>{fmtDate(post.published_at)}</span>
            <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" /> {post.minutes} min read</span>
          </div>
          <div className="mt-8 overflow-hidden rounded-3xl border border-slate-200 shadow-sm"><Cover slug={post.slug} title={post.title} /></div>
        </div>
      </header>

      <div className="px-6 pt-10 pb-16">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,1fr)_300px]">
          <article className="min-w-0 max-w-3xl">
            {post.blocks.map((b, i) => <Block key={i} b={b} />)}
            {post.faq.length > 0 && (
              <section className="mt-14">
                <h2 id="faq" className="scroll-mt-28 font-display text-2xl font-bold text-slate-900">Frequently asked questions</h2>
                <div className="mt-5 space-y-3">
                  {post.faq.map((f, i) => (
                    <details key={i} className="group rounded-2xl border border-slate-200 bg-white p-5 open:shadow-sm">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-slate-900">
                        {f.q}<span className="text-xl text-brand-600 transition group-open:rotate-45">+</span>
                      </summary>
                      <p className="mt-3 leading-7 text-slate-700">{f.a}</p>
                    </details>
                  ))}
                </div>
              </section>
            )}
            {post.cta && (
              <div className="mt-12 rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-8 text-white shadow-lg">
                <p className="font-display text-xl font-bold">{post.cta.text}</p>
                <Link to={post.cta.to} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 font-semibold text-brand-700 hover:bg-brand-50">
                  {post.cta.label} <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}
            <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6">
              <Link to="/blog" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-brand-700"><ArrowLeft className="h-4 w-4" /> All guides</Link>
              <Share title={post.title} />
            </div>
          </article>

          <aside className="hidden lg:block">
            <div className="sticky top-28 space-y-5">
              {toc.length > 1 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><ListOrdered className="h-4 w-4" /> In this guide</p>
                  <ul className="mt-3 space-y-2 text-sm">
                    {toc.map((h) => <li key={h.text}><a href={`#${anchor(h.text)}`} className="text-slate-600 hover:text-brand-700">{h.text}</a></li>)}
                    {post.faq.length > 0 && <li><a href="#faq" className="text-slate-600 hover:text-brand-700">FAQ</a></li>}
                  </ul>
                </div>
              )}
              <div className="rounded-2xl bg-slate-900 p-5 text-white">
                <p className="font-display text-lg font-bold">Try Rabbit Growth free</p>
                <p className="mt-2 text-sm text-slate-300">WhatsApp, email, leads and AI calling in one place. 14-day trial, no card needed.</p>
                <Link to="/signup" className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold hover:bg-brand-500">Start free <ArrowRight className="h-4 w-4" /></Link>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="mb-3 text-sm font-bold text-slate-900">Share this guide</p>
                <Share title={post.title} />
              </div>
            </div>
          </aside>
        </div>
      </div>

      {post.related.length > 0 && (
        <section className="bg-slate-50 px-6 py-16">
          <div className="mx-auto max-w-6xl">
            <div className="mb-6 flex items-end justify-between">
              <h2 className="font-display text-2xl font-bold text-slate-900">Keep reading</h2>
              <Link to="/blog" className="text-sm font-semibold text-brand-700 hover:underline">All guides</Link>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {post.related.map((p) => <PostCard key={p.slug} post={p} />)}
            </div>
          </div>
        </section>
      )}
      <CtaBanner />
    </SiteLayout>
  );
}

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import SiteLayout from '../../components/site/SiteLayout';
import { CtaBanner, PageHero, Reveal, usePageTitle } from '../../components/site/ui';
import { blogApi, type BlogBlock, type BlogList, type BlogListItem, type BlogPost } from '../../api/blog';

const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

function PostCard({ post }: { post: BlogListItem }) {
  return (
    <Link to={`/blog/${post.slug}`}
      className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
      <span className="text-xs font-semibold uppercase tracking-wide text-brand-700">{post.category}</span>
      <h2 className="mt-2 font-display text-lg font-bold text-slate-900 group-hover:text-brand-700">{post.title}</h2>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{post.excerpt}</p>
      <div className="mt-4 flex items-center gap-3 text-xs text-slate-500">
        <span>{fmtDate(post.published_at)}</span>
        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {post.minutes} min read</span>
      </div>
    </Link>
  );
}

const Spinner = () => <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>;

export default function BlogPage() {
  usePageTitle('Blog');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<BlogList | null>(null);
  useEffect(() => {
    let live = true;
    blogApi.list({ category: category || undefined, page }).then((d) => live && setData(d)).catch(() => live && setData({ posts: [], total: 0, page: 1, pages: 1, categories: [] }));
    return () => { live = false; };
  }, [category, page]);
  const pick = (c: string) => { setCategory(c); setPage(1); setData(null); };
  return (
    <SiteLayout>
      <PageHero
        eyebrow="Blog"
        title="Grow with WhatsApp, email and AI"
        subtitle="Practical guides for Indian businesses: selling on WhatsApp, getting into the inbox, following up leads, collecting payments and using AI. New posts every day."
      />
      <section className="px-6 pb-16">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 flex flex-wrap justify-center gap-2">
            {['', ...(data?.categories || [])].map((c) => (
              <button key={c || 'all'} type="button" onClick={() => pick(c)}
                className={clsx('rounded-full px-4 py-1.5 text-sm font-medium transition',
                  category === c ? 'bg-brand-600 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700')}>
                {c || 'All posts'}
              </button>
            ))}
          </div>
          {!data ? <Spinner /> : (
            <>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {data.posts.map((p, i) => <Reveal key={p.slug} delay={Math.min(i, 6) * 0.04}><PostCard post={p} /></Reveal>)}
              </div>
              {data.pages > 1 && (
                <div className="mt-10 flex items-center justify-center gap-4 text-sm">
                  <button disabled={page <= 1} onClick={() => { setPage(page - 1); window.scrollTo(0, 0); }} className="rounded-lg border px-4 py-2 disabled:opacity-40">Newer</button>
                  <span className="text-slate-500">Page {data.page} of {data.pages}</span>
                  <button disabled={page >= data.pages} onClick={() => { setPage(page + 1); window.scrollTo(0, 0); }} className="rounded-lg border px-4 py-2 disabled:opacity-40">Older</button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
      <CtaBanner />
    </SiteLayout>
  );
}

function Block({ b }: { b: BlogBlock }) {
  switch (b.type) {
    case 'h2': return <h2 className="mt-10 font-display text-2xl font-bold text-slate-900">{b.text}</h2>;
    case 'h3': return <h3 className="mt-6 font-display text-lg font-bold text-slate-900">{b.text}</h3>;
    case 'p': return <p className="mt-4 leading-relaxed text-slate-700">{b.text}</p>;
    case 'list': return (
      <ul className="mt-4 list-disc space-y-2 pl-6 text-slate-700">
        {b.items.map((it, i) => <li key={i} className="leading-relaxed">{it}</li>)}
      </ul>
    );
    case 'steps': return (
      <ol className="mt-4 list-decimal space-y-2 pl-6 text-slate-700">
        {b.items.map((it, i) => <li key={i} className="leading-relaxed">{it}</li>)}
      </ol>
    );
    case 'tip': return (
      <div className="mt-6 rounded-2xl border border-brand-200 bg-brand-50 p-5 text-sm leading-relaxed text-brand-900">
        <b>Tip: </b>{b.text}
      </div>
    );
    case 'link': return (
      <p className="mt-4 leading-relaxed text-slate-700">
        {b.text}{' '}
        {b.to.startsWith('/') ? <Link to={b.to} className="font-semibold text-brand-700 hover:underline">{b.label}</Link> : <span>{b.label}</span>}
      </p>
    );
    default: return null;
  }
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
  if (post === undefined) return <SiteLayout><div className="pt-36"><Spinner /></div></SiteLayout>;
  if (!post) {
    return (
      <SiteLayout>
        <PageHero eyebrow="Blog" title="Post not found" subtitle="It may have moved. Have a look at our other posts." />
        <div className="pb-20 text-center"><Link to="/blog" className="font-semibold text-brand-700 hover:underline">All posts</Link></div>
      </SiteLayout>
    );
  }
  return (
    <SiteLayout>
      <article className="px-6 pt-36 pb-16 sm:pt-44">
        <div className="mx-auto max-w-3xl">
          <Link to="/blog" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-brand-700">
            <ArrowLeft className="h-4 w-4" /> All posts
          </Link>
          <div className="mt-6 text-xs font-semibold uppercase tracking-wide text-brand-700">{post.category}</div>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{post.title}</h1>
          <div className="mt-3 flex items-center gap-3 text-sm text-slate-500">
            <span>{fmtDate(post.published_at)}</span>
            <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" /> {post.minutes} min read</span>
          </div>
          <p className="mt-6 text-lg leading-relaxed text-slate-600">{post.excerpt}</p>
          {post.blocks.map((b, i) => <Block key={i} b={b} />)}
          {post.faq.length > 0 && (
            <section className="mt-12">
              <h2 className="font-display text-2xl font-bold text-slate-900">Frequently asked questions</h2>
              <div className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
                {post.faq.map((f, i) => (
                  <details key={i} className="group p-5">
                    <summary className="cursor-pointer font-semibold text-slate-900">{f.q}</summary>
                    <p className="mt-2 leading-relaxed text-slate-700">{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          )}
          {post.cta && (
            <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-slate-700">{post.cta.text}</p>
              <Link to={post.cta.to} className="mt-3 inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline">
                {post.cta.label} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
        </div>
      </article>
      {post.related.length > 0 && (
        <section className="bg-slate-50 px-6 py-16">
          <div className="mx-auto max-w-6xl">
            <h2 className="mb-6 font-display text-2xl font-bold text-slate-900">More from the blog</h2>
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

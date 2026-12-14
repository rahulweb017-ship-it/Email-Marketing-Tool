import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock } from 'lucide-react';
import clsx from 'clsx';
import SiteLayout from '../../components/site/SiteLayout';
import { CtaBanner, PageHero, Reveal, usePageTitle } from '../../components/site/ui';
import { BLOG_CATEGORIES, BLOG_POSTS, type BlogBlock, type BlogPost } from '../../components/site/blogPosts';

const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/** Newest first. */
const posts = () => [...BLOG_POSTS].sort((a, b) => b.date.localeCompare(a.date));

function PostCard({ post }: { post: BlogPost }) {
  return (
    <Link to={`/blog/${post.slug}`}
      className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
      <span className="text-xs font-semibold uppercase tracking-wide text-brand-700">{post.category}</span>
      <h2 className="mt-2 font-display text-lg font-bold text-slate-900 group-hover:text-brand-700">{post.title}</h2>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{post.excerpt}</p>
      <div className="mt-4 flex items-center gap-3 text-xs text-slate-500">
        <span>{fmtDate(post.date)}</span>
        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {post.minutes} min read</span>
      </div>
    </Link>
  );
}

export default function BlogPage() {
  usePageTitle('Blog');
  const [category, setCategory] = useState('');
  const list = useMemo(() => posts().filter((p) => !category || p.category === category), [category]);
  return (
    <SiteLayout>
      <PageHero
        eyebrow="Blog"
        title="Grow with email, WhatsApp and AI"
        subtitle="Practical guides for Indian businesses: getting into the inbox, selling on WhatsApp, following up leads and using AI without the hype."
      />
      <section className="px-6 pb-16">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 flex flex-wrap justify-center gap-2">
            {['', ...BLOG_CATEGORIES].map((c) => (
              <button key={c || 'all'} type="button" onClick={() => setCategory(c)}
                className={clsx('rounded-full px-4 py-1.5 text-sm font-medium transition',
                  category === c ? 'bg-brand-600 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700')}>
                {c || 'All posts'}
              </button>
            ))}
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p, i) => <Reveal key={p.slug} delay={i * 0.04}><PostCard post={p} /></Reveal>)}
          </div>
        </div>
      </section>
      <CtaBanner />
    </SiteLayout>
  );
}

function Block({ b }: { b: BlogBlock }) {
  switch (b.type) {
    case 'h2': return <h2 className="mt-10 font-display text-2xl font-bold text-slate-900">{b.text}</h2>;
    case 'p': return <p className="mt-4 leading-relaxed text-slate-700">{b.text}</p>;
    case 'list': return (
      <ul className="mt-4 list-disc space-y-2 pl-6 text-slate-700">
        {b.items.map((it) => <li key={it} className="leading-relaxed">{it}</li>)}
      </ul>
    );
    case 'tip': return (
      <div className="mt-6 rounded-2xl border border-brand-200 bg-brand-50 p-5 text-sm leading-relaxed text-brand-900">
        <b>Tip: </b>{b.text}
      </div>
    );
  }
}

export function BlogPostPage() {
  const { slug } = useParams();
  const post = BLOG_POSTS.find((p) => p.slug === slug);
  usePageTitle(post ? post.title : 'Blog');
  if (!post) {
    return (
      <SiteLayout>
        <PageHero eyebrow="Blog" title="Post not found" subtitle="It may have moved. Have a look at our other posts." />
        <div className="pb-20 text-center"><Link to="/blog" className="font-semibold text-brand-700 hover:underline">All posts</Link></div>
      </SiteLayout>
    );
  }
  const more = posts().filter((p) => p.slug !== post.slug).slice(0, 3);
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
            <span>{fmtDate(post.date)}</span>
            <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" /> {post.minutes} min read</span>
          </div>
          <p className="mt-6 text-lg leading-relaxed text-slate-600">{post.excerpt}</p>
          {post.blocks.map((b, i) => <Block key={i} b={b} />)}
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
      {more.length > 0 && (
        <section className="bg-slate-50 px-6 py-16">
          <div className="mx-auto max-w-6xl">
            <h2 className="mb-6 font-display text-2xl font-bold text-slate-900">More from the blog</h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {more.map((p) => <PostCard key={p.slug} post={p} />)}
            </div>
          </div>
        </section>
      )}
      <CtaBanner />
    </SiteLayout>
  );
}

import api from './client';

export type BlogBlock =
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: string[] }
  | { type: 'tip'; text: string }
  | { type: 'link'; text: string; label: string; to: string };

export interface BlogListItem { slug: string; title: string; excerpt: string; category: string; region: string; minutes: number; published_at: string }
export interface BlogPost extends BlogListItem {
  meta_description: string | null;
  blocks: BlogBlock[];
  faq: { q: string; a: string }[];
  cta: { text: string; label: string; to: string } | null;
  updated_at: string;
  related: BlogListItem[];
}
export interface BlogList {
  posts: BlogListItem[]; total: number; page: number; pages: number; limit: number; all: number;
  categories: { name: string; count: number }[];
}
export interface BlogQuery { category?: string; region?: string; q?: string; sort?: string; page?: number; limit?: number }
export const coverUrl = (slug: string) => `/api/v1/public/blog/${slug}/cover.svg`;

export const blogApi = {
  list: (params: BlogQuery) => api.get<BlogList>('/public/blog', { params }).then((r) => r.data),
  get: (slug: string) => api.get<BlogPost>(`/public/blog/${slug}`).then((r) => r.data),
};

export interface BlogAdmin {
  settings: { enabled: boolean; intl_share: number };
  posts: { id: string; slug: string; title: string; category: string; region: string; keyword: string | null; words: number; status: string; source: string; published_at: string }[];
  queued: number;
  next: { id: string; keyword: string; category: string; region: string }[];
  failed: { id: string; keyword: string; last_error: string | null }[];
}

export const blogAdminApi = {
  get: () => api.get<BlogAdmin>('/super-admin/blog').then((r) => r.data),
  settings: (s: Partial<BlogAdmin['settings']>) => api.put('/super-admin/blog/settings', s).then((r) => r.data),
  setStatus: (id: string, status: 'published' | 'hidden') => api.post(`/super-admin/blog/posts/${id}/${status}`),
  addTopics: (keywords: string, category: string, region: 'in' | 'intl') => api.post<{ added: number }>('/super-admin/blog/topics', { keywords, category, region }).then((r) => r.data),
  retry: (id: string) => api.post(`/super-admin/blog/topics/${id}/retry`),
  writeNow: () => api.post<{ slug: string | null }>('/super-admin/blog/write-now', {}, { timeout: 300_000 }).then((r) => r.data),
};

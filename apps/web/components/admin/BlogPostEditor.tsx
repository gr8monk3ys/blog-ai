'use client'

import { useEffect, useMemo, useState } from 'react'
import { useUnsavedChangesWarning } from '../../hooks/useUnsavedChangesWarning'

interface BlogPost {
  id?: string
  title: string
  slug: string
  excerpt: string
  body: string
  tags: string[]
  status: 'draft' | 'published' | 'archived'
  published_at?: string | null
  seo_title?: string | null
  seo_description?: string | null
}

const emptyPost: BlogPost = {
  title: '',
  slug: '',
  excerpt: '',
  body: '',
  tags: [],
  status: 'draft',
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')

export default function BlogPostEditor() {
  const [adminKey, setAdminKey] = useState('')
  const [posts, setPosts] = useState<BlogPost[]>([])
  const [activeSlug, setActiveSlug] = useState<string | null>(null)
  const [form, setForm] = useState<BlogPost>(emptyPost)
  // Snapshot of the last loaded/saved form, to detect unsaved edits.
  const [savedForm, setSavedForm] = useState<BlogPost>(emptyPost)
  useUnsavedChangesWarning(JSON.stringify(form) !== JSON.stringify(savedForm))
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  const isConfigured = adminKey.length > 10

  const activePost = useMemo(
    () => posts.find((post) => post.slug === activeSlug) || null,
    [posts, activeSlug]
  )

  useEffect(() => {
    if (activePost) {
      const loaded: BlogPost = {
        ...activePost,
        excerpt: activePost.excerpt || '',
        body: activePost.body || '',
        tags: activePost.tags || [],
        status: activePost.status || 'draft',
      }
      setForm(loaded)
      setSavedForm(loaded)
    }
  }, [activePost])

  const loadPosts = async () => {
    if (!isConfigured) return
    setLoading(true)
    setStatus(null)
    try {
      const response = await fetch('/api/blog-posts', {
        headers: { 'x-admin-key': adminKey },
      })
      const payload = (await response.json()) as { error?: string; data?: BlogPost[] }
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to load posts')
      }
      setPosts(payload.data || [])
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to load posts')
    } finally {
      setLoading(false)
    }
  }

  const savePost = async () => {
    if (!isConfigured) return
    setLoading(true)
    setStatus(null)
    try {
      const response = await fetch('/api/blog-posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({
          ...form,
          tags: form.tags,
        }),
      })
      const payload = (await response.json()) as { error?: string; data?: { slug?: string } }
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to save post')
      }
      setSavedForm(form)
      setStatus('Post saved.')
      await loadPosts()
      setActiveSlug(payload.data?.slug || form.slug)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to save post')
    } finally {
      setLoading(false)
    }
  }

  const deletePost = async () => {
    if (!activeSlug || !isConfigured) return
    if (!window.confirm(`Delete “${activeSlug}”? This cannot be undone.`)) return
    setLoading(true)
    setStatus(null)
    try {
      const response = await fetch(`/api/blog-posts/${activeSlug}`, {
        method: 'DELETE',
        headers: { 'x-admin-key': adminKey },
      })
      const payload = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to delete post')
      }
      setStatus('Post deleted.')
      setActiveSlug(null)
      setForm(emptyPost)
      setSavedForm(emptyPost)
      await loadPosts()
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to delete post')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
      <aside className="sheet p-4">
        <div className="text-sm font-semibold text-foreground mb-3">Admin Access</div>
        <input
          name="adminKey"
          autoComplete="off"
          type="password"
          value={adminKey}
          onChange={(event) => setAdminKey(event.target.value)}
          placeholder="BLOG_ADMIN_KEY…"
          className="input-field w-full rounded-xs px-3 text-base h-11"
        />
        <button
          type="button"
          onClick={loadPosts}
          disabled={!isConfigured || loading}
          className="cta-primary mt-3 w-full text-sm rounded-xs py-2"
        >
          Load Posts
        </button>

        <div className="mt-6 text-sm font-medium text-muted-foreground">Posts</div>
        <div className="mt-2 space-y-2 max-h-[520px] overflow-y-auto">
          {posts.length === 0 && (
            <div className="text-sm text-muted-foreground">No posts loaded yet.</div>
          )}
          {posts.map((post) => (
            <button
              key={post.slug}
              type="button"
              onClick={() => setActiveSlug(post.slug)}
              className={`w-full text-left text-xs px-3 py-2 rounded-xs border ${
                post.slug === activeSlug
                  ? 'border-primary bg-accent text-foreground'
                  : 'border-border text-foreground hover:bg-muted'
              }`}
            >
              {post.title}
            </button>
          ))}
        </div>
      </aside>

      <section className="sheet p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-card-title">{form.title || 'New post'}</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setForm((prev) => ({ ...prev, slug: slugify(prev.title) }))
              }}
              className="cta-secondary h-10 rounded-xs px-4 text-sm"
            >
              Generate Slug
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSlug(null)
                setForm(emptyPost)
                setSavedForm(emptyPost)
              }}
              className="cta-secondary h-10 rounded-xs px-4 text-sm"
            >
              New Draft
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="admin-post-title" className="block font-semibold">Title</label>
            <input id="admin-post-title"
              name="title"
              autoComplete="off"
              type="text"
              value={form.title}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              className="input-field mt-1 w-full rounded-xs px-3 text-base h-11"
            />
          </div>
          <div>
            <label htmlFor="admin-post-slug" className="block font-semibold">Slug</label>
            <input id="admin-post-slug"
              name="slug"
              autoComplete="off"
              type="text"
              value={form.slug}
              onChange={(event) => setForm((prev) => ({ ...prev, slug: event.target.value }))}
              className="input-field mt-1 w-full rounded-xs px-3 text-base h-11"
            />
          </div>
          <div>
            <label htmlFor="admin-post-status" className="block font-semibold">Status</label>
            <select id="admin-post-status"
              name="status"
              value={form.status}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, status: event.target.value as BlogPost['status'] }))
              }
              className="input-field mt-1 w-full rounded-xs px-3 text-base h-11"
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div>
            <label htmlFor="admin-post-published-at" className="block font-semibold">Published At</label>
            <input id="admin-post-published-at"
              name="published_at"
              autoComplete="off"
              type="datetime-local"
              value={form.published_at ? form.published_at.slice(0, 16) : ''}
              onChange={(event) =>
                setForm((prev) => ({
                  ...prev,
                  published_at: event.target.value
                    ? new Date(event.target.value).toISOString()
                    : null,
                }))
              }
              className="input-field mt-1 w-full rounded-xs px-3 text-base h-11"
            />
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="admin-post-excerpt" className="block font-semibold">Excerpt</label>
          <textarea id="admin-post-excerpt"
            name="excerpt"
            autoComplete="off"
            value={form.excerpt}
            onChange={(event) => setForm((prev) => ({ ...prev, excerpt: event.target.value }))}
            className="input-field mt-1 w-full min-h-[90px] rounded-xs px-3 text-base py-2.5"
          />
        </div>

        <div className="mt-4">
          <label htmlFor="admin-post-body" className="block font-semibold">Body</label>
          <textarea id="admin-post-body"
            name="body"
            autoComplete="off"
            value={form.body}
            onChange={(event) => setForm((prev) => ({ ...prev, body: event.target.value }))}
            className="input-field mt-1 w-full min-h-[240px] rounded-xs px-3 text-base py-2.5"
          />
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="admin-post-tags" className="block font-semibold">Tags (comma separated)</label>
            <input id="admin-post-tags"
              name="tags"
              autoComplete="off"
              type="text"
              value={form.tags.join(', ')}
              onChange={(event) =>
                setForm((prev) => ({
                  ...prev,
                  tags: event.target.value
                    .split(',')
                    .flatMap((tag) => tag.trim() || []),
                }))
              }
              className="input-field mt-1 w-full rounded-xs px-3 text-base h-11"
            />
          </div>
          <div>
            <label htmlFor="admin-post-seo-title" className="block font-semibold">SEO Title</label>
            <input id="admin-post-seo-title"
              name="seo_title"
              autoComplete="off"
              type="text"
              value={form.seo_title || ''}
              onChange={(event) => setForm((prev) => ({ ...prev, seo_title: event.target.value }))}
              className="input-field mt-1 w-full rounded-xs px-3 text-base h-11"
            />
          </div>
          <div>
            <label htmlFor="admin-post-seo-description" className="block font-semibold">SEO Description</label>
            <textarea id="admin-post-seo-description"
              name="seo_description"
              autoComplete="off"
              value={form.seo_description || ''}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, seo_description: event.target.value }))
              }
              className="input-field mt-1 w-full min-h-[80px] rounded-xs px-3 text-base py-2.5"
            />
          </div>
        </div>

        {status && <div className="mt-4 text-sm text-muted-foreground">{status}</div>}

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={savePost}
            disabled={!isConfigured || loading}
            className="cta-primary px-4 py-2 text-sm rounded-xs"
          >
            Save Post
          </button>
          {activeSlug && (
            <button
              type="button"
              onClick={deletePost}
              disabled={!isConfigured || loading}
              className="px-4 py-2 text-sm font-medium border border-border rounded-xs text-foreground hover:bg-muted disabled:opacity-50"
            >
              Delete Post
            </button>
          )}
        </div>
      </section>
    </div>
  )
}

'use client'

import AppShell from '../../../components/AppShell'
import { PageTop } from '../../../components/PageTop'
import RequireAuth from '../../../components/RequireAuth'
import BlogPostEditor from '../../../components/admin/BlogPostEditor'

export default function AdminBlogPageClient(): React.ReactElement {
  return (
    <RequireAuth>
      <AppShell
        board
        top={
          <PageTop
            plain
            title="Blog posts"
            lead="Write, edit and publish. You need the BLOG_ADMIN_KEY to load or save anything."
          />
        }
      >
        <BlogPostEditor />
      </AppShell>
    </RequireAuth>
  )
}

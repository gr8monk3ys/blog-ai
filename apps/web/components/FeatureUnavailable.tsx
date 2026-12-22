import Link from 'next/link'
import AppShell from './AppShell'
import { PageTop } from './PageTop'

/**
 * Full-page notice for a feature this deployment can't serve yet, for
 * example image generation or the knowledge base when no OpenAI key is set.
 */
export default function FeatureUnavailable({
  title,
  message,
}: {
  title: string
  message: string
}): React.ReactElement {
  return (
    <AppShell board top={<PageTop plain title={title} />}>
      <p role="status" className="max-w-xl text-lg leading-relaxed">
        {message}
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/generate" className="cta-primary h-12 rounded-xs px-7 text-base">
          Write a draft
        </Link>
        <Link href="/tools" className="cta-secondary h-12 rounded-xs px-7 text-base">
          Browse tools
        </Link>
      </div>
    </AppShell>
  )
}

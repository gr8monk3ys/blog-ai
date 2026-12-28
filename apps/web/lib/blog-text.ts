import type { BlogContent } from '../types/content'

/** A generated post as one text: what gets exported, and what History keeps. */
export function blogContentToPlainText(content: BlogContent): string {
  const lines: string[] = [content.title, '', content.description, '']
  for (const section of content.sections) {
    lines.push(`## ${section.title}`, '')
    for (const subtopic of section.subtopics) {
      if (subtopic.title) {
        lines.push(`### ${subtopic.title}`, '')
      }
      lines.push(subtopic.content, '')
    }
  }
  if (content.sources?.length) {
    lines.push('## Sources', '')
    for (const source of content.sources) lines.push(`[${source.id}] ${source.title}: ${source.url}`, '')
  }
  return lines.join('\n').trim()
}

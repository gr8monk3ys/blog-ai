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
  return lines.join('\n').trim()
}

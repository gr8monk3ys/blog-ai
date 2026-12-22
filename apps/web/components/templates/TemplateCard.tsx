'use client'
import { Template } from '../../types/templates'

interface TemplateCardProps {
  template: Template
  onUse?: (template: Template) => void
}

/** One template as a row: what it is, what it is for, and the button that opens it. */
export default function TemplateCard({ template, onUse }: TemplateCardProps) {
  return (
    <li className="grid gap-x-8 gap-y-3 border-b border-border py-5 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <h3 className="text-card-title">{template.name}</h3>
        {template.description ? (
          <p className="mt-1.5 max-w-[65ch] text-muted-foreground">{template.description}</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onUse?.(template)}
        aria-label={`Use the ${template.name} template`}
        className="cta-secondary h-11 justify-self-start rounded-xs px-5 sm:h-10"
      >
        Use it
      </button>
    </li>
  )
}

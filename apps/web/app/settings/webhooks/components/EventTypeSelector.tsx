'use client'

import { EVENT_TYPE_GROUPS, type WebhookEventType } from '../../../../types/webhooks'

interface EventTypeSelectorProps {
  selected: WebhookEventType[]
  onChange: (types: WebhookEventType[]) => void
}

export default function EventTypeSelector({ selected, onChange }: EventTypeSelectorProps) {
  function toggle(type: WebhookEventType) {
    if (selected.includes(type)) {
      onChange(selected.filter((t) => t !== type))
    } else {
      onChange([...selected, type])
    }
  }

  function toggleGroup(types: WebhookEventType[]) {
    const allSelected = types.every((t) => selected.includes(t))
    if (allSelected) {
      onChange(selected.filter((t) => !types.includes(t)))
    } else {
      const merged = new Set([...selected, ...types])
      onChange(Array.from(merged))
    }
  }

  return (
    <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
      {Object.entries(EVENT_TYPE_GROUPS).map(([key, group]) => (
        <div key={key}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-border font-semibold md:min-h-9">
            <input
              name="allSelected"
              type="checkbox"
              checked={group.types.every((t) => selected.includes(t))}
              onChange={() => toggleGroup(group.types)}
              className="size-5 accent-foreground"
            />
            All {group.label.toLowerCase()} events
          </label>
          {group.types.map((type) => (
            <label key={type} className="flex min-h-11 cursor-pointer items-center gap-3 md:min-h-9">
              <input
                name="eventTypes"
                value={type}
                type="checkbox"
                checked={selected.includes(type)}
                onChange={() => toggle(type)}
                className="size-5 accent-foreground"
              />
              <code className="text-sm">{type}</code>
            </label>
          ))}
        </div>
      ))}
    </div>
  )
}

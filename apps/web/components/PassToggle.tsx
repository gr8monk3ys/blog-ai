import { Description, Field } from '@headlessui/react'
import { Toggle } from './ui/Toggle'
import type { LlmFeatureFlags } from '../types/llm'

/**
 * Why each optional pass can't be switched on; undefined when it can. A backend
 * that doesn't report a pass (or hasn't answered yet) leaves it available.
 */
export function unavailablePasses(features: LlmFeatureFlags | null | undefined) {
  return {
    research: features?.web_research === false ? 'Web research isn’t set up on this server.' : undefined,
    seo: features?.seo_optimization === false ? 'Needs Google results, which aren’t set up on this server.' : undefined,
    factCheck: features?.fact_check === false ? 'Needs web research, which isn’t set up on this server.' : undefined,
  }
}

/** One extra pass, on or off. One the server can't run says why instead. */
export function PassToggle({
  label,
  toggleLabel,
  checked,
  onChange,
  unavailable,
  proLocked = false,
}: {
  label: string
  toggleLabel: string
  checked: boolean
  onChange: (checked: boolean) => void
  unavailable?: string
  /** The user's plan doesn't include it. */
  proLocked?: boolean
}): React.ReactElement {
  const off = Boolean(unavailable) || proLocked
  return (
    <Field>
      <div className="flex items-center justify-between gap-3">
        <span>
          {label}
          {proLocked && !unavailable && (
            <span className="ml-2 text-sm text-muted-foreground">Pro</span>
          )}
        </span>
        <Toggle
          checked={checked && !off}
          onChange={onChange}
          disabled={off}
          aria-label={toggleLabel}
        />
      </div>
      {unavailable && (
        <Description className="mt-1 text-muted-foreground">{unavailable}</Description>
      )}
    </Field>
  )
}

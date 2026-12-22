import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

// A white field with a dark hairline (`input-field`); an `aria-invalid` field
// takes the error border. See DESIGN.md → Components → Fields.
export const inputClassName =
  'input-field flex h-10 w-full rounded-xs px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50'

export type InputProps = InputHTMLAttributes<HTMLInputElement>

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, type = 'text', ...props },
  ref
) {
  return <input ref={ref} type={type} className={cn(inputClassName, className)} {...props} />
})

export default Input

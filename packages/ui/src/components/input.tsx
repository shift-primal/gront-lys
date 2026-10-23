import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'
import { Eye, EyeOff } from '../icons'
import { cn } from '../lib/cn'
import { useUiStrings } from '../strings'
import { Button } from './button'
import { useField } from './field'
import { Icon } from './icon'

export const controlStyles =
  'min-h-control w-full rounded-control border-2 border-border-control bg-surface px-3 text-text placeholder:text-text-muted aria-invalid:border-danger disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled-bg disabled:text-disabled-text'

type NativeProps<T extends 'input' | 'textarea'> = Omit<
  ComponentProps<T>,
  'id' | 'required' | 'aria-describedby' | 'aria-invalid'
>

export function Input({ className, disabled, ...props }: NativeProps<'input'>) {
  const field = useField()
  return (
    <input
      id={field.controlId}
      aria-describedby={field.describedBy}
      aria-invalid={field.invalid || undefined}
      aria-required={field.required || undefined}
      disabled={disabled ?? field.disabled}
      className={cn(controlStyles, className)}
      {...props}
    />
  )
}

export function Textarea({
  className,
  disabled,
  ...props
}: NativeProps<'textarea'>) {
  const field = useField()
  return (
    <textarea
      id={field.controlId}
      aria-describedby={field.describedBy}
      aria-invalid={field.invalid || undefined}
      aria-required={field.required || undefined}
      disabled={disabled ?? field.disabled}
      className={cn(controlStyles, 'min-h-24 py-2', className)}
      {...props}
    />
  )
}

type PasswordShown = {
  readonly shown: boolean
  readonly setShown: (shown: boolean) => void
  readonly ids: readonly string[]
  readonly register: (id: string) => () => void
}

const PasswordShownContext = createContext<PasswordShown | undefined>(undefined)

// Several password fields in one form (current, new, repeat) share one show and hide toggle: the
// first field carries it, the others pass `toggle={false}`, and pressing it shows or hides them all.
export function PasswordGroup({ children }: { readonly children: ReactNode }) {
  const [shown, setShown] = useState(false)
  const [ids, setIds] = useState<readonly string[]>([])
  const register = useCallback((id: string) => {
    setIds((current) => (current.includes(id) ? current : [...current, id]))
    return () => setIds((current) => current.filter((x) => x !== id))
  }, [])
  return (
    <PasswordShownContext value={{ shown, setShown, ids, register }}>
      {children}
    </PasswordShownContext>
  )
}

// A password field with a show and hide toggle (spec 0006, AC-16). The toggle is a real button
// with `aria-pressed`, so its state is read out, and it never submits the form. Inside a
// `PasswordGroup` the toggle is shared; `toggle={false}` leaves it to the group's first field.
export function PasswordInput({
  className,
  disabled,
  toggle = true,
  ...props
}: Omit<NativeProps<'input'>, 'type'> & { readonly toggle?: boolean }) {
  const field = useField()
  const { showPassword } = useUiStrings()
  const group = useContext(PasswordShownContext)
  const [ownShown, setOwnShown] = useState(false)
  const shown = group ? group.shown : ownShown
  const register = group?.register
  useEffect(() => register?.(field.controlId), [register, field.controlId])
  return (
    <div className="flex min-w-0 items-stretch gap-2">
      <input
        id={field.controlId}
        type={shown ? 'text' : 'password'}
        aria-describedby={field.describedBy}
        aria-invalid={field.invalid || undefined}
        aria-required={field.required || undefined}
        disabled={disabled ?? field.disabled}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn(controlStyles, 'min-w-0 flex-1', className)}
        {...props}
      />
      {toggle ? (
        <Button
          variant="secondary"
          iconOnly
          aria-label={showPassword}
          aria-pressed={shown}
          aria-controls={
            group && group.ids.length > 0
              ? group.ids.join(' ')
              : field.controlId
          }
          disabled={disabled ?? field.disabled}
          onClick={() =>
            group ? group.setShown(!group.shown) : setOwnShown((s) => !s)
          }
        >
          <Icon icon={shown ? EyeOff : Eye} />
        </Button>
      ) : null}
    </div>
  )
}

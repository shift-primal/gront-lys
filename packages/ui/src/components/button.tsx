import { Button as BaseButton } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

export const buttonStyles = cva(
  [
    'inline-flex min-h-control items-center justify-center gap-2',
    'rounded-control border-2 border-transparent px-4 text-base font-medium',
    'cursor-pointer select-none transition-colors duration-150 ease-ui',
    'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled-bg disabled:text-disabled-text',
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-primary text-on-primary enabled:hover:bg-primary-hover enabled:active:bg-primary-active',
        secondary:
          'border-border-control bg-surface text-text enabled:hover:bg-nav-current-bg',
        ghost: 'bg-transparent text-text enabled:hover:bg-nav-current-bg',
        // A ghost button that lines up with the menu links in the sidebar, full width and left aligned.
        nav: 'w-full justify-start bg-transparent px-3 text-text enabled:hover:bg-nav-current-bg',
        danger:
          'bg-danger text-on-danger enabled:hover:bg-danger-hover enabled:active:bg-danger-hover',
      },
      iconOnly: {
        true: 'min-w-control px-0',
        false: '',
      },
    },
    compoundVariants: [
      { variant: 'nav', iconOnly: true, class: 'justify-center px-0' },
    ],
    defaultVariants: { variant: 'primary', iconOnly: false },
  },
)

type BaseProps = Omit<
  ComponentProps<typeof BaseButton>,
  'aria-label' | 'className'
> &
  Pick<VariantProps<typeof buttonStyles>, 'variant'> & {
    readonly className?: string
  }

// An icon only button has no visible text, so TypeScript asks for its accessible name.
export type ButtonProps =
  | (BaseProps & { readonly iconOnly?: false; readonly 'aria-label'?: string })
  | (BaseProps & { readonly iconOnly: true; readonly 'aria-label': string })

export function Button({
  variant,
  iconOnly,
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      type={type}
      className={cn(buttonStyles({ variant, iconOnly }), className)}
      {...props}
    />
  )
}

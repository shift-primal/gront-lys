import { Button as BaseButton } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

export const buttonStyles = cva(
  [
    'inline-flex min-h-control items-center justify-center gap-2 no-underline',
    'rounded-control border border-transparent px-4 text-base font-semibold',
    'cursor-pointer select-none transition-colors duration-(--motion-fast) ease-ui',
    'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled-bg disabled:text-disabled-text',
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-primary text-on-primary enabled:hover:bg-primary-hover enabled:active:bg-primary-active',
        secondary:
          'border-border-control bg-surface text-text enabled:hover:bg-hover',
        ghost: 'bg-transparent text-text enabled:hover:bg-hover',
        // A ghost button that lines up with the menu links in the sidebar, full width and left aligned.
        nav: 'w-full justify-start bg-transparent px-3 font-medium text-text enabled:hover:bg-hover',
        danger:
          'bg-danger text-on-danger enabled:hover:bg-danger-hover enabled:active:bg-danger-hover',
        // The account button in the header: a round avatar (spec 0032, AC-5).
        avatar:
          'size-11 min-h-11 rounded-full px-0 text-head-text enabled:hover:bg-head-hover',
        // The round Meld button that rises out of the phone tab bar (spec 0032, AC-8).
        meld: 'size-meld min-h-meld rounded-full bg-meld px-0 text-on-meld shadow-raised',
      },
      iconOnly: {
        true: 'min-w-control px-0',
        false: '',
      },
    },
    compoundVariants: [
      // A ghost with words reads as an action, in the main colour like a link; an icon only one
      // (a row's menu, a close cross) stays in the text colour.
      { variant: 'ghost', iconOnly: false, class: 'text-primary' },
      { variant: 'nav', iconOnly: true, class: 'justify-center px-0' },
      // The account button stays 44px wide like its avatar, not the 48px of a phone's controls.
      { variant: 'avatar', iconOnly: true, class: 'min-w-11' },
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

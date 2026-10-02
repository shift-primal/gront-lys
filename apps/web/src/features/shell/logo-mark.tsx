// The brand mark until a real logo exists: a teal rounded square with a white dot. Decorative; the name sits beside it.
export function LogoMark() {
  return (
    <span
      aria-hidden
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-tile bg-primary"
    >
      <span className="size-2.5 rounded-full bg-mark" />
    </span>
  )
}

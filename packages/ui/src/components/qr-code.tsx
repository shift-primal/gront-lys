// A QR code drawn from its modules (true is dark), one SVG path, dark on light in both themes
// so every camera app can read it. The caller makes the modules and gives the label; the same
// content must also sit beside it as text, its alternative for anyone who cannot scan.
export function QrCode({
  modules,
  label,
}: {
  readonly modules: readonly (readonly boolean[])[]
  readonly label: string
}) {
  const size = modules.length
  const path = modules
    .flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])),
    )
    .join('')
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="size-48 shrink-0 rounded-control bg-qr-paper p-2 text-qr-ink"
    >
      <path d={path} className="fill-current" />
    </svg>
  )
}

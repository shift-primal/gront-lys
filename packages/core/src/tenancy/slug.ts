const maxSlugLength = 48
const minSlugLength = 3

const letters: Readonly<Record<string, string>> = { æ: 'ae', ø: 'o', å: 'a' }

// The address suggested from a school's display name while the admin types (spec 0008, AC-5).
// Undefined when fewer than 3 characters are left, so the field stays empty.
export function suggestSlug(displayName: string): string | undefined {
  const plain = displayName
    .toLowerCase()
    .replace(/[æøå]/g, (c) => letters[c] ?? c)
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const cut =
    plain.length <= maxSlugLength || plain[maxSlugLength] === '-'
      ? plain.slice(0, maxSlugLength)
      : cutAtWord(plain.slice(0, maxSlugLength))
  const slug = cut.replace(/-+$/, '')
  return slug.length >= minSlugLength ? slug : undefined
}

// Back to the last whole word; one long word is cut where it stands.
function cutAtWord(s: string): string {
  const last = s.lastIndexOf('-')
  return last > 0 ? s.slice(0, last) : s
}

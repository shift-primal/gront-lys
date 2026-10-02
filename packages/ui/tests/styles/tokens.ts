import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const tokensPath = fileURLToPath(
  new URL('../../src/styles/tokens.css', import.meta.url),
)

export type TokenMap = ReadonlyMap<string, string>

// The text between the braces of the rule that starts with `selector`.
function blockOf(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`)
  if (start === -1) throw new Error(`tokens.css has no block for ${selector}`)
  const open = css.indexOf('{', start)
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++
    if (css[i] === '}') depth--
    if (depth === 0) return css.slice(open + 1, i)
  }
  throw new Error(`tokens.css block for ${selector} is not closed`)
}

function declarations(block: string): TokenMap {
  const map = new Map<string, string>()
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = match
    if (name && value) map.set(name, value.trim())
  }
  return map
}

export function readTokens() {
  const css = readFileSync(tokensPath, 'utf8')
  const light = declarations(blockOf(css, ':root'))
  const darkDevice = declarations(blockOf(css, ':root:not([data-theme])'))
  const darkChosen = declarations(blockOf(css, ":root[data-theme='dark']"))
  return { css, light, darkDevice, darkChosen }
}

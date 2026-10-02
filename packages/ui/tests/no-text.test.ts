import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const srcDir = fileURLToPath(new URL('../src', import.meta.url))
const textAttributes = new Set(['aria-label', 'placeholder', 'title', 'alt'])

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

// Text a person would read, written straight into JSX: a text node, or a literal label attribute.
export function visibleTextIn(source: string, fileName = 'file.tsx'): string[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const found: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && node.text.trim() !== '') {
      found.push(`text "${node.text.trim()}"`)
    }
    if (ts.isJsxAttribute(node) && textAttributes.has(node.name.getText())) {
      const init = node.initializer
      const literal =
        init && ts.isStringLiteral(init)
          ? init
          : init &&
              ts.isJsxExpression(init) &&
              init.expression &&
              (ts.isStringLiteral(init.expression) ||
                ts.isNoSubstitutionTemplateLiteral(init.expression))
            ? init.expression
            : undefined
      if (literal) found.push(`${node.name.getText()}="${literal.text}"`)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

describe('packages/ui holds no user visible text (spec 0005, AC-11)', () => {
  it('catches text in JSX and literal labels', () => {
    expect(visibleTextIn('const a = <button>Lagre</button>')).toEqual([
      'text "Lagre"',
    ])
    expect(visibleTextIn('const a = <input aria-label="Søk" />')).toEqual([
      'aria-label="Søk"',
    ])
    expect(visibleTextIn("const a = <i title={'Hjelp'} />")).toEqual([
      'title="Hjelp"',
    ])
    expect(visibleTextIn('const a = <b aria-label={label}>{text}</b>')).toEqual(
      [],
    )
  })

  const files = filesUnder(srcDir).filter((path) => path.endsWith('.tsx'))
  it('scans the components', () => {
    expect(files.length).toBeGreaterThan(5)
  })
  for (const path of files) {
    it(`${relative(srcDir, path)} has no literal text`, () => {
      expect(visibleTextIn(readFileSync(path, 'utf8'), path)).toEqual([])
    })
  }
})

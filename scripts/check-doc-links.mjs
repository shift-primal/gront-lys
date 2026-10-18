#!/usr/bin/env node
// Fails when a Markdown file links to a repo file or folder that does not exist. Checks relative
// and root-absolute (/docs/...) links outside code blocks; web links, in-page anchors and ~ paths
// are not checked. Vendored skills (.claude/skills, .agents) are skipped. No dependencies, so CI
// runs it before installing anything.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const root = resolve(dirname(new URL(import.meta.url).pathname), '..')
const skip = new Set([
  'node_modules',
  '.git',
  '.output',
  'dist',
  '.agents',
  '.agent-cache',
])

const markdownFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (
        skip.has(entry.name) ||
        relative(root, path) === join('.claude', 'skills')
      )
        return []
      return markdownFiles(path)
    }
    return entry.name.endsWith('.md') ? [path] : []
  })

const linkTargets = (text) =>
  text
    .replace(/^(```|~~~)[\s\S]*?^\1/gm, '')
    .replace(/`[^`\n]*`/g, '')
    .matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)

const broken = markdownFiles(root).flatMap((file) =>
  [...linkTargets(readFileSync(file, 'utf8'))]
    .map((match) => match[1])
    .filter(
      (target) => !/^[a-z][a-z0-9+.-]*:/i.test(target) && !/^[#~]/.test(target),
    )
    .filter((target) => {
      const path = decodeURIComponent(target.split(/[#?]/)[0])
      const absolute = path.startsWith('/')
        ? join(root, path)
        : resolve(dirname(file), path)
      return !existsSync(absolute)
    })
    .map((target) => `${relative(root, file)}: ${target}`),
)

if (broken.length > 0) {
  console.error(
    `Links to missing files:\n${broken.map((line) => `  ${line}`).join('\n')}`,
  )
  process.exit(1)
}
console.log('Doc links OK')

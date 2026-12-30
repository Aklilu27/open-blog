// Compiles ../index.mdx with the real MDX compiler plus remark-math — the
// same MDX + KaTeX-delimiter pipeline the blog uses (see the repo's
// published posts, which write $...$ math with raw braces). This validates
// MDX grammar, frontmatter, JSX usage, and that math is tokenized as math
// (not misread as JSX expressions). No imports are resolved and no HTML is
// rendered: this is a syntax/parse check, not a site build.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { compile } from '@mdx-js/mdx'
import remarkMath from 'remark-math'

const dir = path.dirname(fileURLToPath(import.meta.url))
const file = path.join(dir, '..', 'index.mdx')
const source = readFileSync(file, 'utf8')

const out = String(await compile(source, { format: 'mdx', remarkPlugins: [remarkMath] }))

const checks = [
  ['compiled output is non-trivial JS', out.length > 1000],
  [
    'all four component imports retained',
    ['Acceptance', 'DraftLength', 'Mixture', 'Roofline'].every((name) => out.includes(`./${name}`)),
  ],
  ['frontmatter exported (publishOnZeroShotMind)', out.includes('publishOnZeroShotMind')],
  ['inline math tokenized as math nodes', out.includes('math-inline')],
  ['display math tokenized as math nodes', out.includes('math-display')],
]

let failed = false
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`)
  if (!ok) failed = true
}
if (failed) process.exit(1)
console.log(`MDX COMPILE OK (${out.length} bytes of compiled JS)`)

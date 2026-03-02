#!/usr/bin/env node
const fs = require('fs')
const path = require('path')

// Usage: node scripts/applyDrafts.js [drafts.json]
const arg = process.argv[2] || 'editorDrafts.json'
const src = path.resolve(process.cwd(), arg)
if (!fs.existsSync(src)) {
  console.error('File not found:', src)
  process.exit(2)
}

const raw = fs.readFileSync(src, 'utf8')
let drafts
try {
  drafts = JSON.parse(raw)
} catch (e) {
  console.error('Invalid JSON in', src)
  process.exit(2)
}

const outDir = path.resolve(process.cwd(), 'src', 'posts')
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true })

for (const [slug, content] of Object.entries(drafts)) {
  const filename = path.join(outDir, `${slug}.md`)
  fs.writeFileSync(filename, content, 'utf8')
  console.log('Wrote', filename)
}

console.log('Done. Remember to `git add` and commit the new files if desired.')

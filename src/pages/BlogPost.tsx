import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'

type ParsedFrontmatter = { data: Record<string, unknown>; content: string }

function parseFrontmatter(raw: string): ParsedFrontmatter {
  const result: ParsedFrontmatter = { data: {}, content: raw }
  if (!raw.startsWith('---')) return result
  const endIdx = raw.indexOf('\n---', 3)
  if (endIdx === -1) return result
  const fm = raw.slice(3, endIdx).trim()
  const content = raw.slice(endIdx + 4).trim()
  const lines = fm.split(/\r?\n/)
  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    if (!line) { i++; continue }
    if (line.startsWith('tags:')) {
      const tags: string[] = []
      i++
      while (i < lines.length && lines[i].trim().startsWith('-')) {
        tags.push(lines[i].trim().replace(/^-\s*/, ''))
        i++
      }
      result.data.tags = tags
      continue
    }
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (m) {
      let val = m[2].trim()
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1)
      }
      result.data[m[1]] = val
    }
    i++
  }
  result.content = content
  return result
}

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>()
  const [content, setContent] = useState<string | null>(null)
  const [meta, setMeta] = useState<Record<string, unknown> | null>(null)

  useEffect(() => {
    const modules = import.meta.glob('../posts/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    for (const [path, raw] of Object.entries(modules)) {
      const parsed = parseFrontmatter(raw)
      const s = parsed.data.slug || path.split('/').pop()?.replace('.md', '')
      if (s === slug) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setContent(parsed.content)
        setMeta(parsed.data)
        break
      }
    }
  }, [slug])

  if (!content) return <div className="loading-message">Laddar inlägg…</div>

  return (
    <article>
      <h2>{meta?.title}</h2>
      {meta?.date && <div className="article-date">{meta.date}</div>}
      {meta?.tags && meta.tags.length > 0 && (
        <div className="article-tags">
          <strong>Taggar:</strong>
          {meta.tags.map((tag: string) => (
            <Link key={tag} className="tag-pill" to={`/blog?tag=${encodeURIComponent(tag)}`}>{tag}</Link>
          ))}
        </div>
      )}
      {meta?.cover && <img src={meta.cover} alt={meta.title} />}
      <ReactMarkdown>{content}</ReactMarkdown>
      <p className="back-link"><Link to="/blog">← Tillbaka till blogg</Link></p>
    </article>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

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

type PostMeta = {
  title: string
  date?: string
  tags?: string[]
  slug: string
  excerpt?: string
  cover?: string
}

export default function BlogList() {
  const [posts, setPosts] = useState<PostMeta[]>([])
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTag = searchParams.get('tag') || ''
  const pageParam = parseInt(searchParams.get('page') || '1', 10)
  const currentPage = isNaN(pageParam) || pageParam < 1 ? 1 : pageParam

  useEffect(() => {
    const modules = import.meta.glob('../posts/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const list = Object.entries(modules).map(([path, raw]) => {
      const parsed = parseFrontmatter(raw)
      const slug = parsed.data.slug || path.split('/').pop()?.replace('.md', '') || ''
      const first = (parsed.content || '').split(/\n\s*\n/)[0] || ''
      const excerpt = first.length > 240 ? first.slice(0, 240) + '…' : first
      return {
        title: parsed.data.title || slug,
        date: parsed.data.date,
        tags: parsed.data.tags || [],
        slug,
        excerpt,
        cover: parsed.data.cover,
      } as PostMeta
    })

    list.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPosts(list)
  }, [])

  const allTags = useMemo(() => {
    const set = new Set<string>()
    posts.forEach((p) => (p.tags || []).forEach((t) => set.add(t)))
    return Array.from(set).sort()
  }, [posts])

  const filtered = useMemo(() => {
    if (!activeTag) return posts
    return posts.filter((p) => (p.tags || []).includes(activeTag))
  }, [posts, activeTag])

  // pagination
  const pageSize = 4
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const paged = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, currentPage])

  function toggleTag(tag: string) {
    if (activeTag === tag) {
      setSearchParams({})
    } else {
      setSearchParams({ tag, page: '1' })
    }
  }

  function changePage(p: number) {
    const params: Record<string, string> = {}
    if (activeTag) params.tag = activeTag
    if (p > 1) params.page = String(p)
    setSearchParams(params)
  }

  return (
    <div className="blog-list">
      <h2>Blogg</h2>
      {allTags.length > 0 && (
        <div className="tag-list">
          <strong>Taggar:</strong>
          {allTags.map((t) => (
            <button
              key={t}
              onClick={() => toggleTag(t)}
              className={t === activeTag ? 'active' : ''}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      <ul className="post-list">
        {paged.length === 0 && <li className="no-posts">Inga inlägg hittades.</li>}
        {paged.map((p) => (
          <li key={p.slug} className="post-item">
            {p.cover && <img src={p.cover} alt={p.title} />}
            <div className="post-content">
              <div>
                <h3><Link to={`/blog/${p.slug}`}>{p.title}</Link></h3>
                <div className="post-meta">
                  {p.date && <span className="date">{p.date}</span>}
                  {p.tags && p.tags.length > 0 && (
                    <span className="tags">{p.tags.join(', ')}</span>
                  )}
                </div>
              </div>
              {p.excerpt && <p className="excerpt">{p.excerpt}</p>}
            </div>
          </li>
        ))}
      </ul>

      {pageCount > 1 && (
        <div className="pagination">
          <button
            onClick={() => changePage(currentPage - 1)}
            disabled={currentPage <= 1}
          >Föregående</button>
          {[...Array(pageCount)].map((_, idx) => {
            const pg = idx + 1
            return (
              <button
                key={pg}
                onClick={() => changePage(pg)}
                className={pg === currentPage ? 'active' : ''}
              >{pg}</button>
            )
          })}
          <button
            onClick={() => changePage(currentPage + 1)}
            disabled={currentPage >= pageCount}
          >Nästa</button>
        </div>
      )}
    </div>
  )
}

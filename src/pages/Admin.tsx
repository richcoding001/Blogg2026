import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'

type Post = {
  slug: string
  title: string
  date?: string
  tags?: string[]
  content: string
    raw?: string
    cover?: string
}

function parseFrontmatter(raw: string) {
  const result: { data: Record<string, unknown>; content: string } = { data: {}, content: raw }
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

export default function Admin() {
  const auth = useAuth()
  const [posts, setPosts] = useState<Post[]>([])
  const [selected, setSelected] = useState<Post | null>(null)
  const [saving, setSaving] = useState(false)

  const [serverStatus, setServerStatus] = useState<{ ok: boolean; https?: boolean; certExists?: boolean; saveSecretRequired?: boolean; url?: string; message?: string } | null>(null)

  // server default may be overridden via env
  const DEFAULT_SERVER = import.meta.env.VITE_SERVER_URL || 'http://localhost:4000'

  useEffect(() => {
    const modules = import.meta.glob('../posts/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const list: Post[] = Object.entries(modules).map(([path, raw]) => {
      const parsed = parseFrontmatter(raw)
      const slug = (parsed.data.slug as string) || path.split('/').pop()?.replace('.md', '') || ''
      return {
        slug,
        title: (parsed.data.title as string) || slug,
        date: parsed.data.date as string | undefined,
        tags: (parsed.data.tags as string[]) || [],
        content: parsed.content || '',
        raw,
      }
    })

    // merge with drafts from localStorage
    try {
      const raw = localStorage.getItem('editorDrafts')
      if (raw) {
        const drafts = JSON.parse(raw) as Record<string, string>
        for (const [slug, dr] of Object.entries(drafts)) {
          const parsed = parseFrontmatter(dr)
          const idx = list.findIndex((p) => p.slug === slug)
          const p: Post = {
            slug,
            title: (parsed.data.title as string) || slug,
            date: parsed.data.date as string | undefined,
            tags: (parsed.data.tags as string[]) || [],
            content: parsed.content || '',
            raw: dr,
          }
          if (idx >= 0) list[idx] = p
          else list.unshift(p)
        }
      }
    } catch {
      // ignore errors merging drafts
    }

    setPosts(list)
  }, [])

  useEffect(() => {
    checkServer(DEFAULT_SERVER)
  }, [DEFAULT_SERVER])

  async function checkServer(baseUrl: string) {
    try {
      const url = `${baseUrl.replace(/\/$/, '')}/api/status`
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 2500)
      const res = await fetch(url, { signal: ctrl.signal })
      clearTimeout(timer)
      if (!res.ok) throw new Error('status ' + res.status)
      const json = await res.json()
      setServerStatus({ ok: true, https: !!json.https, certExists: !!json.certExists, saveSecretRequired: !!json.saveSecretRequired, url: baseUrl })
      return
    } catch {
      // try http
      try {
        const url = `${baseUrl.replace(/^https:\/\//, 'http://').replace(/\/$/, '')}/api/status`
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), 2500)
        const res = await fetch(url, { signal: ctrl.signal })
        clearTimeout(timer)
        if (!res.ok) throw new Error('status ' + res.status)
        const json = await res.json()
        setServerStatus({ ok: true, https: false, certExists: !!json.certExists, saveSecretRequired: !!json.saveSecretRequired, url: url.replace(/\/api\/status$/, '') })
        return
      } catch {
        setServerStatus({ ok: false, message: 'Ingen server hittades på lokala adresser' })
      }
    }
  }


  function startNew() {
    setSelected({ slug: 'nytt-inlagg', title: 'Nytt inlägg', content: '', tags: [], date: undefined })
  }

  function editPost(p: Post) {
    setSelected({ ...p })
  }

  function downloadRaw(slug: string) {
    const p = posts.find((x) => x.slug === slug)
    if (!p) return
    const blob = new Blob([p.raw || buildRaw(p)], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slug}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  function buildRaw(p: Post) {
    const lines = ['---']
    if (p.title) lines.push(`title: "${p.title.replace(/"/g, '\\"')}"`)
    if (p.date) lines.push(`date: "${p.date}"`)
    if (p.cover) lines.push(`cover: "${p.cover}"`)
    if (p.tags && p.tags.length > 0) {
      lines.push('tags:')
      p.tags.forEach((t) => lines.push(`  - ${t}`))
    }
    lines.push(`slug: "${p.slug}"`)
    lines.push('---', '', p.content || '')
    return lines.join('\n')
  }

  function saveDraft(p: Post) {
    setSaving(true)
    try {
      const raw = buildRaw(p)
      const stored = JSON.parse(localStorage.getItem('editorDrafts') || '{}') as Record<string, string>
      stored[p.slug] = raw
      localStorage.setItem('editorDrafts', JSON.stringify(stored))

      // update posts state
      setPosts((prev) => {
        const idx = prev.findIndex((x) => x.slug === p.slug)
        const np = { ...p, raw }
        if (idx >= 0) {
          const copy = [...prev]
          copy[idx] = np
          return copy
        }
        return [np, ...prev]
      })
      setSelected(null)
    } catch (e) {
      console.error(e)
    }
    setSaving(false)
  }

  function removeDraft(slug: string) {
    try {
      const stored = JSON.parse(localStorage.getItem('editorDrafts') || '{}') as Record<string, string>
      delete stored[slug]
      localStorage.setItem('editorDrafts', JSON.stringify(stored))
      // reload
      setPosts((prev) => prev.filter((p) => p.slug !== slug))
      if (selected?.slug === slug) setSelected(null)
    } catch {
      // ignore
    }
  }

  return (
    <div className="admin-container">
      <h2>Adminpanel</h2>
      <p className="admin-welcome">Välkommen, <strong>{auth.user?.username}</strong> — roll: <em>{auth.user?.role}</em></p>

      <div className="admin-layout">
        <aside className="admin-sidebar">
          <div className="sidebar-header">
            <h3>Inlägg</h3>
            <button onClick={startNew} className="btn btn-primary btn-sm">Nytt</button>
          </div>
          <ul className="admin-post-list">
            {posts.map((p) => (
              <li key={p.slug} className="admin-post-item">
                <strong>{p.title}</strong>
                <div className="admin-post-slug">{p.slug}</div>
                <div className="admin-post-actions">
                  <button onClick={() => editPost(p)}>Redigera</button>
                  <button onClick={() => downloadRaw(p.slug)}>Exportera</button>
                </div>
              </li>
            ))}
          </ul>
          
          <div className="admin-section">
            <button onClick={() => {
              try {
                const raw = localStorage.getItem('editorDrafts') || '{}'
                const blob = new Blob([raw], { type: 'application/json;charset=utf-8' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = 'editorDrafts.json'
                a.click()
                URL.revokeObjectURL(url)
              } catch (e) {
                console.error(e)
              }
            }}>Exportera alla drafts (JSON)</button>
            <div className="admin-section-text">
              Ladda ner `editorDrafts.json` och kör sedan i projektroten:
              <pre>npm run apply-drafts editorDrafts.json</pre>
            </div>
          </div>

          <div className="admin-section">
            <div className="server-status-container">
              <div className="server-status-text">
                {serverStatus ? (
                  serverStatus.ok ? (
                    <div className={serverStatus.https ? 'status-ok' : 'status-warning'}>
                      {serverStatus.https ? 'HTTPS server tillgänglig' : 'HTTP server tillgänglig'}
                      {serverStatus.saveSecretRequired ? ' — save secret krävs' : ''}
                    </div>
                  ) : (
                    <div className="status-error">{serverStatus.message || 'Server ej tillgänglig'}</div>
                  )
                ) : (
                  <div className="status-loading">Kontrollerar server...</div>
                )}
              </div>
              <button onClick={() => checkServer(DEFAULT_SERVER)} className="btn btn-primary btn-sm">Uppdatera</button>
            </div>

            <button onClick={async () => {
              try {
                const raw = localStorage.getItem('editorDrafts') || '{}'
                const drafts = JSON.parse(raw)
                const defaultUrl = serverStatus?.url || DEFAULT_SERVER
                const serverUrl = prompt('Server URL (ex: ' + DEFAULT_SERVER + ')', defaultUrl)
                if (!serverUrl) return

                try {
                  const ctrl = new AbortController()
                  const timer = setTimeout(() => ctrl.abort(), 3000)
                  const res = await fetch(`${serverUrl.replace(/\/$/, '')}/api/status`, { signal: ctrl.signal })
                  clearTimeout(timer)
                  if (!res.ok) throw new Error('Status code ' + res.status)
                  const status = await res.json()
                  const protocol = status.https ? 'HTTPS' : 'HTTP'
                  const proceed = confirm(`Server svar: ${protocol} tillgänglig.\nSpara nu?`)
                  if (!proceed) return
                } catch (pingErr) {
                  const retry = confirm(`Server svar: OANSLUTLIG (${pingErr}).\n\nFörsöka ändå?`)
                  if (!retry) return
                }

                const secret = prompt('Save secret (leave empty if none)') || ''
                const res = await fetch(`${serverUrl.replace(/\/$/, '')}/api/save`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    ...(secret ? { 'X-Save-Secret': secret } : {}),
                  },
                  body: JSON.stringify({ drafts })
                })
                if (!res.ok) {
                  const text = await res.text()
                  alert('Server error: ' + res.status + '\n' + text)
                  return
                }
                const data = await res.json()
                alert('Saved to repo:\n' + JSON.stringify(data, null, 2))
              } catch (e) {
                alert('Fel vid sparande: ' + e)
              }
            }} style={{ width: '100%'}}>Spara direkt till repo (server)</button>
            <div className="admin-section-text">
              Starta server lokalt i projektroten med `npm run server` (kan kräva att du sätter env SAVE_SECRET).
            </div>
          </div>
        </aside>

        <section className="admin-editor">
          {selected ? (
            <div>
              <h3 className="admin-editor-title">Redigera: {selected.slug}</h3>
              <div>
                <div className="admin-form-group">
                  <input value={selected.title} onChange={(e) => setSelected({ ...selected, title: e.target.value })} placeholder="Titel" />
                  <input value={selected.date || ''} onChange={(e) => setSelected({ ...selected, date: e.target.value })} placeholder="YYYY-MM-DD" />
                  <input value={(selected.tags || []).join(', ')} onChange={(e) => setSelected({ ...selected, tags: e.target.value.split(',').map(s=>s.trim()).filter(Boolean) })} placeholder="tag1, tag2" />
                  <input value={selected.slug} onChange={(e) => setSelected({ ...selected, slug: e.target.value })} placeholder="slug" />
                </div>
                <div className="admin-image-uploads">
                  <label className="admin-image-label">
                    <span>Infoga bild</span>
                    <input type="file" accept="image/*" onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      const data = await new Promise<string | null>((res) => {
                        const r = new FileReader()
                        r.onload = () => res(String(r.result))
                        r.onerror = () => res(null)
                        r.readAsDataURL(f)
                      })
                      if (!data) return
                      setSelected((s) => s ? { ...s, content: (s.content || '') + `\n\n![${f.name}](${data})\n` } : null)
                      ;(e.target as HTMLInputElement).value = ''
                    }} />
                  </label>

                  <label className="admin-image-label">
                    <span>Coverbild</span>
                    <input type="file" accept="image/*" onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      const data = await new Promise<string | null>((res) => {
                        const r = new FileReader()
                        r.onload = () => res(String(r.result))
                        r.onerror = () => res(null)
                        r.readAsDataURL(f)
                      })
                      if (!data) return
                      setSelected((s) => s ? { ...s, cover: data } : null)
                      ;(e.target as HTMLInputElement).value = ''
                    }} />
                  </label>
                </div>

                {selected.cover && (
                  <div className="cover-preview">
                    <div className="cover-preview-label">Cover preview:</div>
                    <img src={selected.cover} alt="cover" className="cover-preview-img" />
                  </div>
                )}

                <textarea value={selected.content} onChange={(e) => setSelected({ ...selected, content: e.target.value })} rows={18} className="admin-textarea" />
              </div>
              <div className="admin-actions">
                <button onClick={() => saveDraft(selected)} disabled={saving} className="primary">Spara (localStorage)</button>
                <button onClick={() => downloadRaw(selected.slug)} className="secondary">Exportera .md</button>
                <button onClick={() => { setSelected(null) }} className="secondary">Avbryt</button>
                <button onClick={() => removeDraft(selected.slug)} className="danger">Ta bort draft</button>
              </div>
            </div>
          ) : (
            <div className="admin-empty">Välj ett inlägg att redigera eller klicka "Nytt".</div>
          )}
        </section>
      </div>
    </div>
  )
}

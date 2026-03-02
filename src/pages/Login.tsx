import type { FormEvent } from 'react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

export default function Login() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const next = searchParams.get('next') || '/'

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'user' | 'admin'>('user')
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const ok = await auth.login(username.trim(), password, role)
    if (!ok) {
      setError('Felaktiga inloggningsuppgifter')
      return
    }
    navigate(next)
  }

  return (
    <div className="login-container">
      <div className="login-card">
        <h2 className="login-title">Logga in</h2>
        <p className="login-subtitle">Välj din roll och logga in för att fortsätta</p>
        
        <form onSubmit={onSubmit} className="login-form">
          <div className="form-group">
            <label className="form-label">Användarnamn</label>
            <input 
              value={username} 
              onChange={(e) => setUsername(e.target.value)} 
              placeholder="Ditt användarnamn"
              type="text"
            />
          </div>
          
          <div className="form-group">
            <label className="form-label">Lösenord</label>
            <input 
              type="password" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              placeholder="Ditt lösenord"
            />
          </div>
          
          <div className="form-group">
            <label className="form-label">Roll</label>
            <select 
              value={role} 
              onChange={(e) => setRole(e.target.value as 'user' | 'admin')}
            >
              <option value="user">Användare</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          
          {error && (
            <div className="error-message">
              {error}
            </div>
          )}
          
          <button 
            type="submit"
            className="btn btn-primary btn-block"
          >
            Logga in
          </button>
        </form>
      </div>
      
      <div className="login-info">
        <p>
          <strong>Demokonto:</strong> Lösenordet skickas till den medföljande servern, som kontrollerar SHA‑256‑hashen och returnerar en tillfällig token. Syftet är att förhindra att du kan byta roll manuellt i `localStorage`.
        </p>
        <p>
          Server‑adressen kan ändras med <code>VITE_SERVER_URL</code> (t.ex. <code>http://localhost:4001</code> om du kör backend på en annan port).
        </p>
        <p>
          I demo‑läge (när servern inte svarar) faller inloggningen tillbaka till klient‑baserad hash: användarnamn är valfritt, admin‑lösenordet jämförs mot en inbäddad SHA‑256 ("admin" som exempel) och vanliga användare kan ange valfritt icke‑tomt lösenord.
        </p>
      </div>
    </div>
  )
}

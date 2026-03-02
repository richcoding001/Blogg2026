import { Routes, Route, Link, useNavigate } from 'react-router-dom'
import './App.css'
import BlogList from './pages/BlogList'
import BlogPost from './pages/BlogPost'
import Login from './pages/Login'
import Admin from './pages/Admin'
import { useAuth, RequireAuth } from './auth/AuthProvider'

function Home() {
  return (
    <div className="home-hero">
      <h1 className="home-title">Min blogg</h1>
      <p className="home-description">En modern, snygga blogg byggd med React, TypeScript och traditionell CSS. Läs inlägg, filtrera på taggar och utforska.</p>
      <div className="home-buttons">
        <Link to="/blog" className="btn btn-primary">Läs bloggen</Link>
        <Link to="/login" className="btn btn-secondary">Logga in</Link>
      </div>
    </div>
  )
}

function App() {
  const auth = useAuth()
  const navigate = useNavigate()

  function handleLogout() {
    auth.logout()
    navigate('/')
  }

  return (
    <div className="app-container">
      <header className="site-header">
        <nav className="nav-container">
          <Link to="/" className="nav-logo">BlogX</Link>
          
          <div className="nav-links">
            <Link to="/blog" className="nav-link">Blogg</Link>
            
            {auth.user ? (
              <div className="nav-user">
                <div className="user-badge">
                  <span className="user-name">{auth.user.username}</span>
                  <span className="user-role">{auth.user.role}</span>
                </div>
                {auth.user.role === 'admin' && (
                  <Link to="/admin" className="nav-link">Admin</Link>
                )}
                <button onClick={handleLogout} className="btn btn-danger btn-sm">Logga ut</button>
              </div>
            ) : (
              <Link to="/login" className="btn btn-primary btn-sm">Logga in</Link>
            )}
          </div>
        </nav>
      </header>
      
      <main className="main-content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/blog" element={<BlogList />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
          <Route path="/admin" element={<RequireAuth requiredRole="admin"><Admin /></RequireAuth>} />
        </Routes>
      </main>
    </div>
  )
}

export default App

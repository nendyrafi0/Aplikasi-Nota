import { NavLink, Outlet } from 'react-router-dom'
import { supabase } from '../lib/supabase'

export default function Layout({ email }: { email: string }) {
  return (
    <div className="app">
      <header className="topbar no-print">
        <div className="brand">
          <strong>PT. AGB</strong>
          <span>Palabuhan Ratu</span>
        </div>
        <nav>
          <NavLink to="/nota" end>
            Daftar nota
          </NavLink>
          <NavLink to="/nota/baru">Buat nota</NavLink>
          <NavLink to="/harga">Harga</NavLink>
          <NavLink to="/master">Kategori &amp; size</NavLink>
        </nav>
        <div className="who">
          <span className="muted">{email}</span>
          <button className="btn ghost" onClick={() => supabase.auth.signOut()}>
            Keluar
          </button>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </div>
  )
}

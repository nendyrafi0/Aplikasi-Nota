import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { isConfigured, supabase } from './lib/supabase'
import Layout from './components/Layout'
import Login from './pages/Login'
import NotaList from './pages/NotaList'
import NotaForm from './pages/NotaForm'
import NotaPrint from './pages/NotaPrint'
import RekapHarian from './pages/RekapHarian'
import Prices from './pages/Prices'
import Master from './pages/Master'

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    if (!isConfigured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!isConfigured) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <h1>Supabase belum disambungkan</h1>
          <p>
            Buat file <code>.env</code> di folder proyek (salin dari <code>.env.example</code>) lalu isi{' '}
            <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code>. Setelah itu jalankan ulang{' '}
            <code>npm run dev</code>.
          </p>
        </div>
      </div>
    )
  }

  if (session === undefined) return <div className="center-screen muted">Memuat…</div>
  if (session === null) return <Login />

  return (
    <Routes>
      <Route element={<Layout email={session.user.email ?? ''} />}>
        <Route path="/" element={<Navigate to="/nota" replace />} />
        <Route path="/nota" element={<NotaList />} />
        <Route path="/nota/baru" element={<NotaForm key="baru" />} />
        <Route path="/nota/:id/edit" element={<NotaForm key="edit" />} />
        <Route path="/harga" element={<Prices />} />
        <Route path="/master" element={<Master />} />
      </Route>
      <Route path="/nota/:id/cetak" element={<NotaPrint />} />
      <Route path="/rekap/:date" element={<RekapHarian />} />
      <Route path="*" element={<Navigate to="/nota" replace />} />
    </Routes>
  )
}

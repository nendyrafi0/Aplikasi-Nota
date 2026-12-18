import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setError('')
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (err) setError('Email atau kata sandi salah.')
    setBusy(false)
  }

  return (
    <div className="center-screen">
      <div className="card narrow">
        <h1>Masuk</h1>
        <p className="muted">Nota pembelian ikan PT. AGB Palabuhan Ratu</p>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pw">Kata sandi</label>
          <input
            id="pw"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && email && password && submit()}
          />
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy || !email || !password} onClick={submit}>
          {busy ? 'Memproses…' : 'Masuk'}
        </button>
      </div>
    </div>
  )
}

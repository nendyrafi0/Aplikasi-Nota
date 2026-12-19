import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { deleteNota, listNotas } from '../lib/api'
import { payable } from '../lib/adjust'
import { isoToDMY, kg, rupiah, todayISO } from '../lib/format'
import type { NotaListRow } from '../lib/types'

const PAGE = 50

export default function NotaList() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<NotaListRow[]>([])
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [rekapDate, setRekapDate] = useState(todayISO())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRows(await listNotas({ search, from, to, limit }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [search, from, to, limit])

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])

  const remove = async (n: NotaListRow) => {
    if (!window.confirm(`Hapus nota ${n.nota_no}? Tindakan ini tidak bisa dibatalkan.`)) return
    try {
      await deleteNota(n.id)
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Daftar nota</h1>
        <Link className="btn primary" to="/nota/baru">
          Buat nota
        </Link>
      </div>

      <div className="card filters">
        <div className="field grow">
          <label htmlFor="q">Cari nomor nota atau supplier</label>
          <input id="q" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE) }} />
        </div>
        <div className="field">
          <label htmlFor="from">Dari tanggal</label>
          <input id="from" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setLimit(PAGE) }} />
        </div>
        <div className="field">
          <label htmlFor="to">Sampai tanggal</label>
          <input id="to" type="date" value={to} onChange={(e) => { setTo(e.target.value); setLimit(PAGE) }} />
        </div>
      </div>

      <div className="card rekap-bar">
        <div className="field">
          <label htmlFor="rekap">Rekap transaksi harian</label>
          <input id="rekap" type="date" value={rekapDate} onChange={(e) => setRekapDate(e.target.value)} />
        </div>
        <button className="btn primary" disabled={!rekapDate} onClick={() => navigate(`/rekap/${rekapDate}`)}>
          Lihat rekap &amp; cetak PDF
        </button>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="card flush">
        <div className="table-wrap">
          <table className="grid stack">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>No. nota</th>
                <th>Supplier</th>
                <th className="r">Box</th>
                <th className="r">Total kg</th>
                <th className="r">Total bayar (Rp)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => {
                const qty = n.nota_items.reduce((s, i) => s + Number(i.qty_kg), 0)
                const total = n.nota_items.reduce((s, i) => s + Number(i.total), 0)
                return (
                  <tr key={n.id}>
                    <td data-label="Tanggal">{isoToDMY(n.nota_date)}</td>
                    <td data-label="No. nota">{n.nota_no}</td>
                    <td data-label="Supplier">{n.supplier_name}</td>
                    <td className="r" data-label="Box">{n.box_count}</td>
                    <td className="r" data-label="Total kg">{kg(qty)}</td>
                    <td className="r" data-label="Total bayar (Rp)">{rupiah(payable(total, Number(n.bongkar), n.adjustments))}</td>
                    <td className="actions">
                      <button className="btn" onClick={() => navigate(`/nota/${n.id}/cetak`)}>Cetak</button>
                      <button className="btn" onClick={() => navigate(`/nota/${n.id}/edit`)}>Ubah</button>
                      <button className="btn danger" onClick={() => remove(n)}>Hapus</button>
                    </td>
                  </tr>
                )
              })}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    Belum ada nota yang cocok. <Link to="/nota/baru">Buat nota pertama</Link>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {rows.length >= limit && (
        <div className="more">
          <button className="btn" onClick={() => setLimit(limit + PAGE)}>Muat lebih banyak</button>
        </div>
      )}
    </>
  )
}

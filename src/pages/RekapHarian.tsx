import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { listNotasByDate } from '../lib/api'
import { adjustmentNet, payable, signedRupiah } from '../lib/adjust'
import { isoToDMY, isoToLong, kg, rupiah, shiftISO } from '../lib/format'
import type { NotaWithItems } from '../lib/types'
import logo from '../assets/logo.png'

const ISO = /^\d{4}-\d{2}-\d{2}$/

interface Group {
  key: string
  code: string
  size: string
  qty: number
  total: number
}

export default function RekapHarian() {
  const { date = '' } = useParams()
  const navigate = useNavigate()
  const [notas, setNotas] = useState<NotaWithItems[] | null>(null)
  const [error, setError] = useState('')
  const valid = ISO.test(date)

  useEffect(() => {
    if (!valid) return
    setNotas(null)
    setError('')
    listNotasByDate(date)
      .then(setNotas)
      .catch((e: Error) => setError(e.message))
  }, [date, valid])

  // Ukuran kertas A4 khusus halaman ini (tidak mengubah cetak nota A5)
  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = '@page { size: A4 portrait; margin: 12mm; }'
    document.head.appendChild(style)
    return () => {
      style.remove()
    }
  }, [])

  useEffect(() => {
    if (!valid) return
    const previous = document.title
    document.title = `Rekap-${date}` // nama file saat "Simpan sebagai PDF"
    return () => {
      document.title = previous
    }
  }, [date, valid])

  const data = useMemo(() => {
    const list = notas ?? []
    const rows = list.map((n) => {
      const qty = n.nota_items.reduce((s, i) => s + i.qty_kg, 0)
      const gross = n.nota_items.reduce((s, i) => s + i.total, 0)
      return { n, qty, gross, adj: adjustmentNet(n.adjustments), pay: payable(gross, n.bongkar, n.adjustments) }
    })
    const map = new Map<string, Group>()
    for (const n of list) {
      for (const i of n.nota_items) {
        if (i.qty_kg === 0 && i.total === 0) continue
        const key = `${i.fish_type_code}|${i.size_label}`
        const g = map.get(key) ?? { key, code: i.fish_type_code, size: i.size_label, qty: 0, total: 0 }
        g.qty += i.qty_kg
        g.total += i.total
        map.set(key, g)
      }
    }
    const groups = [...map.values()].sort(
      (a, b) => a.code.localeCompare(b.code) || a.size.localeCompare(b.size, 'id', { numeric: true }),
    )
    return {
      rows,
      groups,
      box: list.reduce((s, n) => s + n.box_count, 0),
      qty: rows.reduce((s, r) => s + r.qty, 0),
      gross: rows.reduce((s, r) => s + r.gross, 0),
      bongkar: list.reduce((s, n) => s + n.bongkar, 0),
      adj: rows.reduce((s, r) => s + r.adj, 0),
      pay: rows.reduce((s, r) => s + r.pay, 0),
    }
  }, [notas])

  if (!valid) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <p className="error">Tanggal tidak valid.</p>
          <Link className="btn" to="/nota">Kembali ke daftar nota</Link>
        </div>
      </div>
    )
  }

  const avg = data.qty > 0 ? data.gross / data.qty : 0

  return (
    <div className="print-page rekap-page">
      <div className="rekap-toolbar no-print">
        <button className="btn" onClick={() => navigate('/nota')}>Kembali</button>
        <div className="rekap-nav">
          <button className="btn" aria-label="Hari sebelumnya" onClick={() => navigate(`/rekap/${shiftISO(date, -1)}`, { replace: true })}>‹</button>
          <input
            type="date"
            value={date}
            aria-label="Tanggal rekap"
            onChange={(e) => e.target.value && navigate(`/rekap/${e.target.value}`, { replace: true })}
          />
          <button className="btn" aria-label="Hari berikutnya" onClick={() => navigate(`/rekap/${shiftISO(date, 1)}`, { replace: true })}>›</button>
        </div>
        <button className="btn primary" disabled={!notas || notas.length === 0} onClick={() => window.print()}>
          Cetak / Simpan PDF
        </button>
        <p className="muted hint">Di dialog cetak, pilih tujuan “Simpan sebagai PDF” (kertas A4, portrait).</p>
      </div>

      {error && <p className="error no-print">{error}</p>}
      {!notas && !error && <p className="muted no-print">Memuat rekap…</p>}

      {notas && (
        <div className="rekap">
          <div className="rekap-head">
            <img src={logo} alt="PT. AGB Pel. Ratu" />
            <div>
              <h1>REKAP TRANSAKSI HARIAN</h1>
              <p>PT. AGB Palabuhan Ratu</p>
            </div>
          </div>
          <p className="rekap-date">
            Tanggal: <strong>{isoToLong(date)}</strong> ({isoToDMY(date)})
          </p>

          {notas.length === 0 ? (
            <p className="empty">Tidak ada nota pada tanggal ini.</p>
          ) : (
            <>
              <h2>Daftar nota</h2>
              <table className="rekap-table">
                <thead>
                  <tr>
                    <th className="c">No</th>
                    <th>No. nota</th>
                    <th>Supplier</th>
                    <th className="r">Box</th>
                    <th className="r">Kg</th>
                    <th className="r">Jumlah (Rp)</th>
                    <th className="r">Bongkar (Rp)</th>
                    <th className="r">Biaya tambahan (Rp)</th>
                    <th className="r">Total bayar (Rp)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r, idx) => (
                    <tr key={r.n.id}>
                      <td className="c">{idx + 1}</td>
                      <td>{r.n.nota_no}</td>
                      <td>{r.n.supplier_name}</td>
                      <td className="r">{r.n.box_count}</td>
                      <td className="r">{kg(r.qty)}</td>
                      <td className="r">{rupiah(r.gross)}</td>
                      <td className="r">{rupiah(r.n.bongkar)}</td>
                      <td className="r">{signedRupiah(r.adj)}</td>
                      <td className="r">{rupiah(r.pay)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>Total ({notas.length} nota)</td>
                    <td className="r">{data.box}</td>
                    <td className="r">{kg(data.qty)}</td>
                    <td className="r">{rupiah(data.gross)}</td>
                    <td className="r">{rupiah(data.bongkar)}</td>
                    <td className="r">{signedRupiah(data.adj)}</td>
                    <td className="r">{rupiah(data.pay)}</td>
                  </tr>
                </tfoot>
              </table>

              <h2>Rekap per jenis dan size</h2>
              <table className="rekap-table">
                <thead>
                  <tr>
                    <th>Jenis</th>
                    <th>Size</th>
                    <th className="r">Kg</th>
                    <th className="r">Harga rata-rata (Rp/kg)</th>
                    <th className="r">Jumlah (Rp)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.groups.map((g) => (
                    <tr key={g.key}>
                      <td>{g.code}</td>
                      <td>{g.size}</td>
                      <td className="r">{kg(g.qty)}</td>
                      <td className="r">{g.qty > 0 ? rupiah(g.total / g.qty) : '-'}</td>
                      <td className="r">{rupiah(g.total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>Total</td>
                    <td className="r">{kg(data.qty)}</td>
                    <td className="r">{rupiah(avg)}</td>
                    <td className="r">{rupiah(data.gross)}</td>
                  </tr>
                </tfoot>
              </table>

              <div className="rekap-sign">
                <div>Dibuat oleh,<span /></div>
                <div>Mengetahui,<span /></div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

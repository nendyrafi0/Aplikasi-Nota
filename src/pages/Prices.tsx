import { useCallback, useEffect, useMemo, useState } from 'react'
import Modal from '../components/Modal'
import { deletePrice, fetchPriceHistory, fetchSizePrices, savePrices } from '../lib/api'
import CurrencyInput from '../components/CurrencyInput'
import { isoToDMY, rupiah, todayISO, toNum } from '../lib/format'
import type { PriceHistoryRow, SizePrice } from '../lib/types'

export default function Prices() {
  const [data, setData] = useState<SizePrice[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [delta, setDelta] = useState<Record<string, string>>({})
  const [effective, setEffective] = useState(todayISO())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [history, setHistory] = useState<{ row: SizePrice; items: PriceHistoryRow[] } | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await fetchSizePrices())
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const groups = useMemo(() => {
    const map = new Map<string, { code: string; rows: SizePrice[] }>()
    for (const r of data) {
      if (!r.is_active || !r.type_active) continue
      const g = map.get(r.fish_type_id) ?? { code: r.code, rows: [] }
      g.rows.push(r)
      map.set(r.fish_type_id, g)
    }
    return [...map.entries()].map(([typeId, g]) => ({ typeId, ...g }))
  }, [data])

  const changes = useMemo(() => {
    const out: { size_id: string; price: number }[] = []
    for (const r of data) {
      const v = draft[r.size_id]
      if (v === undefined || v === '') continue
      const n = Math.round(toNum(v))
      if (n >= 0 && n !== r.price) out.push({ size_id: r.size_id, price: n })
    }
    return out
  }, [data, draft])

  const applyDelta = (typeId: string, rows: SizePrice[]) => {
    const d = toNum(delta[typeId] ?? '')
    if (!d) return
    setDraft((prev) => {
      const next = { ...prev }
      for (const r of rows) if (r.price !== null) next[r.size_id] = String(Math.max(0, r.price + d))
      return next
    })
  }

  const save = async () => {
    setError('')
    setNotice('')
    if (!effective) return setError('Pilih tanggal mulai berlaku.')
    setSaving(true)
    try {
      await savePrices(changes, effective)
      setNotice(`${changes.length} harga disimpan, berlaku mulai ${isoToDMY(effective)}. Nota yang sudah dibuat tidak berubah.`)
      setDraft({})
      setDelta({})
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const openHistory = async (row: SizePrice) => {
    try {
      setHistory({ row, items: await fetchPriceHistory(row.size_id) })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const removeHistory = async (item: PriceHistoryRow) => {
    if (!history) return
    if (!window.confirm(`Hapus harga Rp ${rupiah(item.price)} yang berlaku sejak ${isoToDMY(item.effective_date)}?`)) return
    try {
      await deletePrice(item.id)
      setHistory({ row: history.row, items: await fetchPriceHistory(history.row.size_id) })
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Harga per size</h1>
      </div>

      <div className="card price-bar">
        <div className="field">
          <label htmlFor="eff">Berlaku mulai tanggal</label>
          <input id="eff" type="date" className="input-cell" value={effective} onChange={(e) => setEffective(e.target.value)} />
        </div>
        <p className="muted grow">
          Isi kolom “Harga baru” pada size yang berubah. Harga lama tetap tersimpan di riwayat, dan nota memakai harga yang
          berlaku pada tanggal nota.
        </p>
        <button className="btn primary" disabled={saving || changes.length === 0} onClick={save}>
          {saving ? 'Menyimpan…' : changes.length ? `Simpan ${changes.length} perubahan` : 'Simpan perubahan'}
        </button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}

      {groups.map((g) => (
        <div className="card flush" key={g.typeId}>
          <div className="group-head">
            <h2>{g.code}</h2>
            <div className="delta">
              <label htmlFor={`d-${g.typeId}`} className="muted">Naik/turun semua size</label>
              <CurrencyInput
                id={`d-${g.typeId}`}
                allowNegative
                placeholder="mis. Rp 2.000 atau -Rp 1.000"
                className="input-cell r"
                value={delta[g.typeId] ?? ''}
                onChange={(val) => setDelta({ ...delta, [g.typeId]: val })}
              />
              <button className="btn" onClick={() => applyDelta(g.typeId, g.rows)} disabled={!toNum(delta[g.typeId] ?? '')}>
                Isi harga baru
              </button>
            </div>
          </div>
          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th>Size</th>
                  <th className="r">Harga sekarang (Rp/kg)</th>
                  <th>Berlaku sejak</th>
                  <th className="r">Harga baru (Rp/kg)</th>
                  <th className="r">Selisih</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => {
                  const v = draft[r.size_id]
                  const n = v === undefined || v === '' ? null : Math.round(toNum(v))
                  const diff = n !== null && r.price !== null ? n - r.price : null
                  return (
                    <tr key={r.size_id} className={n !== null && n !== r.price ? 'dirty' : ''}>
                      <td>{r.size_label}</td>
                      <td className="r">{r.price === null ? <span className="muted">belum ada</span> : rupiah(r.price)}</td>
                      <td>{r.effective_date ? isoToDMY(r.effective_date) : ''}</td>
                      <td>
                        <CurrencyInput
                          className="input-cell r"
                          aria-label={`Harga baru ${g.code} ${r.size_label}`}
                          placeholder="Rp 0"
                          value={v ?? ''}
                          onChange={(val) => setDraft({ ...draft, [r.size_id]: val })}
                        />
                      </td>
                      <td className={`r ${diff !== null && diff > 0 ? 'up' : diff !== null && diff < 0 ? 'down' : ''}`}>
                        {diff === null || diff === 0 ? '' : `${diff > 0 ? '+' : '−'}${rupiah(Math.abs(diff))}`}
                      </td>
                      <td className="actions">
                        <button className="btn ghost" onClick={() => openHistory(r)}>Riwayat</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {groups.length === 0 && !error && (
        <div className="card empty">Belum ada jenis dan size. Tambahkan dulu di menu Kategori &amp; size.</div>
      )}

      {history && (
        <Modal title={`Riwayat harga ${history.row.code} ${history.row.size_label}`} onClose={() => setHistory(null)}>
          <table className="grid">
            <thead>
              <tr>
                <th>Berlaku sejak</th>
                <th className="r">Harga (Rp/kg)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {history.items.map((h) => (
                <tr key={h.id}>
                  <td>{isoToDMY(h.effective_date)}</td>
                  <td className="r">{rupiah(h.price)}</td>
                  <td className="actions">
                    <button className="btn danger" onClick={() => removeHistory(h)}>Hapus</button>
                  </td>
                </tr>
              ))}
              {history.items.length === 0 && (
                <tr><td colSpan={3} className="empty">Belum ada harga untuk size ini.</td></tr>
              )}
            </tbody>
          </table>
        </Modal>
      )}
    </>
  )
}

import { useCallback, useEffect, useState } from 'react'
import CurrencyInput from '../components/CurrencyInput'
import Modal from '../components/Modal'
import { addSize, addType, deleteSize, deleteType, fetchCatalog, updateSize, updateType } from '../lib/api'
import { todayISO, toNum } from '../lib/format'
import type { FishType, Size } from '../lib/types'

type Editing =
  | { kind: 'type'; item: FishType }
  | { kind: 'size'; item: Size; typeCode: string }
  | null

export default function Master() {
  const [types, setTypes] = useState<FishType[]>([])
  const [sizes, setSizes] = useState<Size[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [newCode, setNewCode] = useState('')
  const [newDesc, setNewDesc] = useState('')

  const [sizeType, setSizeType] = useState('')
  const [sizeLabel, setSizeLabel] = useState('')
  const [sizePrice, setSizePrice] = useState('')
  const [sizeDate, setSizeDate] = useState(todayISO())

  const [editing, setEditing] = useState<Editing>(null)
  const [editA, setEditA] = useState('')
  const [editB, setEditB] = useState('')

  const load = useCallback(async () => {
    try {
      const c = await fetchCatalog()
      setTypes(c.types)
      setSizes(c.sizes)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setError('')
    setNotice('')
    try {
      await fn()
      if (ok) setNotice(ok)
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const submitType = () => {
    const code = newCode.trim().toUpperCase()
    if (!code) return setError('Isi kode jenis, misalnya YAAA.')
    const order = types.reduce((m, t) => Math.max(m, t.sort_order), 0) + 1
    run(async () => {
      await addType(code, newDesc.trim(), order)
      setNewCode('')
      setNewDesc('')
    }, `Jenis ${code} ditambahkan.`)
  }

  const submitSize = () => {
    const label = sizeLabel.trim()
    if (!sizeType) return setError('Pilih jenis untuk size baru.')
    if (!label) return setError('Isi size, misalnya 2/3.')
    const hasPrice = sizePrice.trim() !== ''
    if (hasPrice && !sizeDate) return setError('Isi tanggal mulai berlaku harga.')
    const order = sizes.filter((s) => s.fish_type_id === sizeType).reduce((m, s) => Math.max(m, s.sort_order), 0) + 1
    run(async () => {
      await addSize(sizeType, label, order, hasPrice ? Math.round(toNum(sizePrice)) : null, sizeDate)
      setSizeLabel('')
      setSizePrice('')
    }, `Size ${label} ditambahkan.`)
  }

  const removeType = (t: FishType) => {
    const n = sizes.filter((s) => s.fish_type_id === t.id).length
    const msg = `Hapus jenis ${t.code}${n ? ` beserta ${n} size dan riwayat harganya` : ''}? Tindakan ini tidak bisa dibatalkan. Nota lama tetap utuh.`
    if (!window.confirm(msg)) return
    run(() => deleteType(t.id), `Jenis ${t.code} dihapus.`)
  }

  const removeSize = (s: Size, code: string) => {
    if (!window.confirm(`Hapus size ${code} ${s.size_label} beserta riwayat harganya? Tindakan ini tidak bisa dibatalkan. Nota lama tetap utuh.`)) return
    run(() => deleteSize(s.id), `Size ${code} ${s.size_label} dihapus.`)
  }

  const openEdit = (e: Editing) => {
    setEditing(e)
    if (e?.kind === 'type') {
      setEditA(e.item.code)
      setEditB(e.item.description ?? '')
    } else if (e?.kind === 'size') {
      setEditA(e.item.size_label)
    }
  }

  const submitEdit = () => {
    if (!editing) return
    const target = editing
    const a = editA.trim()
    if (!a) return setError('Isi tidak boleh kosong.')
    run(async () => {
      if (target.kind === 'type') {
        await updateType(target.item.id, { code: a.toUpperCase(), description: editB.trim() || null })
      } else {
        await updateSize(target.item.id, { size_label: a })
      }
      setEditing(null)
    }, 'Perubahan disimpan. Nota lama tidak ikut berubah.')
  }

  return (
    <>
      <div className="page-head">
        <h1>Kategori &amp; size</h1>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}

      <div className="two-col">
        <div className="card">
          <h2>Tambah jenis</h2>
          <div className="field">
            <label htmlFor="code">Kode jenis</label>
            <input id="code" className="input-cell" placeholder="YAAA" value={newCode} onChange={(e) => setNewCode(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="desc">Keterangan (opsional)</label>
            <input id="desc" className="input-cell" placeholder="Yellow, pancing" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
          </div>
          <button className="btn primary" onClick={submitType}>Tambah jenis</button>
        </div>

        <div className="card">
          <h2>Tambah size</h2>
          <div className="field">
            <label htmlFor="stype">Jenis</label>
            <select id="stype" className="input-cell" value={sizeType} onChange={(e) => setSizeType(e.target.value)}>
              <option value="">Pilih jenis</option>
              {types.filter((t) => t.is_active).map((t) => (
                <option key={t.id} value={t.id}>{t.code}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="slabel">Size</label>
            <input id="slabel" className="input-cell" placeholder="2/3" value={sizeLabel} onChange={(e) => setSizeLabel(e.target.value)} />
          </div>
          <div className="row2">
            <div className="field">
              <label htmlFor="sprice">Harga awal (Rp/kg, opsional)</label>
              <CurrencyInput id="sprice" className="input-cell r" placeholder="Rp 0" value={sizePrice} onChange={setSizePrice} />
            </div>
            <div className="field">
              <label htmlFor="sdate">Berlaku mulai</label>
              <input id="sdate" type="date" className="input-cell" value={sizeDate} onChange={(e) => setSizeDate(e.target.value)} />
            </div>
          </div>
          <button className="btn primary" onClick={submitSize}>Tambah size</button>
        </div>
      </div>

      {types.map((t) => {
        const list = sizes.filter((s) => s.fish_type_id === t.id)
        return (
          <div className={`card flush ${t.is_active ? '' : 'inactive'}`} key={t.id}>
            <div className="group-head">
              <h2>
                {t.code}
                {!t.is_active && <span className="tag">nonaktif</span>}
              </h2>
              {t.description && <span className="muted grow">{t.description}</span>}
              <div className="actions">
                <button className="btn" onClick={() => openEdit({ kind: 'type', item: t })}>Ubah</button>
                <button className="btn" onClick={() => run(() => updateType(t.id, { is_active: !t.is_active }))}>
                  {t.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
                <button className="btn danger" onClick={() => removeType(t)}>Hapus</button>
              </div>
            </div>
            <table className="grid">
              <tbody>
                {list.map((s) => (
                  <tr key={s.id} className={s.is_active ? '' : 'inactive'}>
                    <td>
                      {s.size_label}
                      {!s.is_active && <span className="tag">nonaktif</span>}
                    </td>
                    <td className="actions">
                      <button className="btn ghost" onClick={() => openEdit({ kind: 'size', item: s, typeCode: t.code })}>Ubah</button>
                      <button className="btn ghost" onClick={() => run(() => updateSize(s.id, { is_active: !s.is_active }))}>
                        {s.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button className="btn ghost danger" onClick={() => removeSize(s, t.code)}>Hapus</button>
                    </td>
                  </tr>
                ))}
                {list.length === 0 && (
                  <tr><td className="empty">Belum ada size untuk jenis ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )
      })}

      <p className="muted">
        Jenis atau size yang dinonaktifkan tidak muncul lagi di form nota. Jenis atau size yang dihapus hilang permanen, tetapi nota lama tetap utuh. Jika hanya ingin menyembunyikan, pilih Nonaktifkan.
      </p>

      {editing && (
        <Modal title={editing.kind === 'type' ? `Ubah jenis ${editing.item.code}` : `Ubah size ${editing.typeCode} ${editing.item.size_label}`} onClose={() => setEditing(null)}>
          <div className="field">
            <label htmlFor="ea">{editing.kind === 'type' ? 'Kode jenis' : 'Size'}</label>
            <input id="ea" className="input-cell" value={editA} onChange={(e) => setEditA(e.target.value)} />
          </div>
          {editing.kind === 'type' && (
            <div className="field">
              <label htmlFor="eb">Keterangan</label>
              <input id="eb" className="input-cell" value={editB} onChange={(e) => setEditB(e.target.value)} />
            </div>
          )}
          <div className="form-actions">
            <button className="btn ghost" onClick={() => setEditing(null)}>Batal</button>
            <button className="btn primary" onClick={submitEdit}>Simpan</button>
          </div>
        </Modal>
      )}
    </>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  fetchCatalog,
  fetchPricesOn,
  getNota,
  nextNotaNo,
  saveNota,
} from '../lib/api'
import CurrencyInput from '../components/CurrencyInput'
import { kg, lineTotal, rupiah, todayISO, toNum } from '../lib/format'
import type { DraftItem, FishType, Size } from '../lib/types'

const MAX_ROWS = 25

interface Row {
  key: number
  typeText: string // jenis diketik (huruf besar)
  sizeText: string // size diketik
  qty: string
  price: string // dipakai hanya jika manual
  manual: boolean // harga diketik manual (tidak ikut daftar harga)
  typeBlur: boolean // tampilkan petunjuk setelah kolom ditinggalkan
  sizeBlur: boolean
  origType: string // nilai dari nota tersimpan (untuk nota lama yang jenis/size-nya sudah dihapus)
  origSize: string
}

type Col = 'Jenis' | 'Size' | 'Qty' | 'Harga'
const COLS: Col[] = ['Jenis', 'Size', 'Qty', 'Harga']

let rowKey = 0
/** Qty: hanya angka, satu pemisah desimal, maksimal 1 angka di belakang koma. */
const cleanQty = (v: string): string => {
  let s = v.replace(/,/g, '.').replace(/[^0-9.]/g, '')
  const dot = s.indexOf('.')
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '').slice(0, 1)
  return s
}

const norm = (s: string): string => s.trim().toLowerCase()

/* ---------- Draf nota baru: bertahan saat pindah halaman atau refresh, dihapus setelah simpan/cetak ---------- */
const DRAFT_KEY = 'nota-agb:draft-nota-baru'

interface Draft {
  notaDate: string
  notaNo: string
  noTouched: boolean
  supplier: string
  boxCount: string
  bongkar: string
  dp: string
  rows: Row[]
}

const loadDraft = (): Draft | null => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const d = JSON.parse(raw) as Draft
    if (!d || !Array.isArray(d.rows) || d.rows.length === 0) return null
    return d
  } catch {
    return null
  }
}
const saveDraft = (d: Draft): void => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
  } catch {
    /* penyimpanan penuh/diblokir: abaikan */
  }
}
const clearDraft = (): void => {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* abaikan */
  }
}

const newRow = (): Row => ({
  key: ++rowKey,
  typeText: '',
  sizeText: '',
  qty: '',
  price: '',
  manual: false,
  typeBlur: false,
  sizeBlur: false,
  origType: '',
  origSize: '',
})

export default function NotaForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()

  const [types, setTypes] = useState<FishType[]>([])
  const [sizes, setSizes] = useState<Size[]>([])
  const [priceMap, setPriceMap] = useState<Record<string, number>>({})

  const [draft] = useState<Draft | null>(() => {
    if (isEdit) return null
    const d = loadDraft()
    if (d) rowKey = Math.max(rowKey, ...d.rows.map((r) => r.key))
    return d
  })
  const [notaDate, setNotaDate] = useState(draft?.notaDate ?? todayISO())
  const [notaNo, setNotaNo] = useState(draft?.notaNo ?? '')
  const [noTouched, setNoTouched] = useState(draft?.noTouched ?? false)
  const [supplier, setSupplier] = useState(draft?.supplier ?? '')
  const [boxCount, setBoxCount] = useState(draft?.boxCount ?? '0')
  const [bongkar, setBongkar] = useState(draft?.bongkar ?? '0')
  const [dp, setDp] = useState(draft?.dp ?? '0')
  const [rows, setRows] = useState<Row[]>(draft?.rows ?? [newRow()])
  const persist = useRef(!isEdit) // false setelah nota disimpan, supaya draf tidak tertulis ulang

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const loadedFor = useRef<string | null>(null)

  /* Simpan draf otomatis (hanya nota baru) */
  useEffect(() => {
    if (!persist.current) return
    const blank =
      !supplier.trim() &&
      boxCount === '0' &&
      bongkar === '0' &&
      dp === '0' &&
      rows.every((r) => !r.typeText && !r.sizeText && !r.qty && !r.price)
    if (blank) clearDraft() // form kosong tidak perlu draf (juga mencegah tanggal lama terpulihkan)
    else saveDraft({ notaDate, notaNo, noTouched, supplier, boxCount, bongkar, dp, rows })
  }, [notaDate, notaNo, noTouched, supplier, boxCount, bongkar, dp, rows])

  /* Master data */
  useEffect(() => {
    fetchCatalog()
      .then((c) => {
        setTypes(c.types)
        setSizes(c.sizes)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  /* Muat nota saat mode ubah */
  useEffect(() => {
    if (!isEdit) {
      setLoading(false)
      return
    }
    if (!id || loadedFor.current === id) return
    loadedFor.current = id
    getNota(id)
      .then((n) => {
        setNotaDate(n.nota_date)
        setNotaNo(n.nota_no)
        setNoTouched(true)
        setSupplier(n.supplier_name)
        setBoxCount(String(n.box_count))
        setBongkar(String(n.bongkar))
        setDp(String(n.dp))
        setRows(
          n.nota_items.map((it) => ({
            key: ++rowKey,
            typeText: it.fish_type_code,
            sizeText: it.size_label,
            qty: String(it.qty_kg),
            price: String(it.price),
            manual: true, // nota lama: jangan timpa harga saat tanggal diubah
            typeBlur: false,
            sizeBlur: false,
            origType: it.fish_type_code,
            origSize: it.size_label,
          })),
        )
        setLoading(false)
      })
      .catch((e: Error) => {
        setError(e.message)
        setLoading(false)
      })
  }, [id, isEdit])

  /* Nomor nota otomatis: AGB-DDMMYYYY-NN */
  useEffect(() => {
    if (isEdit || noTouched || !notaDate) return
    nextNotaNo(notaDate)
      .then(setNotaNo)
      .catch((e: Error) => setError(e.message))
  }, [isEdit, noTouched, notaDate])

  /* Harga daftar yang berlaku pada tanggal nota */
  useEffect(() => {
    if (!notaDate) return
    fetchPricesOn(notaDate)
      .then(setPriceMap)
      .catch((e: Error) => setError(e.message))
  }, [notaDate])

  /** Cocokkan teks yang diketik dengan master jenis/size (tidak peka huruf besar/kecil). */
  const resolve = (r: Row): { type?: FishType; size?: Size } => {
    const type = types.find((t) => norm(t.code) === norm(r.typeText) && (t.is_active || r.typeText === r.origType))
    const size = type
      ? sizes.find(
          (s) => s.fish_type_id === type.id && norm(s.size_label) === norm(r.sizeText) && (s.is_active || r.sizeText === r.origSize),
        )
      : undefined
    return { type, size }
  }

  const updateRow = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const focusRow = (index: number, col: Col) =>
    setTimeout(
      () => document.querySelector<HTMLElement>(`[data-row="${index}"] input[aria-label^="${col}"]`)?.focus(),
      0,
    )

  const addRow = () => {
    if (rows.length >= MAX_ROWS) {
      setError(`Satu nota maksimal ${MAX_ROWS} baris (sesuai template cetak).`)
      return
    }
    setRows((prev) => [...prev, newRow()])
    focusRow(rows.length, 'Jenis')
  }

  /** Panah atas/bawah pindah baris, kiri/kanan pindah kolom; Enter pindah ke kolom berikutnya (Jenis → Size → Qty) atau ke baris di bawahnya. */
  const moveOnKey = (e: React.KeyboardEvent<HTMLInputElement>, index: number, col: Col) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (index > 0) focusRow(index - 1, col)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (index < rows.length - 1) focusRow(index + 1, col)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // Pindah kolom hanya jika kursor sudah di ujung teks (atau seluruh teks terpilih), supaya mengedit teks tetap bisa.
      const el = e.currentTarget
      const start = el.selectionStart
      const end = el.selectionEnd
      const len = el.value.length
      const prefix = Number(el.dataset.prefix ?? 0) // awalan "Rp " pada input rupiah
      const allSelected = start === 0 && end === len
      const canMove =
        start === null ||
        allSelected ||
        (e.key === 'ArrowLeft' ? start <= prefix && (end ?? 0) <= prefix : start === len && end === len)
      if (!canMove || e.shiftKey) return
      const next = COLS[COLS.indexOf(col) + (e.key === 'ArrowLeft' ? -1 : 1)]
      if (next) {
        e.preventDefault()
        focusRow(index, next)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (col === 'Jenis') focusRow(index, 'Size')
      else if (col === 'Size') focusRow(index, 'Qty')
      else if (index < rows.length - 1) focusRow(index + 1, col)
      else if (col === 'Harga') addRow()
    }
  }

  const removeRow = (key: number) =>
    setRows((prev) => (prev.length === 1 ? [newRow()] : prev.filter((r) => r.key !== key)))

  const resolved = rows.map(resolve)
  const priceOf = (r: Row, i: number): string => {
    if (r.manual) return r.price
    const sid = resolved[i].size?.id
    return sid && priceMap[sid] !== undefined ? String(priceMap[sid]) : ''
  }

  const computed = rows.map((r, i) => {
    const price = toNum(priceOf(r, i))
    return { qty: toNum(r.qty), price, total: lineTotal(toNum(r.qty), price) }
  })
  const totalQty = computed.reduce((s, r) => s + r.qty, 0)
  const total = computed.reduce((s, r) => s + r.total, 0)
  const avg = totalQty > 0 ? total / totalQty : 0
  const bongkarNum = Math.max(0, toNum(bongkar))
  const dpNum = Math.max(0, toNum(dp))

  const save = async (andPrint: boolean) => {
    setError('')
    if (!notaNo.trim()) return setError('Nomor nota wajib diisi.')
    if (!notaDate) return setError('Tanggal wajib diisi.')
    if (!supplier.trim()) return setError('Nama supplier wajib diisi.')

    const items: DraftItem[] = []
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      const price = priceOf(r, i)
      if (!r.typeText.trim() && !r.sizeText.trim() && !r.qty && !price) continue // baris kosong dilewati
      const { type, size } = resolved[i]
      // Nota lama yang jenis/size-nya sudah dihapus dari master tetap boleh disimpan selama teksnya tidak diubah.
      const legacy = !size && r.typeText === r.origType && r.sizeText === r.origSize && r.origType !== ''
      if (!legacy) {
        if (!r.typeText.trim()) return setError(`Baris ${i + 1}: isi jenis.`)
        if (!type) return setError(`Baris ${i + 1}: jenis "${r.typeText.trim()}" tidak ditemukan. Tambahkan dulu di menu Kategori & size.`)
        if (!r.sizeText.trim()) return setError(`Baris ${i + 1}: isi size.`)
        if (!size) return setError(`Baris ${i + 1}: size "${r.sizeText.trim()}" tidak ada di jenis ${type.code}.`)
      }
      if (toNum(r.qty) <= 0) return setError(`Baris ${i + 1}: isi qty (kg) lebih dari 0.`)
      if (price === '' || toNum(price) < 0)
        return setError(`Baris ${i + 1}: harga belum ada. Isi manual atau tambahkan harga di menu Harga.`)
      items.push({
        size_id: size?.id ?? null,
        fish_type_code: type?.code ?? r.typeText.trim(),
        size_label: size?.size_label ?? r.sizeText.trim(),
        qty_kg: toNum(r.qty),
        price: toNum(price),
      })
    }
    if (items.length === 0) return setError('Isi minimal satu baris ikan.')
    if (bongkarNum + dpNum > total) return setError('Bongkar + DP lebih besar dari total, sehingga total bayar menjadi minus. Periksa kembali.')

    setSaving(true)
    try {
      const savedId = await saveNota(
        id ?? null,
        {
          nota_no: notaNo.trim(),
          nota_date: notaDate,
          supplier_name: supplier.trim(),
          box_count: Math.max(0, Math.round(toNum(boxCount))),
          bongkar: Math.round(bongkarNum),
          dp: Math.round(dpNum),
          notes: '',
        },
        items,
      )
      persist.current = false
      clearDraft()
      navigate(andPrint ? `/nota/${savedId}/cetak?auto=1` : '/nota')
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  const resetForm = () => {
    if (!window.confirm('Kosongkan form nota ini? Isian yang belum disimpan akan hilang.')) return
    setNotaDate(todayISO())
    setNotaNo('')
    setNoTouched(false)
    setSupplier('')
    setBoxCount('0')
    setBongkar('0')
    setDp('0')
    setRows([newRow()])
    setError('')
    clearDraft()
  }

  if (loading) return <div className="muted">Memuat…</div>

  return (
    <>
      <div className="page-head">
        <h1>{isEdit ? 'Ubah nota' : 'Buat nota'}</h1>
        {!isEdit && (
          <span className="draft-note muted">
            Draf tersimpan otomatis.{' '}
            <button className="link-btn inline" onClick={resetForm}>Kosongkan form</button>
          </span>
        )}
      </div>

      <div className="card">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="date">Tanggal</label>
            <input id="date" type="date" className="input-cell" value={notaDate} onChange={(e) => setNotaDate(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="no">No. nota</label>
            <input
              id="no"
              className="input-cell"
              value={notaNo}
              onChange={(e) => {
                setNotaNo(e.target.value)
                setNoTouched(true)
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="sup">Supplier</label>
            <input id="sup" className="input-cell" autoComplete="off" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="box">Jumlah box</label>
            <input id="box" type="number" min="0" step="1" className="input-cell" value={boxCount} onChange={(e) => setBoxCount(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card flush">
        <div className="table-wrap">
          <table className="grid items">
            <thead>
              <tr>
                <th className="c">No.</th>
                <th>Jenis</th>
                <th>Size</th>
                <th className="r">Qty (kg)</th>
                <th className="r">Harga (Rp/kg)</th>
                <th className="r">Total (Rp)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const { type, size } = resolved[i]
                const listPrice = size ? priceMap[size.id] : undefined
                const price = priceOf(r, i)
                const differs = r.manual && listPrice !== undefined && toNum(r.price) !== listPrice
                const legacy = r.origType !== '' && r.typeText === r.origType && r.sizeText === r.origSize
                const typeBad = r.typeBlur && r.typeText.trim() !== '' && !type && !legacy
                const sizeBad = r.sizeBlur && r.sizeText.trim() !== '' && Boolean(type) && !size && !legacy
                return (
                  <tr key={r.key} data-row={i}>
                    <td className="c">{i + 1}</td>
                    <td>
                      <input
                        type="text"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        className={`input-cell ${typeBad ? 'bad' : ''}`}
                        aria-label={`Jenis baris ${i + 1}`}
                        aria-invalid={typeBad}
                        placeholder="YAAA"
                        value={r.typeText}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          updateRow(r.key, { typeText: e.target.value.toUpperCase(), typeBlur: false, manual: false, price: '' })
                        }
                        onBlur={() => updateRow(r.key, { typeBlur: true })}
                        onKeyDown={(e) => moveOnKey(e, i, 'Jenis')}
                      />
                      {typeBad && <span className="cell-hint">Jenis tidak ditemukan</span>}
                    </td>
                    <td>
                      <input
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        className={`input-cell ${sizeBad ? 'bad' : ''}`}
                        aria-label={`Size baris ${i + 1}`}
                        aria-invalid={sizeBad}
                        placeholder="2/3"
                        value={r.sizeText}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateRow(r.key, { sizeText: e.target.value, sizeBlur: false, manual: false, price: '' })}
                        onBlur={() => updateRow(r.key, { sizeBlur: true })}
                        onKeyDown={(e) => moveOnKey(e, i, 'Size')}
                      />
                      {sizeBad && <span className="cell-hint">Size tidak ada di jenis ini</span>}
                    </td>
                    <td>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        className="input-cell r"
                        aria-label={`Qty baris ${i + 1}`}
                        value={r.qty}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateRow(r.key, { qty: cleanQty(e.target.value) })}
                        onKeyDown={(e) => moveOnKey(e, i, 'Qty')}
                      />
                    </td>
                    <td>
                      <CurrencyInput
                        className="input-cell r"
                        aria-label={`Harga baris ${i + 1}`}
                        placeholder="Rp 0"
                        value={price}
                        onChange={(v) => updateRow(r.key, { price: v, manual: true })}
                        onKeyDown={(e) => moveOnKey(e, i, 'Harga')}
                      />
                      {differs && (
                        <button className="link-btn" onClick={() => updateRow(r.key, { price: '', manual: false })}>
                          Pakai harga daftar ({rupiah(listPrice as number)})
                        </button>
                      )}
                    </td>
                    <td className="r total-cell">{computed[i].total > 0 ? rupiah(computed[i].total) : ''}</td>
                    <td className="c">
                      <button className="btn ghost" aria-label={`Hapus baris ${i + 1}`} onClick={() => removeRow(r.key)}>
                        Hapus
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="table-foot">
          <button className="btn" onClick={addRow} disabled={rows.length >= MAX_ROWS}>
            Tambah baris
          </button>
          <span className="muted">Ketik jenis dan size, harga terisi otomatis. Pindah sel dengan panah keyboard atau Enter.</span>
        </div>
      </div>

      <div className="card summary">
        <dl>
          <div><dt>Total qty</dt><dd>{kg(totalQty)} kg</dd></div>
          <div><dt>Rata-rata harga / kg</dt><dd>Rp {rupiah(avg)}</dd></div>
          <div><dt>Total</dt><dd>Rp {rupiah(total)}</dd></div>
          <div>
            <dt><label htmlFor="bongkar">Bongkar (Rp)</label></dt>
            <dd>
              <CurrencyInput id="bongkar" className="input-cell r" placeholder="Rp 0" value={bongkar} onChange={setBongkar} />
            </dd>
          </div>
          <div>
            <dt><label htmlFor="dp">DP (Rp)</label></dt>
            <dd>
              <CurrencyInput id="dp" className="input-cell r" placeholder="Rp 0" value={dp} onChange={setDp} />
            </dd>
          </div>
          <div className="pay"><dt>Total bayar</dt><dd>Rp {rupiah(total - bongkarNum - dpNum)}</dd></div>
        </dl>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="form-actions">
        <button className="btn ghost" onClick={() => navigate(-1)} disabled={saving}>Batal</button>
        <button className="btn" onClick={() => save(false)} disabled={saving}>Simpan nota</button>
        <button className="btn primary" onClick={() => save(true)} disabled={saving}>Simpan &amp; cetak</button>
      </div>
    </>
  )
}

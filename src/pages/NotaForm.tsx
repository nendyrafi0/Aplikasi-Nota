import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  fetchCatalog,
  fetchPricesOn,
  getNota,
  nextNotaNo,
  saveNota,
} from '../lib/api'
import ComboInput from '../components/ComboInput'
import type { ComboOption, PickSource } from '../components/ComboInput'
import CurrencyInput from '../components/CurrencyInput'
import { ADJ_MAX, payable } from '../lib/adjust'
import { kg, lineTotal, rupiah, todayISO, toNum } from '../lib/format'
import type { Adjustment, DraftItem, FishType, Size } from '../lib/types'

const MAX_ROWS = 25
const NOTES_MAX = 250 // sesuai batas di database dan muat di cetak A5

interface Row {
  key: number
  typeText: string // jenis (diketik atau dipilih, huruf besar)
  sizeText: string // size (diketik atau dipilih)
  qty: string
  price: string // dipakai hanya jika manual
  manual: boolean // harga diketik manual (tidak ikut daftar harga)
  typeBlur: boolean // tampilkan petunjuk setelah kolom ditinggalkan
  sizeBlur: boolean
  origType: string // nilai dari nota tersimpan (untuk nota lama yang jenis/size-nya sudah dihapus)
  origSize: string
}

/** Satu baris biaya tambahan di form */
interface AdjRow {
  key: number
  label: string
  amount: string // angka saja
  kind: 'minus' | 'plus' // minus = mengurangi pembayaran, plus = menambah
}

type Col = 'Jenis' | 'Size' | 'Qty' | 'Harga'
const COLS: Col[] = ['Jenis', 'Size', 'Qty', 'Harga']

/** Kolom pada baris biaya tambahan (urutan = urutan Tab / panah kiri-kanan). */
type AdjCol = 'Nama' | 'Jenis' | 'Nominal'
const ADJ_COLS: AdjCol[] = ['Nama', 'Jenis', 'Nominal']

let rowKey = 0
let adjKey = 0

/** Qty: hanya angka, satu pemisah desimal, maksimal 1 angka di belakang koma. */
const cleanQty = (v: string): string => {
  let s = v.replace(/,/g, '.').replace(/[^0-9.]/g, '')
  const dot = s.indexOf('.')
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '').slice(0, 1)
  return s
}

const norm = (s: string): string => s.trim().toLowerCase()

/** Usulan cepat biaya tambahan */
const PRESETS: { label: string; kind: 'minus' | 'plus' }[] = [
  { label: 'DP', kind: 'minus' },
  { label: 'Transport', kind: 'plus' },
  { label: 'Uang makan', kind: 'plus' },
]

/* ---------- Draf nota baru: bertahan saat pindah halaman atau refresh, dihapus setelah simpan/cetak ---------- */
const DRAFT_KEY = 'nota-agb:draft-nota-baru'

interface Draft {
  notaDate: string
  notaNo: string
  noTouched: boolean
  supplier: string
  boxCount: string
  bongkar: string
  dp?: string // draf versi lama (sebelum biaya tambahan)
  adjustments?: AdjRow[]
  notes?: string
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

const newAdj = (label = '', kind: 'minus' | 'plus' = 'minus', amount = ''): AdjRow => ({ key: ++adjKey, label, amount, kind })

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
    if (d) {
      rowKey = Math.max(rowKey, ...d.rows.map((r) => r.key))
      adjKey = Math.max(adjKey, ...(d.adjustments ?? []).map((a) => a.key))
    }
    return d
  })
  const [notaDate, setNotaDate] = useState(draft?.notaDate ?? todayISO())
  const [notaNo, setNotaNo] = useState(draft?.notaNo ?? '')
  const [noTouched, setNoTouched] = useState(draft?.noTouched ?? false)
  const [supplier, setSupplier] = useState(draft?.supplier ?? '')
  const [boxCount, setBoxCount] = useState(draft?.boxCount ?? '0')
  const [bongkar, setBongkar] = useState(draft?.bongkar ?? '0')
  const [adjs, setAdjs] = useState<AdjRow[]>(() => {
    if (draft?.adjustments) return draft.adjustments
    if (draft && toNum(draft.dp ?? '0') > 0) return [newAdj('DP', 'minus', String(draft.dp))] // draf lama: DP -> biaya tambahan
    return []
  })
  const [notes, setNotes] = useState(draft?.notes ?? '')
  const [adjHint, setAdjHint] = useState<{ key: number; col: AdjCol } | null>(null)
  const [rows, setRows] = useState<Row[]>(draft?.rows ?? [newRow()])
  const persist = useRef(!isEdit) // false setelah nota disimpan, supaya draf tidak tertulis ulang
  const rowsRef = useRef(rows)
  rowsRef.current = rows

  /** Daftar pilihan yang sedang terbuka (hanya satu pada satu waktu) */
  const [openCombo, setOpenCombo] = useState<{ key: number; col: 'Jenis' | 'Size' } | null>(null)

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
      adjs.every((a) => !a.label.trim() && (a.amount === '' || a.amount === '0')) &&
      !notes.trim() &&
      rows.every((r) => !r.typeText && !r.sizeText && !r.qty && !r.price)
    if (blank) clearDraft() // form kosong tidak perlu draf (juga mencegah tanggal lama terpulihkan)
    else saveDraft({ notaDate, notaNo, noTouched, supplier, boxCount, bongkar, adjustments: adjs, notes, rows })
  }, [notaDate, notaNo, noTouched, supplier, boxCount, bongkar, adjs, notes, rows])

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
        setAdjs(n.adjustments.map((a) => newAdj(a.label, a.kind, String(a.amount))))
        setNotes(n.notes ?? '')
        // Celah pada line_no = baris kosong (spasi) yang dibuat pengguna; kembalikan sebagai baris kosong.
        const loaded: Row[] = []
        let prevNo = 0
        for (const it of n.nota_items) {
          for (let g = prevNo + 1; g < it.line_no; g++) loaded.push(newRow())
          prevNo = it.line_no
          loaded.push({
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
          })
        }
        setRows(loaded.length > 0 ? loaded : [newRow()])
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

  const typeOptions = useMemo<ComboOption[]>(
    () => types.filter((t) => t.is_active).map((t) => ({ value: t.code })),
    [types],
  )
  const sizeOptionsOf = (type?: FishType): ComboOption[] =>
    type
      ? sizes
          .filter((s) => s.fish_type_id === type.id && s.is_active)
          .map((s) => ({ value: s.size_label, hint: priceMap[s.id] !== undefined ? `Rp ${rupiah(priceMap[s.id])}` : undefined }))
      : []

  const updateRow = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const setComboOpen = (key: number, col: 'Jenis' | 'Size', isOpen: boolean) =>
    setOpenCombo((cur) => (isOpen ? { key, col } : cur && cur.key === key && cur.col === col ? null : cur))

  /** Sel terakhir yang difokuskan di tabel (dipakai saat kembali ke tabel dari tombol Tambah baris). */
  const lastCell = useRef<{ col: Col; row: number } | null>(null)

  /**
   * Pindahkan fokus ke sel lain. Dengan openIfEmpty (alur Enter), Jenis/Size yang masih kosong langsung membuka
   * daftar pilihannya. Perpindahan dengan panah tidak membuka daftar, supaya panah tetap bisa dipakai bernavigasi.
   */
  const focusCell = (index: number, col: Col, openIfEmpty = false) =>
    setTimeout(() => {
      document.querySelector<HTMLInputElement>(`[data-row="${index}"] input[aria-label^="${col}"]`)?.focus()
      const r = rowsRef.current[index]
      if (openIfEmpty && r && (col === 'Jenis' || col === 'Size') && !(col === 'Jenis' ? r.typeText : r.sizeText).trim()) {
        setOpenCombo({ key: r.key, col })
      }
    }, 0)

  const focusAddButton = () => setTimeout(() => document.querySelector<HTMLButtonElement>('[data-addrow]')?.focus(), 0)

  /** Dari tombol Tambah baris masuk ke tabel: baris pertama yang jenisnya masih kosong, atau baris terakhir. */
  const enterTable = () => {
    const cur = rowsRef.current
    const firstEmpty = cur.findIndex((r) => !r.typeText.trim())
    if (firstEmpty >= 0) focusCell(firstEmpty, 'Jenis')
    else focusCell(cur.length - 1, lastCell.current?.col ?? 'Jenis')
  }

  /** moveFocus = true (alur Enter di baris terakhir): fokus pindah ke baris baru. Dari tombol: fokus tetap di tombol. */
  const addRow = (moveFocus = true): boolean => {
    if (rowsRef.current.length >= MAX_ROWS) {
      setError(`Satu nota maksimal ${MAX_ROWS} baris (sesuai template cetak).`)
      return false
    }
    setRows((prev) => [...prev, newRow()])
    if (moveFocus) focusCell(rowsRef.current.length, 'Jenis', true)
    return true
  }

  /** Sisipkan satu baris kosong tepat di bawah baris ini (spasi pemisah, mis. antara jenis Y dan W). */
  const insertBlankAfter = (key: number) => {
    if (rowsRef.current.length >= MAX_ROWS) {
      setError(`Satu nota maksimal ${MAX_ROWS} baris (sesuai template cetak).`)
      return
    }
    setRows((prev) => {
      const at = prev.findIndex((r) => r.key === key)
      if (at < 0) return prev
      return [...prev.slice(0, at + 1), newRow(), ...prev.slice(at + 1)]
    })
  }

  const removeRow = (key: number) =>
    setRows((prev) => (prev.length === 1 ? [newRow()] : prev.filter((r) => r.key !== key)))

  let filledNo = 0 // nomor tampilan: hanya baris berisi yang dinomori (sama dengan cetak nota)
  const resolved = rows.map(resolve)
  const priceOf = (r: Row, i: number): string => {
    if (r.manual) return r.price
    const sid = resolved[i].size?.id
    return sid && priceMap[sid] !== undefined ? String(priceMap[sid]) : ''
  }

  /** Sel dianggap terisi: jenis/size cocok dengan master (atau data lama), qty > 0, harga ada. Hanya sel terisi yang boleh ditinggalkan dengan Enter (panah selalu bisa). */
  const cellOk = (r: Row, i: number, col: Col): boolean => {
    const legacy = r.origType !== '' && r.typeText === r.origType && r.sizeText === r.origSize
    if (col === 'Jenis') return Boolean(resolved[i].type) || legacy
    if (col === 'Size') return Boolean(resolved[i].size) || legacy
    if (col === 'Qty') return toNum(r.qty) > 0
    return priceOf(r, i) !== ''
  }

  /**
   * Papan ketik tabel nota:
   *  - Panah atas/bawah/kiri/kanan selalu memindahkan sel, juga pada sel yang masih kosong
   *    (kiri/kanan hanya jika kursor sudah di ujung teks, supaya mengedit teks tetap bisa).
   *  - Panah bawah di baris terakhir menuju tombol Tambah baris.
   *  - Enter = alur isi cepat: Jenis → Size → Qty → Harga → baris berikutnya. Sel harus terisi dulu;
   *    Enter pada Jenis/Size yang kosong membuka daftar pilihan.
   */
  const navKey = (e: KeyboardEvent<HTMLInputElement>, i: number, col: Col) => {
    const r = rows[i]
    if (!r) return
    const explain = () => {
      if (col === 'Jenis' || col === 'Size') updateRow(r.key, { typeBlur: true, sizeBlur: true })
    }
    const plain = !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (!plain) return
      e.preventDefault()
      if (e.key === 'ArrowUp') {
        if (i > 0) focusCell(i - 1, col)
      } else if (i < rows.length - 1) focusCell(i + 1, col)
      else focusAddButton()
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (!plain) return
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
      if (!canMove) return
      const next = COLS[COLS.indexOf(col) + (e.key === 'ArrowLeft' ? -1 : 1)]
      if (!next) return
      e.preventDefault()
      focusCell(i, next)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (!cellOk(r, i, col)) {
        const text = col === 'Jenis' ? r.typeText : col === 'Size' ? r.sizeText : ''
        if ((col === 'Jenis' || col === 'Size') && !text.trim()) setOpenCombo({ key: r.key, col })
        else explain()
        return
      }
      if (col === 'Jenis') focusCell(i, 'Size', true)
      else if (col === 'Size') focusCell(i, 'Qty')
      else if (col === 'Qty') focusCell(i, 'Harga')
      else if (i < rows.length - 1) focusCell(i + 1, 'Jenis', true)
      else addRow()
    }
  }

  const pickType = (r: Row, i: number, o: ComboOption, via: PickSource) => {
    const type = types.find((t) => t.code === o.value)
    const sameType = norm(o.value) === norm(r.typeText)
    const sizeStillValid =
      Boolean(type) && r.sizeText.trim() !== '' && sizes.some((s) => s.fish_type_id === type?.id && s.is_active && norm(s.size_label) === norm(r.sizeText))
    const keepSize = sameType || sizeStillValid
    updateRow(r.key, {
      typeText: o.value,
      typeBlur: true,
      sizeText: keepSize ? r.sizeText : '',
      sizeBlur: false,
      manual: false,
      price: '',
    })
    if (via === 'key') focusCell(i, 'Size', true)
    else if (!keepSize || !r.sizeText.trim()) setOpenCombo({ key: r.key, col: 'Size' }) // lanjut: tampilkan pilihan size
  }

  const pickSize = (r: Row, i: number, o: ComboOption) => {
    updateRow(r.key, { sizeText: o.value, sizeBlur: true, manual: false, price: '' })
    focusCell(i, 'Qty')
  }

  /* Biaya tambahan */
  const updateAdj = (key: number, patch: Partial<AdjRow>) => {
    setAdjHint(null)
    setAdjs((prev) => prev.map((a) => (a.key === key ? { ...a, ...patch } : a)))
  }
  const adjsRef = useRef(adjs)
  adjsRef.current = adjs

  const focusAdj = (index: number, col: AdjCol) =>
    setTimeout(() => document.querySelector<HTMLElement>(`[data-adj-idx="${index}"] [data-adjcol="${col}"]`)?.focus(), 0)
  const focusAdjByKey = (key: number, col: AdjCol) =>
    setTimeout(() => document.querySelector<HTMLElement>(`[data-adj="${key}"] [data-adjcol="${col}"]`)?.focus(), 0)
  const focusChip = (which: 'first' | 'last' = 'first') =>
    setTimeout(() => {
      const chips = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-adjchip]:not(:disabled)'))
      ;(which === 'first' ? chips[0] : chips[chips.length - 1])?.focus()
    }, 0)
  const focusNotes = () => setTimeout(() => document.querySelector<HTMLTextAreaElement>('#notes')?.focus(), 0)
  /** Dari tombol Tambah baris (tabel) ke bagian biaya tambahan: baris pertama jika ada, jika tidak tombol tambah. */
  const focusAdjEntry = () => (adjsRef.current.length > 0 ? focusAdj(0, 'Nama') : focusChip())

  const addAdj = (label = '', kind: 'minus' | 'plus' = 'plus') => {
    if (adjs.length >= ADJ_MAX) {
      setError(`Biaya tambahan maksimal ${ADJ_MAX} baris per nota (sesuai template cetak).`)
      return
    }
    const a = newAdj(label, kind)
    setAdjs((prev) => [...prev, a])
    focusAdjByKey(a.key, label ? 'Nominal' : 'Nama')
  }

  const removeAdj = (key: number, index: number) => {
    setAdjHint(null)
    setAdjs((prev) => prev.filter((x) => x.key !== key))
    // fokus tetap di daftar: baris di bawahnya (atau di atasnya jika terakhir), jika habis ke tombol tambah
    const remaining = adjs.length - 1
    if (remaining <= 0) focusChip()
    else focusAdj(Math.min(index, remaining - 1), 'Nama')
  }

  /** Sel biaya tambahan terisi? Nama wajib ada, nominal harus lebih dari 0, jenis selalu sah. */
  const adjCellOk = (a: AdjRow, col: AdjCol): boolean =>
    col === 'Nama' ? a.label.trim() !== '' : col === 'Nominal' ? toNum(a.amount) > 0 : true

  /**
   * Papan ketik biaya tambahan (sama polanya dengan tabel ikan):
   *  - Panah atas/bawah pindah baris; panah bawah di baris terakhir ke tombol tambah, panah atas di baris pertama ke tabel ikan.
   *  - Panah kiri/kanan pindah kolom (pada teks hanya jika kursor sudah di ujung).
   *  - Enter = Nama → Jenis → Nominal → baris berikutnya; di baris terakhir lanjut ke Keterangan. Sel harus terisi dulu.
   *  - Kolom Jenis: spasi/klik mengganti, atau tekan − / +.
   */
  const adjNav = (e: KeyboardEvent<HTMLElement>, i: number, col: AdjCol) => {
    const a = adjsRef.current[i]
    if (!a) return
    const plain = !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey

    if (col === 'Jenis' && (e.key === '-' || e.key === '+' || e.key === '=')) {
      e.preventDefault()
      updateAdj(a.key, { kind: e.key === '-' ? 'minus' : 'plus' })
      return
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (!plain) return
      e.preventDefault()
      if (e.key === 'ArrowUp') {
        if (i > 0) focusAdj(i - 1, col)
        else setTimeout(() => document.querySelector<HTMLButtonElement>('[data-addrow]')?.focus(), 0)
      } else if (i < adjsRef.current.length - 1) focusAdj(i + 1, col)
      else focusChip()
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (!plain) return
      const el = e.currentTarget
      if (el instanceof HTMLInputElement) {
        const start = el.selectionStart
        const end = el.selectionEnd
        const len = el.value.length
        const prefix = Number(el.dataset.prefix ?? 0) // awalan "Rp " pada input rupiah
        const allSelected = start === 0 && end === len
        const canMove =
          start === null ||
          allSelected ||
          (e.key === 'ArrowLeft' ? start <= prefix && (end ?? 0) <= prefix : start === len && end === len)
        if (!canMove) return
      }
      const next = ADJ_COLS[ADJ_COLS.indexOf(col) + (e.key === 'ArrowLeft' ? -1 : 1)]
      if (!next) return
      e.preventDefault()
      focusAdj(i, next)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (!adjCellOk(a, col)) {
        setAdjHint({ key: a.key, col })
        return
      }
      setAdjHint(null)
      if (col === 'Nama') focusAdj(i, 'Jenis')
      else if (col === 'Jenis') focusAdj(i, 'Nominal')
      else if (i < adjsRef.current.length - 1) focusAdj(i + 1, 'Nama')
      else focusNotes()
    }
  }

  /** Tombol tambah biaya (+ DP, + Transport, ...): panah kiri/kanan antar tombol, atas ke biaya terakhir, bawah ke Keterangan. */
  const chipNav = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
    const chips = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-adjchip]:not(:disabled)'))
    const at = chips.indexOf(e.currentTarget)
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      chips[at + (e.key === 'ArrowRight' ? 1 : -1)]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (adjsRef.current.length > 0) focusAdj(adjsRef.current.length - 1, 'Nama')
      else setTimeout(() => document.querySelector<HTMLButtonElement>('[data-addrow]')?.focus(), 0)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      focusNotes()
    }
  }

  const computed = rows.map((r, i) => {
    const price = toNum(priceOf(r, i))
    return { qty: toNum(r.qty), price, total: lineTotal(toNum(r.qty), price) }
  })
  const totalQty = computed.reduce((s, r) => s + r.qty, 0)
  const total = computed.reduce((s, r) => s + r.total, 0)
  const avg = totalQty > 0 ? total / totalQty : 0
  const bongkarNum = Math.max(0, toNum(bongkar))
  const adjList: Adjustment[] = adjs
    .map((a) => ({ label: a.label.trim(), amount: Math.max(0, Math.round(toNum(a.amount))), kind: a.kind }))
    .filter((a) => a.amount > 0)
  const payNum = payable(total, bongkarNum, adjList)

  const save = async (andPrint: boolean) => {
    setError('')
    if (!notaNo.trim()) return setError('Nomor nota wajib diisi.')
    if (!notaDate) return setError('Tanggal wajib diisi.')
    if (!supplier.trim()) return setError('Nama supplier wajib diisi.')

    const items: DraftItem[] = []
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      const price = priceOf(r, i)
      if (!r.typeText.trim() && !r.sizeText.trim() && !r.qty && !price) continue // baris kosong boleh: jadi spasi di cetak (kosong di akhir diabaikan)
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
        line_no: i + 1, // posisi baris; baris kosong di antaranya menjadi spasi di cetak
        size_id: size?.id ?? null,
        fish_type_code: type?.code ?? r.typeText.trim(),
        size_label: size?.size_label ?? r.sizeText.trim(),
        qty_kg: toNum(r.qty),
        price: toNum(price),
      })
    }
    if (items.length === 0) return setError('Isi minimal satu baris ikan.')

    const adjustments: Adjustment[] = []
    for (let i = 0; i < adjs.length; i++) {
      const a = adjs[i]
      const amount = Math.max(0, Math.round(toNum(a.amount)))
      const label = a.label.trim()
      if (!label && amount === 0) continue // baris kosong dilewati
      if (!label) return setError(`Biaya tambahan ${i + 1}: isi nama biaya (mis. DP, Transport).`)
      if (amount <= 0) return setError(`Biaya tambahan "${label}": isi nominal, atau hapus barisnya.`)
      adjustments.push({ label, amount, kind: a.kind })
    }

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
          adjustments,
          notes: notes.trim(),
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
    setAdjs([])
    setNotes('')
    setAdjHint(null)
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
            <input id="box" type="number" min="0" step="1" inputMode="numeric" className="input-cell" value={boxCount} onChange={(e) => setBoxCount(e.target.value)} />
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
            <tbody
              onFocusCapture={(e) => {
                const m = /^(Jenis|Size|Qty|Harga) baris (\d+)/.exec((e.target as HTMLElement).getAttribute('aria-label') ?? '')
                if (m) lastCell.current = { col: m[1] as Col, row: Number(m[2]) - 1 }
              }}
            >
              {rows.map((r, i) => {
                const { type, size } = resolved[i]
                const listPrice = size ? priceMap[size.id] : undefined
                const price = priceOf(r, i)
                const differs = r.manual && listPrice !== undefined && toNum(r.price) !== listPrice
                const legacy = r.origType !== '' && r.typeText === r.origType && r.sizeText === r.origSize
                const typeBad = r.typeBlur && r.typeText.trim() !== '' && !type && !legacy
                const sizeBad = r.sizeBlur && r.sizeText.trim() !== '' && Boolean(type) && !size && !legacy
                const sizeOpts = sizeOptionsOf(type)
                const isBlank = !r.typeText.trim() && !r.sizeText.trim() && !r.qty && price === ''
                if (!isBlank) filledNo += 1
                return (
                  <tr key={r.key} data-row={i}>
                    <td className="c row-no">{isBlank ? <span className="muted" title="Baris kosong: jadi spasi di cetak nota">–</span> : filledNo}</td>
                    <td data-label="Jenis">
                      <ComboInput
                        autoCapitalize="characters"
                        spellCheck={false}
                        className={`input-cell ${typeBad ? 'bad' : ''}`}
                        aria-label={`Jenis baris ${i + 1}`}
                        aria-invalid={typeBad}
                        placeholder="Pilih / ketik"
                        value={r.typeText}
                        options={typeOptions}
                        open={openCombo?.key === r.key && openCombo.col === 'Jenis'}
                        onOpenChange={(o) => setComboOpen(r.key, 'Jenis', o)}
                        onTextChange={(text) =>
                          updateRow(r.key, { typeText: text.toUpperCase(), typeBlur: false, manual: false, price: '' })
                        }
                        onPick={(o, via) => pickType(r, i, o, via)}
                        onNavKey={(e) => navKey(e, i, 'Jenis')}
                        onBlur={() => updateRow(r.key, { typeBlur: true })}
                        emptyText="Jenis tidak ditemukan"
                        buttonLabel={`Buka daftar jenis baris ${i + 1}`}
                      />
                      {typeBad && <span className="cell-hint">Jenis tidak ditemukan</span>}
                    </td>
                    <td data-label="Size">
                      <ComboInput
                        spellCheck={false}
                        className={`input-cell ${sizeBad ? 'bad' : ''}`}
                        aria-label={`Size baris ${i + 1}`}
                        aria-invalid={sizeBad}
                        placeholder="Pilih / ketik"
                        value={r.sizeText}
                        options={sizeOpts}
                        open={openCombo?.key === r.key && openCombo.col === 'Size'}
                        onOpenChange={(o) => setComboOpen(r.key, 'Size', o)}
                        onTextChange={(text) => updateRow(r.key, { sizeText: text, sizeBlur: false, manual: false, price: '' })}
                        onPick={(o) => pickSize(r, i, o)}
                        onNavKey={(e) => navKey(e, i, 'Size')}
                        onBlur={() => updateRow(r.key, { sizeBlur: true })}
                        emptyText={type ? 'Belum ada size untuk jenis ini' : 'Pilih jenis dulu'}
                        buttonLabel={`Buka daftar size baris ${i + 1}`}
                      />
                      {sizeBad && <span className="cell-hint">Size tidak ada di jenis ini</span>}
                    </td>
                    <td data-label="Qty (kg)">
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        className="input-cell r"
                        aria-label={`Qty baris ${i + 1}`}
                        placeholder="0"
                        value={r.qty}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateRow(r.key, { qty: cleanQty(e.target.value) })}
                        onKeyDown={(e) => navKey(e, i, 'Qty')}
                      />
                    </td>
                    <td data-label="Harga (Rp/kg)">
                      <CurrencyInput
                        className="input-cell r"
                        aria-label={`Harga baris ${i + 1}`}
                        placeholder="Rp 0"
                        value={price}
                        onChange={(v) => updateRow(r.key, { price: v, manual: true })}
                        onKeyDown={(e) => navKey(e, i, 'Harga')}
                      />
                      {differs && (
                        <button className="link-btn" onClick={() => updateRow(r.key, { price: '', manual: false })}>
                          Pakai harga daftar ({rupiah(listPrice as number)})
                        </button>
                      )}
                    </td>
                    <td className="r total-cell" data-label="Total (Rp)">{computed[i].total > 0 ? rupiah(computed[i].total) : ''}</td>
                    <td className="c row-del">
                      <button
                        className="btn ghost"
                        aria-label={`Sisipkan baris kosong di bawah baris ${i + 1}`}
                        title="Sisipkan baris kosong (spasi) di bawah baris ini"
                        disabled={rows.length >= MAX_ROWS}
                        onClick={() => insertBlankAfter(r.key)}
                      >
                        + Spasi
                      </button>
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
          <button
            className="btn"
            data-addrow
            onClick={() => addRow(false)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                enterTable()
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                focusAdjEntry()
              }
            }}
            disabled={rows.length >= MAX_ROWS}
          >
            Tambah baris
          </button>
          <span className="muted">
            {rows.length} baris. Baris yang dibiarkan kosong menjadi spasi di cetak nota (mis. pemisah antar jenis); tidak wajib, dan baris kosong di paling bawah diabaikan.
          </span>
        </div>
      </div>

      <div className="card adj-card">
        <div className="adj-head">
          <h2>Biaya tambahan <span className="muted">(opsional)</span></h2>
        </div>
        {adjs.length === 0 ? (
          <p className="muted adj-empty">Belum ada. Tambahkan jika ada DP, transport, uang makan, dan sebagainya.</p>
        ) : (
          <>
            {adjs.map((a, i) => (
              <div className="adj-row" key={a.key} data-adj={a.key} data-adj-idx={i}>
                <div className="adj-cell adj-name">
                  <input
                    className={`input-cell ${adjHint?.key === a.key && adjHint.col === 'Nama' ? 'bad' : ''}`}
                    data-adjcol="Nama"
                    aria-label={`Nama biaya tambahan ${i + 1}`}
                    placeholder="Nama biaya, mis. DP"
                    maxLength={24}
                    autoComplete="off"
                    value={a.label}
                    onChange={(e) => updateAdj(a.key, { label: e.target.value })}
                    onKeyDown={(e) => adjNav(e, i, 'Nama')}
                  />
                  {adjHint?.key === a.key && adjHint.col === 'Nama' && <span className="cell-hint">Isi nama biaya</span>}
                </div>
                <button
                  type="button"
                  className={`kind-toggle ${a.kind}`}
                  data-adjcol="Jenis"
                  aria-label={`Jenis biaya tambahan ${i + 1}: ${a.kind === 'minus' ? 'kurangi' : 'tambah'}. Spasi untuk mengganti`}
                  title="Spasi / klik untuk mengganti. Tekan − atau + untuk memilih langsung."
                  onClick={() => updateAdj(a.key, { kind: a.kind === 'minus' ? 'plus' : 'minus' })}
                  onKeyDown={(e) => adjNav(e, i, 'Jenis')}
                >
                  {a.kind === 'minus' ? '− Kurangi' : '+ Tambah'}
                </button>
                <div className="adj-cell adj-amt">
                  <CurrencyInput
                    className={`input-cell r ${adjHint?.key === a.key && adjHint.col === 'Nominal' ? 'bad' : ''}`}
                    data-adjcol="Nominal"
                    aria-label={`Nominal biaya tambahan ${i + 1}`}
                    placeholder="Rp 0"
                    value={a.amount}
                    onChange={(v) => updateAdj(a.key, { amount: v })}
                    onKeyDown={(e) => adjNav(e, i, 'Nominal')}
                  />
                  {adjHint?.key === a.key && adjHint.col === 'Nominal' && <span className="cell-hint">Isi nominal</span>}
                </div>
                <button className="btn ghost" aria-label={`Hapus biaya tambahan ${i + 1}`} onClick={() => removeAdj(a.key, i)}>
                  Hapus
                </button>
              </div>
            ))}
            <p className="muted adj-help">
              <strong>Kurangi</strong>: pembayaran ke supplier berkurang (mis. DP). <strong>Tambah</strong>: total bertambah (mis. transport, uang makan).
              Keyboard: Tab / panah untuk berpindah, Enter lanjut ke kolom berikutnya, spasi atau tombol − / + mengganti Kurangi/Tambah.
            </p>
          </>
        )}
        <div className="adj-presets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              className="chip"
              data-adjchip
              disabled={adjs.length >= ADJ_MAX}
              onClick={() => addAdj(p.label, p.kind)}
              onKeyDown={chipNav}
            >
              + {p.label}
            </button>
          ))}
          <button className="chip" data-adjchip disabled={adjs.length >= ADJ_MAX} onClick={() => addAdj('', 'plus')} onKeyDown={chipNav}>
            + Lainnya
          </button>
        </div>
      </div>

      <div className="card notes-card">
        <div className="adj-head">
          <h2><label htmlFor="notes">Keterangan</label> <span className="muted">(opsional, ikut tercetak di nota)</span></h2>
          <span className="muted notes-count">{notes.length}/{NOTES_MAX}</span>
        </div>
        <textarea
          id="notes"
          className="input-cell notes-input"
          rows={3}
          maxLength={NOTES_MAX}
          placeholder="Pemberitahuan untuk supplier, mis. sisa pinjaman atau kondisi ikan. Contoh: 2 box berisi layur pancing, 1 box campuran layur pancing dan jaring."
          value={notes}
          onChange={(e) => setNotes(e.target.value.slice(0, NOTES_MAX))}
        />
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
          {adjList.map((a, i) => (
            <div key={i} className="adj-line">
              <dt>{a.label || 'Biaya tambahan'}</dt>
              <dd className={a.kind}>{a.kind === 'plus' ? '+' : '-'} Rp {rupiah(a.amount)}</dd>
            </div>
          ))}
          <div className="pay"><dt>Total bayar</dt><dd>Rp {rupiah(payNum)}</dd></div>
        </dl>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="form-actions">
        <div className="sticky-total">
          <span>Total bayar</span>
          <strong>Rp {rupiah(payNum)}</strong>
        </div>
        <button className="btn ghost" onClick={() => navigate(-1)} disabled={saving}>Batal</button>
        <button className="btn" onClick={() => save(false)} disabled={saving}>Simpan nota</button>
        <button className="btn primary" onClick={() => save(true)} disabled={saving}>Simpan &amp; cetak</button>
      </div>
    </>
  )
}

import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import logo from '../assets/logo.png'
import { payable } from '../lib/adjust'
import { isoToDMY, kg, rupiah } from '../lib/format'
import type { Adjustment } from '../lib/types'

interface SheetItem {
  line_no?: number
  fish_type_code: string
  size_label: string
  qty_kg: number
  price: number
  total: number
}

interface Props {
  notaNo: string
  notaDate: string
  supplier: string
  boxCount: number
  bongkar: number
  adjustments?: Adjustment[]
  notes?: string | null
  items: SheetItem[]
}

/** Format angka seperti template Excel: nol ditampilkan sebagai "-" */
const rupiahDash = (n: number): string => (n === 0 ? '-' : rupiah(n))

/** Jumlah baris minimum di cetak nota. Kurang dari ini diisi baris kosong (untuk tulisan tangan). */
const MIN_ROWS = 10

/** Nama panjang dikecilkan supaya muat di kolomnya (ikut skala nota). */
const fitFont = (text: string, maxChars: number, basePt: number): { fontSize: string } | undefined =>
  text.length > maxChars
    ? { fontSize: `calc(${Math.max(6, (basePt * maxChars) / text.length).toFixed(2)}pt * var(--s))` }
    : undefined

/** Tinggi isi yang boleh dipakai di kertas A5 (210 mm - margin 16 mm = 194 mm), dikurangi cadangan 4 mm supaya aman di berbagai browser. */
const MAX_CONTENT_MM = 190
const MIN_SCALE = 0.75
const PX_PER_MM = 96 / 25.4

/** Tampilan nota mengikuti Template_Nota_Ikan_1.xlsx, dicetak di kertas A5 portrait. Minimal 10 baris (sisanya baris kosong tanpa nomor); baris yang dikosongkan di form tercetak sebagai spasi tanpa nomor. */
export default function NotaSheet({ notaNo, notaDate, supplier, boxCount, bongkar, adjustments = [], notes, items }: Props) {
  const totalQty = items.reduce((s, i) => s + i.qty_kg, 0)
  const total = items.reduce((s, i) => s + i.total, 0)
  const avg = totalQty > 0 ? total / totalQty : 0
  const keterangan = (notes ?? '').trim()

  /* Susun baris tabel. Celah pada line_no (baris yang dikosongkan di form) menjadi baris spasi.
     Nomor hanya untuk baris berisi. Bila kurang dari MIN_ROWS, sisanya diisi baris kosong. Baris kosong tidak bernomor. */
  type Line = { kind: 'item'; no: number; item: SheetItem } | { kind: 'blank' }
  const lines: Line[] = []
  let prevLine = 0
  items.forEach((it, i) => {
    const ln = it.line_no && it.line_no > prevLine ? it.line_no : prevLine + 1
    for (let g = prevLine + 1; g < ln; g++) lines.push({ kind: 'blank' })
    lines.push({ kind: 'item', no: i + 1, item: it })
    prevLine = ln
  })
  while (lines.length < MIN_ROWS) lines.push({ kind: 'blank' })

  /* Font dan jarak memakai skala 1 (ukuran normal). Hanya bila isi nota terlalu penuh untuk satu lembar A5
     (mis. 25 baris + 3 biaya + keterangan panjang), seluruh nota dikecilkan secukupnya sampai muat. */
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const tries = useRef(0)
  const fingerprint = `${lines.length}|${adjustments.length}|${keterangan}|${supplier}`
  const lastFp = useRef(fingerprint)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (lastFp.current !== fingerprint) {
      lastFp.current = fingerprint
      tries.current = 0
    }
    const cs = getComputedStyle(el)
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
    const mm = (el.scrollHeight - pad) / PX_PER_MM
    if (mm <= MAX_CONTENT_MM && scale >= 1) return
    if (tries.current >= 6) return
    tries.current += 1
    const next = Math.min(1, Math.max(MIN_SCALE, (scale * (MAX_CONTENT_MM - 0.3)) / mm))
    if (Math.abs(next - scale) > 0.002) setScale(next)
  }, [scale, fingerprint])

  return (
    <div className="sheet" ref={ref} style={{ '--s': scale } as CSSProperties}>
      <div className="sheet-head">
        <img className="sheet-logo" src={logo} alt="PT. AGB Pel. Ratu" />
        <h1 className="sheet-title">NOTA PEMBELIAN IKAN</h1>
      </div>

      <div className="sheet-meta">
        <div className="lbl">No. Nota :</div>
        <div className="val">{notaNo}</div>
        <div />
        <div className="lbl">Tanggal :</div>
        <div className="val">{notaDate ? isoToDMY(notaDate) : ''}</div>

        <div className="lbl">Jumlah Box :</div>
        <div className="val">{boxCount}</div>
        <div />
        <div className="lbl">Supplier :</div>
        <div className="val" style={fitFont(supplier, 14, 9.5)}>
          {supplier}
        </div>
      </div>

      <table className="sheet-table">
        <colgroup>
          <col style={{ width: '13.04%' }} />
          <col style={{ width: '28.26%' }} />
          <col style={{ width: '10.87%' }} />
          <col style={{ width: '13.04%' }} />
          <col style={{ width: '15.22%' }} />
          <col style={{ width: '19.57%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>No.</th>
            <th>Jenis Barang / Ikan</th>
            <th>Size</th>
            <th>Qty (Kg)</th>
            <th>Harga (Rp)</th>
            <th>Total (Rp)</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((ln, i) =>
            ln.kind === 'item' ? (
              <tr key={i}>
                <td className="c">{ln.no}</td>
                <td className="in c">{ln.item.fish_type_code}</td>
                <td className="in c">{ln.item.size_label}</td>
                <td className="in r">{kg(ln.item.qty_kg)}</td>
                <td className="r">{rupiah(ln.item.price)}</td>
                <td className="r">{rupiah(ln.item.total)}</td>
              </tr>
            ) : (
              <tr key={i}>
                <td className="c" />
                <td className="in" />
                <td className="in" />
                <td className="in" />
                <td />
                <td />
              </tr>
            ),
          )}
          <tr className="tot">
            <td colSpan={3} className="c">
              TOTAL
            </td>
            <td className="r">{kg(totalQty)}</td>
            <td />
            <td className="r">{rupiah(total)}</td>
          </tr>
          <tr className="avg">
            <td colSpan={3} className="c">
              RATA-RATA HARGA / KG
            </td>
            <td />
            <td className="r">{rupiah(avg)}</td>
            <td />
          </tr>
        </tbody>
      </table>

      <div className="sheet-pay">
        <div className="lbl">Total</div>
        <div className="box">{rupiahDash(total)}</div>
        <div className="lbl">Bongkar</div>
        <div className="box in">{rupiahDash(bongkar)}</div>
        {adjustments.map((a, i) => (
          <Fragment key={i}>
            <div className="lbl adj" style={fitFont(a.label, 10, 9.5)}>{a.label}</div>
            <div className="box in">{a.kind === 'plus' ? '+' : '-'} {rupiah(a.amount)}</div>
          </Fragment>
        ))}
        <div className="lbl">Total Bayar</div>
        <div className="box">{rupiahDash(payable(total, bongkar, adjustments))}</div>
      </div>

      {keterangan && (
        <div className="sheet-notes">
          <div className="lbl">Keterangan :</div>
          <div className="txt">{keterangan}</div>
        </div>
      )}

      <div className="sheet-sign">
        <div className="s-b">Tanda Terima</div>
        <div className="s-e">Mengetahui</div>
      </div>
      <div className="sheet-sign-space" />
    </div>
  )
}

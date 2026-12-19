import { Fragment } from 'react'
import logo from '../assets/logo.png'
import { payable } from '../lib/adjust'
import { isoToDMY, kg, rupiah } from '../lib/format'
import type { Adjustment } from '../lib/types'

const MIN_ROWS = 25

interface SheetItem {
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
  items: SheetItem[]
}

/** Format angka seperti template Excel: nol ditampilkan sebagai "-" */
const rupiahDash = (n: number): string => (n === 0 ? '-' : rupiah(n))

/** Nama supplier panjang dikecilkan supaya muat di kolomnya */
const fitFont = (text: string, maxChars: number, basePt: number): { fontSize: string } | undefined =>
  text.length > maxChars ? { fontSize: `${Math.max(5.5, (basePt * maxChars) / text.length).toFixed(2)}pt` } : undefined

/** Tampilan nota mengikuti Template_Nota_Ikan_1.xlsx, dicetak di kertas A5 portrait. */
export default function NotaSheet({ notaNo, notaDate, supplier, boxCount, bongkar, adjustments = [], items }: Props) {
  const totalQty = items.reduce((s, i) => s + i.qty_kg, 0)
  const total = items.reduce((s, i) => s + i.total, 0)
  const avg = totalQty > 0 ? total / totalQty : 0
  const blanks = Math.max(0, MIN_ROWS - items.length)

  return (
    <div className="sheet">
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
        <div className="val" style={fitFont(supplier, 16, 8.25)}>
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
          {items.map((it, i) => (
            <tr key={i}>
              <td className="c">{i + 1}</td>
              <td className="in">{it.fish_type_code}</td>
              <td className="in c">{it.size_label}</td>
              <td className="in r">{kg(it.qty_kg)}</td>
              <td className="r">{rupiah(it.price)}</td>
              <td className="r">{rupiah(it.total)}</td>
            </tr>
          ))}
          {Array.from({ length: blanks }).map((_, i) => (
            <tr key={`b${i}`}>
              <td className="c">{items.length + i + 1}</td>
              <td className="in" />
              <td className="in" />
              <td className="in" />
              <td />
              <td />
            </tr>
          ))}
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
            <div className="lbl adj" style={fitFont(a.label, 11, 8.25)}>{a.label}</div>
            <div className="box in">{a.kind === 'plus' ? '+' : '-'} {rupiah(a.amount)}</div>
          </Fragment>
        ))}
        <div className="lbl">Total Bayar</div>
        <div className="box">{rupiahDash(payable(total, bongkar, adjustments))}</div>
      </div>

      <div className="sheet-sign">
        <div className="s-b">Tanda Terima</div>
        <div className="s-c">Bag. Keuangan</div>
        <div className="s-e">Mengetahui/Menyetujui</div>
      </div>
      <div className="sheet-sign-space" />
    </div>
  )
}

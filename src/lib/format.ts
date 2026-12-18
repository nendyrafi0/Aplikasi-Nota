const idNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const idKg = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export const rupiah = (n: number): string => idNumber.format(Math.round(n))
export const kg = (n: number): string => idKg.format(n)

const pad = (n: number): string => String(n).padStart(2, '0')

/** Tanggal hari ini (zona waktu perangkat) dalam format YYYY-MM-DD */
export const todayISO = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 2026-12-18 -> 18-12-2026 */
export const isoToDMY = (iso: string): string => iso.split('-').reverse().join('-')

/** 2026-12-18 -> 18122026 */
export const isoToCompact = (iso: string): string => iso.split('-').reverse().join('')

/** Ubah isi input angka (boleh koma) menjadi number; kosong/invalid -> 0 */
export const toNum = (s: string): number => {
  const n = parseFloat(s.replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

export const lineTotal = (qty: number, price: number): number => Math.round(qty * price)

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

/** 2026-12-18 -> Jumat, 18 Desember 2026 */
export const isoToLong = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return `${HARI[dt.getDay()]}, ${d} ${BULAN[m - 1]} ${y}`
}

/** Geser tanggal ISO sebanyak n hari */
export const shiftISO = (iso: string, days: number): string => {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + days)
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`
}

import { rupiah } from './format'
import type { Adjustment } from './types'

/** Jumlah baris biaya tambahan maksimal per nota (supaya muat di cetak A5). */
export const ADJ_MAX = 3

/**
 * Baca biaya tambahan dari database. Mendukung data lama yang masih memakai kolom `dp`
 * (DP dianggap biaya tambahan jenis "kurangi").
 */
export function normalizeAdjustments(raw: unknown, legacyDp?: unknown): Adjustment[] {
  if (Array.isArray(raw)) {
    return raw
      .map((x) => x as Record<string, unknown>)
      .map((a) => ({
        label: String(a.label ?? '').trim(),
        amount: Number(a.amount) || 0,
        kind: a.kind === 'plus' ? ('plus' as const) : ('minus' as const),
      }))
      .filter((a) => a.amount > 0)
  }
  const dp = Number(legacyDp ?? 0)
  return dp > 0 ? [{ label: 'DP', amount: dp, kind: 'minus' }] : []
}

/** Selisih bersih: positif = menambah pembayaran, negatif = mengurangi. */
export const adjustmentNet = (adjs: Adjustment[]): number =>
  adjs.reduce((s, a) => s + (a.kind === 'plus' ? a.amount : -a.amount), 0)

/** Total yang dibayar ke supplier = total ikan - bongkar + biaya tambahan (bersih). */
export const payable = (total: number, bongkar: number, adjs: Adjustment[]): number =>
  total - bongkar + adjustmentNet(adjs)

/** 100000 -> "+100.000", -1000000 -> "-1.000.000", 0 -> "-" */
export const signedRupiah = (n: number): string => (n === 0 ? '-' : `${n < 0 ? '-' : '+'}${rupiah(Math.abs(n))}`)

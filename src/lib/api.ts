import { supabase } from './supabase'
import { isoToCompact } from './format'
import { normalizeAdjustments } from './adjust'
import type {
  DraftItem,
  FishType,
  NotaDraft,
  NotaListRow,
  NotaWithItems,
  PriceHistoryRow,
  Size,
  SizePrice,
} from './types'

interface DbError {
  message: string
  code?: string
}

function fail(error: DbError | null, duplicateMessage?: string): void {
  if (!error) return
  if (error.code === '23505' && duplicateMessage) throw new Error(duplicateMessage)
  throw new Error(error.message)
}

/* ---------- Katalog: jenis & size ---------- */

export async function fetchCatalog(): Promise<{ types: FishType[]; sizes: Size[] }> {
  const [t, s] = await Promise.all([
    supabase.from('fish_types').select('*').order('sort_order').order('code'),
    supabase.from('sizes').select('*').order('sort_order').order('size_label'),
  ])
  fail(t.error)
  fail(s.error)
  return { types: (t.data ?? []) as FishType[], sizes: (s.data ?? []) as Size[] }
}

export async function addType(code: string, description: string, sortOrder: number): Promise<void> {
  const { error } = await supabase
    .from('fish_types')
    .insert({ code, description: description || null, sort_order: sortOrder })
  fail(error, `Jenis "${code}" sudah ada.`)
}

export async function updateType(
  id: string,
  patch: Partial<Pick<FishType, 'code' | 'description' | 'is_active'>>,
): Promise<void> {
  const { error } = await supabase.from('fish_types').update(patch).eq('id', id)
  fail(error, 'Nama jenis itu sudah dipakai.')
}

export async function addSize(
  typeId: string,
  label: string,
  sortOrder: number,
  price: number | null,
  effectiveDate: string,
): Promise<void> {
  const { data, error } = await supabase
    .from('sizes')
    .insert({ fish_type_id: typeId, size_label: label, sort_order: sortOrder })
    .select('id')
    .single()
  fail(error, `Size "${label}" sudah ada di jenis ini.`)
  if (price !== null && data) {
    const res = await supabase
      .from('price_history')
      .insert({ size_id: (data as { id: string }).id, price, effective_date: effectiveDate })
    fail(res.error)
  }
}

export async function updateSize(
  id: string,
  patch: Partial<Pick<Size, 'size_label' | 'is_active'>>,
): Promise<void> {
  const { error } = await supabase.from('sizes').update(patch).eq('id', id)
  fail(error, 'Size itu sudah ada di jenis ini.')
}

/** Hapus jenis beserta semua size dan riwayat harganya. Nota lama tetap utuh (salinan jenis/size/harga tersimpan di nota). */
export async function deleteType(id: string): Promise<void> {
  const { error } = await supabase.from('fish_types').delete().eq('id', id)
  fail(error)
}

/** Hapus size beserta riwayat harganya. Nota lama tetap utuh. */
export async function deleteSize(id: string): Promise<void> {
  const { error } = await supabase.from('sizes').delete().eq('id', id)
  fail(error)
}

/* ---------- Harga ---------- */

export async function fetchPricesOn(date: string): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('prices_on', { p_date: date })
  fail(error)
  const map: Record<string, number> = {}
  for (const r of (data ?? []) as { size_id: string; price: number }[]) {
    map[r.size_id] = Number(r.price)
  }
  return map
}

export async function fetchSizePrices(): Promise<SizePrice[]> {
  const { data, error } = await supabase.from('v_size_prices').select('*')
  fail(error)
  const rows = ((data ?? []) as SizePrice[]).map((r) => ({
    ...r,
    price: r.price === null ? null : Number(r.price),
  }))
  rows.sort(
    (a, b) =>
      a.type_sort - b.type_sort ||
      a.code.localeCompare(b.code) ||
      a.sort_order - b.sort_order ||
      a.size_label.localeCompare(b.size_label),
  )
  return rows
}

export async function savePrices(
  changes: { size_id: string; price: number }[],
  effectiveDate: string,
): Promise<void> {
  const { error } = await supabase
    .from('price_history')
    .upsert(
      changes.map((c) => ({ size_id: c.size_id, price: c.price, effective_date: effectiveDate })),
      { onConflict: 'size_id,effective_date' },
    )
  fail(error)
}

export async function fetchPriceHistory(sizeId: string): Promise<PriceHistoryRow[]> {
  const { data, error } = await supabase
    .from('price_history')
    .select('id, price, effective_date, created_at')
    .eq('size_id', sizeId)
    .order('effective_date', { ascending: false })
  fail(error)
  return ((data ?? []) as PriceHistoryRow[]).map((r) => ({ ...r, price: Number(r.price) }))
}

export async function deletePrice(id: string): Promise<void> {
  const { error } = await supabase.from('price_history').delete().eq('id', id)
  fail(error)
}

/* ---------- Nota ---------- */

export async function nextNotaNo(date: string): Promise<string> {
  const prefix = `AGB-${isoToCompact(date)}-`
  const { data, error } = await supabase.from('notas').select('nota_no').like('nota_no', `${prefix}%`)
  fail(error)
  let max = 0
  for (const r of (data ?? []) as { nota_no: string }[]) {
    const n = parseInt(r.nota_no.slice(prefix.length), 10)
    if (Number.isFinite(n) && n > max) max = n
  }
  return `${prefix}${String(max + 1).padStart(2, '0')}`
}

export async function listNotas(opts: {
  search: string
  from: string
  to: string
  limit: number
}): Promise<NotaListRow[]> {
  let q = supabase
    .from('notas')
    .select('*, nota_items(qty_kg, total)')
    .order('nota_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(opts.limit)
  if (opts.from) q = q.gte('nota_date', opts.from)
  if (opts.to) q = q.lte('nota_date', opts.to)
  const s = opts.search.trim().replace(/[,()%*]/g, ' ')
  if (s) q = q.or(`nota_no.ilike.%${s}%,supplier_name.ilike.%${s}%`)
  const { data, error } = await q
  fail(error)
  return ((data ?? []) as NotaListRow[]).map((n) => ({
    ...n,
    bongkar: Number(n.bongkar),
    adjustments: normalizeAdjustments((n as { adjustments?: unknown }).adjustments, (n as { dp?: unknown }).dp),
  }))
}

export async function listNotasByDate(date: string): Promise<NotaWithItems[]> {
  const { data, error } = await supabase
    .from('notas')
    .select('*, nota_items(*)')
    .eq('nota_date', date)
    .order('created_at', { ascending: true })
  fail(error)
  return ((data ?? []) as NotaWithItems[]).map((n) => ({
    ...n,
    bongkar: Number(n.bongkar),
    adjustments: normalizeAdjustments((n as { adjustments?: unknown }).adjustments, (n as { dp?: unknown }).dp),
    nota_items: [...n.nota_items]
      .map((i) => ({ ...i, qty_kg: Number(i.qty_kg), price: Number(i.price), total: Number(i.total) }))
      .sort((a, b) => a.line_no - b.line_no),
  }))
}

export async function getNota(id: string): Promise<NotaWithItems> {
  const { data, error } = await supabase.from('notas').select('*, nota_items(*)').eq('id', id).single()
  fail(error)
  const nota = data as NotaWithItems
  nota.nota_items = [...nota.nota_items]
    .map((i) => ({ ...i, qty_kg: Number(i.qty_kg), price: Number(i.price), total: Number(i.total) }))
    .sort((a, b) => a.line_no - b.line_no)
  nota.bongkar = Number(nota.bongkar)
  nota.adjustments = normalizeAdjustments((nota as { adjustments?: unknown }).adjustments, (nota as { dp?: unknown }).dp)
  return nota
}

export async function saveNota(
  id: string | null,
  nota: NotaDraft,
  items: DraftItem[],
): Promise<string> {
  const { data, error } = await supabase.rpc('save_nota', { p_id: id, p_nota: nota, p_items: items })
  fail(error, 'Nomor nota sudah dipakai. Ganti dengan nomor lain.')
  return data as string
}

export async function deleteNota(id: string): Promise<void> {
  const { error } = await supabase.from('notas').delete().eq('id', id)
  fail(error)
}

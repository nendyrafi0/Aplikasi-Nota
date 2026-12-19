export interface FishType {
  id: string
  code: string
  description: string | null
  sort_order: number
  is_active: boolean
}

export interface Size {
  id: string
  fish_type_id: string
  size_label: string
  sort_order: number
  is_active: boolean
}

export interface SizePrice {
  size_id: string
  size_label: string
  sort_order: number
  is_active: boolean
  fish_type_id: string
  code: string
  type_sort: number
  type_active: boolean
  price: number | null
  effective_date: string | null
}

export interface PriceHistoryRow {
  id: string
  price: number
  effective_date: string
  created_at: string
}

export interface NotaItem {
  line_no: number
  size_id: string | null
  fish_type_code: string
  size_label: string
  qty_kg: number
  price: number
  total: number
}

/** Biaya tambahan pada nota. minus = mengurangi pembayaran ke supplier (mis. DP), plus = menambah total (mis. transport). */
export interface Adjustment {
  label: string
  amount: number
  kind: 'minus' | 'plus'
}

export interface Nota {
  id: string
  nota_no: string
  nota_date: string
  supplier_name: string
  box_count: number
  bongkar: number
  adjustments: Adjustment[]
  notes: string | null
  created_at: string
}

export interface NotaWithItems extends Nota {
  nota_items: NotaItem[]
}

export interface NotaListRow extends Nota {
  nota_items: { qty_kg: number; total: number }[]
}

export interface NotaDraft {
  nota_no: string
  nota_date: string
  supplier_name: string
  box_count: number
  bongkar: number
  adjustments: Adjustment[]
  notes: string
}

export interface DraftItem {
  /** Posisi baris di form (1, 2, 3, ...). Celah nomor = baris kosong (spasi) yang ikut tercetak. */
  line_no?: number
  size_id: string | null
  fish_type_code: string
  size_label: string
  qty_kg: number
  price: number
}

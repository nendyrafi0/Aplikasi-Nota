-- Migrasi: baris kosong (spasi) di nota.
-- Jalankan SEKALI di Supabase SQL Editor. Aman diulang; nota lama tidak berubah.
--
-- Baris yang sengaja dikosongkan di form (pemisah antar jenis, mis. Y dan W) disimpan sebagai
-- celah pada nomor baris: item di baris 1, 2 lalu 4 berarti baris 3 kosong dan tercetak sebagai spasi.
-- Struktur tabel tidak berubah. Hanya fungsi save_nota yang diperbarui agar memakai nomor baris
-- dari aplikasi (line_no). Tanpa migrasi ini nota tetap tersimpan, tetapi spasinya hilang.
-- Syarat: migration_biaya_tambahan.sql sudah pernah dijalankan (fungsi ini memakai kolom adjustments).

create or replace function save_nota(p_id uuid, p_nota jsonb, p_items jsonb)
returns uuid
language plpgsql as $$
declare
  v_id uuid;
  v_supplier text := coalesce(trim(p_nota->>'supplier_name'), '');
  v_adj jsonb := case
    when jsonb_typeof(p_nota->'adjustments') = 'array' then p_nota->'adjustments'
    when coalesce((p_nota->>'dp')::numeric, 0) > 0  -- kompatibel dengan aplikasi versi lama
      then jsonb_build_array(jsonb_build_object('label', 'DP', 'amount', (p_nota->>'dp')::numeric, 'kind', 'minus'))
    else '[]'::jsonb
  end;
begin
  if p_id is null then
    insert into notas (nota_no, nota_date, supplier_name, box_count, bongkar, adjustments, notes)
    values (
      p_nota->>'nota_no',
      (p_nota->>'nota_date')::date,
      v_supplier,
      coalesce((p_nota->>'box_count')::int, 0),
      coalesce((p_nota->>'bongkar')::numeric, 0),
      v_adj,
      nullif(p_nota->>'notes', '')
    )
    returning id into v_id;
  else
    update notas set
      nota_no       = p_nota->>'nota_no',
      nota_date     = (p_nota->>'nota_date')::date,
      supplier_name = v_supplier,
      box_count     = coalesce((p_nota->>'box_count')::int, 0),
      bongkar       = coalesce((p_nota->>'bongkar')::numeric, 0),
      adjustments   = v_adj,
      notes         = nullif(p_nota->>'notes', ''),
      updated_at    = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Nota tidak ditemukan';
    end if;
    delete from nota_items where nota_id = v_id;
  end if;

  insert into nota_items (nota_id, line_no, size_id, fish_type_code, size_label, qty_kg, price)
  select v_id, coalesce(nullif(t.item->>'line_no', '')::int, t.ord::int), nullif(t.item->>'size_id', '')::uuid,
         t.item->>'fish_type_code', t.item->>'size_label',
         (t.item->>'qty_kg')::numeric, (t.item->>'price')::numeric
  from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  if v_supplier <> '' then
    insert into suppliers (name) values (v_supplier) on conflict (name) do nothing;
  end if;

  return v_id;
end $$;

notify pgrst, 'reload schema';

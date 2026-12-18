-- Migrasi: tambah kolom DP pada nota. Jalankan SEKALI di Supabase SQL Editor (database yang sudah berjalan).
-- Data nota lama tidak berubah (DP otomatis 0).

alter table notas add column if not exists dp numeric(14,0) not null default 0 check (dp >= 0);

create or replace function save_nota(p_id uuid, p_nota jsonb, p_items jsonb)
returns uuid
language plpgsql as $$
declare
  v_id uuid;
  v_supplier text := coalesce(trim(p_nota->>'supplier_name'), '');
begin
  if p_id is null then
    insert into notas (nota_no, nota_date, supplier_name, box_count, bongkar, dp, notes)
    values (
      p_nota->>'nota_no',
      (p_nota->>'nota_date')::date,
      v_supplier,
      coalesce((p_nota->>'box_count')::int, 0),
      coalesce((p_nota->>'bongkar')::numeric, 0),
      coalesce((p_nota->>'dp')::numeric, 0),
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
      dp            = coalesce((p_nota->>'dp')::numeric, 0),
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
  select v_id, t.ord::int, nullif(t.item->>'size_id', '')::uuid,
         t.item->>'fish_type_code', t.item->>'size_label',
         (t.item->>'qty_kg')::numeric, (t.item->>'price')::numeric
  from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  if v_supplier <> '' then
    insert into suppliers (name) values (v_supplier) on conflict (name) do nothing;
  end if;

  return v_id;
end $$;

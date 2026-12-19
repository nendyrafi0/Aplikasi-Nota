-- Skema database Nota PT AGB (PostgreSQL / Supabase)
-- Jalankan di Supabase: SQL Editor -> New query -> paste -> Run. Setelah itu jalankan seed.sql.

-- 1. Jenis ikan (kategori), contoh: YAAA, WAAA, YPP
create table if not exists fish_types (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  description text,
  sort_order  int  not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 2. Size per jenis, contoh: 1/2, 2/3, 3/5, 5/up
create table if not exists sizes (
  id           uuid primary key default gen_random_uuid(),
  fish_type_id uuid not null references fish_types(id) on delete cascade,
  size_label   text not null,
  sort_order   int  not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (fish_type_id, size_label)
);

-- 3. Riwayat harga per size. Harga yang berlaku = baris terbaru dengan effective_date <= tanggal nota.
create table if not exists price_history (
  id             uuid primary key default gen_random_uuid(),
  size_id        uuid not null references sizes(id) on delete cascade,
  price          numeric(14,0) not null check (price >= 0),
  effective_date date not null,
  created_at     timestamptz not null default now(),
  unique (size_id, effective_date)
);
create index if not exists price_history_lookup on price_history (size_id, effective_date desc);

-- 4. Supplier (hanya untuk saran pengisian nama di nota)
create table if not exists suppliers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  contact    text,
  created_at timestamptz not null default now()
);

-- 5. Nota
create table if not exists notas (
  id            uuid primary key default gen_random_uuid(),
  nota_no       text not null unique,
  nota_date     date not null,
  supplier_name text not null default '',
  box_count     int  not null default 0 check (box_count >= 0),
  bongkar       numeric(14,0) not null default 0 check (bongkar >= 0),
  -- Biaya tambahan (maks. 3 baris): [{"label":"DP","amount":1000000,"kind":"minus"},{"label":"Transport","amount":100000,"kind":"plus"}]
  -- minus = mengurangi pembayaran ke supplier, plus = menambah total
  adjustments   jsonb not null default '[]'::jsonb check (jsonb_typeof(adjustments) = 'array'),
  -- Keterangan untuk supplier (dicetak di nota), maks. 250 karakter
  notes         text check (notes is null or char_length(notes) <= 250),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists notas_date_idx on notas (nota_date desc, created_at desc);

-- 6. Baris nota. Jenis/size/harga disalin (snapshot) supaya nota lama tidak berubah saat harga atau master diubah.
create table if not exists nota_items (
  id             uuid primary key default gen_random_uuid(),
  nota_id        uuid not null references notas(id) on delete cascade,
  line_no        int  not null, -- posisi baris di nota; celah nomor (mis. 1,2,4) = baris kosong (spasi) di cetak
  size_id        uuid references sizes(id) on delete set null,
  fish_type_code text not null,
  size_label     text not null,
  qty_kg         numeric(12,2) not null check (qty_kg > 0),
  price          numeric(14,0) not null check (price >= 0),
  total          numeric(16,0) generated always as (round(qty_kg * price)) stored,
  unique (nota_id, line_no)
);

-- 7. Harga yang berlaku pada tanggal tertentu (dipakai form nota)
create or replace function prices_on(p_date date)
returns table (size_id uuid, price numeric)
language sql stable as $$
  select distinct on (ph.size_id) ph.size_id, ph.price
  from price_history ph
  where ph.effective_date <= p_date
  order by ph.size_id, ph.effective_date desc
$$;

-- 8. Harga terkini per size (acuan tanggal: hari ini di WIB)
create or replace view v_size_prices with (security_invoker = true) as
select s.id as size_id, s.size_label, s.sort_order, s.is_active,
       ft.id as fish_type_id, ft.code, ft.sort_order as type_sort, ft.is_active as type_active,
       cp.price, cp.effective_date
from sizes s
join fish_types ft on ft.id = s.fish_type_id
left join lateral (
  select ph.price, ph.effective_date
  from price_history ph
  where ph.size_id = s.id
    and ph.effective_date <= (now() at time zone 'Asia/Jakarta')::date
  order by ph.effective_date desc
  limit 1
) cp on true;

-- 9. Simpan nota + barisnya dalam satu transaksi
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

-- 10. Keamanan: hanya pengguna yang sudah login (Supabase Auth) yang boleh membaca/menulis
alter table fish_types    enable row level security;
alter table sizes         enable row level security;
alter table price_history enable row level security;
alter table suppliers     enable row level security;
alter table notas         enable row level security;
alter table nota_items    enable row level security;

do $$
declare t text;
begin
  foreach t in array array['fish_types','sizes','price_history','suppliers','notas','nota_items'] loop
    execute format('drop policy if exists "staff_all" on %I', t);
    execute format('create policy "staff_all" on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

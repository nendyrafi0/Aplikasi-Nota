-- Migrasi: kolom "keterangan" pada nota (pemberitahuan ke supplier, tercetak di nota).
-- Jalankan SEKALI di Supabase SQL Editor. Aman diulang dan aman untuk data lama.
-- Keterangan disimpan di kolom notas.notes. Fungsi save_nota (dari migration_biaya_tambahan.sql)
-- sudah membaca dan menulis kolom ini, jadi fungsi tidak perlu diubah.

alter table notas add column if not exists notes text;

-- Batasi panjang agar muat di cetak A5 (aplikasi juga membatasi 250 karakter).
-- NOT VALID: data lama tidak diperiksa ulang, hanya data baru/yang diubah.
alter table notas drop constraint if exists notas_notes_len;
alter table notas add constraint notas_notes_len check (notes is null or char_length(notes) <= 250) not valid;

comment on column notas.notes is 'Keterangan untuk supplier (mis. sisa pinjaman, kondisi ikan). Dicetak di nota.';

-- Muat ulang cache skema API Supabase supaya kolom langsung dikenali.
notify pgrst, 'reload schema';

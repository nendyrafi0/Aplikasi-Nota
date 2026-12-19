# Nota Pembelian Ikan – PT. AGB Palabuhan Ratu

React + TypeScript (Vite) dengan database PostgreSQL di Supabase. Format cetak mengikuti `Template_Nota_Ikan.xlsx`.

## Fitur
- **Buat / ubah nota**: tanggal, no. nota otomatis (`AGB-DDMMYYYY-NN`), supplier, jumlah box, baris ikan (jenis dan size bisa dipilih dari daftar ▾ atau diketik langsung → qty → harga), bongkar, biaya tambahan (maks. 3 baris: nama + nominal + *Kurangi*/*Tambah*), total bayar = total − bongkar − biaya kurangi + biaya tambah. Total bayar boleh minus (supplier berutang) dan nota tetap bisa disimpan dan dicetak.
- **Form nota**: Enter = isi cepat (Jenis → Size → Qty → Harga → baris baru). Panah keyboard dan Tab bisa dipakai berpindah antar kolom dan baris, termasuk ke tombol *Tambah baris*.
  Harga terisi otomatis dari daftar harga yang berlaku pada tanggal nota. Harga boleh diubah manual per baris (misalnya harga nego).
- **Draf otomatis**: isian form *Buat nota* tersimpan di browser, jadi tidak hilang saat pindah halaman atau refresh. Draf baru dikosongkan setelah *Simpan nota* atau *Simpan & cetak* (atau tombol *Kosongkan form*).
- **Input rupiah**: harga, bongkar, dan nominal biaya tambahan tampil sebagai `Rp 1.500.000`; karakter selain angka diabaikan.
- **Cetak nota**: tampilan A5 portrait lengkap dengan logo, sesuai `Template_Nota_Ikan_1.xlsx` (25 baris). Tombol *Simpan & cetak* langsung membuka dialog cetak.
- **Rekap transaksi harian**: di Daftar nota, pilih tanggal lalu *Lihat rekap & cetak PDF*. Berisi daftar nota hari itu, total kg dan bayar, serta rekap per jenis dan size. Cetak A4 lewat *Cetak / Simpan PDF*.
- **Tampilan HP**: daftar nota tampil sebagai kartu, menu bisa digeser.
- **Kategori & size**: tambah jenis (YAAA, WPP, dst.), tambah size, ubah nama, nonaktifkan, hapus. Menghapus tidak mengubah nota lama.
- **Harga**: ubah harga banyak size sekaligus dengan tanggal mulai berlaku. Riwayat harga tersimpan, jadi nota lama tidak berubah.

## Pasang
1. Buat project di [supabase.com](https://supabase.com).
2. Di **SQL Editor**, jalankan `supabase/schema.sql`, lalu `supabase/seed.sql` (8 jenis, 40 size, riwayat harga, dan daftar supplier dari file Excel Anda).
3. Di **Authentication → Users**, tambahkan pengguna (email + kata sandi). Matikan pendaftaran publik di pengaturan Authentication (*Allow new users to sign up*), karena semua pengguna yang login bisa membaca dan mengubah data.
4. Salin `.env.example` menjadi `.env`, isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` dari **Project Settings → API**.
5. Jalankan:
   ```bash
   npm install
   npm run dev
   ```
   Untuk produksi: `npm run build`, lalu unggah isi folder `dist` ke Netlify, Vercel, atau hosting statis lain.

## Tips cetak
Pilih kertas A5, skala 100%, matikan "Headers and footers" dan nyalakan "Background graphics" (supaya warna biru dan kuning ikut tercetak). Nama file PDF otomatis memakai nomor nota.

## Struktur
- `supabase/schema.sql`: tabel, fungsi `prices_on` dan `save_nota`, view `v_size_prices`, aturan keamanan (RLS)
- `supabase/seed.sql`: data awal
- `src/pages`: daftar nota, form nota, cetak, harga, kategori & size
- `src/components/NotaSheet.tsx`: tata letak nota cetak

<<<<<<< HEAD
## Pembaruan database untuk fitur DP
Jika database Supabase sudah berjalan sebelum fitur DP ada, jalankan `supabase/migration_dp.sql` sekali di SQL Editor. Nota lama tidak berubah (DP = 0). Instalasi baru cukup memakai `schema.sql`.
=======
## Deploy ke Vercel
1. Unggah proyek ke GitHub (tanpa `node_modules`, `dist`, dan `.env`).
2. Di vercel.com: *Add New → Project*, impor repo. Framework otomatis terdeteksi sebagai Vite (Build `npm run build`, Output `dist`).
3. Di *Environment Variables* tambahkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`, lalu *Deploy*.
4. Di Supabase: *Authentication → URL Configuration*, isi Site URL dengan alamat Vercel Anda.
Aplikasi memakai HashRouter, jadi tidak perlu pengaturan rewrite.

## Pembaruan database untuk biaya tambahan
Fitur biaya tambahan menggantikan kolom DP. Jalankan `supabase/migration_biaya_tambahan.sql` **sekali** di SQL Editor (cukup file ini, jangan ulangi `schema.sql` atau `seed.sql`). File ini aman dari kondisi database mana pun, dan DP lama otomatis dipindahkan menjadi biaya tambahan bernama "DP" (jenis Kurangi). Instalasi baru cukup memakai `schema.sql`.
>>>>>>> 1696cf4 (Version 0.6 Beta)

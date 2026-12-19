# Nota Pembelian Ikan – PT. AGB Palabuhan Ratu

React + TypeScript (Vite) dengan database PostgreSQL di Supabase. Format cetak mengikuti `Template_Nota_Ikan.xlsx`.

## Fitur
- **Buat / ubah nota**: tanggal, no. nota otomatis (`AGB-DDMMYYYY-NN`), supplier, jumlah box, baris ikan (jenis dan size bisa dipilih dari daftar ▾ atau diketik langsung → qty → harga), bongkar, biaya tambahan (maks. 3 baris: nama + nominal + *Kurangi*/*Tambah*), total bayar = total − bongkar − biaya kurangi + biaya tambah. Total bayar boleh minus (supplier berutang) dan nota tetap bisa disimpan dan dicetak.
- **Form nota**: Enter = isi cepat (Jenis → Size → Qty → Harga → baris baru). Panah keyboard dan Tab bisa dipakai berpindah antar kolom dan baris, termasuk ke tombol *Tambah baris*.
  **Biaya tambahan** memakai pola yang sama: Nama → Jenis (Kurangi/Tambah) → Nominal; Enter lanjut ke kolom berikutnya, panah berpindah sel, dan spasi atau tombol − / + mengganti Kurangi/Tambah. Panah bawah dari baris terakhir menuju tombol tambah (+ DP, + Transport, dst.), lalu ke Keterangan.
  Harga terisi otomatis dari daftar harga yang berlaku pada tanggal nota. Harga boleh diubah manual per baris (misalnya harga nego).
- **Draf otomatis**: isian form *Buat nota* tersimpan di browser, jadi tidak hilang saat pindah halaman atau refresh. Draf baru dikosongkan setelah *Simpan nota* atau *Simpan & cetak* (atau tombol *Kosongkan form*).
- **Input rupiah**: harga, bongkar, dan nominal biaya tambahan tampil sebagai `Rp 1.500.000`; karakter selain angka diabaikan.
- **Cetak nota**: tampilan A5 portrait lengkap dengan logo, sesuai `Template_Nota_Ikan_1.xlsx`. Minimal 10 baris: kurang dari itu diisi baris kosong tanpa nomor. Latar putih dan garis tabel hitam; tanda tangan *Tanda Terima* dan *Mengetahui*. Font dasar 9,5 pt; jika isi nota sangat penuh (mis. 25 baris + 3 biaya tambahan + keterangan panjang), tampilan menyusut otomatis (paling kecil sekitar 8,7 pt pada kasus terpenuh) supaya tetap satu lembar A5. Keterangan (jika diisi) tercetak di bawah Total Bayar. Tombol *Simpan & cetak* langsung membuka dialog cetak.
- **Baris kosong sebagai spasi**: di form nota, baris yang dibiarkan kosong (atau disisipkan dengan tombol *+ Spasi*) tidak wajib diisi dan tercetak sebagai baris kosong tanpa nomor (begitu juga baris pengisi di bawah), misalnya pemisah antara jenis Y dan W. Baris kosong di paling bawah diabaikan.
- **Keterangan**: catatan bebas (maks. 250 karakter) untuk pemberitahuan ke supplier, misalnya sisa pinjaman atau kondisi ikan. Opsional dan bisa lebih dari satu baris.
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

## Deploy ke Vercel
1. Unggah proyek ke GitHub (tanpa `node_modules`, `dist`, dan `.env`).
2. Di vercel.com: *Add New → Project*, impor repo. Framework otomatis terdeteksi sebagai Vite (Build `npm run build`, Output `dist`).
3. Di *Environment Variables* tambahkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`, lalu *Deploy*.
4. Di Supabase: *Authentication → URL Configuration*, isi Site URL dengan alamat Vercel Anda.
Aplikasi memakai HashRouter, jadi tidak perlu pengaturan rewrite.

## Pembaruan database untuk biaya tambahan
Fitur biaya tambahan menggantikan kolom DP. Jalankan `supabase/migration_biaya_tambahan.sql` **sekali** di SQL Editor (cukup file ini, jangan ulangi `schema.sql` atau `seed.sql`). File ini aman dari kondisi database mana pun, dan DP lama otomatis dipindahkan menjadi biaya tambahan bernama "DP" (jenis Kurangi). Instalasi baru cukup memakai `schema.sql`.

## Pembaruan database untuk keterangan
Jalankan `supabase/migration_keterangan.sql` **sekali** di SQL Editor. Keterangan disimpan di kolom `notas.notes`; file ini memastikan kolomnya ada, menambah batas 250 karakter, dan memuat ulang cache API. Fungsi `save_nota` tidak berubah. Aman diulang dan tidak mengubah nota lama. Instalasi baru cukup memakai `schema.sql`.

## Pembaruan database untuk baris kosong (spasi)
Jalankan `supabase/migration_baris_kosong.sql` **sekali** di SQL Editor (setelah `migration_biaya_tambahan.sql`). Spasi disimpan sebagai celah nomor baris (`line_no`: 1, 2, 4 berarti baris 3 kosong), jadi struktur tabel tidak berubah; hanya fungsi `save_nota` yang diperbarui. Nota lama tidak berubah. Tanpa migrasi ini nota tetap tersimpan, tetapi spasinya hilang.

# TPQ Nurul Karomah — Sistem Informasi & Aplikasi Android

Aplikasi manajemen **Taman Pendidikan Al-Qur'an (TPQ) Nurul Karomah** berbasis Web (**React + TypeScript + Vite + Firebase**) dan Aplikasi Android Native (**Tauri v2**).

- **Web Hosting:** https://tpqnurulkaromahvsj.web.app

---

## Fitur Utama

### 1. Portal Admin (`/admin`)
- Manajemen data **Santri**, **Guru**, dan **Kelas**.
- **Informasi & Pengumuman Admin:** kirim pengumuman ke Beranda Wali Santri (tampil di atas Catatan Guru) sekaligus memicu push notification.
- **Absensi & Rekap Kehadiran:** rekap harian, grafik 7 hari terakhir, dan ekspor laporan PDF.
- **Pembayaran SPP & Kas:** buat tagihan tunggal/massal, verifikasi bukti transfer, cetak kuitansi PDF.
- **Surat Resmi & Ujian:** pembuatan surat resmi dengan Kop Surat otomatis dari `public/format_surat.docx` (spasi 1.5, ekspor `.docx` & PDF), serta aktivasi periode ujian.
- **Kalender Akademik, Materi, Rapot, Galeri, & Pengaturan.**

### 2. Portal Guru (`/guru`)
- **Absensi QR & Scan Wajah AI** (offline-capable face-api models).
- **Materi Pembelajaran:** editor bergaya Word sederhana (Heading, Bold/Italic/Underline, Jenis & Ukuran Font, List, Alignment, Teks Arab RTL) dengan **Kop Surat TPQ otomatis**, atau unggah file/tautan.
- **Ujian & Rapot:** buat soal PG/Essay dan input nilai rapot per periode.
- **Catatan Guru:** kirim catatan perkembangan & akhlak ke Beranda Wali Santri.

### 3. Portal Wali Santri (`/orang-tua`)
- **Beranda:** ringkasan kehadiran, menu cepat (**Rapot**, **Materi**, **Statistik**, **Pembayaran**), **Informasi dari Admin TPQ**, dan **Catatan dari Guru**.
- **Baca & Unduh Materi:** baca materi lengkap dengan kop surat langsung di aplikasi atau unduh sebagai Word (`.docx`) / PDF.
- **Grup Komunikasi TPQ (`Pesan`):** chat grup real-time dengan reply kutipan, tahan bubble untuk opsi (*Balas*, *Salin*, *Edit maks. 5 menit*, *Hapus*; Admin dapat menghapus pesan user atau membersihkan seluruh chat).
- **Notifikasi Android (100% Spark Plan Gratis):**
  - Notifikasi chat format **WhatsApp (`MessagingStyle`)** dengan **Balas Langsung** dari bar notifikasi.
  - Notifikasi otomatis untuk Absensi, Tagihan/Pembayaran, Materi Baru, Catatan Guru, Rapot, Pengumuman Admin, serta pengingat terjadwal (tanggal 28 pelunasan, H-3 agenda/libur, H-1 ujian) melalui **Cloudflare Worker FCM HTTP v1 Relay**.
  - Dukungan **Offline Persistence** Firestore agar data tetap tampil saat offline.

---

## Teknologi

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Zustand
- **Backend & Database:** Firebase Firestore, Firebase Hosting (Spark Plan)
- **Mobile Android:** Tauri v2 (`src-tauri`), Kotlin (`FirebaseMessagingService`, `MessagingStyle`, `DownloadManager`), Rust JNI Bridge
- **Push Relay:** Cloudflare Workers (`fcm-relay/cloudflare-worker.js`) + Cron Triggers (08:00 WIB)

---

## Persiapan & Menjalankan Secara Lokal

### 1. Konfigurasi `.env`
Buat file `.env` di root proyek dengan variabel berikut:

```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=tpqnurulkaromahvsj
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_MEASUREMENT_ID=...

VITE_CLOUDINARY_CLOUD_NAME=...
VITE_CLOUDINARY_API_KEY=...
VITE_CLOUDINARY_API_SECRET=...

VITE_FCM_RELAY_URL=https://tpq-fcm-relay.<subdomain>.workers.dev
VITE_FCM_RELAY_SECRET=<secret-relay-anda>
```

### 2. Jalankan Web Development & Deploy Hosting
```bash
npm install
npm run dev
```

Build & deploy ke Firebase Hosting:
```bash
npm run build
firebase deploy --only hosting
```

### 3. Deploy FCM Relay (Cloudflare Worker — Opsional jika belum aktif)
Lihat panduan lengkap di [`fcm-relay/README.md`](fcm-relay/README.md).

### 4. Build APK Android (Tauri v2)
Pastikan JDK 17, Rust (`aarch64-linux-android`), Android SDK, dan Android NDK sudah terpasang, serta `google-services.json` berada di `src-tauri/gen/android/app/`:

```bash
npx tauri android build --debug --apk --target aarch64
```

Output APK berada di `src-tauri/gen/android/app/build/outputs/apk/universal/debug/`.

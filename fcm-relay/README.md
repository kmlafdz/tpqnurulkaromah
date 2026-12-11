# TPQ Nurul Karomah — Free FCM HTTP v1 Push Relay (Spark Plan)

Tanpa Firebase Cloud Functions (tanpa Blaze Plan). Pilih salah satu dari 2 relay gratis di bawah ini:

## Opsi 1 (Direkomendasikan): Cloudflare Worker (Gratis 100.000 req/hari)
1. Masuk ke folder `fcm-relay`:
   ```powershell
   cd fcm-relay
   npx wrangler login
   ```
2. Simpan Service Account JSON sebagai Worker Secret (aman, tidak masuk kode):
   ```powershell
   Get-Content ..\tpqnurulkaromahvsj-firebase-adminsdk-fbsvc-d796e60001.json -Raw | npx wrangler secret put FIREBASE_SERVICE_ACCOUNT
   npx wrangler secret put RELAY_SECRET
   ```
3. Deploy Worker:
   ```powershell
   npx wrangler deploy
   ```
4. Salin URL Worker (`https://tpq-fcm-relay.<subdomain>.workers.dev`) ke `.env` proyek:
   ```env
   VITE_FCM_RELAY_URL=https://tpq-fcm-relay.<subdomain>.workers.dev
   VITE_FCM_RELAY_SECRET=<nilai RELAY_SECRET yang Anda buat>
   ```

## Opsi 2 (Tanpa CLI): Google Apps Script (Gratis 100%)
1. Buka https://script.google.com → **New project** → salin isi `google-apps-script.gs`.
2. Buka **Project Settings → Script Properties** → isi:
   - `FIREBASE_CLIENT_EMAIL` (dari `client_email` di `tpqnurulkaromahvsj-firebase-adminsdk-fbsvc-d796e60001.json`)
   - `FIREBASE_PRIVATE_KEY` (dari `private_key` di file JSON yang sama)
   - `RELAY_SECRET` (secret bebas)
3. Klik **Deploy → New deployment → Web app** (*Execute as: Me*, *Who has access: Anyone*).
4. Salin Web App URL ke `.env` proyek (`VITE_FCM_RELAY_URL` dan `VITE_FCM_RELAY_SECRET`).

/**
 * TPQ Nurul Karomah - Free FCM HTTP v1 Push Relay (Google Apps Script)
 *
 * Cara pakai (100% gratis, tanpa kartu kredit):
 * 1. Buka https://script.google.com -> New project -> paste seluruh kode ini.
 * 2. Buka Project Settings (ikon gerigi) -> Script Properties -> tambahkan:
 *    - FIREBASE_CLIENT_EMAIL : nilai "client_email" dari tpqnurulkaromahvsj-firebase-adminsdk-*.json
 *    - FIREBASE_PRIVATE_KEY  : nilai "private_key" dari JSON (lengkap dengan BEGIN/END PRIVATE KEY)
 *    - RELAY_SECRET          : password bebas (samakan dengan VITE_FCM_RELAY_SECRET di .env)
 * 3. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Salin Web App URL ke VITE_FCM_RELAY_URL di file .env proyek web.
 */

const PROJECT_ID = 'tpqnurulkaromahvsj';

function base64UrlEncode_(bytesOrString) {
  const encoded =
    typeof bytesOrString === 'string'
      ? Utilities.base64EncodeWebSafe(bytesOrString)
      : Utilities.base64EncodeWebSafe(bytesOrString);
  return encoded.replace(/=+$/, '');
}

function getOAuthAccessToken_() {
  const props = PropertiesService.getScriptProperties();
  const clientEmail = props.getProperty('FIREBASE_CLIENT_EMAIL');
  const privateKey = (props.getProperty('FIREBASE_PRIVATE_KEY') || '').replace(/\\n/g, '\n');

  if (!clientEmail || !privateKey) {
    throw new Error('FIREBASE_CLIENT_EMAIL atau FIREBASE_PRIVATE_KEY belum diisi di Script Properties');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode_(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode_(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const unsignedJwt = header + '.' + claim;
  const signatureBytes = Utilities.computeRsaSha256Signature(unsignedJwt, privateKey);
  const assertion = unsignedJwt + '.' + base64UrlEncode_(signatureBytes);

  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: assertion,
    },
    muteHttpExceptions: true,
  });

  const json = JSON.parse(res.getContentText());
  if (!json.access_token) {
    throw new Error('Gagal mendapatkan OAuth2 access token: ' + res.getContentText());
  }
  return json.access_token;
}

function doPost(e) {
  try {
    const bodyText = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(bodyText);

    const expectedSecret = PropertiesService.getScriptProperties().getProperty('RELAY_SECRET') || '';
    if (expectedSecret && payload.secret !== expectedSecret) {
      return ContentService.createTextOutput(JSON.stringify({ error: 'Unauthorized' })).setMimeType(
        ContentService.MimeType.JSON
      );
    }

    const tokens = Array.isArray(payload.tokens)
      ? payload.tokens.filter(Boolean)
      : payload.token
        ? [String(payload.token)]
        : [];
    const title = String(payload.title || 'TPQ Nurul Karomah');
    const body = String(payload.body || '');
    const extraData = payload.data || {};

    if (tokens.length === 0 || !body) {
      return ContentService.createTextOutput(
        JSON.stringify({ error: 'Missing tokens or body' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const accessToken = getOAuthAccessToken_();
    const fcmUrl = 'https://fcm.googleapis.com/v1/projects/' + PROJECT_ID + '/messages:send';

    const stringData = { title: title, body: body };
    Object.keys(extraData).forEach(function (k) {
      stringData[k] = String(extraData[k] == null ? '' : extraData[k]);
    });

    let sent = 0;
    let failed = 0;

    tokens.forEach(function (token) {
      const fcmRes = UrlFetchApp.fetch(fcmUrl, {
        method: 'post',
        contentType: 'application/json',
        headers: {
          Authorization: 'Bearer ' + accessToken,
        },
        payload: JSON.stringify({
          message: {
            token: token,
            notification: {
              title: title,
              body: body,
            },
            android: {
              priority: 'high',
              notification: {
                channel_id: 'tpq_info_channel',
                sound: 'default',
              },
            },
            data: stringData,
          },
        }),
        muteHttpExceptions: true,
      });

      if (fcmRes.getResponseCode() >= 200 && fcmRes.getResponseCode() < 300) {
        sent++;
      } else {
        failed++;
      }
    });

    return ContentService.createTextOutput(JSON.stringify({ sent: sent, failed: failed })).setMimeType(
      ContentService.MimeType.JSON
    );
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ error: String(err && err.message ? err.message : err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * TPQ Nurul Karomah - Free FCM HTTP v1 Push Relay + Scheduled Reminders (Cloudflare Worker)
 *
 * Required Secrets (set via `wrangler secret put`):
 *   - FIREBASE_SERVICE_ACCOUNT : full JSON content of tpqnurulkaromahvsj-firebase-adminsdk-*.json
 *   - RELAY_SECRET             : shared secret matching VITE_FCM_RELAY_SECRET in frontend .env
 */

const ALLOWED_ORIGINS = new Set([
  'https://tpqnurulkaromah.my.id',
  'https://tpqnurulkaromahvsj.web.app',
  'https://tpqnurulkaromahvsj.firebaseapp.com',
  'https://tpq-nurul-karomah.kemzkun.workers.dev',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function getCorsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://tpqnurulkaromah.my.id';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-TPQ-Secret, Authorization, X-Active-Account',
    Vary: 'Origin',
  };
}

function base64UrlEncode(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem) {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\\n/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) view[i] = binary.charCodeAt(i);
  return buffer;
}

async function getGoogleAccessToken(serviceAccount, scopes) {
  const scopeStr = Array.isArray(scopes) ? scopes.join(' ') : String(scopes || '');
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: scopeStr,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const unsignedJwt = `${header}.${claim}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(serviceAccount.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsignedJwt)
  );

  const assertion = `${unsignedJwt}.${base64UrlEncode(signature)}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`OAuth2 token error: ${tokenRes.status} ${await tokenRes.text()}`);
  }

  const tokenJson = await tokenRes.json();
  return tokenJson.access_token;
}

function fsVal(field) {
  if (!field) return undefined;
  if ('stringValue' in field) return field.stringValue;
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return Number(field.doubleValue);
  if ('booleanValue' in field) return Boolean(field.booleanValue);
  if ('arrayValue' in field) {
    return (field.arrayValue?.values || []).map((v) => fsVal(v)).filter((v) => v !== undefined);
  }
  return undefined;
}

async function getFirestoreDoc(projectId, accessToken, docPath) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const doc = await res.json();
  const out = { _docName: doc.name };
  const fields = doc.fields || {};
  for (const key of Object.keys(fields)) {
    out[key] = fsVal(fields[key]);
  }
  return out;
}

function toFirestoreField(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  return { stringValue: String(val) };
}

async function setFirestoreDoc(projectId, accessToken, docPath, dataMap) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${docPath}`;
  const fields = {};
  for (const [k, v] of Object.entries(dataMap)) {
    fields[k] = toFirestoreField(v);
  }
  await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });
}

async function listFirestoreDocs(projectId, accessToken, collectionName) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collectionName}?pageSize=500`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return [];
  const json = await res.json();
  return (json.documents || []).map((doc) => {
    const out = { _docName: doc.name };
    const fields = doc.fields || {};
    for (const key of Object.keys(fields)) {
      out[key] = fsVal(fields[key]);
    }
    return out;
  });
}

async function patchFirestoreDoc(accessToken, docName, fieldsMap) {
  if (!docName) return;
  const fieldNames = Object.keys(fieldsMap);
  const mask = fieldNames.map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&');
  const fields = {};
  for (const k of fieldNames) {
    fields[k] = toFirestoreField(fieldsMap[k]);
  }
  await fetch(`https://firestore.googleapis.com/v1/${docName}?${mask}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });
}

// ── Closed-Loop TPQ Wallet Security Helpers (Firebase JWT + Salted PIN) ──────
let cachedGoogleJwks = null;
let cachedGoogleJwksAt = 0;

function base64UrlToUint8Array(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

async function getFirebasePublicJwks() {
  const now = Date.now();
  if (cachedGoogleJwks && now - cachedGoogleJwksAt < 3600 * 1000) {
    return cachedGoogleJwks;
  }
  const res = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) throw new Error('Failed to fetch Google JWKS');
  const json = await res.json();
  cachedGoogleJwks = json.keys || [];
  cachedGoogleJwksAt = now;
  return cachedGoogleJwks;
}

async function verifyFirebaseIdToken(authHeader, projectId) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[1])));
    const nowSec = Math.floor(Date.now() / 1000);

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!payload.sub || typeof payload.exp !== 'number' || payload.exp < nowSec) return null;

    const keys = await getFirebasePublicJwks();
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = base64UrlToUint8Array(parts[2]);
    const dataBytes = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBytes, dataBytes);
    if (!valid) return null;

    const email = String(payload.email || '').toLowerCase();
    const emailPrefix = email.includes('@') ? email.split('@')[0] : '';
    return { uid: payload.sub, email, emailPrefix };
  } catch {
    return null;
  }
}

async function queryFirestoreByField(projectId, accessToken, collectionId, fieldName, value) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: fieldName },
            op: 'EQUAL',
            value: toFirestoreField(value),
          },
        },
        limit: 1,
      },
    }),
  });
  if (!res.ok) return null;
  const rows = await res.json();
  const doc = Array.isArray(rows) ? rows.find((r) => r && r.document)?.document : null;
  if (!doc) return null;
  const out = { _docName: doc.name, _docId: String(doc.name || '').split('/').pop() || '' };
  const fields = doc.fields || {};
  for (const key of Object.keys(fields)) {
    out[key] = fsVal(fields[key]);
  }
  return out;
}

async function resolveAuthenticatedUser(projectId, accessToken, authHeader) {
  const claims = await verifyFirebaseIdToken(authHeader, projectId);
  if (!claims || !claims.emailPrefix) return null;

  const lower = claims.emailPrefix.toLowerCase();
  const upper = claims.emailPrefix.toUpperCase();

  let userDoc = await getFirestoreDoc(projectId, accessToken, `users/${lower}`);
  let userDocId = lower;
  if (!userDoc && upper !== lower) {
    userDoc = await getFirestoreDoc(projectId, accessToken, `users/${upper}`);
    userDocId = upper;
  }
  if (!userDoc) {
    userDoc = await queryFirestoreByField(projectId, accessToken, 'users', 'username', upper);
    if (userDoc) userDocId = userDoc._docId || upper;
  }
  if (!userDoc && upper !== lower) {
    userDoc = await queryFirestoreByField(projectId, accessToken, 'users', 'username', lower);
    if (userDoc) userDocId = userDoc._docId || lower;
  }
  if (!userDoc || userDoc.isActive === false) return null;

  return {
    docId: userDocId,
    username: String(userDoc.username || userDocId),
    role: String(userDoc.role || ''),
    displayName: String(userDoc.displayName || userDoc.name || userDoc.username || userDocId),
  };
}

async function hashWalletPin(pin, salt) {
  const raw = new TextEncoder().encode(`TPQ_WALLET_V1:${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSalt() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function jsonResp(obj, status, corsHeaders) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function handleWalletRoute(pathname, request, env, corsHeaders) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) {
    return jsonResp({ error: 'FIREBASE_SERVICE_ACCOUNT belum dikonfigurasi' }, 500, corsHeaders);
  }
  const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const projectId = serviceAccount.project_id;
  const accessToken = await getGoogleAccessToken(serviceAccount, [
    'https://www.googleapis.com/auth/datastore',
    'https://www.googleapis.com/auth/firebase.messaging',
  ]);

  const actor = await resolveAuthenticatedUser(
    projectId,
    accessToken,
    request.headers.get('Authorization')
  );
  if (!actor) {
    return jsonResp({ error: 'Sesi login tidak valid. Silakan login ulang.' }, 401, corsHeaders);
  }

  const body = await request.json().catch(() => ({}));
  const nowIso = new Date().toISOString();
  const todayWib = getWibDateStr(0).ymd;
  const activeAccountHeader = String(request.headers.get('X-Active-Account') || '').trim();

  // Resolve target parent studentId for parent-facing wallet endpoints.
  // Supports both direct parent login and Admin who switched to a linked parent sub-account.
  const resolveParentTargetId = async () => {
    if (actor.role === 'parent') {
      return actor.username;
    }
    if (actor.role === 'admin' && activeAccountHeader) {
      const upper = activeAccountHeader.toUpperCase();
      let targetUser = await getFirestoreDoc(projectId, accessToken, `users/${upper}`);
      if (!targetUser) {
        targetUser = await queryFirestoreByField(projectId, accessToken, 'users', 'username', upper);
      }
      if (targetUser && targetUser.role === 'parent' && targetUser.isActive !== false) {
        return String(targetUser.username || upper);
      }
    }
    return null;
  };

  const ensureWalletDoc = async (studentId) => {
    const existing = await getFirestoreDoc(projectId, accessToken, `wallets/${studentId}`);
    if (existing) return existing;
    const student = await getFirestoreDoc(projectId, accessToken, `students/${studentId}`);
    const initial = {
      studentId,
      studentName: String(student?.name || studentId),
      className: String(student?.className || ''),
      balance: 0,
      tosAccepted: false,
      tosVersion: '',
      tosAcceptedAt: '',
      pinHash: '',
      pinSalt: '',
      pinFailedAttempts: 0,
      pinLockedUntil: '',
      updatedAt: nowIso,
    };
    await setFirestoreDoc(projectId, accessToken, `wallets/${studentId}`, initial);
    return initial;
  };

  const verifyWalletPin = async (wallet, studentId, rawPin) => {
    if (!wallet.pinHash || !wallet.pinSalt) {
      return { ok: false, status: 400, error: 'PIN Dompet belum diatur. Buat PIN 6 digit terlebih dahulu.' };
    }
    if (wallet.pinLockedUntil && wallet.pinLockedUntil > nowIso) {
      return {
        ok: false,
        status: 429,
        error: 'PIN terkunci sementara (5× salah). Coba lagi dalam 15 menit.',
      };
    }
    const cleanPin = String(rawPin || '').trim();
    if (!/^\d{6}$/.test(cleanPin)) {
      return { ok: false, status: 400, error: 'PIN harus berupa 6 digit angka.' };
    }
    const candidateHash = await hashWalletPin(cleanPin, wallet.pinSalt);
    if (candidateHash !== wallet.pinHash) {
      const fails = Number(wallet.pinFailedAttempts || 0) + 1;
      const lockedUntil = fails >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : '';
      await patchFirestoreDoc(
        accessToken,
        `projects/${projectId}/databases/(default)/documents/wallets/${studentId}`,
        { pinFailedAttempts: fails, pinLockedUntil: lockedUntil, updatedAt: nowIso }
      );
      return {
        ok: false,
        status: 403,
        error:
          fails >= 5
            ? 'PIN salah 5×. Dompet dikunci selama 15 menit untuk keamanan.'
            : `PIN salah (${fails}/5).`,
      };
    }
    if (Number(wallet.pinFailedAttempts || 0) > 0 || wallet.pinLockedUntil) {
      await patchFirestoreDoc(
        accessToken,
        `projects/${projectId}/databases/(default)/documents/wallets/${studentId}`,
        { pinFailedAttempts: 0, pinLockedUntil: '', updatedAt: nowIso }
      );
    }
    return { ok: true };
  };

  // 1. Accept Closed-Loop ToS (Parent only)
  if (pathname === '/wallet/accept-tos') {
    const studentId = await resolveParentTargetId();
    if (!studentId) {
      return jsonResp(
        {
          error:
            'Dompet Saldo Titipan hanya tersedia untuk Wali Santri. Jika Anda berpindah akun, silakan login langsung atau tautkan ulang akun Wali Santri.',
        },
        403,
        corsHeaders
      );
    }
    await ensureWalletDoc(studentId);
    await patchFirestoreDoc(
      accessToken,
      `projects/${projectId}/databases/(default)/documents/wallets/${studentId}`,
      {
        tosAccepted: true,
        tosVersion: '1.0-closed-loop-id',
        tosAcceptedAt: nowIso,
        updatedAt: nowIso,
      }
    );
    return jsonResp({ ok: true }, 200, corsHeaders);
  }

  // 2. Set or Update 6-Digit Transaction PIN (Parent only)
  if (pathname === '/wallet/set-pin') {
    const studentId = await resolveParentTargetId();
    if (!studentId) {
      return jsonResp({ error: 'Hanya Wali Santri yang dapat mengatur PIN dompet.' }, 403, corsHeaders);
    }
    const newPin = String(body.pin || '').trim();
    const oldPin = String(body.oldPin || '').trim();
    if (!/^\d{6}$/.test(newPin)) {
      return jsonResp({ error: 'PIN baru harus 6 digit angka.' }, 400, corsHeaders);
    }
    const wallet = await ensureWalletDoc(studentId);
    if (wallet.pinHash) {
      const check = await verifyWalletPin(wallet, studentId, oldPin);
      if (!check.ok) return jsonResp({ error: check.error }, check.status, corsHeaders);
    }
    const salt = generateSalt();
    const pinHash = await hashWalletPin(newPin, salt);
    await patchFirestoreDoc(
      accessToken,
      `projects/${projectId}/databases/(default)/documents/wallets/${studentId}`,
      {
        pinHash,
        pinSalt: salt,
        pinFailedAttempts: 0,
        pinLockedUntil: '',
        updatedAt: nowIso,
      }
    );
    return jsonResp({ ok: true }, 200, corsHeaders);
  }

  // 3. Submit Manual Top-Up Request (Parent only)
  if (pathname === '/wallet/topup-request') {
    const studentId = await resolveParentTargetId();
    if (!studentId) {
      return jsonResp({ error: 'Hanya Wali Santri yang dapat mengajukan isi saldo.' }, 403, corsHeaders);
    }
    const amount = Math.round(Number(body.amount || 0));
    const method = String(body.method || 'TRANSFER_BANK').trim();
    const proofUrl = String(body.proofUrl || '').trim();
    const notes = String(body.notes || '').trim().slice(0, 200);

    if (amount < 10000 || amount > 5000000) {
      return jsonResp(
        { error: 'Nominal isi saldo harus antara Rp 10.000 hingga Rp 5.000.000.' },
        400,
        corsHeaders
      );
    }
    if (!proofUrl) {
      return jsonResp({ error: 'Wajib mengunggah foto bukti transfer.' }, 400, corsHeaders);
    }

    const wallet = await ensureWalletDoc(studentId);
    if (!wallet.tosAccepted) {
      return jsonResp({ error: 'Harap setujui Syarat & Ketentuan Dompet terlebih dahulu.' }, 400, corsHeaders);
    }

    const reqId = `topup_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
    await setFirestoreDoc(projectId, accessToken, `wallet_topup_requests/${reqId}`, {
      id: reqId,
      studentId,
      studentName: wallet.studentName || studentId,
      className: wallet.className || '',
      amount,
      method,
      proofUrl,
      notes,
      status: 'PENDING',
      createdAt: nowIso,
      reviewedAt: '',
      reviewedBy: '',
      rejectReason: '',
    });
    return jsonResp({ ok: true, id: reqId }, 200, corsHeaders);
  }

  // 4. Approve / Reject Top-Up Request (Admin only)
  if (pathname === '/wallet/topup-review') {
    if (actor.role !== 'admin') {
      return jsonResp({ error: 'Hanya Admin/Bendahara yang dapat memverifikasi isi saldo.' }, 403, corsHeaders);
    }
    const requestId = String(body.requestId || '').trim();
    const action = String(body.action || '').toUpperCase();
    const rejectReason = String(body.rejectReason || '').trim().slice(0, 200);

    if (!requestId || (action !== 'APPROVE' && action !== 'REJECT')) {
      return jsonResp({ error: 'Parameter verifikasi tidak valid.' }, 400, corsHeaders);
    }

    const reqDoc = await getFirestoreDoc(projectId, accessToken, `wallet_topup_requests/${requestId}`);
    if (!reqDoc) {
      return jsonResp({ error: 'Permintaan top-up tidak ditemukan.' }, 404, corsHeaders);
    }
    if (reqDoc.status !== 'PENDING') {
      return jsonResp({ error: `Permintaan ini sudah berstatus ${reqDoc.status}.` }, 409, corsHeaders);
    }

    if (action === 'REJECT') {
      await patchFirestoreDoc(
        accessToken,
        `projects/${projectId}/databases/(default)/documents/wallet_topup_requests/${requestId}`,
        {
          status: 'REJECTED',
          reviewedAt: nowIso,
          reviewedBy: actor.username,
          rejectReason: rejectReason || 'Bukti transfer tidak valid / belum masuk.',
        }
      );
      return jsonResp({ ok: true, status: 'REJECTED' }, 200, corsHeaders);
    }

    // APPROVE: idempotent credit to wallet + immutable ledger + audit log
    const studentId = String(reqDoc.studentId);
    const amount = Math.round(Number(reqDoc.amount || 0));
    const wallet = await ensureWalletDoc(studentId);
    const balanceBefore = Math.round(Number(wallet.balance || 0));
    const balanceAfter = balanceBefore + amount;
    const txId = `wtx_topup_${requestId}`;

    // Idempotency guard: if ledger entry already exists, do not double-credit
    const existingLedger = await getFirestoreDoc(projectId, accessToken, `wallet_ledger/${txId}`);
    if (existingLedger) {
      return jsonResp({ ok: true, status: 'APPROVED', balanceAfter }, 200, corsHeaders);
    }

    await patchFirestoreDoc(
      accessToken,
      `projects/${projectId}/databases/(default)/documents/wallet_topup_requests/${requestId}`,
      { status: 'APPROVED', reviewedAt: nowIso, reviewedBy: actor.username }
    );
    await patchFirestoreDoc(
      accessToken,
      `projects/${projectId}/databases/(default)/documents/wallets/${studentId}`,
      { balance: balanceAfter, updatedAt: nowIso }
    );
    await setFirestoreDoc(projectId, accessToken, `wallet_ledger/${txId}`, {
      id: txId,
      studentId,
      studentName: wallet.studentName || studentId,
      className: wallet.className || '',
      type: 'TOPUP',
      direction: 'CREDIT',
      amount,
      balanceBefore,
      balanceAfter,
      title: `Isi Saldo Titipan (${reqDoc.method || 'Transfer'})`,
      referenceId: requestId,
      actorId: actor.username,
      createdAt: nowIso,
    });
    await setFirestoreDoc(projectId, accessToken, `audit_logs/log_${Date.now()}_wtopup`, {
      action: 'WALLET_TOPUP_APPROVED',
      user: `${actor.displayName} (Admin)`,
      details: `Menyetujui isi saldo Rp ${amount.toLocaleString('id-ID')} untuk ${wallet.studentName} (${studentId})`,
      timestamp: nowIso,
    });

    return jsonResp({ ok: true, status: 'APPROVED', balanceAfter }, 200, corsHeaders);
  }

  // 5. Pay Existing Bill (SPP / Custom) Using Wallet Balance (Parent + PIN)
  if (pathname === '/wallet/pay-bill') {
    const studentId = await resolveParentTargetId();
    if (!studentId) {
      return jsonResp({ error: 'Hanya Wali Santri yang dapat membayar tagihan dari dompet.' }, 403, corsHeaders);
    }
    const billId = String(body.billId || '').trim();
    const idempotencyKey = String(body.idempotencyKey || billId).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!billId) return jsonResp({ error: 'ID tagihan tidak valid.' }, 400, corsHeaders);

    const txId = `wtx_bill_${idempotencyKey}`;
    const existingLedger = await getFirestoreDoc(projectId, accessToken, `wallet_ledger/${txId}`);
    if (existingLedger) {
      return jsonResp({ ok: true, alreadyProcessed: true, balanceAfter: existingLedger.balanceAfter }, 200, corsHeaders);
    }

    const wallet = await ensureWalletDoc(studentId);
    if (!wallet.tosAccepted) {
      return jsonResp({ error: 'Harap setujui Syarat & Ketentuan Dompet terlebih dahulu.' }, 400, corsHeaders);
    }
    const pinCheck = await verifyWalletPin(wallet, studentId, body.pin);
    if (!pinCheck.ok) return jsonResp({ error: pinCheck.error }, pinCheck.status, corsHeaders);

    const billDoc = await getFirestoreDoc(projectId, accessToken, `payments/${billId}`);
    if (!billDoc) return jsonResp({ error: 'Tagihan tidak ditemukan.' }, 404, corsHeaders);
    if (String(billDoc.studentId) !== studentId) {
      return jsonResp({ error: 'Tagihan ini bukan milik akun santri Anda.' }, 403, corsHeaders);
    }
    if (billDoc.status === 'LUNAS') {
      return jsonResp({ error: 'Tagihan ini sudah berstatus LUNAS.' }, 409, corsHeaders);
    }

    const amount = Math.round(Number(billDoc.amount || 0));
    const balanceBefore = Math.round(Number(wallet.balance || 0));
    if (amount <= 0 || balanceBefore < amount) {
      return jsonResp({ error: 'Saldo Titipan TPQ tidak mencukupi. Silakan isi saldo terlebih dahulu.' }, 400, corsHeaders);
    }

    const balanceAfter = balanceBefore - amount;
    await patchFirestoreDoc(
      accessToken,
      `projects/${projectId}/databases/(default)/documents/wallets/${studentId}`,
      { balance: balanceAfter, updatedAt: nowIso }
    );
    await patchFirestoreDoc(
      accessToken,
      `projects/${projectId}/databases/(default)/documents/payments/${billId}`,
      {
        status: 'LUNAS',
        paymentDate: todayWib,
        paymentMethod: 'SALDO_TPQ',
        verifiedAt: nowIso,
      }
    );
    await setFirestoreDoc(projectId, accessToken, `wallet_ledger/${txId}`, {
      id: txId,
      studentId,
      studentName: wallet.studentName || studentId,
      className: wallet.className || '',
      type: 'PAY_TAGIHAN',
      direction: 'DEBIT',
      amount,
      balanceBefore,
      balanceAfter,
      title: `Bayar ${billDoc.title || 'Tagihan TPQ'}`,
      referenceId: billId,
      actorId: studentId,
      createdAt: nowIso,
    });
    const cashId = `cash_wallet_${billId}`;
    await setFirestoreDoc(projectId, accessToken, `cash_transactions/${cashId}`, {
      type: 'MASUK',
      category: billDoc.type === 'SPP' ? 'SPP' : 'INFAQ',
      amount,
      description: `Pembayaran ${billDoc.title || 'Tagihan'} a/n ${wallet.studentName} (via Saldo TPQ)`,
      date: todayWib,
      createdBy: `Saldo TPQ (${studentId})`,
      createdAt: nowIso,
    });

    return jsonResp({ ok: true, balanceAfter, txId }, 200, corsHeaders);
  }

  // 6. Pay Voluntary Kas / Infaq TPQ Using Wallet Balance (Parent + PIN)
  if (pathname === '/wallet/pay-kas') {
    const studentId = await resolveParentTargetId();
    if (!studentId) {
      return jsonResp({ error: 'Hanya Wali Santri yang dapat menyetor Kas/Infaq dari dompet.' }, 403, corsHeaders);
    }
    const amount = Math.round(Number(body.amount || 0));
    const title = String(body.title || 'Kas / Infaq TPQ Nurul Karomah').trim().slice(0, 120);
    const idempotencyKey = String(body.idempotencyKey || `kas_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');

    if (amount < 1000 || amount > 5000000) {
      return jsonResp({ error: 'Nominal kas/infaq minimal Rp 1.000 dan maksimal Rp 5.000.000.' }, 400, corsHeaders);
    }

    const txId = `wtx_kas_${idempotencyKey}`;
    const existingLedger = await getFirestoreDoc(projectId, accessToken, `wallet_ledger/${txId}`);
    if (existingLedger) {
      return jsonResp({ ok: true, alreadyProcessed: true, balanceAfter: existingLedger.balanceAfter }, 200, corsHeaders);
    }

    const wallet = await ensureWalletDoc(studentId);
    if (!wallet.tosAccepted) {
      return jsonResp({ error: 'Harap setujui Syarat & Ketentuan Dompet terlebih dahulu.' }, 400, corsHeaders);
    }
    const pinCheck = await verifyWalletPin(wallet, studentId, body.pin);
    if (!pinCheck.ok) return jsonResp({ error: pinCheck.error }, pinCheck.status, corsHeaders);

    const balanceBefore = Math.round(Number(wallet.balance || 0));
    if (balanceBefore < amount) {
      return jsonResp({ error: 'Saldo Titipan TPQ tidak mencukupi.' }, 400, corsHeaders);
    }

    const balanceAfter = balanceBefore - amount;
    await patchFirestoreDoc(
      accessToken,
      `projects/${projectId}/databases/(default)/documents/wallets/${studentId}`,
      { balance: balanceAfter, updatedAt: nowIso }
    );
    await setFirestoreDoc(projectId, accessToken, `wallet_ledger/${txId}`, {
      id: txId,
      studentId,
      studentName: wallet.studentName || studentId,
      className: wallet.className || '',
      type: 'PAY_KAS',
      direction: 'DEBIT',
      amount,
      balanceBefore,
      balanceAfter,
      title,
      referenceId: txId,
      actorId: studentId,
      createdAt: nowIso,
    });
    await setFirestoreDoc(projectId, accessToken, `cash_transactions/cash_${txId}`, {
      type: 'MASUK',
      category: 'INFAQ',
      amount,
      description: `${title} a/n ${wallet.studentName} (via Saldo TPQ)`,
      date: todayWib,
      createdBy: `Saldo TPQ (${studentId})`,
      createdAt: nowIso,
    });

    return jsonResp({ ok: true, balanceAfter, txId }, 200, corsHeaders);
  }

  // 7. Manual Refund (Admin/Bendahara only, e.g. when a student leaves TPQ)
  if (pathname === '/wallet/refund-manual') {
    if (actor.role !== 'admin') {
      return jsonResp({ error: 'Hanya Admin/Bendahara yang dapat memproses pengembalian dana manual.' }, 403, corsHeaders);
    }
    const studentId = String(body.studentId || '').trim();
    const amount = Math.round(Number(body.amount || 0));
    const reason = String(body.reason || 'Pengembalian saldo titipan manual oleh Bendahara').trim().slice(0, 200);
    if (!studentId || amount <= 0) {
      return jsonResp({ error: 'Data refund tidak valid.' }, 400, corsHeaders);
    }

    const wallet = await ensureWalletDoc(studentId);
    const balanceBefore = Math.round(Number(wallet.balance || 0));
    if (balanceBefore < amount) {
      return jsonResp({ error: 'Nominal refund melebihi saldo santri saat ini.' }, 400, corsHeaders);
    }

    const balanceAfter = balanceBefore - amount;
    const txId = `wtx_refund_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
    await patchFirestoreDoc(
      accessToken,
      `projects/${projectId}/databases/(default)/documents/wallets/${studentId}`,
      { balance: balanceAfter, updatedAt: nowIso }
    );
    await setFirestoreDoc(projectId, accessToken, `wallet_ledger/${txId}`, {
      id: txId,
      studentId,
      studentName: wallet.studentName || studentId,
      className: wallet.className || '',
      type: 'REFUND_MANUAL',
      direction: 'DEBIT',
      amount,
      balanceBefore,
      balanceAfter,
      title: `Pengembalian Dana Manual: ${reason}`,
      referenceId: txId,
      actorId: actor.username,
      createdAt: nowIso,
    });
    await setFirestoreDoc(projectId, accessToken, `audit_logs/log_${Date.now()}_wrefund`, {
      action: 'WALLET_MANUAL_REFUND',
      user: `${actor.displayName} (Admin)`,
      details: `Refund manual Rp ${amount.toLocaleString('id-ID')} untuk ${wallet.studentName} (${studentId}) — ${reason}`,
      timestamp: nowIso,
    });

    return jsonResp({ ok: true, balanceAfter, txId }, 200, corsHeaders);
  }

  return jsonResp({ error: 'Endpoint dompet tidak ditemukan.' }, 404, corsHeaders);
}

async function sendFcmMessages(projectId, accessToken, tokens, title, body, extraData = {}) {
  const uniqueTokens = [...new Set(tokens.filter((t) => typeof t === 'string' && t.trim()))];
  if (uniqueTokens.length === 0) return [];
  const fcmUrl = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;

  const stringData = Object.fromEntries(
    Object.entries({ title, body, ...extraData }).map(([k, v]) => [k, String(v ?? '')])
  );
  const isChatMessage = String(extraData.category || '').toLowerCase() === 'pesan';

  return Promise.all(
    uniqueTokens.map(async (token) => {
      const messageBody = isChatMessage
        ? {
            // High-priority data-only so Android always calls TpqFirebaseMessagingService.onMessageReceived()
            // to render WhatsApp-style grouped MessagingStyle + inline Reply action.
            token,
            android: {
              priority: 'high',
            },
            data: stringData,
          }
        : {
            token,
            notification: { title, body },
            android: {
              priority: 'high',
              notification: {
                channel_id: 'tpq_info_channel',
                sound: 'default',
              },
            },
            data: stringData,
          };

      const fcmRes = await fetch(fcmUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: messageBody }),
      });
      const text = await fcmRes.text();
      return { token, ok: fcmRes.ok, status: fcmRes.status, response: text };
    })
  );
}

function getWibDateStr(daysOffset = 0) {
  const nowUtc = Date.now();
  const wibMs = nowUtc + 7 * 60 * 60 * 1000 + daysOffset * 86400 * 1000;
  const d = new Date(wibMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    ymd: `${y}-${m}-${day}`,
    dayOfMonth: d.getUTCDate(),
    dayOfWeek: d.getUTCDay(),
    hour,
    minute,
    hhmm,
  };
}

export default {
  async fetch(request, env) {
    const corsHeaders = getCorsHeaders(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);

    // Public APK download endpoint backed by R2 over trusted workers.dev TLS
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      url.pathname === '/download/TPQ.Nurul.Karomah.apk'
    ) {
      if (!env.APK_BUCKET) {
        return new Response('APK storage not configured', { status: 500 });
      }
      const rangeHeader = request.headers.get('Range');
      const obj = await env.APK_BUCKET.get('TPQ.Nurul.Karomah.apk', {
        range: rangeHeader ? request.headers : undefined,
      });
      if (!obj) {
        return new Response('APK not found', { status: 404 });
      }
      const headers = new Headers();
      obj.writeHttpMetadata(headers);
      headers.set('Content-Type', 'application/vnd.android.package-archive');
      headers.set('Content-Disposition', 'attachment; filename="TPQ Nurul Karomah.apk"');
      headers.set('Accept-Ranges', 'bytes');
      headers.set('ETag', obj.httpEtag);
      headers.set('Cache-Control', 'public, max-age=300');

      if (obj.range && 'offset' in obj.range && 'length' in obj.range) {
        const start = obj.range.offset;
        const end = start + obj.range.length - 1;
        headers.set('Content-Range', `bytes ${start}-${end}/${obj.size}`);
        headers.set('Content-Length', String(obj.range.length));
        return new Response(request.method === 'HEAD' ? null : obj.body, {
          status: 206,
          headers,
        });
      }

      headers.set('Content-Length', String(obj.size));
      return new Response(request.method === 'HEAD' ? null : obj.body, {
        status: 200,
        headers,
      });
    }

    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    try {
      const providedSecret = request.headers.get('X-TPQ-Secret') || '';
      if (env.RELAY_SECRET && providedSecret !== env.RELAY_SECRET) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Closed-Loop TPQ Wallet Server-Side API (JWT verified, no client Firestore writes)
      if (url.pathname.startsWith('/wallet/')) {
        return await handleWalletRoute(url.pathname, request, env, corsHeaders);
      }

      // Server-side Cloudinary upload signature (keeps CLOUDINARY_API_SECRET off client bundle)
      if (url.pathname === '/cloudinary-sign') {
        if (!env.CLOUDINARY_API_SECRET) {
          return new Response(JSON.stringify({ error: 'Cloudinary secret not configured' }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        const timestamp = Math.round(Date.now() / 1000);
        const toSign = `timestamp=${timestamp}${env.CLOUDINARY_API_SECRET}`;
        const digest = await crypto.subtle.digest(
          'SHA-1',
          new TextEncoder().encode(toSign)
        );
        const signature = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        return new Response(JSON.stringify({ timestamp, signature }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const payload = await request.json();
      const rawTokens = Array.isArray(payload.tokens)
        ? payload.tokens
        : payload.token
          ? [String(payload.token)]
          : [];
      const tokens = rawTokens.slice(0, 500);

      const title = String(payload.title || 'TPQ Nurul Karomah').slice(0, 160);
      const body = String(payload.body || '').slice(0, 1000);
      const extraData = payload.data && typeof payload.data === 'object' ? payload.data : {};

      if (tokens.length === 0 || !body) {
        return new Response(JSON.stringify({ error: 'Missing tokens or body' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
      const projectId = env.FIREBASE_PROJECT_ID || serviceAccount.project_id || 'tpqnurulkaromahvsj';
      const accessToken = await getGoogleAccessToken(
        serviceAccount,
        'https://www.googleapis.com/auth/firebase.messaging'
      );

      const results = await sendFcmMessages(projectId, accessToken, tokens, title, body, extraData);

      return new Response(
        JSON.stringify({
          sent: results.filter((r) => r.ok).length,
          failed: results.filter((r) => !r.ok).length,
          results,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    } catch (err) {
      return new Response(JSON.stringify({ error: String(err?.message || err) }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  },

  // Daily 08:00 WIB Cron Trigger: Date 28 Payment Reminder, H-3 Calendar/Holiday, H-1 Exam
  async scheduled(_event, env) {
    try {
      const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
      const projectId = env.FIREBASE_PROJECT_ID || serviceAccount.project_id || 'tpqnurulkaromahvsj';
      const accessToken = await getGoogleAccessToken(
        serviceAccount,
        'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore'
      );

      const tokenDocs = await listFirestoreDocs(projectId, accessToken, 'fcmTokens');
      const tokenMatchesUsername = (t, uname) =>
        String(t.username || '') === uname ||
        (Array.isArray(t.linkedUsernames) && t.linkedUsernames.map(String).includes(uname));
      const tokenMatchesRole = (t, role) =>
        String(t.role || '') === role ||
        (Array.isArray(t.linkedRoles) && t.linkedRoles.map(String).includes(role));
      const activeTokenDocs = tokenDocs.filter(
        (t) => t.token && (t.username || (Array.isArray(t.linkedUsernames) && t.linkedUsernames.length > 0))
      );
      const allTokens = activeTokenDocs.map((t) => t.token).filter(Boolean);
      if (allTokens.length === 0) return;

      const todayWib = getWibDateStr(0);
      const h3Wib = getWibDateStr(3);
      const h1Wib = getWibDateStr(1);

      // 0. Auto-Generate Monthly SPP Bills if scheduled by Admin in settings/pembayaran
      try {
        const sppCfg = await getFirestoreDoc(projectId, accessToken, 'settings/pembayaran');
        if (sppCfg && sppCfg.autoGenerateEnabled) {
          const [yyyy, mm] = todayWib.ymd.split('-');
          const currentYm = `${yyyy}-${mm}`;
          const targetDay = Math.min(28, Math.max(1, Number(sppCfg.autoGenerateDay) || 1));
          const targetTime = String(sppCfg.autoGenerateTimeWib || '07:00');
          const dueDay = String(Math.min(28, Math.max(1, Number(sppCfg.autoGenerateDueDay) || 10))).padStart(2, '0');
          const nominal = Number(sppCfg.sppAmount) > 0 ? Number(sppCfg.sppAmount) : 50000;

          const isTimeReached =
            todayWib.dayOfMonth > targetDay ||
            (todayWib.dayOfMonth === targetDay && todayWib.hhmm >= targetTime);

          if (sppCfg.lastAutoGeneratedMonth !== currentYm && isTimeReached) {
            const monthNames = {
              '01': 'Januari', '02': 'Februari', '03': 'Maret', '04': 'April',
              '05': 'Mei', '06': 'Juni', '07': 'Juli', '08': 'Agustus',
              '09': 'September', '10': 'Oktober', '11': 'November', '12': 'Desember',
            };
            const monthName = monthNames[mm] || mm;
            const billTitleText = `SPP Bulan ${monthName} ${yyyy}`;
            const dueDate = `${yyyy}-${mm}-${dueDay}`;
            const nowStr = new Date().toISOString();

            const [studentsDocs, existingPayments] = await Promise.all([
              listFirestoreDocs(projectId, accessToken, 'students'),
              listFirestoreDocs(projectId, accessToken, 'payments'),
            ]);

            const billedStudentIds = [];
            for (const st of studentsDocs) {
              if (!st.isActive) continue;
              const studentId = String(st._docName || '').split('/').pop();
              if (!studentId) continue;
              const already = existingPayments.some(
                (p) =>
                  String(p.studentId || '') === studentId &&
                  p.type === 'SPP' &&
                  String(p.title || '').toLowerCase().includes(monthName.toLowerCase()) &&
                  String(p.title || '').toLowerCase().includes(yyyy)
              );
              if (!already) {
                const billId = `bill_spp_${mm}_${yyyy}_${studentId}`;
                await setFirestoreDoc(projectId, accessToken, `payments/${billId}`, {
                  id: billId,
                  studentId,
                  studentName: st.name || studentId,
                  className: st.className || '',
                  type: 'SPP',
                  title: billTitleText,
                  amount: nominal,
                  dueDate,
                  status: 'BELUM_BAYAR',
                  paymentDate: null,
                  paymentMethod: null,
                  proofUrl: null,
                  notes: 'Diterbitkan otomatis sesuai jadwal',
                  createdAt: nowStr,
                  updatedAt: nowStr,
                });
                billedStudentIds.push(studentId);
              }
            }

            await patchFirestoreDoc(accessToken, sppCfg._docName, {
              lastAutoGeneratedMonth: currentYm,
            });

            if (billedStudentIds.length > 0) {
              const targetTokens = activeTokenDocs
                .filter((t) => billedStudentIds.some((u) => tokenMatchesUsername(t, u)))
                .map((t) => t.token);
              if (targetTokens.length > 0) {
                await sendFcmMessages(
                  projectId,
                  accessToken,
                  targetTokens,
                  `Tagihan ${billTitleText}`,
                  `Tagihan SPP bulan ${monthName} ${yyyy} sebesar Rp ${nominal.toLocaleString('id-ID')} telah diterbitkan. Jatuh tempo ${dueDate}.`,
                  { category: 'Pembayaran' }
                );
              }
            }
          }
        }
      } catch (sppErr) {
        console.error('[Cron] Auto SPP generation error:', sppErr);
      }

      // A. Custom & Recurring Admin Notifications (checked every 15 min)
      const customDocs = await listFirestoreDocs(projectId, accessToken, 'custom_notifications');
      for (const cn of customDocs) {
        if (!cn.active) continue;
        if (cn.lastSentDate === todayWib.ymd) continue;
        const targetTime = String(cn.timeWib || '08:00');
        if (todayWib.hhmm < targetTime) continue;

        let shouldSend = false;
        if (cn.scheduleMode === 'once_scheduled') {
          if (String(cn.scheduledDate || '') === todayWib.ymd) shouldSend = true;
        } else if (cn.scheduleMode === 'daily') {
          shouldSend = true;
        } else if (cn.scheduleMode === 'weekly') {
          if (Number(cn.dayOfWeek) === todayWib.dayOfWeek) shouldSend = true;
        } else if (cn.scheduleMode === 'monthly') {
          if (Number(cn.dayOfMonth) === todayWib.dayOfMonth) shouldSend = true;
        }
        if (!shouldSend) continue;

        let targetTokens = [];
        if (cn.targetType === 'all') {
          targetTokens = allTokens;
        } else if (cn.targetType === 'parent' || cn.targetType === 'teacher') {
          targetTokens = activeTokenDocs
            .filter((t) => tokenMatchesRole(t, cn.targetType))
            .map((t) => t.token);
        } else if (cn.targetType === 'specific' && Array.isArray(cn.targetUsernames)) {
          const userList = cn.targetUsernames.map(String);
          targetTokens = activeTokenDocs
            .filter((t) => userList.some((u) => tokenMatchesUsername(t, u)))
            .map((t) => t.token);
        }

        if (targetTokens.length > 0) {
          await sendFcmMessages(
            projectId,
            accessToken,
            targetTokens,
            String(cn.title || 'Informasi TPQ Nurul Karomah'),
            String(cn.body || ''),
            { category: 'Pengumuman' }
          );
        }

        const updates = { lastSentDate: todayWib.ymd };
        if (cn.scheduleMode === 'once_scheduled') {
          updates.active = false;
        }
        await patchFirestoreDoc(accessToken, cn._docName, updates);
      }

      // B. Daily 08:00 WIB fixed reminders (run once per day in 08:00-08:14 WIB window)
      if (!(todayWib.hour === 8 && todayWib.minute < 15)) {
        return;
      }

      // 1. Tanggal 28: Pengingat Pelunasan Pembayaran (Personal per student, reaches sub-accounts too)
      if (todayWib.dayOfMonth === 28) {
        const [payments, students] = await Promise.all([
          listFirestoreDocs(projectId, accessToken, 'payments'),
          listFirestoreDocs(projectId, accessToken, 'students'),
        ]);
        const studentNameById = new Map();
        for (const st of students) {
          const id = String(st._docName || '').split('/').pop();
          if (id && st.name) studentNameById.set(id, String(st.name));
        }
        const unpaidByStudent = new Map();
        for (const p of payments) {
          if (p.status === 'BELUM_BAYAR' && p.studentId) {
            const cur = unpaidByStudent.get(p.studentId) || { count: 0, total: 0 };
            cur.count += 1;
            cur.total += Number(p.amount || 0);
            unpaidByStudent.set(p.studentId, cur);
          }
        }
        for (const [studentId, info] of unpaidByStudent.entries()) {
          const studentTokens = activeTokenDocs
            .filter((t) => tokenMatchesUsername(t, String(studentId)))
            .map((t) => t.token);
          if (studentTokens.length > 0) {
            const studentName = studentNameById.get(String(studentId));
            const title = studentName
              ? `[${studentName}] Pengingat Pelunasan Pembayaran TPQ`
              : 'Pengingat Pelunasan Pembayaran TPQ';
            await sendFcmMessages(
              projectId,
              accessToken,
              studentTokens,
              title,
              `Terdapat ${info.count} tagihan belum lunas (Total Rp ${info.total.toLocaleString('id-ID')}). Mohon segera diselesaikan.`,
              { category: 'Pembayaran' }
            );
          }
        }
      }

      // 2. H-3 Agenda / Hari Libur
      const calDocs = await listFirestoreDocs(projectId, accessToken, 'academic_calendar');
      for (const ev of calDocs) {
        const startDate = String(ev.startDate || ev.date || '').slice(0, 10);
        if (startDate === h3Wib.ymd) {
          const isHoliday = String(ev.type || ev.category || '').toLowerCase().includes('libur');
          await sendFcmMessages(
            projectId,
            accessToken,
            allTokens,
            `3 Hari Lagi: ${isHoliday ? 'Hari Libur' : 'Agenda'} TPQ`,
            `${ev.title || 'Kegiatan TPQ'} pada ${startDate}.`,
            { category: 'Kalender' }
          );
        }
      }

      // 3. H-1 Ujian
      const examDocs = await listFirestoreDocs(projectId, accessToken, 'exam_periods');
      for (const ex of examDocs) {
        const startDate = String(ex.startDate || '').slice(0, 10);
        if (startDate === h1Wib.ymd) {
          await sendFcmMessages(
            projectId,
            accessToken,
            allTokens,
            `Pengingat Ujian Besok: ${ex.title || 'Ujian TPQ'}`,
            `Periode ujian dimulai besok (${startDate}). Mohon persiapkan ananda dengan baik.`,
            { category: 'Ujian' }
          );
        }
      }
    } catch (err) {
      console.error('[Cron] Scheduled reminder failed:', err);
    }
  },
};

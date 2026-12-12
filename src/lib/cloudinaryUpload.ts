export async function uploadFileToCloudinary(
  file: File,
  resourceType: 'image' | 'video' | 'raw' | 'auto' = 'image'
): Promise<string> {
  const cloudName = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (import.meta.env.VITE_CLOUDINARY_API_KEY || '').trim();
  const relayUrl = (import.meta.env.VITE_FCM_RELAY_URL || '').trim();
  const relaySecret = (import.meta.env.VITE_FCM_RELAY_SECRET || '').trim();

  if (!cloudName) {
    throw new Error('Cloudinary Cloud Name belum dikonfigurasi.');
  }

  // 1. Signed upload via Cloudflare Worker (CLOUDINARY_API_SECRET stays on server)
  if (apiKey && relayUrl) {
    try {
      const signRes = await fetch(`${relayUrl}/cloudinary-sign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(relaySecret ? { 'X-TPQ-Secret': relaySecret } : {}),
        },
        body: '{}',
      });

      if (signRes.ok) {
        const { timestamp, signature } = (await signRes.json()) as {
          timestamp: number;
          signature: string;
        };

        const bodyData = new FormData();
        bodyData.append('file', file);
        bodyData.append('api_key', apiKey);
        bodyData.append('timestamp', String(timestamp));
        bodyData.append('signature', signature);

        const res = await fetch(
          `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
          { method: 'POST', body: bodyData }
        );

        if (res.ok) {
          const data = await res.json();
          return data.secure_url;
        }
        const errData = await res.json().catch(() => ({}));
        console.warn('Signed Cloudinary upload failed, trying unsigned fallback:', errData?.error?.message);
      }
    } catch (err) {
      console.warn('Worker signing failed, trying unsigned fallback:', err);
    }
  }

  // 2. Fallback to unsigned preset
  const preset =
    (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim() || 'tpq_unsigned';
  const fd = new FormData();
  fd.append('file', file);
  fd.append('upload_preset', preset);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
    { method: 'POST', body: fd }
  );

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Gagal mengupload file ke Cloudinary`);
  }

  const data = await res.json();
  return data.secure_url;
}

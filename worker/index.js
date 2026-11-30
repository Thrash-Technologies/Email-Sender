/**
 * Email Sender — Cloudflare Worker (stateless CORS proxy)
 *
 * Model keamanan:
 *   - Worker TIDAK menyimpan API key apa pun (tidak ada env RESEND_API_KEY).
 *   - Client wajib bawa key-nya sendiri lewat header Authorization.
 *   - URL tujuan di-hardcode ke api.resend.com → bukan open proxy.
 *   - Tidak ada logging terhadap header Authorization.
 *
 * Endpoint:
 *   POST /emails
 *     headers: Authorization: Bearer <RESEND_API_KEY>
 *              Content-Type: application/json
 *     body:    { from, to[], subject, text, html? }
 *
 * Env opsional (wrangler.toml):
 *   ALLOWED_ORIGIN = "https://<user>.github.io/<repo>"
 *     Kalau diisi, hanya origin tersebut yang boleh memakai worker ini.
 *     Kalau kosong, origin apa pun boleh (tetap butuh API key sendiri).
 */

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const MAX_BODY_BYTES = 1_000_000;

function originAllowed(request, env) {
  const allowed = env && env.ALLOWED_ORIGIN ? String(env.ALLOWED_ORIGIN).trim() : '';
  if (!allowed) return true;

  const origin = request.headers.get('Origin');
  // Request non-browser (tanpa Origin) tetap diperiksa key-nya.
  if (!origin) return true;
  return origin === allowed;
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin');
  const headers = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  else headers['Access-Control-Allow-Origin'] = '*';
  return headers;
}

function json(request, status, payload) {
  const headers = corsHeaders(request);
  headers['Content-Type'] = 'application/json; charset=utf-8';
  return new Response(JSON.stringify(payload), { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Preflight
    if (request.method === 'OPTIONS') {
      if (!originAllowed(request, env)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (url.pathname !== '/emails') {
      return json(request, 404, { message: 'Not found. Use POST /emails' });
    }

    if (request.method !== 'POST') {
      return json(request, 405, { message: 'Method not allowed. Use POST /emails' });
    }

    if (!originAllowed(request, env)) {
      return json(request, 403, { message: 'Origin not allowed.' });
    }

    // Kunci isolation: request tanpa key milik pengirim → tolak.
    const auth = request.headers.get('Authorization');
    if (!auth || auth.indexOf('Bearer ') !== 0 || auth.length < 20) {
      return json(request, 401, {
        message: 'Missing or invalid Authorization. Kirim: Authorization: Bearer <RESEND_API_KEY kamu>.',
      });
    }

    let body;
    try {
      body = await request.text();
    } catch (_) {
      return json(request, 400, { message: 'Gagal membaca body.' });
    }

    if (body.length > MAX_BODY_BYTES) {
      return json(request, 413, { message: 'Payload terlalu besar.' });
    }

    try {
      const upstream = await fetch(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          'Authorization': auth,
          'Content-Type': 'application/json',
        },
        body: body,
      });

      const text = await upstream.text();
      const headers = corsHeaders(request);
      headers['Content-Type'] = 'application/json; charset=utf-8';
      // Teruskan status + body Resend apa adanya. Key tidak pernah ikut dikirim balik.
      return new Response(text, { status: upstream.status, headers });
    } catch (_) {
      return json(request, 502, { message: 'Gagal menghubungi api.resend.com.' });
    }
  },
};

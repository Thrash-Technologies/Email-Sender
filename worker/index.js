/**
 * Email Sender — Cloudflare Worker (stateless CORS proxy)
 *
 * Security model:
 *   - The worker stores NO API key at all (no RESEND_API_KEY env).
 *   - Clients must bring their own key via the Authorization header.
 *   - The destination URL is hardcoded to api.resend.com → not an open proxy.
 *   - The Authorization header is never logged.
 *
 * Endpoint:
 *   POST /emails
 *     headers: Authorization: Bearer <RESEND_API_KEY>
 *              Content-Type: application/json
 *     body:    { from, to[], subject, text, html? }
 *
 * Optional env (wrangler.toml):
 *   ALLOWED_ORIGIN = "https://<user>.github.io"
 *     When set, only that origin may use this worker. A path is ignored,
 *     because browsers never send one in the Origin header.
 *     When empty, any origin may (still with their own API key).
 */

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const MAX_BODY_BYTES = 1_000_000;

function originAllowed(request, env) {
  const allowed = env && env.ALLOWED_ORIGIN ? String(env.ALLOWED_ORIGIN).trim() : '';
  if (!allowed) return true;

  const origin = request.headers.get('Origin');
  // Non-browser requests (no Origin) are still key-checked.
  if (!origin) return true;
  try {
    return origin === new URL(allowed).origin;
  } catch (_) {
    return false; // misconfigured allowlist: fail closed
  }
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
        // With CORS headers the browser reaches the POST below, whose 403 explains the problem.
        return new Response(null, { status: 204, headers: corsHeaders(request) });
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

    // Isolation key: a request with no sender-owned key → reject.
    const auth = request.headers.get('Authorization');
    if (!auth || auth.indexOf('Bearer ') !== 0 || auth.length < 20) {
      return json(request, 401, {
        message: 'Missing or invalid Authorization. Send: Authorization: Bearer <your RESEND_API_KEY>.',
      });
    }

    let body;
    try {
      body = await request.text();
    } catch (_) {
      return json(request, 400, { message: 'Failed to read body.' });
    }

    if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
      return json(request, 413, { message: 'Payload too large.' });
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
      // Forward Resend's status + body as-is. The key is never sent back.
      return new Response(text, { status: upstream.status, headers });
    } catch (_) {
      return json(request, 502, { message: 'Failed to reach api.resend.com.' });
    }
  },
};

<div align="left">

# Email Sender

**Static email sender for GitHub Pages — bring your own Resend key, no server, no shared credentials.**

</div>

![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-fed001?style=for-the-badge&logo=github&logoColor=1a1a00)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-2d2d2d?style=for-the-badge&logo=cloudflare&logoColor=fed001)
![Resend](https://img.shields.io/badge/Resend-fed001?style=for-the-badge&logo=resend&logoColor=1a1a00)
![Storage](https://img.shields.io/badge/Storage-2d2d2d?style=for-the-badge&logo=googlechrome&logoColor=fed001)
![License](https://img.shields.io/badge/License-GPL--3.0-fed001?style=for-the-badge&logo=gnu&logoColor=1a1a00)

## ⚠️ Security alerts

> **Never commit a Resend key.** The deploy workflow greps published files for `re_…` patterns and **fails the build** before anything ships. `.env` and `sent-log.json` are gitignored and blocked from the Pages artifact.

> **Rotate any key that was ever committed, shared, or pasted into a public issue** — do it in the [Resend dashboard](https://resend.com/api-keys). A leaked key cannot be un-leaked, only revoked.

> **Your browser = your key.** Every visitor pastes their own key; it lives in `localStorage` only and never enters the bundle or the worker. The worker is stateless and rejects requests without `Authorization` with 401.

## Preview

<p align="center">
  <img src="preview-settings.png" width="48%" alt="Settings — credentials stored in the browser">
  <img src="preview-bulk.png" width="48%" alt="Bulk — mass send with per-recipient status">
</p>

## Features

- **Bring your own key:** paste your own Resend API key in Settings — browser `localStorage` only, never in the published bundle.
- **Stateless proxy:** the Cloudflare Worker holds no credentials and hardcodes the Resend endpoint.
- **Single + bulk:** one-off sends plus CSV/TSV/JSON lists with `{{placeholder}}` templates and a 600 ms delay between messages. Sending again skips rows that already went out.
- **CI leak scan:** the Pages workflow fails the build if a key pattern reaches the artifact.
- **Local log:** send history stays in `localStorage`, exportable as JSON.

## Quick start

```bash
# 1. clone
git clone https://github.com/Thrash-Technologies/Email-Sender.git
cd Email-Sender

# 2. deploy the proxy — free Cloudflare account required
cd worker
npx wrangler@latest login
npx wrangler@latest deploy            # prints https://email-sender-proxy.<sub>.workers.dev
cd ..

# 3. optional: lock the proxy to your Pages origin
#    edit worker/wrangler.toml → uncomment ALLOWED_ORIGIN, then redeploy
```

```text
1. push to GitHub
2. repo → Settings → Pages → Source: GitHub Actions
3. open https://thrash-technologies.github.io/Email-Sender/ → Settings tab
4. paste key + worker URL + FROM → Save → Send test
```

Local development:

```bash
python3 -m http.server 8000           # site on :8000
npx wrangler@latest dev               # worker on :8787 (CSP allows localhost)
```

## Configuration

| Field | Where it lives | Notes |
|---|---|---|
| `RESEND_API_KEY` | Settings → browser storage | Your own key. Sent only to the worker URL you entered. |
| `WORKER_URL` | Settings → browser storage | Worker origin, no trailing path. |
| `FROM` | Settings → browser storage | Domain must be verified in Resend. |
| `remember` | Settings → browser storage | Unchecked → `sessionStorage`, cleared when the tab closes. |
| `ALLOWED_ORIGIN` | `worker/wrangler.toml` | Optional origin allowlist for the proxy, e.g. `https://<user>.github.io` (host only, no path). |

## Payload reference

`POST <WORKER_URL>/emails`

```json
{
  "from": "Your Name <hello@example.com>",
  "to": ["a@example.com"],
  "subject": "Re: Hello",
  "text": "Plain body",
  "html": "<div style=\"font-family: Arial\">HTML body</div>"
}
```

Bulk placeholders: `{{name}}` `{{email}}` `{{role}}` `{{share}}` `{{date}}` — any column from your pasted data. Values are HTML-escaped in the HTML body, and a placeholder without a matching column stops the send.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Failed to fetch` on send | Worker URL wrong, or `ALLOWED_ORIGIN` mismatch | Check `WORKER_URL`, redeploy worker with correct origin |
| `401` from worker | Missing `Authorization` header | Save Settings before sending |
| `403 Origin not allowed` | Worker allowlist does not match Pages URL | Update `ALLOWED_ORIGIN` in `wrangler.toml` |
| `401 invalid API key` from Resend | Key wrong or revoked | Re-paste key in Settings |
| `domain is not verified` | FROM domain not confirmed in Resend | Verify domain, or send from `onboarding@resend.dev` |
| `429` rate limited | Too many sends | The app retries three times; if it persists, raise the `SEND_DELAY_MS` constant in `app.js` |

## Project structure

```
Email-Sender/
├── index.html                      # SPA shell + CSP meta tag
├── style.css                       # flat palette: #2d2d2d / #fed001
├── shell.css                       # header and tabs shared by all Thrash tools
├── app.js                          # settings, single, bulk, log — no innerHTML
├── worker/
│   ├── index.js                    # stateless CORS proxy to api.resend.com
│   └── wrangler.toml               # optional ALLOWED_ORIGIN allowlist
├── .github/workflows/
│   └── deploy-pages.yml            # leak scan → whitelist copy → Pages deploy
├── index.js                        # legacy Node script (not published, reads .env)
├── .env.example                    # RESEND_API_KEY + TO_EMAIL for that script
└── LICENSE                         # GPL-3.0
```

## License

Licensed under the GNU General Public License v3.0 — see [LICENSE](LICENSE).

## Privacy

No analytics, no cookies, no third-party requests. Credentials and send logs stay in your browser's `localStorage` and can be wiped from Settings and Log tabs. The only outbound request goes to the worker URL you configured, then to `api.resend.com`.

## Connect

[![Resend](https://img.shields.io/badge/Resend-fed001?style=for-the-badge&logo=resend&logoColor=1a1a00)](https://resend.com/api-keys)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-2d2d2d?style=for-the-badge&logo=cloudflare&logoColor=fed001)](https://workers.cloudflare.com/)

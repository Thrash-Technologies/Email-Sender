<div align="left">

# Email Sender

**Static email sender for GitHub Pages — bring your own Resend key, no server, no shared credentials.**

</div>

![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-ready-fed001?style=for-the-badge&logo=githubpages&logoColor=1a1a00)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-stateless_proxy-2d2d2d?style=for-the-badge&logo=cloudflare&logoColor=fed001)
![Resend](https://img.shields.io/badge/Resend-email_API-fed001?style=for-the-badge&logo=resend&logoColor=1a1a00)
![Storage](https://img.shields.io/badge/Storage-localStorage-2d2d2d?style=for-the-badge&logo=googlechrome&logoColor=fed001)
![License](https://img.shields.io/badge/License-ISC-fed001?style=for-the-badge&logoColor=1a1a00)
![Made with](https://img.shields.io/badge/Made_with-vanilla_JS-2d2d2d?style=for-the-badge&logo=javascript&logoColor=fed001)

## Preview

<p align="center">
  <img src="preview-settings.png" width="48%" alt="Settings — kredensial disimpan di browser">
  <img src="preview-bulk.png" width="48%" alt="Bulk — kirim massal dengan status per recipient">
</p>

> Settings menyimpan key di localStorage browser; Bulk menampilkan progres dan status per recipient.

## Features

- **Bring your own key:** every visitor pastes their own Resend API key in Settings — it lives in browser `localStorage` only and never enters the published bundle.
- **Stateless proxy:** the Cloudflare Worker holds no credentials, hardcodes the Resend endpoint, and rejects requests without an `Authorization` header with 401.
- **Single + bulk:** one-off sends plus CSV/TSV/JSON recipient lists with `{{placeholder}}` templates and a 400 ms delay between messages.
- **CI leak scan:** the Pages workflow greps published files for key patterns and fails the build before anything ships.
- **Local log:** send history stays in `localStorage`, exportable as JSON — `sent-log.json` never leaves your machine.

## Installation

```bash
# 1. deploy the proxy — free Cloudflare account required
cd worker
npx wrangler@latest login
npx wrangler@latest deploy            # prints https://email-sender-proxy.<sub>.workers.dev

# 2. optional: lock the proxy to your Pages origin
#    edit worker/wrangler.toml → uncomment ALLOWED_ORIGIN, then redeploy
npx wrangler@latest deploy
```

## Usage

```bash
# 1. push this repo to GitHub
# 2. repo → Settings → Pages → Source: GitHub Actions
# 3. push to main — the workflow deploys automatically
# 4. open https://<user>.github.io/<repo>/ → Settings tab
# 5. paste key + worker URL + FROM → Simpan → Test kirim
```

```bash
# local development
python3 -m http.server 8000           # site on :8000
npx wrangler@latest dev               # worker on :8787 (CSP allows localhost)
```

## Environment fields

| Field | Where it lives | Notes |
|---|---|---|
| `RESEND_API_KEY` | Settings → browser storage | Your own key. Sent only to the worker URL you entered. |
| `WORKER_URL` | Settings → browser storage | Worker origin, no trailing path. |
| `FROM` | Settings → browser storage | Domain must be verified in Resend. |
| `remember` | Settings → browser storage | Unchecked → `sessionStorage`, cleared when the tab closes. |
| `ALLOWED_ORIGIN` | `worker/wrangler.toml` | Optional origin allowlist for the proxy. |

## Payload reference

`POST <WORKER_URL>/emails`

```json
{
  "from": "Slafurry Studios <hello@example.com>",
  "to": ["a@example.com"],
  "subject": "Re: Hello",
  "text": "Plain body",
  "html": "<div style=\"font-family: Arial\">HTML body</div>"
}
```

Bulk template placeholders: `{{name}}` `{{email}}` `{{role}}` `{{share}}` `{{date}}` — any column from your pasted data.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Failed to fetch` on send | Worker URL wrong, or `ALLOWED_ORIGIN` mismatch | Check `WORKER_URL`, redeploy worker with correct origin |
| `401` from worker | Missing `Authorization` header | Save Settings before sending |
| `403 Origin not allowed` | Worker allowlist does not match Pages URL | Update `ALLOWED_ORIGIN` in `wrangler.toml` |
| `401 invalid API key` from Resend | Key wrong or revoked | Re-paste key in Settings |
| `domain is not verified` | FROM domain not confirmed in Resend | Verify domain, or send from `onboarding@resend.dev` |
| `429` rate limited | Too many sends | Raise the `SEND_DELAY_MS` constant in `app.js` |

## Project structure

```
Email Sender/
├── index.html                      # SPA shell + CSP meta tag
├── style.css                       # flat palette: #2d2d2d / #fed001
├── app.js                          # settings, single, bulk, log — no innerHTML
├── worker/
│   ├── index.js                    # stateless CORS proxy to api.resend.com
│   └── wrangler.toml               # optional ALLOWED_ORIGIN allowlist
├── .github/workflows/
│   └── deploy-pages.yml            # leak scan → whitelist copy → Pages deploy
├── index.js                        # legacy Node script (not published)
├── .env                            # gitignored — your key lives here only
└── sent-log.json                   # gitignored — personal data, never publish
```

> The deploy workflow copies only `index.html`, `style.css`, `app.js` into the artifact. `.env`, `sent-log.json`, `node_modules/`, and `worker/` cannot reach GitHub Pages.

> Rotate any Resend key that has ever been committed, shared, or pasted into a public issue.

> Gold `#fed001` carries black text; dark `#2d2d2d` carries white text. No gradients anywhere.

## License

ISC

## Privacy

No analytics, no cookies, no third-party requests. Credentials and send logs are stored in your browser's `localStorage` and can be wiped from Settings and Log tabs. The only outbound request goes to the worker URL you configured, then to `api.resend.com`.

## Connect

[![Resend Dashboard](https://img.shields.io/badge/Resend-Dashboard-fed001?style=for-the-badge&logo=resend&logoColor=1a1a00)](https://resend.com/api-keys)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-2d2d2d?style=for-the-badge&logo=cloudflare&logoColor=fed001)](https://workers.cloudflare.com/)

# Security Policy

## Supported versions

Only the latest release on [GitHub Releases](https://github.com/Thrash-Technologies/Email-Sender/releases/latest) gets security fixes. Please update before reporting.

| Version | Supported |
| --- | --- |
| Latest release | Yes |
| Older releases | No |

## Reporting a vulnerability

**Do not open a public issue for security problems.**

Report it privately by email to the maintainer, Muhammad Zaini, at [muhammadzaini1118@gmail.com](mailto:muhammadzaini1118@gmail.com). Put `[Email Sender security]` at the start of the subject.

Please include:

- what the problem is and what an attacker could do with it,
- the affected part, your browser and operating system, and the Email Sender version (the release tag, e.g. `v0.1.0+1`),
- steps to reproduce, or a proof of concept,
- any fix you have in mind.

You should get a first reply within 7 days. Once the issue is confirmed, a fix goes into the next release and the problem is described in its release notes, with credit to you unless you would rather stay anonymous.

## Security model

The site keeps the user's Resend key in this browser (`localStorage`, or `sessionStorage` when "remember" is off) and sends it only to the worker address the user entered. The worker stores nothing and forwards to one fixed address, `api.resend.com`. `ALLOWED_ORIGIN` limits which site may call it from a browser.

In scope: script injection, leaking a key, and making the worker contact another address.

Not a vulnerability: calling a worker without a browser. `ALLOWED_ORIGIN` is a browser check, and every request still needs its own key.

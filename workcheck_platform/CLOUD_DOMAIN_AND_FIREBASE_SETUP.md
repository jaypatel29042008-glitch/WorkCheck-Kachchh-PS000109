# WorkCheck Kachchh — Production Auth, Firebase, Cloudflare & Custom Domain Guide

This repository ships two synchronized runtime modes from one shared codebase:

1. **FastAPI + SQLite Platform (`workcheck_platform/`)** — full multi-tenant backend with HTTP-only session cookies, CSRF protection, rate limiting, RFC-6238 Authenticator App 2FA (TOTP + single-use backup codes), SHA-256 OTP challenges, Google/Firebase ID-token verification, and Email/SMS adapters.
2. **Static GitHub Pages + Browser Sandbox (`index.html` + `js/`)** — runs offline-capable via `sql.js` + `localStorage` (`js/demo_runtime.js`) for jury demos, AND supports saving your own **Firebase Spark Web App config** (`apiKey`, `projectId`, `authDomain`) in **Security Hub → Domain & Cloud**.

---

## 0. Instant Real Email & SMS OTPs on GitHub Pages (Free Apps Script / EmailJS)

OTP codes are **never shown inside the Reset Password or Sign-In page**. To receive real 6-digit verification OTPs in Gmail (`jaypatel29042008@gmail.com` or any user inbox) directly from GitHub Pages with **zero server hosting cost**:

1. Open [`workcheck_platform/integrations/google_apps_script_otp.gs`](./integrations/google_apps_script_otp.gs) (or click **Connect Email / SMS OTP → Copy Apps Script** right on the Login / Reset screen).
2. Create a new project at [script.google.com](https://script.google.com/), paste the script, and click **Deploy → New deployment → Web app**:
   - **Execute as:** `Me` (your Google Account)
   - **Who has access:** `Anyone`
3. Paste the generated `https://script.google.com/macros/s/.../exec` Web App URL into **Connect Email / SMS OTP** on the website (or commit ONLY that public `/exec` URL into `js/gateway_config.js` so every visitor receives real Email OTPs automatically while Gmail credentials stay private inside Google servers).
4. **SMS OTP Delivery:** Either set `SMS_WEBHOOK_URL` inside Apps Script **Script Properties** (Fast2SMS / MSG91 / Twilio relay) or configure a CORS-enabled Cloudflare Worker (`*.workers.dev`) in **Connect Email / SMS OTP → SMS / Backend URL**.
5. **EmailJS Option:** Enter your `Service ID`, `Template ID`, and domain-locked `Public Key` under **Connect Email / SMS OTP → EmailJS** (`{{to_email}}` and `{{otp_code}}`).

---

## 1. Connecting Live Google Sign-In & Email Verification (Firebase Spark — ₹0 Free Tier)

1. Go to [Firebase Console](https://console.firebase.google.com/) → **Create project** (Spark free plan, no billing card required).
2. Under **Authentication → Sign-in method**, enable:
   - **Google** (add your authorised domains: `jaypatel29042008-glitch.github.io`, `127.0.0.1`, plus your custom domain).
   - **Email/Password** and **Email link**.
3. Copy your Web App credentials (`apiKey`, `projectId`, `authDomain`):
   - **FastAPI server env vars**:
     ```powershell
     $env:WC_FIREBASE_WEB_API_KEY="AIza..."
     $env:WC_FIREBASE_PROJECT_ID="workcheck-kachchh"
     $env:WC_FIREBASE_AUTH_DOMAIN="workcheck-kachchh.firebaseapp.com"
     $env:WC_GOOGLE_CLIENT_ID="1234567890-abc.apps.googleusercontent.com"
     ```
   - **Static GitHub Pages client**: click the Shield icon in the sidebar/top bar → **Domain & Cloud** → enter `apiKey`, `projectId`, `authDomain` → **Save Client Firebase Config**.

---

## 2. Live Email OTP & SMS OTP Delivery (`WC_*` Environment Variables)

When email/SMS gateways are NOT configured in dev/demo mode, OTP codes are shown safely inside the inline **Demo Inbox Preview** card so jury members can test end-to-end flows immediately. In strict production (`WC_ENV=production` & `WC_DEMO=0`), demo OTP previews are **fail-closed** (`503`) unless live delivery is configured:

- **Resend / SMTP Email**:
  ```powershell
  $env:WC_RESEND_API_KEY="re_..."          # or Gmail App Password via SMTP:
  $env:WC_SMTP_HOST="smtp.gmail.com"
  $env:WC_SMTP_PORT="587"
  $env:WC_SMTP_USER="your-address@gmail.com"
  $env:WC_SMTP_PASS="16-char-app-password"
  $env:WC_MAIL_FROM="noreply@yourdomain.me"
  ```
- **Android SIM SMS Gateway (Textbee / httpSMS — Free `₹0` Indian `+91` SMS):**
  - **Textbee (`textbee.dev`)**: Install the Textbee Android app on your phone, scan the dashboard QR, and set secrets ONLY on the backend/Apps Script (NEVER in public `js/*.js`):
    ```powershell
    $env:WC_TEXTBEE_API_KEY="your-textbee-api-key"
    $env:WC_TEXTBEE_DEVICE_ID="your-textbee-device-id"
    ```
    Or add `TEXTBEE_API_KEY` + `TEXTBEE_DEVICE_ID` inside Apps Script **Project Settings → Script Properties**.
  - **httpSMS (`httpsms.com`)**:
    ```powershell
    $env:WC_HTTPSMS_API_KEY="your-httpsms-api-key"
    $env:WC_HTTPSMS_FROM="+9198XXXXXXXX"
    ```
    Or add `HTTPSMS_API_KEY` + `HTTPSMS_FROM` inside Apps Script **Script Properties**.
- **Custom SMS OTP Webhook (Fast2SMS / MSG91 / Twilio bridge)**:
  ```powershell
  $env:WC_SMS_WEBHOOK_URL="https://your-sms-relay.workers.dev/send-otp"
  $env:WC_SMS_WEBHOOK_TOKEN="bearer-secret"
  ```
- **2-Step Verification (TOTP Authenticator)**: Works 100% offline/free out of the box using RFC-6238 SHA-1 HMAC QR codes compatible with **Google Authenticator**, **Microsoft Authenticator**, and **Authy**, plus 8 single-use recovery backup codes.

---

## 3. Free Custom Domain + Cloudflare Proxy & Security Setup

- **GitHub Student Developer Pack Free Domains**:
  - **`.me`** — 1 year free via **Namecheap (`nc.me`)**
  - **`.tech`** — 1 year free via **.TECH**
  - **`.is-a.dev`** — permanent free developer subdomain via GitHub PR
  - *(Note: `.com` domains are discounted in Student Pack partners, not $0 free; use `.me`/`.tech`/`is-a.dev` or `.pages.dev` for zero-cost hosting.)*
- **GitHub Pages DNS Wiring**:
  1. Point your domain DNS at Cloudflare (`Free Plan` -> free Universal SSL, DDoS shield, WAF & Turnstile):
     - **Subdomain (`www` / `app`)**: `CNAME` → `jaypatel29042008-glitch.github.io`
     - **Apex (`@`)**: 4 `A` records → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
  2. In GitHub repo **Settings → Pages → Custom domain**, enter your domain and enable **Enforce HTTPS**.
- **Cloudflare Pages Alternative (Zero-Config Backup)**:
  Deploy the repo root directly to Cloudflare Pages (unlimited bandwidth, zero server maintenance) — static architecture (`index.html`, `js/`, `styles.css`, `sw.js`, `mock_data.js`) works identically on both GitHub Pages and `*.pages.dev`.

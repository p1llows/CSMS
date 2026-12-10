# CSMS Deployment Plan (Production-First)

This plan outlines the architecture and steps to deploy **CSMS** directly to production, run a multi-week testing/pilot phase, and reset test data cleanly before opening the system to real users.

---

## 1. Architecture Overview

| Component | Service | Purpose |
| :--- | :--- | :--- |
| **Domain & DNS** | **Cloudflare Registrar / DNS** | Custom domain (e.g., `yourdomain.com`) + SSL/TLS |
| **Frontend** | **Cloudflare Pages** | Hosts the React + Vite static build (`frontend/dist`) |
| **Backend API** | **Railway** (or **Render / Koyeb / VPS**) | Runs the Node.js + Express server (`backend/index.js`) |
| **Database** | **PostgreSQL** (Railway / **Neon** / **Supabase**) | Stores users, events, attendance, terms, logs, etc. |
| **File Storage** | **Cloudflare R2** | Persistent object storage for uploads (replaces local `uploads/` disk) |
| **Email (OTP)** | **Resend** | Sends password-reset OTP emails using your verified domain |

---

## 2. Pre-Deployment Code & Config Checklist

Before deploying the split frontend + backend setup, verify these items:

1. **Frontend API Base URL (`frontend/`):**
   - Currently, [vite.config.js](frontend/vite.config.js) proxies `/api` to `http://localhost:5000` in development, and [AuthContext.jsx](frontend/src/context/AuthContext.jsx) uses relative `/api/...` paths with `axios.defaults.withCredentials = true`.
   - For production on Cloudflare Pages, either:
     - Configure `axios.defaults.baseURL = import.meta.env.VITE_API_URL || ''` (and set `VITE_API_URL=https://api.yourdomain.com` in Cloudflare Pages), **and** ensure backend cookies allow cross-subdomain/cross-origin requests (`SameSite` / `Secure` / `CORS`), **or**
     - Proxy `/api/*` through the same domain (e.g., Cloudflare Pages Functions or Cloudflare Worker route) so frontend and API share the same origin.

2. **CORS (`backend/`):**
   - Set `CLIENT_URL="https://yourdomain.com"` in the backend production environment variables.
   - Set `NODE_ENV="production"`.

3. **Email via Resend (`backend/utils/mailer.js`):**
   - Purchase and verify your domain in Resend (add the DNS TXT/MX/CNAME records in Cloudflare DNS).
   - Set `SMTP_FROM="CSMS <no-reply@yourdomain.com>"`.
   - **Important:** If your backend host blocks outbound SMTP ports (`25`/`465`/`587`) on free tiers (e.g., Render Free), update `backend/utils/mailer.js` to send via **Resend's HTTPS API** (`https://api.resend.com/emails`) instead of SMTP.

4. **Persistent File Uploads (`Cloudflare R2`):**
   - Create an R2 bucket (e.g., `csms-uploads`) and generate an R2 API token (Access Key ID + Secret Access Key).
   - Update upload handlers (`multer`) to stream/upload files to R2 instead of local disk so files are not lost on backend redeploys.

---

## 3. Step-by-Step Production Deployment

### Step 1: Domain & DNS (Cloudflare)
1. Register your domain on Cloudflare (or point your registrar's nameservers to Cloudflare).
2. Plan your subdomains:
   - `yourdomain.com` (or `csms.yourdomain.com`) → Frontend (Cloudflare Pages)
   - `api.yourdomain.com` → Backend API

### Step 2: Database & Backend
1. Provision a PostgreSQL database (Railway Postgres, Neon, or Supabase) and copy the `DATABASE_URL`.
2. Deploy the `backend/` service (start command: `npm start`, root directory: `backend`).
3. Set production environment variables:
   - `NODE_ENV=production`
   - `PORT=5000` (or the port provided by your host)
   - `DATABASE_URL=<your-postgres-url>`
   - `JWT_SECRET=<strong-random-64-char-secret>`
   - `JWT_EXPIRES_IN=7d`
   - `CLIENT_URL=https://yourdomain.com`
   - `SMTP_HOST=smtp.resend.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER=resend`, `SMTP_PASS=<resend-api-key>`, `SMTP_FROM=CSMS <no-reply@yourdomain.com>` (or Resend API key if using HTTPS API)
   - R2 credentials (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`)
4. Run database migrations:
   ```bash
   npm run migrate
   ```
5. Map `api.yourdomain.com` to your backend service in Cloudflare DNS.

### Step 3: Frontend (Cloudflare Pages)
1. Connect your GitHub repository to **Cloudflare Pages**.
2. Configure build settings:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Add environment variables (e.g., `VITE_API_URL=https://api.yourdomain.com`).
4. Attach your custom domain `yourdomain.com` in Cloudflare Pages.

---

## 4. Pilot / Testing Phase & Resetting Test Data

Deploying straight to production and testing for the first few weeks is safe **as long as real users are not yet relying on the data**.

### During the Testing Phase
- Limit access to testers/admins/officers.
- Avoid mixing real student records with dummy test records if you plan to do a full wipe afterward.
- Keep track of any configuration you *want* to preserve (e.g., academic terms, real officer/admin accounts, role permissions).

### Before Official Launch (Wiping Test Data)
Choose one of two cleanup approaches:

1. **Clean Reset (Recommended if all data is test data):**
   - Take a quick database backup just in case.
   - Reset the database schema and re-run migrations (`npm run migrate`), or `TRUNCATE` all transactional/user tables with `RESTART IDENTITY CASCADE`.
   - Re-create only your real admin account and initial academic term/settings.
   - Delete all test files from your **Cloudflare R2** bucket.

2. **Selective Cleanup (If you already entered real terms/accounts):**
   - Delete only test students, test events, test attendance records, and test audit/OTP logs, plus their corresponding files in R2.
   - Verify no test emails or dummy accounts remain before inviting real users.

---

## 5. Future Growth (Optional)
Once real students/faculty are actively using production, you can add a **staging** environment later (a `staging` branch on Cloudflare Pages + a separate staging DB/backend) before shipping major updates.

# Deploying OHARA on Render

Everything runs on [Render](https://render.com) from one file, [`render.yaml`](render.yaml) (a Render *Blueprint*):

| Service | What it is | Render plan |
|---|---|---|
| `ohara-db` | PostgreSQL database | Basic (paid, does not expire) |
| `ohara-ai` | AI service: care analysis, adaptive games, decline detection, Assamese / Hindi / English voices | Standard (2 GB RAM, paid) |
| `ohara-backend` | Node.js API, background jobs (reminder alarms, 40-minute "not responding" alert) | Starter (paid, never sleeps) |
| `ohara-frontend` | React app (landing page, patient, caregiver, health worker, admin) | Static site (free) |

Check current prices on <https://render.com/pricing> before creating the Blueprint.

---

## Before you start

1. The code is on GitHub, merged into `main`.
2. A Gmail account with an **app password** for sending sign-in codes
   (Google Account → Security → 2-Step Verification → App passwords).

## Step 1: Create the Blueprint

1. Sign in to <https://dashboard.render.com> with GitHub.
2. Add a payment card (Billing), needed for the paid plans.
3. **New → Blueprint** → choose the OHARA repository → branch `main`.
4. Render shows the four services from `render.yaml`. It asks for the secret values:

   | Key | Value |
   |---|---|
   | `SMTP_USER` | the Gmail address that sends the codes |
   | `SMTP_PASS` | its 16-letter app password |
   | `MAIL_FROM` | `OHARA <that Gmail address>` |
   | `CONTACT_EMAIL` | the admin address behind "Connect with us" in emails |

   `JWT_SECRET` and `ML_API_KEY` are generated automatically, and the database address is connected automatically.
5. Click **Apply**. The first deploy takes about 10–15 minutes (the AI image downloads its voice models).

## Step 2: Check the addresses

Render normally gives these addresses:

- App: `https://ohara-frontend.onrender.com`
- API: `https://ohara-backend.onrender.com/api/health`
- AI: `https://ohara-ai.onrender.com/health`

If a name was taken, Render adds a suffix (e.g. `ohara-backend-x1y2.onrender.com`). Then update:

- `ohara-backend` → Environment: `APP_URL`, `CORS_ORIGINS` (frontend address), `ML_URL` (AI address);
- `render.yaml` → the `/api/*` rewrite destination (backend address), commit and push.

## Step 3: Check it works

1. Open `https://ohara-backend.onrender.com/api/health`: it should show `"database":{"status":"ok"}`,
   `"ml":{"status":"ok"}` and `features.smtp: true`, `features.tts: true`.
2. Open the app address: the landing page appears. **Open the app** → sign in with your email → the code arrives by email.

## Step 4: Make yourself admin

The production database starts empty (demo data is never loaded in production). After signing in once:

1. Render → `ohara-db` → **Connect** → copy the *PSQL Command* and run it in a terminal, or use any PostgreSQL client.
2. Run (with your email):
   ```sql
   UPDATE "User" SET role = 'ADMIN' WHERE email = 'you@example.com';
   ```
3. Sign out and in again: you land on the admin console.

### Optional: demo data

To show the demo patients and accounts (Bina, Rina, Dr. Bora…) on the live site, run the seed **once** from
Render → `ohara-backend` → **Shell**:

```sh
SEED_FORCE=1 npm run db:seed
```

This **wipes the database first**, so only do it on a fresh deployment, never once real people use it.

## Updating

Push to `main` → Render redeploys automatically. Database migrations run on every backend start.

## Cheaper demo option (free, fewer features)

In `render.yaml` change:

- `ohara-ai`: `plan: free` and `dockerfilePath: ./ai/Dockerfile.render` (no voice models; the app uses the
  browser's English / Hindi voices, Assamese falls back to English);
- `ohara-backend`: `plan: free` (sleeps after 15 idle minutes, so background alerts pause while asleep);
- `ohara-db`: `plan: free` (expires after 30 days).

## Optional integrations

Add these on `ohara-backend` → Environment when you have the keys:

| Feature | Keys |
|---|---|
| Photo and voice uploads (family album) | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| Push notifications | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (`npm run vapid:keys`) |
| Bhashini speech | `BHASHINI_USER_ID`, `BHASHINI_API_KEY` |
| SMS | `SMS_PROVIDER`, `SMSGATE_*` or `MSG91_*` |

# OHARA – AI / ML Service

**Owner:** Anya Jain | **Branch:** `Anya/feat/AI-LLM`

FastAPI microservice providing adaptive cognitive game difficulty (Elo rating with errorless learning) and personal baseline cognitive decline detection (Z-scores with multi-day persistence filtering) for dementia care. It is called by the OHARA backend only (never directly by the frontend).

> **Clinical Notice:** OHARA supports cognitive care and early detection monitoring. It does **not** provide clinical diagnosis. Outputs are alerting signals for caregivers and clinicians to review.

---

## Tech Stack & Dependency Optimization
Lean, pinned dependencies for minimal Docker image size and rapid cold starts:
- **Python**: 3.12 (`FROM python:3.12-slim`)
- **fastapi** `==0.115.6`
- **uvicorn[standard]** `==0.32.1`
- **pydantic** `==2.14.3`
- **numpy** `==1.26.3`
- **pytest** `==8.3.4`
- **httpx** `==0.28.1`

*(Note: Unused dependencies `pandas` and `scikit-learn` were eliminated to drastically reduce container footprint and build time).*

---

## Security & Architecture

### 1. Authentication (`X-ML-Key` Header)
- All computational endpoints (`/difficulty`, `/baseline`, `/decline`) require the `X-ML-Key` header matching `ML_API_KEY`.
- **Production Guard:** In production (`ENVIRONMENT=production` or `NODE_ENV=production`), both the AI microservice and backend **refuse to start** if `ML_API_KEY` is not explicitly set in the environment or if it contains a `dev-only` placeholder.
- **Local Development:** A development placeholder (`dev-only-ml-secret-key`) is permitted for local offline developer workflows.
- Requests without a valid key return `401 Unauthorized`.
- `/health` and `/version` remain open for orchestrator liveness and status checks.

### 2. Locked-Down CORS
- **Production:** Restricts CORS strictly to the configured `BACKEND_ORIGIN` (no localhost, no wildcard `*`).
- **Development:** Permits `localhost:4000`, `127.0.0.1:4000`, and `localhost:5173`.

### 3. Unified Success Target
- Both the AI microservice and backend local heuristics share an identical target success rate of **78% (`TARGET_SUCCESS_RATE = 0.78`)**.

### 4. Self-Baseline Comparison & Cold Start Handling
- The `/decline` endpoint evaluates elders strictly against their own established normal (never arbitrary population thresholds).
- **New Patients (< 14 days):** During the first ~14 days (or when no baseline exists yet in the database), `/decline` returns:
  `{ "decline": false, "score": 0.0, "reason": "Baseline not ready (establishing 14-day calibration period)" }`.
  It never crashes and suppresses false alarms.

---

## Baseline Architecture & Ownership Note
- **Database Ownership:** In OHARA's architecture, baseline calculation and persistence are owned and stored by the backend (`recomputeBaselines()` in `backend/src/modules/games/service.ts` writing to PostgreSQL `Baseline` table).
- **Stateless AI Integration:** The backend sends the patient's database-stored baseline metrics (`accuracy` and `responseTimeMs`) inside the `POST /decline` request. The AI microservice computes the Z-scores and evaluates multi-day persistence across recent game sessions.
- **`/baseline` Endpoint Status:** The `POST /baseline` endpoint in this service is maintained as an optional standalone/stateless calculation endpoint, but is not called directly by the backend runtime.

---

## Unified API Contract (Agreed with Backend)

### 1. `POST /difficulty`
Calculates next adaptive level using Elo rating with errorless learning dignity credit (hinted successes count as 0.7 partial credit). Level changes are clamped to at most ±1 per session.

**Headers:** `X-ML-Key: <ML_API_KEY>`, `Content-Type: application/json`

**Request:**
```json
{
  "patientId": "p-101",
  "gameId": "memory-match",
  "level": 2,
  "accuracy": 0.85,
  "responseTimeMs": 1400.0,
  "hintsUsed": 1
}
```

**Response:**
```json
{
  "patientId": "p-101",
  "gameId": "memory-match",
  "game": "memory-match",
  "level": 3,
  "skill": 1220.5,
  "targetSuccess": 0.78,
  "targetSuccessRate": 0.78,
  "reason": "Recent accuracy 0.85 above target 0.78 -> advance level to 3"
}
```
*Backend reads: `level`.*

---

### 2. `POST /decline`
Evaluates multi-day performance against the patient's personal baseline using Z-scores. Requires multi-day persistence (minimum 3 sessions or all available if ≥2) to avoid false alarms from transient bad days. Cold start baseline calibration (< 14 days) suppresses alarms.

**Headers:** `X-ML-Key: <ML_API_KEY>`, `Content-Type: application/json`

**Request:**
```json
{
  "patientId": "p-101",
  "sessions": [
    { "accuracy": 0.45, "responseTimeMs": 3500.0, "playedAt": "2026-11-25T10:00:00.000Z" },
    { "accuracy": 0.40, "responseTimeMs": 3600.0, "playedAt": "2026-11-25T11:00:00.000Z" },
    { "accuracy": 0.42, "responseTimeMs": 3400.0, "playedAt": "2026-11-25T12:00:00.000Z" }
  ],
  "baseline": {
    "accuracy": { "median": 0.80, "ewma": 0.78, "std": 0.06, "count": 14 },
    "responseTimeMs": { "median": 1800.0, "ewma": 1800.0, "std": 200.0, "count": 14 }
  }
}
```

**Response:**
```json
{
  "patientId": "p-101",
  "decline": true,
  "declined": true,
  "score": -5.92,
  "zScore": -5.92,
  "metric": "accuracy",
  "severity": "sharp",
  "flagged": true,
  "persistenceCount": 3,
  "reason": "Metric 'accuracy' recent mean is 0.423 vs baseline EWMA 0.780 (z=-5.95). Persisted for 3/3 recent observations."
}
```
*Backend reads: `decline`, `score`, `reason`.*

---

### 3. `GET /version`
Telemetry endpoint reporting service version, target success rate, and active mathematical models.

**Response:**
```json
{
  "service": "ohara-ai",
  "version": "1.0.0",
  "targetSuccessRate": 0.78,
  "models": {
    "difficulty": "Elo Rating (errorless learning dignity credit 0.7, step clamp +/-1)",
    "baseline": "14-day Median Bootstrap + EWMA (alpha=0.08)",
    "decline": "Z-score Multi-day Persistence Filter (>=3 days, elder self-baseline)"
  }
}
```

---

### 4. `GET /health`
Liveness probe for orchestrators and Docker health checks.

**Response:**
```json
{
  "status": "ok",
  "service": "ohara-ai",
  "version": "1.0.0"
}
```

---

### 5. `POST /analysis` (care analysis)
Called by the backend for `GET /api/patients/:id/analysis?range=7|14|30`, the caregiver **Care insights** screen and the PDF report.
The backend converts every time to the patient's local date (`YYYY-MM-DD`) and minute of day, so this service needs no timezone data.

**Input:** `patientId`, `name`, `today`, `nowMinute`, `dates` (the range), `sessions` (the range plus up to 60 earlier days, used as the personal baseline),
`reminders` (the range), `minutesSinceLastActivity`, `activityBaselineMinutes`, `wakeStartMinute`, `wakeEndMinute`.

**What it works out:**
| Part | How |
|---|---|
| Each game vs its **own** usual | Median accuracy and seconds per answer this period vs earlier sessions of the same game (needs 3+ earlier games). *Needs focus* = accuracy down 8+ points and 1.5 SD, or 25%+ slower and 1.5 SD, or under 60% right, or 2+ hints per game. *Strength* = 85%+ right and not slower, improving 5+ points, or levelled up. |
| Game → ability | Memory Match → short-term memory · Who is this? → face/name recognition · My Day → routine and sequencing · Sounds of Home → listening attention · reminders → daily routine |
| Day by day | Minutes per game, reminders done/missed, first and last activity |
| Engagement | Minutes/day vs the personal usual, days played, days in a row without games, morning/afternoon/evening play and accuracy, best time of day, share of time per game |
| Reminders | By kind (medicine, water, meal, walk), typical delay after the ring, most-missed reminder, missed by time of day |
| Inactivity | active (< 3 h) · quiet (3–6 h, or outside waking hours) · inactive (6 h+ of waking time) |
| Output | `strengths`, `weakPoints`, prioritised `recommendations` (with an everyday tip), and a `plan` for tomorrow: warm up on a strength, practise the weakest abilities at an easier level, end on a win |

Reference paces per game (`app/analysis/profiles.py`) are calm-pace design targets, not clinical norms, and are only shown as a secondary hint.

## Setup & Testing

### Run Tests:
```bash
cd ai
pip install -r requirements.txt
pytest -q
```

All 32 test cases pass cleanly across Elo difficulty, 14-day bootstrap, EWMA updates, cold start suppression, multi-day persistence filtering, empty sessions, single session isolation, extreme response times, API key enforcement, and `/version`.

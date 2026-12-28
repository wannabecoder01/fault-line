# Fault Line — HYROX Penalty-Prevention & Race-Efficiency Coach

Standalone consumer web app built with **Next.js 16 + TypeScript + Tailwind v4 + MediaPipe BlazePose + Supabase**.

## What It Does
- **Consumer App (`/`):** Clean, athlete-focused HYROX coach covering all **8 official race stations** (`01 SkiErg` → `08 Wall Balls`).
  - **Strict Penalty-Risk Tracking** (on-device MediaPipe BlazePose): **Wall Balls**, **Sandbag Lunges**, **Burpee Broad Jumps**.
  - **Efficiency, Pace & Penalty Avoidance** (on-device posture/cadence tracking + race-day checklists): **SkiErg**, **Sled Push**, **Sled Pull**, **RowErg**, **Farmer's Carry**.
- **Separate Admin Dashboard (`/admin`):** Tracks **clicks, station popularity, device split, page load vitals, error logs, completed sessions, and Good/Bad feedback** in Supabase (with automatic in-memory fallback until tables are migrated).

## Local Setup
1. `npm install`
2. Configure `.env.local` using `.env.example` (Supabase URL & server key).
3. Run `supabase/schema.sql` in Supabase SQL Editor.
4. `npm run dev` → open `http://localhost:3000` (Consumer App) and `http://localhost:3000/admin` (Admin Dashboard).

## Project Structure
- `src/app/page.tsx` — Consumer Fault Line app
- `src/app/admin/page.tsx` — Separate Admin Analytics, Vitals & Error Log dashboard
- `src/lib/hyrox-rules.ts` — Official 8-station standards, time-saving coaching tips, and penalty thresholds
- `src/lib/pose-analyzers.ts` — On-device BlazePose geometry & all-8-station efficiency/penalty state machines
- `src/lib/analytics.ts` — Lightweight click, device, and Web Vitals event tracker
- `src/lib/supabase.ts` — Server-side Supabase client with graceful memory fallback
- `supabase/schema.sql` — PostgreSQL schema (`error_logs`, `hyrox_sessions`, `hyrox_feedback`, `analytics_events`)

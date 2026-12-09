# Deployment and Submission Guide

This guide is for preparing the Sejuk Sejuk Service Management System for a controlled assessment demo. It does not replace the README's architecture and feature documentation.

## Live application

- Frontend: https://sejuk-sejuk-system-delta.vercel.app/
- Repository: https://github.com/Shirley24k/sejuk-sejuk-system

The frontend is hosted on Vercel. The Express API must also be deployed to a Node.js-compatible host and the frontend's `VITE_API_URL` must point to that deployed API. Do not assume the local API URL is suitable for production.

## Production environment variables

### Vercel frontend

Configure these in the Vercel project settings for the correct deployment environments:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable key (or legacy anon key) |
| `VITE_API_URL` | Public base URL of the deployed Express API |

Only browser-safe values belong in Vercel's frontend build environment. Redeploy after changing environment variables.

### Express backend host

Configure these as server-side environment variables on the host running the Express API:

| Variable | Purpose |
|---|---|
| `PORT` | Port supplied by the hosting platform (use its assigned port where required) |
| `CLIENT_ORIGIN` | Exact deployed frontend origin, e.g. `https://sejuk-sejuk-system-delta.vercel.app` |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_ANON_KEY` | Supabase publishable/anon key used by the backend auth integration |
| `DATABASE_URL` | Supabase PostgreSQL connection string |
| `GEMINI_API_KEY` | Server-only Gemini API key |
| `GEMINI_MODEL` | Configured Gemini model name |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key used by the isolated AI Workflow Supervisor |
| `AI_SUPERVISOR_EXTRA_CHARGE_THRESHOLD` | Extra-charge threshold fraction; default is `0.5` |

Never add `DATABASE_URL`, `GEMINI_API_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` to frontend variables, prefix them with `VITE_`, or commit their values. Keep real credentials in the hosting provider's secret/environment-variable settings.

## Supabase database preparation

For a brand-new database, apply the SQL migrations in this order:

1. `202612080001_initial_schema.sql`
2. `202612080002_auth_order_workflows.sql`
3. Create Supabase Auth users and matching `public.profiles` records for Admin, Manager and Technicians. Link each Technician profile to its existing technician row.
4. `202612080003_normalize_technicians.sql`
5. `202612080004_service_evidence_upload.sql`
6. `202612090001_notification_centre.sql`
7. `202612090002_technician_payment_visibility.sql`

**Important:** Migration 003 depends on the Technician accounts and profile links being created before it runs. Follow the detailed account-linking SQL examples in the README.

For an existing database, first check which migrations have already been applied. Apply only the outstanding migrations, in order. Do not blindly rerun migrations against a live database. Take a database backup before applying production schema changes.

## Account and demo preparation

- Create separate Supabase Auth accounts for Admin, Manager and each Technician used in the demo.
- Ensure every Auth user has a matching `public.profiles` row with the intended role.
- Ensure Technician profile IDs are linked to the correct technician records.
- Prepare a small set of clearly fictional customer/order data. Avoid real customer personal information in an assessment demo.
- Store demo credentials in a private password manager or share them through the assessment channel privately. Do not commit passwords to GitHub or place them in this guide.
- Confirm that each role sees only the pages, orders, evidence and actions allowed by its permissions.

## Release verification checklist

### Deployment and connectivity

- [ ] Vercel deployment uses the latest approved `main` commit.
- [ ] Express API is running and its `/health` endpoint responds.
- [ ] Frontend `VITE_API_URL` points to the deployed API.
- [ ] Backend CORS allows the deployed frontend origin.
- [ ] Supabase Auth login and session persistence work.
- [ ] No server secret is exposed in browser source or frontend environment variables.

### Core service workflow

- [ ] Admin creates an order and assigns a Technician.
- [ ] Technician can see only assigned work, start a job and submit a completion report.
- [ ] Technician can upload supported evidence files within the configured file/count limits.
- [ ] Completion calculates final amount from quoted price plus extra charges.
- [ ] Payment amount and method can be recorded, including zero payment.
- [ ] Customer WhatsApp completion link opens with the expected pre-filled message; sending remains a manual user action.
- [ ] Admin/Manager can view evidence and payment summary.
- [ ] Manager can review and close a job only when required review conditions are satisfied.
- [ ] Audit trail and notification centre show the expected events.

### AI and dashboard

- [ ] AI Operations Query answers supported questions using retrieved system records.
- [ ] Unsupported or ambiguous AI questions are handled safely.
- [ ] AI Workflow Supervisor flags configured extra charges, missing evidence and payment mismatches as expected.
- [ ] Manager approval/closure is blocked while related alerts remain unresolved.
- [ ] Completed-jobs chart and technician leaderboard show expected values.
- [ ] Today and This month leaderboard filters return the expected completed-job counts.

### Build checks

Run from the repository root:

```bash
npm install
npm run build
```

Run the backend build:

```bash
cd backend
npm install
npm run build
```

The repository currently defines build scripts but does not define a dedicated automated test script. Record manual end-to-end test results separately; do not describe a build pass as proof that every workflow has been tested.

## Assessment walkthrough suggestion

A concise demonstration can follow the business workflow:

1. Sign in as Admin and create an order; show technician assignment and its WhatsApp deep link.
2. Sign in as the assigned Technician on a mobile-sized screen; start the job, submit work details, evidence and payment.
3. Show the completion notification and customer WhatsApp deep link.
4. Sign in as Manager; review the payment/evidence findings, resolve alerts, then review and close the job.
5. Return to the dashboard; show completed-job metrics and the technician leaderboard filters.
6. Ask a supported AI Operations Query and explain that the backend retrieves controlled, permission-scoped records before Gemini formats the response.

## Known limitations to disclose

- WhatsApp notifications are pre-filled deep links that require a person to press Send. The system does not currently provide automatic WhatsApp Business Platform delivery or delivery-status tracking.
- AI Operations Query supports a defined set of operational query capabilities; it is not an unrestricted database chatbot.
- Technician workload insight is a heuristic based on completed and active job counts, not a full capacity model incorporating leave, working hours, job complexity or estimated duration.
- The AI Workflow Supervisor combines deterministic checks with optional Gemini context. Deterministic checks continue to operate if Gemini is unavailable.
- This project is an assessment/demo system. Complete production security, backup, monitoring, privacy and operational-readiness reviews before using it with real company data.

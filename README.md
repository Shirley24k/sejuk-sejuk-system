# Sejuk Sejuk Service Management System

A role-based service management system for handling customer orders, technician assignments, service completion, manager review, payments and operational reporting.

## What the system does

- **Admin:** Creates service orders, assigns technicians and monitors operations.
- **Manager:** Reviews completed jobs, manages AI alerts and closes approved orders.
- **Technician:** Manages assigned jobs and submits completion reports with evidence and payment details.
- **Operations:** Provides notifications, audit history, KPI reporting and WhatsApp message links.

## Technology stack

| Area | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express, TypeScript |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| File storage | Supabase Storage |
| AI | Google Gemini |
| Frontend hosting | Vercel |

## Architecture and key decisions

The frontend communicates with the Express API using REST/JSON and a Supabase access token. The API verifies the user, checks their application role and performs database operations using parameterized SQL and transactions.

PostgreSQL Row Level Security (RLS) remains enabled. The API uses the verified user's claims for normal operations, so database access remains scoped by the user's permissions. Server-only secrets and AI services stay on the backend.

This separates the user interface, business rules and data access, while keeping authorization and important workflow checks on the server.

## Main features

- Role-based access for Admin, Manager and Technician.
- Service order creation, technician assignment and job status tracking.
- Private photo, video and document evidence uploads.
- Manager review controls that prevent approval or closure while related AI alerts remain unresolved.
- Payment recording, final amount calculation and payment mismatch alerts.
- Persistent Admin/Manager notifications and audit trail.
- WhatsApp deep links for technician assignments and customer completion messages.
- Dashboard showing completed jobs and technician performance.

## How AI is integrated

**AI Operations Query** uses Gemini to interpret supported natural-language questions. The backend validates the request, runs a predefined parameterized SQL query and provides the retrieved records to Gemini to generate a readable answer. Gemini does not generate or execute SQL.

**AI Workflow Supervisor** applies deterministic checks to completed jobs, including high extra charges, missing evidence and payment mismatches. Gemini can add context and suggested follow-up actions, but it cannot override the rule-based findings. If Gemini is unavailable, the deterministic checks and alerts still work.

## Challenges and assumptions

- Enforcing role-based access consistently across the frontend, API and database.
- Keeping multi-step order and payment operations consistent through database transactions.
- Ensuring unresolved AI alerts block manager approval and closure on both the frontend and backend.
- AI queries are limited to supported operational questions; database results remain the source of truth.
- Technician workload is estimated using completed and active job counts, which are indicators rather than a full measure of capacity.

## Limitations

- WhatsApp messages open as pre-filled links; a user must review and press **Send**. Automatic delivery and message-status tracking are not implemented.
- AI Operations Query supports defined query types, not unrestricted questions about the database.
- Workload insights do not account for working hours, leave, job complexity or individual capacity.
- Further security, permission and operational testing is needed before using the system with real company data.

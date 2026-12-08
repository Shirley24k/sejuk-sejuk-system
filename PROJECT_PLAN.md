# Implementation roadmap

## Phase 1 — Foundation (included)
- React + TypeScript + Vite + Tailwind setup
- Responsive SaaS dashboard shell
- Admin, Technician and Manager role preview
- Demo order lifecycle and audit trail
- Database migration and Edge Function scaffolding

## Phase 2 — Persisted operations
- Supabase Auth and profile-driven roles
- Customer and order CRUD
- Technician assignment and server-side state transitions
- Persisted audit logs

## Phase 3 — Technician workflow
- Assigned-job queue
- Service report persistence
- Private Storage upload with six-file limit
- Final amount calculation and optional payment capture

## Phase 4 — AI operations
- Gemini structured intent classification
- Predefined parameterized query functions
- Permission and parameter validation
- Deterministic response templates
- 429 handling, retry-after/backoff and short-lived result cache
- AI Workflow Supervisor alerts

## Phase 5 — Notifications, analytics and release
- WhatsApp deep links / provider integration if required
- Real KPI aggregates and filters
- Role-specific integration tests
- Vercel deployment and submission README


## Backend architecture update

The application now uses a conventional REST API architecture: React calls the Express API, and Express verifies Supabase Auth tokens, applies role checks, and executes parameterized PostgreSQL queries. Operational database access is no longer performed through frontend RPC calls. PostgreSQL RLS remains enabled by executing API database work as the authenticated role with the verified user claims.

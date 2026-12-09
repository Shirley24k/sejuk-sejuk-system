# Implementation roadmap

## Phase 1 — Foundation (completed)
- React + TypeScript + Vite frontend
- Responsive service-operations dashboard
- Admin, Manager and Technician roles
- Service-order lifecycle and audit trail
- Supabase schema and authentication foundation

## Phase 2 — Persisted operations (completed)
- Supabase Auth and profile-driven roles
- Customer and service-order creation
- Technician assignment and server-side state transitions
- Persisted audit logs
- Express REST API with role checks and parameterized PostgreSQL access

## Phase 3 — Technician workflow (completed)
- Assigned-job queue for Technicians
- Service completion report persistence
- Private Storage evidence upload (up to six files, 20 MB each)
- Final amount calculation
- Admin/Manager evidence viewing and downloading through short-lived signed URLs

## Phase 4 — AI operations (implemented and tested)
- Gemini structured intent classification for supported operational questions
- Predefined parameterized query functions and permission/parameter validation
- Grounded response generation from database query results
- AI Workflow Supervisor for completed service orders
- Deterministic detection of high extra charges and missing completion evidence
- Optional Gemini explanation and recommended follow-up
- Admin/Manager alert review lifecycle: Open → Acknowledged → Resolved
- Manager approval and order closure blocked until all related AI alerts are resolved
- Eight AI Workflow Supervisor functional test scenarios completed
- End-to-end workflow tested on the merged `main` branch

### AI Workflow Supervisor rules
- Default extra-charge threshold: 50% of quoted price (`AI_SUPERVISOR_EXTRA_CHARGE_THRESHOLD=0.5`)
- Positive extra charges against a zero quoted price are flagged.
- Reports with no attachments are flagged. Supported image, video and PDF files count as evidence.
- Multiple deterministic findings are all retained in the alert; Gemini can add context but cannot omit the findings.
- High severity applies to a zero-quoted-price order with positive extra charges or extra charges at least 100% of the quoted price. Other alerts are Medium.
- If Gemini is unavailable, deterministic detection and alert creation continue.

## Phase 5 — Notifications, analytics and release (in progress)
- Technician WhatsApp completion deep link (implemented)
- Technician assignment WhatsApp deep link (implemented; manual send)
- Persistent Admin/Manager notification centre for completed jobs (implemented)
- Payment recording and AI payment-mismatch review alert (implemented)
- Completed-jobs chart and Today / This month technician leaderboard (implemented)
- Deployment and final submission documentation (in progress)
- Remaining: final production verification, assessment demo preparation, and additional role-specific integration/security tests
- Optional future enhancement: WhatsApp Business Platform integration for automated delivery and message status tracking

## Backend architecture

The application uses a conventional REST API architecture: React calls the Express API, and Express verifies Supabase Auth tokens, applies role checks, and executes parameterized PostgreSQL queries. Operational database access is not performed through frontend RPC calls. PostgreSQL RLS remains enabled by executing API database work as the authenticated role with the verified user's claims.

The AI Workflow Supervisor runs as a dedicated server-side service in the Express backend. It uses a server-only Supabase service-role client for its privileged order/report reads and alert insertion; the service-role key is never exposed to the browser. Normal API workflows continue to use authenticated-user database access. The existing `ai_alerts` table and its Admin/Manager RLS policies are reused; this implementation does not require a new migration or Supabase Edge Function deployment.

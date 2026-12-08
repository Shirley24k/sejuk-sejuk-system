# Sejuk Sejuk Service Management System

A React + TypeScript frontend backed by a Node.js + Express + TypeScript API and Supabase PostgreSQL.

## Architecture

```text
React + TypeScript (Vite)
        |
        | REST / JSON + Supabase Auth access token
        v
Node.js + Express + TypeScript
  - verifies Supabase access tokens
  - loads the user's application role
  - validates requests and role permissions
  - executes parameterized SQL in PostgreSQL transactions
        |
        v
Supabase PostgreSQL (RLS remains enabled)
```

The browser uses Supabase Auth for sign-in and session persistence. Operational data is accessed through the Express API; the frontend no longer calls database RPC functions for order workflows. The API verifies each access token with Supabase Auth and runs database transactions as the PostgreSQL `authenticated` role with the verified user's JWT claims, so existing row-level security policies continue to apply.

## Requirements

- Node.js 20 or newer
- npm
- Supabase project
- PostgreSQL connection string for the Supabase database

## Environment setup

### Frontend

Copy the root `.env.example` to `.env` and set:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
VITE_API_URL=http://localhost:4000
```

Only the Supabase URL, publishable/anon key, and API base URL belong in the browser environment.

### Backend

Copy `backend/.env.example` to `backend/.env` and set:

```env
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
DATABASE_URL=YOUR_SUPABASE_POSTGRES_CONNECTION_STRING
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_MODEL=gemini-3.5-flash-lite
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
AI_SUPERVISOR_EXTRA_CHARGE_THRESHOLD=0.5
```

`DATABASE_URL` and `GEMINI_API_KEY` are server-only secrets. Never put them in a `VITE_` variable, commit `backend/.env`, or expose them to the browser. Use the Supabase Session Pooler or direct database connection details from Project Settings → Database.

## Install and run

Open two terminals from the project root.

Terminal 1 — frontend:

```bash
npm install
npm run dev
```

Terminal 2 — backend:

```bash
cd backend
npm install
npm run dev
```

Frontend: `http://localhost:5173`
Backend health check: `http://localhost:4000/health`

## Database setup

For a new Supabase project, run these migrations in order:

1. `supabase/migrations/202612080001_initial_schema.sql`
2. `supabase/migrations/202612080002_auth_order_workflows.sql`
3. Create Auth accounts and matching profiles for the Admin and four Technicians, then link the Technician profiles to the existing technician rows.
4. `supabase/migrations/202612080003_normalize_technicians.sql`
5. `supabase/migrations/202612080004_service_evidence_upload.sql`

Migration 003 requires every technician row to be linked to a profile whose role is `Technician`, so complete the account-linking step before running it. Migration 004 narrows Storage uploads to the assigned technician working on an order. The Storage read policy from migration 003 permits Admin and Manager users to access evidence and each technician to access evidence uploaded under their own user folder. The Express API generates order numbers itself and uses SQL transactions for multi-step workflows.

## User accounts

Create accounts in Supabase Dashboard → Authentication → Users. Then insert a matching row in `public.profiles` using the Auth user's UUID:

```sql
insert into public.profiles (id, full_name, role, branch, phone)
values ('AUTH_USER_UUID', 'Admin User', 'Admin', 'Kuala Lumpur', '0123456789');
```

To create a Manager login:

1. In Supabase Dashboard, open **Authentication → Users → Add user → Create new user**.
2. Enter the Manager's email and a temporary password, and create the user.
3. Copy the new Auth user's UUID from the Users list.
4. Insert the matching application profile in the SQL Editor:

```sql
insert into public.profiles (id, full_name, role, branch, phone)
values ('MANAGER_AUTH_USER_UUID', 'Manager Name', 'Manager', 'Kuala Lumpur', '0123456789');
```

For each technician login, link their Auth profile to the existing technician record:

```sql
update public.technicians
set profile_id = 'TECHNICIAN_AUTH_USER_UUID'
where employee_id = 'TECH-XXXXXXXX';
```

Use the actual Auth UUID and employee ID from your project. Do not share or commit the Manager's password.

## Implemented API routes

All `/api` routes except `/health` require `Authorization: Bearer <Supabase access token>`.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/api/profile` | Signed-in | Current profile |
| GET | `/api/orders` | Signed-in, RLS scoped | List permitted orders |
| GET | `/api/technicians` | Signed-in | Active technicians |
| GET | `/api/audit` | Admin / Manager | Recent audit trail |
| POST | `/api/orders` | Admin | Create customer and order atomically |
| PATCH | `/api/orders/:id/assignment` | Admin | Assign technician |
| PATCH | `/api/orders/:id/status` | Technician / Manager, transition checked | Start, review, or close order |
| POST | `/api/orders/:id/completion` | Assigned Technician | Submit service report and mark Job Done atomically |
| POST | `/api/ai/query` | Admin / Manager | Gemini intent classification + controlled SQL query + grounded response generation |
| PATCH | `/api/ai/alerts/:id` | Admin / Manager | Acknowledge or resolve a workflow alert |

## Security notes

- Supabase Auth verifies user identity; Express checks the application role from `public.profiles`.
- SQL statements are parameterized.
- Multi-step order operations run inside PostgreSQL transactions.
- PostgreSQL RLS is enabled and remains active because the API executes requests as the `authenticated` database role with the verified user's claims.
- The service-role key is used only inside the isolated server-side AI Workflow Supervisor service; ordinary API requests continue to use authenticated-user database access.
- Gemini receives the question for intent classification; it does not receive database credentials or generate executable SQL. The backend maps supported intents to fixed parameterized queries.

## Current limitations / next milestones

- Technicians can upload up to six private service-evidence files per completion report. Admin and Manager users can view image previews, open files, and download evidence using short-lived signed URLs.
- The AI Workflow Supervisor checks completed jobs for extra charges at least 50% of the quoted price and completion reports with no supporting attachments. It creates review alerts for Admin and Manager users, displayed inside the affected service order details. A report with no attachments is flagged; supported PDF/video uploads remain valid evidence.
- WhatsApp notifications remain to be implemented.
- AI date ranges currently use UTC boundaries; adapt to the business timezone before relying on daily/weekly reports operationally.
- Test with separate Admin, Manager, and Technician accounts, including RLS behavior, before using real company data.

## AI Workflow Supervisor deployment

The AI Workflow Supervisor runs as a dedicated service inside the Express backend (`backend/src/services/aiSupervisor.ts`). After a technician submits a completion report, Express runs deterministic business checks, then optionally sends the report context and detected flags to Gemini for a neutral explanation and recommended follow-up. Express stores the alert in the existing `ai_alerts` table.

Configure these server-only values in `backend/.env`:

```env
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_MODEL=gemini-3.5-flash-lite
AI_SUPERVISOR_EXTRA_CHARGE_THRESHOLD=0.5
```

The service-role key is used only by the isolated server-side supervisor service to read the completed order and insert alerts because technicians must not receive permission to create or read AI alerts. Never expose this key through a `VITE_` variable or commit it. The ordinary API continues to use authenticated-user database access for normal workflows.

`AI_SUPERVISOR_EXTRA_CHARGE_THRESHOLD=0.5` means extra charges at least 50% of the quoted price trigger a review. A zero-quoted-price order with positive extra charges is also flagged. Missing-evidence alerts are generated only when there are no attachments; supported PDF/video uploads count as evidence. Deterministic rules decide whether an alert is needed. Gemini adds contextual explanation and a recommended follow-up; if Gemini is unavailable or not configured, the deterministic alert is still created.

No database migration or Supabase Edge Function deployment is required. The existing `ai_alerts` table and its Admin/Manager RLS policies are reused.

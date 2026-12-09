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

### Supported AI query types

The AI Operations Query window is intended for operational questions in these supported areas:

- **Job counts and status:** for example, “How many jobs are active?”
- **Technician performance and workload:** for example, “Which technician might be overloaded this week?” or “Which technician completed the most jobs?”
- **Completed-job revenue:** for example, “What is our recorded revenue?”
- **Date-range comparisons and insights:** questions that compare operational results across supported periods.

The query window is designed around these predefined operational topics rather than unrestricted access to every database table or field.

## Challenges and assumptions

- Enforcing role-based access consistently across the frontend, API and database.
- Keeping multi-step order and payment operations consistent through database transactions.
- Ensuring unresolved AI alerts block manager approval and closure on both the frontend and backend.
- AI queries are limited to supported operational questions; database results remain the source of truth.
- Technician workload is estimated using completed and active job counts, which are indicators rather than a full measure of capacity.

## Limitations

- WhatsApp messages open as pre-filled links; a user must review and press **Send**. Automatic delivery and message-status tracking are not implemented.
- AI Operations Query supports defined query types, not unrestricted questions about the database.
- AI answers depend on the records returned by the supported backend queries and should be checked against source records before important business decisions.
- Workload insights do not account for working hours, leave, job complexity or individual capacity.
- The AI Workflow Supervisor combines deterministic rules with Gemini-generated context; it is not a substitute for manager review.
- Further security, permission and operational testing is needed before using the system with real company data.

## Assessment reflection

### Easiest module

The **Admin Portal – Order Submission (Module 1)** was the easiest module to develop. Its main workflow is relatively straightforward: the Admin enters the service order information and submits it for the next step in the service process.

### Hardest module

The **AI module – Operations Query Window** was the hardest module to develop. It required multiple rounds of tuning to improve how natural-language questions were interpreted and how the system returned useful answers grounded in operational data. Defining supported query types and ensuring that the AI worked within the application's controlled data-access approach also made this module more challenging.

### What I would improve in a real production system

If this system were developed further for real production use, I would prioritize features that reduce manual work and make the service experience more convenient for both staff and customers:

- **Automatic WhatsApp notifications:** Integrate the WhatsApp Business Platform/API so assignment, job-status and completion messages can be sent automatically using approved message templates, instead of asking staff to open WhatsApp and press **Send** manually. The system could also record delivery status and retry eligible failed messages.
- **Customer self-service portal:** Allow customers to check their service-order status, view appointment details, access completion reports and evidence shared with them, and review payment or outstanding-balance information.
- **Appointment scheduling and reminders:** Add a calendar for assigning service visits, checking technician availability and sending customers automatic appointment confirmations and reminders.
- **Online payment integration:** Support secure online payment links or a payment gateway, automatically update payment records when transactions are confirmed, and issue digital receipts.
- **Parts and inventory management:** Track commonly used spare parts, record parts consumed during a job, monitor stock levels and flag items that need replenishment.
- **Customer feedback and service history:** Let customers rate completed jobs and provide comments, while keeping a history of previous services to support follow-up visits and recurring maintenance.

These improvements would help turn the current service-order workflow into a more complete service management platform, with less manual coordination and a smoother customer experience.

### Use of AI development tools

I used **ChatGPT connected to the project's GitHub repository** to work directly with the codebase. This allowed me to ask ChatGPT to make code and documentation changes in the repository, review implementation tasks and help refine features through iterative development.

The development process remained iterative: I tested the changes, shared issues or screenshots when something did not work as expected, and used ChatGPT to help investigate and adjust the implementation. Changes were organized through GitHub branches and pull requests so they could be reviewed and tested before being merged into the main branch.

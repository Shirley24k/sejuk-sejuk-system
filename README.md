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

<img width="951" height="597" alt="image" src="https://github.com/user-attachments/assets/5a791e55-0773-4d84-bd04-b4c3d0bb2f60" />

## Main features

- Role-based access for Admin, Manager and Technician.
- Service order creation, technician assignment and job status tracking.
- Private photo, video and document evidence uploads.
- AI alerts on completion report.
- Manager review controls that prevent approval or closure while related AI alerts remain unresolved.
- Payment recording, final amount calculation and payment mismatch alerts.
- Persistent Admin/Manager notifications and audit trail.
- WhatsApp deep links for technician assignments and customer completion messages.
- Dashboard showing completed jobs and technician performance.
- AI assistant to interpret supported operation questions.

## How AI is integrated

### 1. AI Operations Query

**AI Operations Query** uses Gemini to interpret supported natural-language questions. The backend validates the request, runs a predefined parameterized SQL query and provides the retrieved records to Gemini to generate a readable answer. Gemini does not generate or execute SQL.

How It Works
- User Question – An Admin or Manager submits a question through the React frontend.
- AI Classification – The Express backend sends the question to Gemini to identify the supported query intent, date range, and relevant filters.
- Database Query – The backend validates Gemini's response and executes predefined SQL queries against PostgreSQL. Gemini does not generate or execute SQL directly.
- Grounded AI Answer – The retrieved database records are sent to Gemini to generate a natural-language answer based only on the available data.
- Display Result – The answer and relevant records are returned to the frontend.

**Supported AI query types**

The AI Operations Query window is intended for operational questions in these supported areas:

- **Job counts and status:** for example, “How many jobs are active?”
- **Technician performance and workload:** for example, “Which technician might be overloaded this week?” or “Which technician completed the most jobs?”
- **Completed-job revenue:** for example, “What is our recorded revenue?”
- **Date-range comparisons and insights:** questions that compare operational results across supported periods.

The query window is designed around these predefined operational topics rather than unrestricted access to every database table or field.

### 2. AI Workflow Supervisor

**AI Workflow Supervisor** applies deterministic checks to completed jobs, including high extra charges, missing evidence and payment mismatches. Gemini can add context and suggested follow-up actions, but it cannot override the rule-based findings. If Gemini is unavailable, the deterministic checks and alerts still work.

The system uses deterministic business rules first, rather than asking Gemini to decide whether something is wrong.
It currently checks three conditions:
| Check |	What it detects |
|---|---|
| Payment mismatch |	Payment received does not match the final amount. |
| Unusually high extra charges |	Extra charges reach or exceed the configured percentage of the quoted price. |
| Missing attachments |	Completion report was submitted without supporting attachments. |

Once the deterministic checks identify an issue, the system sends relevant information to Gemini:
- Order number
- Technician's work-completed description
- Technician's remarks
- Issues detected by the business rules
Gemini then provides two things:
1. Explanation – Why the detected issues deserve attention.
2. Recommendation – A practical follow-up suggestion for the Admin or Manager.

## Challenges and assumptions

- Preventing AI from directly accessing the database or generating and executing unrestricted SQL queries.
- Ensuring that AI-generated responses were accurate and based on actual system data.
- Technician workload is estimated using completed and active job counts, which are indicators rather than a full measure of capacity.

## Limitations

- WhatsApp messages open as pre-filled links; a user must review and press **Send**. Automatic delivery and message-status tracking are not implemented.
- AI Operations Query supports defined query types, not unrestricted questions about the database.
- AI answers depend on the records returned by the supported backend queries and should be checked against source records before important business decisions.
- Workload insights do not account for working hours, leave, job complexity or individual capacity.

## Assessment reflection

### Easiest module

The **Admin Portal – Order Submission (Module 1)** was the easiest module to develop. Its main workflow is relatively straightforward: the Admin enters the service order information and submits it for the next step in the service process.

### Hardest module

The **AI module – Operations Query Window** was the hardest module to develop. It required multiple rounds of tuning to improve how natural-language questions were interpreted and how the system returned useful answers grounded in operational data. Defining supported query types and ensuring that the AI worked within the application's controlled data-access approach also made this module more challenging.

### What I would improve in a real production system

If this system were developed further for real production use, I would prioritize these features to reduce manual coordination and improve the customer and technician experience:

- **Automatic WhatsApp notifications:** Integrate the WhatsApp Business Platform/API so technician assignment, job-status and completion messages can be sent automatically using approved message templates, instead of requiring staff to open WhatsApp and press **Send** manually. The system could also record delivery status and retry eligible failed messages.
- **Customer self-service portal with appointment booking:** Allow customers to securely view their service history and current job status, request or schedule service appointments, select from available appointment slots, and receive booking confirmations and reminders. Appointment requests would be reflected in the operations system for staff to manage.
- **Automatic technician assignment:** Automatically recommend or assign a technician when a new job is created, based on each technician's current workload, availability, service area and relevant skills. Admins should be able to review or override the recommendation when necessary.

Together, these improvements would automate more of the communication and scheduling process, balance technician workloads and give customers greater control over booking their service appointments.

### Use of AI development tools

I used **ChatGPT connected to the project's GitHub repository** to work directly with the codebase. This allowed me to ask ChatGPT to make code and documentation changes in the repository, review implementation tasks and help refine features through iterative development.

The development process remained iterative: I tested the changes, shared issues or screenshots when something did not work as expected, and used ChatGPT to help investigate and adjust the implementation. Changes were organized through GitHub branches and pull requests so they could be reviewed and tested before being merged into the main branch.

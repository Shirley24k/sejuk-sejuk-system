# Assessment Guide

## Project overview

Sejuk Sejuk is a service management system for coordinating customer service orders, technician assignments, service completion, manager review and operational reporting.

The application uses a React, TypeScript and Vite frontend, an Express and TypeScript backend, and Supabase for authentication, PostgreSQL data and private evidence storage.

## User roles

- **Admin:** Creates service orders, assigns technicians and monitors operations.
- **Manager:** Reviews completed work, manages AI workflow alerts and closes approved jobs.
- **Technician:** Views assigned jobs, updates job progress and submits completion reports with evidence and payment details.

## Main features

- Service order creation, technician assignment and order lifecycle tracking.
- Role-based access and server-side authorization.
- Technician completion reports with private photo, video and document evidence.
- Final amount calculation and payment recording.
- Manager review and closure controls, including restrictions while related AI alerts remain unresolved.
- AI Workflow Supervisor checks for high extra charges, missing evidence and payment mismatches.
- AI Operations Query for supported operational questions using controlled, permission-scoped database queries.
- Persistent Admin/Manager notification centre.
- WhatsApp deep links for technician assignment and customer completion messages. Users review and manually send messages.
- Dashboard completed-jobs chart and technician leaderboard with Today and This month filters.
- Audit trail for operational activity.

## Suggested assessment walkthrough

1. Sign in as Admin and create a service order; assign it to a Technician.
2. Sign in as that Technician and show the assigned job, status updates and completion report.
3. Submit a report with evidence and payment information.
4. Sign in as Manager and demonstrate reviewing the completion, checking AI alerts, resolving any findings and then approving/closing the job.
5. Show the notification centre, audit trail and dashboard KPIs.
6. Ask a supported question in AI Operations Query and explain how the system retrieves controlled database results before generating a natural-language response.

Use fictional customer information and appropriate demo accounts during the presentation. Do not include passwords or private customer information in project documentation.

## Verification checklist

- [ ] Admin can create orders and assign technicians.
- [ ] Technicians can access their assigned work and submit completion reports.
- [ ] Evidence uploads and Admin/Manager evidence viewing work.
- [ ] Final amount and payment details are recorded correctly.
- [ ] AI Workflow Supervisor findings appear for the configured scenarios.
- [ ] Manager review and closure restrictions work while alerts are unresolved.
- [ ] Notifications and audit entries appear for the expected events.
- [ ] AI Operations Query answers supported questions and handles unsupported questions safely.
- [ ] Dashboard chart and Today / This month leaderboard filters show expected results.
- [ ] Admin, Manager and Technician permissions have been checked separately.

## Known limitations

- WhatsApp messages open as pre-filled deep links and require a user to press Send. Automated WhatsApp Business Platform delivery and delivery-status tracking are not implemented.
- AI Operations Query supports defined operational query capabilities; it is not an unrestricted database chatbot.
- Technician workload insight is a heuristic based on completed and active job counts, not a complete capacity model.
- AI Workflow Supervisor uses deterministic checks with optional Gemini context; deterministic detection and alert creation continue if Gemini is unavailable.
- Further production-readiness review is required before using the system with real company data.

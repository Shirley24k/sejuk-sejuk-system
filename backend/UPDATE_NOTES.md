# Backend update for technician table normalization

This backend version is compatible with migration 003 (`202612080003_normalize_technicians_corrected.sql`).

## What changed
- Technician records are now identified by `technicians.profile_id` (same UUID as `profiles.id`).
- Technician names, phone numbers and branches are read from `profiles`.
- Active account checks use `profiles.is_active`.
- Technician assignment checks require an active Technician profile and `technicians.availability_status = 'Available'`.
- Order and service report technician ownership checks use the profile UUID.
- AI operational queries join `technicians.profile_id` to `profiles.id`.

## Apply in this order
1. Replace the local project's `backend` folder with this folder.
2. Keep your existing `backend/.env` file. Do not overwrite it with `.env.example`.
3. Restart the backend and verify the `/health` endpoint.
4. Run migration 003 in Supabase SQL Editor.
5. Restart the backend again and test Admin login, technician list, order list, assignment and technician login.

Do not run this backend against the old schema after migration 003 has been applied; likewise, do not run migration 003 before replacing the backend.

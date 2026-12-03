# Gymlic agent guidance

Gymlic is a Persian, right-to-left gym management SaaS for clubs, trainers, and athletes. The frontend is a Next.js static export and the API is PHP with MySQL on shared hosting.

## Working with the owner

- Communicate in Persian unless the owner asks for another language. Explain changes and deployment steps in clear, practical terms.
- For requested code changes, implement and verify the change end to end. Preserve existing user work and keep changes focused on the request.
- Create a dedicated branch, commit and push the completed change, and open a pull request against the repository's current default branch unless the owner specifies another target.
- Write GitHub descriptions in Persian, including pull request bodies and prefilled descriptions in comparison links.
- Give the pull request a descriptive title and a complete description covering the user-visible changes, relevant tests and their outcomes, and deployment or database steps. For schema changes include the exact SQL in the description.
- If a push, pull request, or description cannot be completed because of access or technical restrictions, report what succeeded, the specific blocker, and a practical way to finish. Do not claim that a pull request exists unless verified.
- Explain which checks ran, which were not run, and any remaining limitations. GitHub checks and tests run locally are separate results.
- The owner performs live deployment. A merged pull request is not yet on the website.
- Keep `docs/GYMLIC_SUMMARY.md` current whenever you change the project. Summarize the user-visible result, affected roles and paths, verification, GitHub and deployment status, and any migration or rollout steps. Provide the owner with an identical, downloadable standalone Markdown copy when handing over each change.

## Project and deployment

Read `CLAUDE.md` and the deployment sections of `README.md` before making changes. Follow the existing Windows and shared-hosting workflow.

- Schema changes need a fresh `backend-php/schema/*-update.sql` migration, a matching entry in `backend-php/src/Migrations.php`, and the appropriate change to the fresh-install schema. Keep the backend compatible with the period before the migration runs.
- For releases that change all three layers, the documented order is backend, database migration, then frontend. Give the owner concrete deployment steps and identify necessary backups or server prerequisites.
- Preserve the live `backend-php/config.php` and uploaded files. The frontend deployment synchronizes the destination and deletes files absent from `out/`.
- Preserve Windows compatibility in deployment scripts and the line-ending rules in `.gitattributes`.
- The `supabase/migrations/` directory is historical. The active backend is PHP and MySQL.

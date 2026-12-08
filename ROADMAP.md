# My Wall roadmap

Deliver a classic, mobile-first Wall for Hiring Test 2. Visitors can post without signing in, optionally enter a display name, and see the latest 50 posts. A blank name appears as Anonymous. Posts survive a refresh and appear in other open tabs.

## Work through the roadmap with P-Stack

Poteto Help points projects that span several phases to the **Multi-phase plan** playbook in `/poteto-mode`. This roadmap applies its milestone and evidence checks to the assessment. After approval, use the **Feature** playbook for each implementation milestone. Finish each milestone's checks before starting the next. This applies **Sequence Work into Verifiable Units**.

Each numbered unit depends on the preceding one. Mark a unit complete when its pass check has evidence. Keep each change independently reviewable. The user reviews significant design decisions before implementation. The AI hands off after local verification and a short README. The user owns publishing, Vercel deployment, and production submission checks.

Use **Laziness Protocol** to make the smallest change that meets each pass check. Use **Minimize Reader Load** to keep each decision and piece of state in one clear place. Apply **Guard the Context Window** by reading the files relevant to the current unit, keeping tool output short, and reusing verified results. For routine units, use one focused implementation and verification pass. Add another review when a specific risk or unresolved choice justifies it.

Apply **Make Operations Idempotent** where work can repeat. Retrying the same submission should leave one stored post. Repeated Realtime events should leave one feed entry. Recheck the database state before retrying an interrupted setup.

Apply **Test Behavior, Not Implementation**. Check what the visitor sees and what Supabase actually stores through the same interfaces the app uses.

## 1. Build the composer

Use **Experience First** to keep the name optional and the composer easy to use. Apply `/typescript-best-practices` to changes in the React components.

- [x] Add the message field, character counter, and Share button. Keep Share disabled when the message is blank.
- [x] Add the optional name field and apply the classic blue header and simple borders.
- [ ] Sync the latest changes to the Ubuntu preview. Check that typing updates the counter and enables Share. Check that clearing the message disables it again.

The earlier composer opened in the Ubuntu browser. Lint, TypeScript, and the initial render check passed after the optional name field was added.

**Pass check.** The synced browser preview shows the optional name, updates the counter as you type, respects the 280-character limit, and disables Share for empty and whitespace-only messages.

## 2. Configure the Supabase table and access

Use `/how` to trace the existing composer and inspect the database setup. At the design checkpoint, confirm that the browser saves directly to Supabase, agree on the exact fields signed-out visitors can set, and approve how retries reuse the post UUID. Reopen `/architect` if the design requires a separate backend or materially different permissions. Apply **Model the Domain** to define one post shape and **Boundary Discipline** to enforce the message and access rules at the database boundary.

- [ ] Get approval for the database and posting plan. Inspect the existing table, data, grants, and RLS policies before applying a migration.
- [ ] Add `author_name` with an Anonymous default. Keep the starter `id`, `user_id`, `body`, and `created_at` fields. The brief lists four fields. Keeping `user_id` makes five columns and preserves the starter schema. Confirm with the assessor if exactly four columns are required.
- [ ] Allow signed-out visitors to read posts and insert only `id`, `author_name`, and `body`, subject to the permissions checkpoint. Keep the UUID default for inserts that omit it. Generate `created_at` in the database and keep `user_id` nullable. Use `/blast-radius` to review the existing grants and proposed guest permissions.
- [ ] Reject `NULL`, empty, whitespace-only, and over-limit bodies in the database.

**Pass check.** Use the signed-out role to create and read a valid test row. Check plain text and 280 repeated emoji code points at the limit, then verify that 281 is rejected. Verify that Supabase also rejects `NULL`, empty and whitespace-only bodies, a second insert with the same UUID, client-supplied `user_id` and `created_at`, and attempts to edit or delete the test row.

## 3. Connect Share

Apply **Boundary Discipline** in the composer to give immediate feedback on blanks and length. Use **Laziness Protocol** to keep the validation and retry logic small.

- [ ] Use the same whitespace and 280-code-point rules in the composer and database. Update the JavaScript string length counter and native `maxLength` so a repeated emoji counts the same way in both. Save Anonymous when the optional name is blank or contains only whitespace.
- [ ] Connect Share using the existing Supabase URL and publishable key. Disable Share while saving, clear the message after success, and retain it with an error message after a failed save.
- [ ] Generate one UUID when submitting a draft. Reuse it when retrying the same submission. If the ID already exists, check that its saved name and message match before treating the retry as successful. Generate a fresh UUID when submitting an edited draft or intentionally posting again.

**Pass check.** In the composer, check plain text and 280 repeated emoji code points. Verify that 281 cannot be submitted, and that blanks and whitespace-only messages keep Share disabled. Submit named and anonymous messages and inspect the saved rows. Lose the response after Supabase accepts a write, then retry the unchanged draft and verify that only one row exists. Verify that a failed save keeps the draft, and that resubmitting an edited draft or intentionally posting the same text again uses a fresh ID.

## 4. Display the persistent feed

Apply **Prove It Works** to verify the feed against saved rows in Supabase.

- [ ] Load the latest 50 posts in stable newest-first order. Display the author, message, and timestamp beneath the composer.

**Pass check.** With at least 51 test posts, the feed shows the same newest 50 in order before and after a page refresh.

## 5. Add Realtime

Use `/blast-radius` to review how subscriptions and reconnects interact with the initial feed load.

- [ ] Enable Realtime for new posts. Keep one entry per ID and reload the latest posts after reconnecting.

**Pass check.** Post from one signed-out tab and see the post exactly once in both tabs without refreshing. Repeat while the second tab's first feed load is still in flight, and verify that the new post appears once after the load finishes. Deliver the same event twice and confirm it still appears once. Disconnect one tab, post again from the other, then reconnect and check that the missed post appears.

## 6. Polish the desktop and mobile layouts

Use **Experience First** to check that composing and reading remain easy at both screen sizes. Apply **Prove It Works** in the browser before marking the layout ready.

- [ ] Keep the simple blue header and place the composer directly above the feed. Use Tailwind CSS and shadcn/ui for the form controls. Include a compact profile area on desktop and a single column on mobile.

**Pass check.** In the synced Ubuntu preview, navigate the composer by keyboard and check desktop and narrow screens. Long messages stay within the feed, and loading, empty, and error states are readable.

## 7. Verify locally and write the handoff

Use `/technical-writing` and `/unslop` for the short README. Apply **Prove It Works** to the Linux build and browser checks before handing off.

- [ ] Run lint, TypeScript checks, and a Linux production build. Record the results of the local browser and Supabase checks.
- [ ] Write a short README with local setup, the Supabase migration, environment variable names, and the steps to deploy and verify on Vercel.

**Pass check.** The local checks and Linux production build pass. The README gives the user enough information to run and deploy the project. Hand off to the user here.

### Local verification results

- The Ubuntu production build, lint, and TypeScript checks passed.
- The SQL migration and guest-role checks passed on isolated PostgreSQL 17. The checks covered fresh setup, preservation of a starter row, migration replay, Unicode limits, duplicate IDs, and denied guest writes outside the approved fields.
- The browser checks used the production build and a simulated Supabase service. They covered blank and emoji validation, named and anonymous posts, a lost save response and retry, intentional reposts, refresh, the first-load race, reconnect, the 50-post cap, and the mobile layout.
- The migration and end-to-end checks against hosted Supabase are pending. The isolated checks did not write to the hosted project.

## 8. Deploy and assemble the submission

The user runs this unit.

- [ ] Publish the GitHub repository, import it into Vercel, and configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for Production. Deploy the production branch.
- [ ] Open the production URL while signed out. Check posting, refresh persistence, newest-first ordering, the 50-post cap, and two-tab Realtime.
- [ ] Capture the production homepage with the composer, the feed with multiple posts, and the mobile view. Package the public GitHub link, Vercel production URL, and screenshots for the assessment.

**Pass check.** Both links open while signed out, the live behavior checks pass, and all three screenshots show the production app.

## Optional photo uploads

Use **Boundary Discipline** at the file picker and Storage bucket to enforce the approved file types and size. Apply **Make Operations Idempotent** by reusing the same file path and post ID for an unchanged retry.

- [x] Add one optional photo with a preview and remove control.
- [x] Verify text-only behavior before the follow-up migration, invalid files, retry after upload or post failure, and photo visibility after refresh in the local browser test.
- [ ] Apply the follow-up Storage migration to the hosted project and verify an actual photo upload.

## Optional likes and comments

Use **Boundary Discipline** to keep browser tokens private and validate public comments in Supabase. Use **Make Operations Idempotent** for repeat-safe like toggles and comment retries.

- [x] Add one toggleable like per browser and a collapsible comment section.
- [x] Verify guest permissions and repeat behavior on isolated PostgreSQL.
- [x] Verify Like and Unlike across two browsers, persistence after refresh, and retry-safe comments against simulated Supabase.
- [ ] Apply the interactions migration to the hosted project and verify likes and comments on the Wall.

A short demo recording is optional after the core checks pass.

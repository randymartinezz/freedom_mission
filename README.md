# Freedom Mission 2

A private, Spanish-language app for money, plans, habits and goals: one space for each
person and one they share. Personal, family and
business money stay apart, and every total comes from one ledger.

- `src/model.ts`: the financial rules. No screens, no storage. Read this first.
- `src/planner.ts`: the monthly plan. It links to ledger records and never copies them.
  `src/plan-screen.ts` and `src/plan-forms.ts` show it.
- `src/screens.ts`, `src/forms.ts`, `src/ui.ts`: what you see and fill in.
- `src/main.ts`: navigation, saving, access. `src/store.ts`: where data is kept.
- `src/habits.ts`, `src/aims.ts`, `src/review.ts`, `src/wishes.ts`: habits and streaks, goals, closings,
  and Randy's acquisitions. Each has its `-screen.ts`.
- `src/vision.js`: the original Vision Board. `src/example.ts`: invented records.
- `cloud/`: accounts, permissions, the ChatGPT connector and how to set them up. `src/cloud.ts`, `src/records.ts` and
  `src/access.ts` use them, only when a Supabase address is configured.

With a Supabase address the app asks for an account and keeps data in the database. Without
one it saves in the browser of one device, unencrypted, and the PIN only hides the screen.
Personal figures enter through a data file and never belong in this repository.

`npm install`, `npm run dev`, `npm test`, `npm run build`. `npm run test:db`
checks the database rules on a throwaway PostgreSQL.

# Freedom Mission 2

A private financial system with a monthly planner for two people. Personal, family and
business money stay apart, and every total comes from one ledger.

- `src/model.ts`: the financial rules. No screens, no storage. Read this first.
- `src/planner.ts`: the monthly plan. It links to ledger records and never copies them.
  `src/plan-screen.ts` and `src/plan-forms.ts` show it.
- `src/screens.ts`, `src/forms.ts`, `src/ui.ts`: what you see and fill in.
- `src/main.ts`: navigation, saving, access. `src/store.ts`: where data is kept.
- `src/vision.js`: the original Vision Board. `src/example.ts`: invented records.
- `cloud/`: accounts, permissions and how to connect them. `src/cloud.ts`, `src/records.ts` and
  `src/access.ts` use them, only when a Supabase address is configured.

Data is saved in the browser of one device and is not encrypted. The PIN hides
the screen; it is not real protection until the database is connected.
Personal figures enter through a data file and never belong in this repository.

`npm install`, `npm run dev`, `npm test`, `npm run build`. `npm run test:db`
checks the database rules on a throwaway PostgreSQL.

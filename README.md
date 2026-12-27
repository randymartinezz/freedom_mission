# Freedom Mission 2

A private financial system: part app, part light CRM. Personal, family and
business money stay apart, and every total comes from one ledger.

- `src/model.ts`: the financial rules. No screens, no storage. Read this first.
- `src/screens.ts`, `src/forms.ts`, `src/ui.ts`: what you see and fill in.
- `src/main.ts`: navigation, saving, access. `src/store.ts`: where data is kept.
- `src/vision.js`: the original Vision Board. `src/example.ts`: invented records.
- `cloud/`: accounts and database rules for the last step. Not part of the app yet.

Data is saved in the browser of one device and is not encrypted. The PIN hides
the screen; it is not real protection until the database is connected.
Personal figures enter through a data file and never belong in this repository.

`npm install`, `npm run dev`, `npm test`, `npm run build`. `npm run test:db`
checks the database rules on a throwaway PostgreSQL.

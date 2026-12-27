# Accounts, database and connector

Two accounts (Randy, administrator; Sol, standard) and three workspaces. Access
depends only on membership: the administrator role does not open Sol's space.
Acquisitions exist only in Randy's private space.

## Set up, once

1. Create the Supabase project and run `supabase/migrations/` in order.
2. In the SQL editor, list the two addresses. They never go in this repository:
   `insert into private.invited values ('...', 'randy', 'Randy'), ('...', 'sol', 'Sol');`
   Any other address is refused, even with sign-ups on. Turn sign-ups off anyway.
3. Authentication > URL Configuration: Site URL `https://freedommission.vercel.app`.
4. Authentication > Users > Add user > Create new user, for each one, with a
   temporary password and Auto Confirm. The app asks for a new one at first sign-in.
5. `.env.production` holds the address and the publishable key, public by design.
6. Randy signs in on the phone that holds his data and chooses to bring it in.
   It is uploaded, read back and compared; the copy on the phone is not erased.

## ChatGPT, read-only

Endpoint: `https://freedommission.vercel.app/api/mcp` (OAuth, no key to paste).

1. Supabase > Authentication > OAuth Server: turn it on, authorization path
   `/oauth/consent`, allow dynamic registration.
2. ChatGPT, on the web: add a custom MCP app with the endpoint above and OAuth.
3. Sign in to Freedom Mission and choose "Permitir solo lectura".

Each person connects their own account and gets their own space plus the shared
one. A connector token reads no table and calls no writing function; its only
door is `connector_read`, which checks permission and session, allows 120 calls
every ten minutes and writes each one to `connector_access`. To revoke: Informes >
Ajustes > ChatGPT > Quitar permiso. It stops at once.

Fifteen tools, in `connector/tools.ts`, use the app's own calculations: financial
overview, income by source, expenses, budget, cash forecast, liquidity, net worth
history (Randy), obligations, receivables, financial goals and acquisitions, vision
goals, habits, shared habits, weekly and monthly review data. Every answer carries
workspace, period, currency, last update and what is missing; `null` means nobody
recorded it. Example, cut short:
`{"workspace":"personal","currency":"USD","period":{"from":"2026-01-01","to":"2026-01-31"},"data":{"status":"real","total":null},"missing":["No hay movimientos registrados en este espacio."]}`

Weekly check: ask ChatGPT for the weekly review of last week, personal and shared,
and compare it with Informes > Semana. The figures must match.

`api/mcp.js` is built from `connector/` by `npm run build:connector`, which
`npm test` runs first. Commit it with every change to the calculations.

## Backups

The free plan keeps no automatic backups and pauses after a week without use.
Informes > Ajustes > Descargar copia saves one space at a time; each person
downloads their own.

## Limits

- Whoever can open the Supabase dashboard can read the database, including Sol's
  private space. The app cannot prevent that.
- The connector's tokens name Supabase as their audience, not this server.
- Pictures are stored inside the private records and stay in the audit trail.

`npm run test:db` tries to break the rules on a throwaway PostgreSQL.

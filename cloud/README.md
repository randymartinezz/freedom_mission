# Accounts and database

Two accounts (Randy, administrator; Sol, standard) and three workspaces. Access
depends only on membership: the administrator role does not open Sol's space.

## Set up, once

1. Create the Supabase project. Turn off "Allow new users to sign up".
2. Run `supabase/migrations/0001_workspaces.sql`.
3. In the SQL editor, list the two addresses. They never go in this repository:
   `insert into private.invited values ('...', 'randy', 'Randy'), ('...', 'sol', 'Sol');`
4. Authentication > Users > Add user, for each one, with a temporary password.
   The app asks for a new one at first sign-in. Any other address is refused.
5. In Vercel set `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` (publishable key).
6. Randy signs in on the phone that holds his data and chooses to bring it in.
   It is uploaded, read back and compared; the copy on the phone is not erased.

## Limits

Whoever can open the Supabase dashboard can read the database, including Sol's
private space. The app cannot prevent that.

`npm run test:db` tries to break the rules on a throwaway PostgreSQL.

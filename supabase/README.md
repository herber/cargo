# Accounts and sync

Runs on Supabase, in a project you may share with other apps. Cargo keeps to a schema of its own, `cargo`, with its own users. It never touches `public` or Supabase's sign-in, and the Data API does not serve it. The one way in is the function in `functions/cargo`, which works as a database role that can only see that schema.

- **Passwords** are stored as scrypt hashes, sessions and recovery codes as SHA-256 hashes.
- **No emails.** You get a recovery code when you sign up. It opens the account if you forget the password, and works once. Addresses are not confirmed.
- **Limits:** tries are counted by address and by place, new accounts also for everybody together (200 a day), and an account holds up to 20,000 rows or 10 MB.
- Bookmarks and history are not end-to-end encrypted. Whoever runs the project can read them.

## Try it here

Needs Docker.

```sh
npx supabase start
npm run test:cloud
npx supabase stop
```

## Add it to your project

`link` asks for the project's reference, the 20 letters in its address.

```sh
npx supabase login
npx supabase link
npx supabase db query --remote --file supabase/migrations/20261225140000_cargo.sql
npx supabase functions deploy cargo --use-api
npm run cloud <reference> <region>
```

Do not use `db push` in a shared project: its list of migrations belongs to the other apps.

## Take it out again

```sql
drop schema cargo cascade;
drop role cargo_app;
```

Then remove the function `cargo` in the dashboard.

# Delta access server (Cloudflare)

This takes the place of Firebase. One Cloudflare Worker (`src/worker.js`) with one D1 database (`schema.sql`) does:

- access codes: checking them, the first player owning a code, one-time codes, turning codes off
- the admin desk: making codes, grants, blocked items, player reports, planes flown
- messages to Fernando and code-sharing alerts
- the admin sign-in with Fernando's Google account
- Delta Karts online rooms (only to find each other; the race goes computer to computer)

The website stays on GitHub Pages. The pages talk to the server through `cloud.js`, and `cloud-config.js` says where it is.

## Set-up (once)

1. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up.
2. Make an API token: My Profile -> API Tokens -> Create Token -> "Edit Cloudflare Workers" template. Add one more
   permission line: Account -> D1 -> Edit. Create it and copy the token.
3. Copy your Account ID (Workers & Pages page, on the right).
4. In GitHub: the erika-air repo -> Settings -> Secrets and variables -> Actions -> New repository secret. Add
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ADMIN_EMAIL` (your Google email) and `SESSION_SECRET`
   (any 40+ random letters and numbers).
5. Google sign-in button: in https://console.cloud.google.com pick the `erika-air` project -> APIs & Services ->
   Credentials. Open the "Web client" OAuth client, add `https://fernando-is-the-best.github.io` under
   "Authorized JavaScript origins", save, and copy its Client ID into `GOOGLE_CLIENT_ID` in `wrangler.toml` and
   `googleClientId` in `../cloud-config.js`.
6. Run the "Cloudflare access server" workflow in the Actions tab. It tests the server, makes the database and puts the
   server online. Its address (`https://delta-access.<your-name>.workers.dev`) goes in `api` in `../cloud-config.js`.
7. On the admin page, click "Copy codes from Firebase" once (while Firebase still works) to bring the old codes,
   messages and alerts over. Players keep their codes: the first time a player's browser opens a game, it takes its
   saved code over.

## Tests

    cd cloudflare && npm i --no-save miniflare@4 && node test.mjs

# ChainTicket · Account-based event ticketing

This BTIS2073 fork uses email/password accounts and PostgreSQL for ticket ownership. The marketplace accepts simulated credits only. No browser wallet, blockchain RPC, smart contract deployment, gas, or real payment is required. The original contracts in this repository are historical reference, not a second source of ticket ownership. Existing on-chain assets are not imported, transferred or modified.

## Run locally (lecturer quick start)

You need [Node.js 24 with npm](https://nodejs.org/en/download), internet access and **four distinct Neon Postgres endpoints**. GitHub does not include database credentials. Use demo databases and test accounts only.

### 1. Download and configure

On GitHub, select **Code → Download ZIP** and extract it, or clone this repository. Open a terminal in the folder containing `package.json` and `.env.example`, **not** in `security-demo`. Run all commands from this folder.

If you already have a configured `.env.local`, keep it and go to step 2. Otherwise:

1. In the [Neon Console](https://console.neon.tech), create four empty Postgres projects: `main`, `share-a`, `share-b` and `share-c`. Four databases on the same endpoint will not work.
2. Copy [`.env.example`](.env.example) to `.env.local` in the same folder. In Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   notepad .env.local
   ```

3. In each project, click **Connect**, keep the default database and owner role, and turn **Connection pooling** off. Copy the full `postgresql://` connection string after `=` on the corresponding line: `main` → `DEMO_MAIN_URL`, `share-a` → `DEMO_SHARE_A_URL`, and likewise for B and C.
4. In all four URLs, change `sslmode=require` to `sslmode=verify-full`. Keep any other parameters. Save `.env.local` (not `.env.local.txt`). **Never put credentials in `.env.example` or upload `.env.local`.**

### 2. Install and start

```sh
npm ci
npm run db:migrate
npm run dev
```

`db:migrate` creates the tables and four sample shows without resetting existing accounts, purchases or stock. Check that `MAIN`, `SHARE_A`, `SHARE_B` and `SHARE_C` each print `schema ready`. If any fails, check the corresponding URL in `.env.local` before continuing.

Keep the terminal open and visit [the marketplace](http://127.0.0.1:8080/marketplace). Use `Ctrl+C` to stop. On subsequent runs, only `npm run dev` is needed. If PowerShell blocks `npm.ps1`, use `npm.cmd` instead of `npm`.

## Customer walkthrough

1. Open **Shows → Student Film Festival** (15 credits).
2. Select **Sign in to buy → Create an account**. Use an unused test email (e.g. `reviewer@example.invalid`) and a new password of at least 12 characters. Select **Create account** to return to the show with 100 credits.
3. Select **Buy ticket**. **My tickets** should show one ticket and **85 credits**. Refresh to verify the purchase persists.
4. Open **Ticket options → Cancel ticket** and confirm. The ticket should disappear and the balance should return to **100 credits**.

Cancellation returns the seat to the show and invalidates the entry pass. For a transferred ticket, only the current holder can cancel; the refund still goes to the original buyer.

**Ticket options** also contains the entry pass and transfer form. For a separate admission demonstration, publish your own event at `/organizer` and use its admission gate; the built-in events have no organizer account.

The session, not an email or account ID supplied by the browser, identifies the caller. Only the account that published a show may admit its tickets. One account may own at most one ticket per show; that is not proof that one person has only one email address. Account registration does not verify control of a mailbox. A pass is a bearer credential until it expires, is superseded, is invalidated by transfer or is used: do not share an active pass.

## Account security

Sign-in verifies the email and Argon2id password first. Before issuing a session, the server reconstructs the account's simulated private key from two matching shares and verifies its digest. The first successful enrollment writes all three shares, including for existing accounts on their next sign-in. An enrolled account can sign in with any two valid shares; fewer than two prevents sign-in. Existing sessions and ticket operations do not read the share stores.

The key is a random 32-byte secret, not a wallet key or a second authentication factor. The full secret is not returned to the browser. `/account/security` still lets a signed-in user try recovery with separate practice keys. Share splitting does not protect against a compromised backend or an administrator with access to two stores.

## Optional verification

To check login on Windows with Microsoft Edge, leave the site running on port 8080 and open a **second PowerShell window in the project folder**:

```powershell
$env:BROWSER_CHANNEL = "msedge"
node --env-file=.env.local --test --test-name-pattern="email sign-in" security-demo/site.test.mjs
```

Expect **1 pass, 0 failures**. The test uses a temporary account. With the same correct password, one share blocks sign-in and restoring a second share permits it. No database needs to be taken offline.

For the full ledger and browser checks, use the same terminal. These checks create and remove synthetic records. Without Edge, install Playwright Chromium with `npx playwright install chromium` and leave `BROWSER_CHANNEL` unset.

```sh
node --env-file=.env.local --test security-demo/ticketing.test.mjs security-demo/demo.test.mjs
node --env-file=.env.local --test security-demo/site.test.mjs
npm run typecheck
```

## Origin and license

Originally forked from [ShauThongHo/ChainTicket](https://github.com/ShauThongHo/ChainTicket). The current fork replaces the wallet ticketing flow; it does not implement on-chain escrow, resale royalties, or KYC. See [LICENSE](LICENSE).

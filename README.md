# ChainTicket · Account-based event ticketing

This BTIS2073 fork uses email/password accounts and PostgreSQL for ticket ownership. The marketplace accepts simulated credits only. No browser wallet, blockchain RPC, smart contract deployment, gas, or real payment is required. The original contracts in this repository are historical reference, not a second source of ticket ownership. Existing on-chain assets are not imported, transferred or modified.

## Run locally

Use Node.js 24 and npm. Configure four distinct Neon Postgres endpoints in the ignored root `.env.local` file with `sslmode=verify-full`: `DEMO_MAIN_URL` and `DEMO_SHARE_A_URL`, `DEMO_SHARE_B_URL`, `DEMO_SHARE_C_URL`. Never commit credentials.

```sh
npm ci
npm run db:migrate
npm run dev
```

Open http://127.0.0.1:8080/marketplace. Migration adds the ticket schema to the main store used by existing accounts. The three share stores are used only by the independent account-security exercise.

## Customer walkthrough

1. Open **Shows** and choose an event: Campus Music Night, Student Film Festival, Robotics Showcase, or Campus Basketball Final. Migration adds these once without resetting purchases or stock.
2. Choose **Sign in to buy**. Sign in or create an account; both return you to the selected event. New accounts start with 100 credits.
3. Select **Buy ticket**. **My tickets** shows the ticket and remaining balance. Refresh to verify the purchase persists.

To cancel an unused ticket, open **Ticket options → Cancel ticket** and confirm. The seat returns to the show, the entry pass stops working, and the original buyer gets the full purchase price back in demo credits. For a transferred ticket, only the current holder can cancel; the refund still goes to the buyer.

**Ticket options** also contains the entry pass and transfer form. For a separate admission demonstration, publish your own event at `/organizer` and use its admission gate; the built-in events have no organizer account.

The session, not an email or account ID supplied by the browser, identifies the caller. Only the account that published a show may admit its tickets. One account may own at most one ticket per show; that is not proof that one person has only one email address. Account registration does not verify control of a mailbox. A pass is a bearer credential until it expires, is superseded, is invalidated by transfer or is used: do not share an active pass.

## Account security

Open `/account/security` directly for the optional **Private key recovery demo**. It splits a random 32-byte secret across three stores; two matching shares verify recovery without displaying the secret. This simulates private-key storage, not a wallet or a signing key. Login uses Argon2id and a session; purchases never read key shares. Splitting does not protect against a compromised backend or an administrator with access to all stores.

## Verification

With migration complete, run the focused live ledger tests. Start the site before running the browser tests. These checks create and remove synthetic records; use demo databases.

```sh
node --env-file=.env.local --test security-demo/ticketing.test.mjs security-demo/demo.test.mjs
node --env-file=.env.local --test security-demo/site.test.mjs
npm run typecheck
```

The browser check uses Playwright Chromium; set `BROWSER_CHANNEL=msedge` to use installed Microsoft Edge instead.

## Origin and license

Originally forked from [ShauThongHo/ChainTicket](https://github.com/ShauThongHo/ChainTicket). The current fork replaces the wallet ticketing flow; it does not implement on-chain escrow, resale royalties, or KYC. See [LICENSE](LICENSE).

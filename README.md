# Family Feud — Family Edition

A mobile-first Family Feud clone where **your family creates the survey answers** by
voting, then plays. One person hosts on a TV/laptop (the big board); everyone else joins
on their phones.

## How to play

1. **Host:** open the deployed URL on a laptop/TV → **Host a game**. A 4-letter room code appears.
2. **Players:** open the same URL on phones → **Join on my phone** → enter the code + your name.
3. **Vote:** host starts voting; everyone privately answers every question on their phone.
4. **Curate:** host closes voting and tidies the top answers into each board (merge duplicates, pick the top ~7).
5. **Play:** classic Feud — buzz in, host reveals answers / adds strikes, banks the points to a team. Highest score wins.

## Tech

- Next.js (App Router) + TypeScript, plain CSS (no build-time CSS deps).
- Vercel KV (Redis) for shared room state; ~1s polling (no websockets).
- All game rules live in one pure, tested reducer: `lib/reducer.ts`.

## Local development

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # runs reducer unit tests
```

Without Vercel KV configured, the app uses an in-memory store that works for a single
`next dev` process — fine for local testing on one machine. Real multi-device play needs KV
(below). To test KV locally, run `vercel env pull` after linking the project, then `npm run dev`.

## Deploy to Vercel (your part — ~2 minutes)

1. Push this folder to a GitHub repo.
2. In Vercel: **Add New → Project** and import the repo (Next.js is auto-detected).
3. **Storage → Create / connect a KV (Upstash Redis) store** and link it to the project.
   Vercel injects the connection env vars automatically — nothing to copy by hand.
4. **Deploy.** Open the production URL on your TV/laptop to host; phones use the same URL.

> In current Vercel dashboards, KV lives under **Storage → Marketplace → Upstash**. The
> `@vercel/kv` client reads the injected `KV_REST_API_URL` / `KV_REST_API_TOKEN` either way.

## Notes / scope

- Host adjudicates (taps to reveal / strike) — players say answers out loud, exactly like the show.
- Rooms auto-expire after 24h.
- **Not in v1 (clean add-ons later):** Fast Money round, double/triple point rounds, accounts.

# Family Feud — Family Edition: Implementation Plan

A self-hosted Family Feud clone for **8–12 family members playing in person**, where the
survey answers come from *your own family's live votes*. Mobile-first, deployed on Vercel.

---

## 1. Locked decisions

| Decision | Choice |
|---|---|
| **Topology** | Shared big screen (laptop/TV) + phones as controllers (Jackbox model) |
| **Content** | Family votes live to build each question's board |
| **Fast Money** | Not in v1 (designed so it can be added later) |
| **Backend / state** | Vercel KV (Redis), set up in the Vercel dashboard — no second service |
| **Adjudication** | Host taps to reveal / strike; players say answers out loud |
| **Sync** | ~1s polling against KV with a version check (no websockets) |

---

## 2. Tech stack

- **Next.js (App Router) + TypeScript** — one project, hosts both screens and the API.
- **Tailwind CSS** — fast, mobile-first styling, the classic Feud blue/gold look.
- **Vercel KV** (`@vercel/kv`, Redis under the hood) — shared room state.
- **Polling** — clients `GET` room state every ~1s with a `version` param to skip
  unchanged payloads. No realtime infra to manage.
- **Vitest** — unit tests for the game logic reducer.

> Platform note: In the Vercel dashboard, KV now appears under **Storage → Marketplace
> → Upstash (Redis)**. `@vercel/kv` reads the injected env vars either way. If KV is
> unavailable on your plan, an Upstash Redis store is a drop-in (same env vars).

---

## 3. Architecture overview

```
  Laptop / TV                       Phones (x8–12)
 ┌───────────────┐                ┌───────────────┐
 │ /host/[code]  │                │ /play/[code]  │
 │  BIG BOARD    │                │ phase-aware   │
 │  + controls   │                │ controller    │
 └──────┬────────┘                └──────┬────────┘
        │  poll GET /state (1s)          │
        │  POST /action                  │
        ▼                                ▼
        ┌──────────────────────────────────┐
        │   Next.js API route handlers      │
        │   load room → applyAction() → save│
        └──────────────┬───────────────────┘
                       ▼
                 Vercel KV (Redis)
                 key: room:CODE  (JSON)
                 + room:CODE:buzz:<roundId> (atomic buzz claim)
```

**Single-reducer pattern.** Every mutation is an *action* (`{ actorId, type, payload }`)
sent to one endpoint. The server loads the room, runs a **pure** `applyAction(room, action)`
function, bumps `version`, and writes back. Benefits:

- All game rules live in one tested, pure function (`lib/reducer.ts`).
- Host-only vs player actions are validated centrally.
- Easy to reason about and unit-test; trivial to extend (e.g. Fast Money later).

**Concurrency.** Read-modify-write uses optimistic concurrency: write only if `version`
hasn't changed, else retry (contention is near-zero at 12 players). The one hot race —
**buzz-in** — is made atomic with Redis `SET room:CODE:buzz:<roundId> <playerId> NX`,
so the first tap provably wins regardless of timing.

---

## 4. Data model (`lib/types.ts`)

```ts
type Phase = 'lobby' | 'voting' | 'curating' | 'playing' | 'gameover';

interface Player { id: string; name: string; team: 'A' | 'B' | null; }

interface Question { id: string; text: string; }

interface BoardAnswer { text: string; count: number; points: number; revealed: boolean; }

interface Room {
  code: string;
  version: number;            // bumped on every mutation; drives polling
  hostId: string;
  phase: Phase;
  createdAt: number;

  players: Player[];
  teams: { A: { name: string; score: number }; B: { name: string; score: number } };

  questions: Question[];      // starter pack, editable by host
  // voting: votes[questionId][playerId] = raw answer string
  votes: Record<string, Record<string, string>>;
  // board[questionId] = curated, ordered top answers (built in curation phase)
  boards: Record<string, BoardAnswer[]>;

  // active gameplay
  play: {
    questionId: string | null;
    activeTeam: 'A' | 'B' | null;
    strikes: number;             // 0–3
    stealPending: boolean;
    roundPoints: number;         // banked sum of revealed answers this round
    faceoff: { roundId: string; buzzedBy: string | null; resolved: boolean } | null;
    playedQuestionIds: string[];
  };
}
```

KV entry gets a **24h TTL** so old rooms self-clean.

---

## 5. Phases / game flow (state machine)

1. **Lobby** — Host creates room → 4-letter code on the big screen. Players join on
   phones (code + name). Host auto-splits into Team A / Team B by join order, with a tap
   to reassign anyone. Host renames teams (optional). Host taps **Start voting**.
2. **Voting** — Big screen shows "everyone vote on your phones" + a live submitted count.
   Each phone shows all questions; player types a private answer for each. Votes are
   secret. Host taps **Close voting** when everyone's in (count shows X/N submitted).
3. **Curating** (host only, big screen) — For each question, host sees raw answers grouped
   by simple normalization (lowercase/trim). Host **merges** near-duplicates with a tap and
   confirms the **top 5–8** as the board. Points per answer = `round(count / totalVotes * 100)`.
   Host can skip weak questions. Phones show "Host is setting up the board…".
4. **Playing** — Per question:
   - **Face-off:** Big screen shows hidden board. One player per team can **buzz** on their
     phone; first tap wins (atomic). Buzzed player answers aloud; host taps the matching
     tile to **reveal** or taps **Strike**. Higher reveal wins the face-off (host decides
     play/pass via a tap — kept simple: host marks which team is on the board).
   - **On the board:** Active team guesses aloud; host **reveals** tiles or adds **strikes**.
   - **3 strikes → Steal:** Other team gets one guess; host reveals (steal succeeds → they
     bank the round) or strikes (original team banks).
   - **Bank:** Revealed answers' points go to the winning team's score. Host taps **Next
     question**. Repeat until questions run out.
5. **Game over** — Big screen shows final scores + winning team. Host can **Play again**
   (new questions) or end.

Players' phones are **phase-aware**: join form → voting form → buzz button → "watch the big
screen" spectator view, switching automatically as `phase` changes.

---

## 6. Routes & files

```
app/
  page.tsx                          Landing: Create room | Join room
  host/[code]/page.tsx              BIG BOARD + host control bar (laptop/TV)
  play/[code]/page.tsx              Phone client, phase-aware
  api/room/create/route.ts          POST → { code, hostId }
  api/room/[code]/join/route.ts     POST { name } → { playerId }
  api/room/[code]/state/route.ts    GET ?v=<version> → room | { changed:false }
  api/room/[code]/action/route.ts   POST { actorId, type, payload } → room
lib/
  types.ts                          shared types
  reducer.ts                        applyAction() — pure game logic (tested)
  kv.ts                             load/save room, version CAS, buzz claim, TTL
  questions.ts                      default family question pack
  client.ts                         usePolledRoom() hook + action sender
components/
  Board.tsx  Tile.tsx  Strikes.tsx  HostControls.tsx  Lobby.tsx
  VoteForm.tsx  CuratePanel.tsx  BuzzButton.tsx  Scoreboard.tsx
```

**Action types** (validated by reducer): `assignTeam`, `renameTeam`, `setPhase`,
`submitVote`, `curateBoard`, `startQuestion`, `buzz`, `reveal`, `strike`, `resolveSteal`,
`bankRound`, `nextQuestion`, `playAgain`. Host-only actions reject non-host `actorId`.

**Reconnect:** phone stores `{ code, playerId }` in `localStorage`; host stores
`{ code, hostId }`. Reopening the tab rejoins the same room/seat. Handles refreshes,
accidental closes, and the host resuming on the laptop.

---

## 7. Default question pack (`questions.ts`)

Ship ~12 editable, family-friendly prompts so you can play instantly, e.g.:
- "Name something Mom/Dad always says."
- "Who's most likely to be late to dinner?"
- "Worst chore in this house."
- "Name a food someone in this family refuses to eat."
- "Best vacation we've taken."

Host can edit, delete, reorder, or add questions in the lobby.

---

## 8. UX / look

- **Big board:** dark Feud-blue background, gold numbered answer tiles that **flip** to
  reveal, big red **X** strike overlay, scoreboard along the top. Designed for TV legibility.
- **Phones:** large tap targets, one job at a time, minimal text. The buzz button is a
  huge full-screen tap area.
- **Feedback:** simple reveal/flip animation + optional "ding"/"strike buzzer" sounds
  (mutable). Haptics on phone buzz where supported.

---

## 9. Build order (incremental, each step playable/testable)

- **P0 — Scaffold:** Next.js + TS + Tailwind, `types.ts`, `kv.ts` helpers, deploy a hello page.
- **P1 — Lobby + sync:** create/join, polling hook, team auto-split & reassignment.
- **P2 — Voting:** question pack, private submit, live submitted-count, close voting.
- **P3 — Curation:** group raw answers, merge UI, build boards with points.
- **P4 — Gameplay:** board reveal, strikes, steal, scoring, atomic buzz face-off, banking.
- **P5 — Polish:** animations, sounds, mobile QA on real phones, edge cases (below).
- **P6 — Ship:** README with the exact Vercel + KV setup clicks (Section 11).

---

## 10. Edge cases handled

- Late joiner mid-game → joins as spectator on the appropriate team.
- Duplicate names → auto-suffix (e.g. "Sam (2)").
- Empty / whitespace votes → ignored in tally.
- Player who didn't vote → fine; tally uses whoever submitted.
- Host disconnect → resumes from `localStorage`; no host actions stall the room.
- Ties / sparse answers → host curates freely, can drop a weak question.
- Room expiry → 24h KV TTL.
- Buzz race → atomic Redis `NX` claim, first tap wins.

---

## 11. Deployment (your part — all inside Vercel, ~2 min)

1. Push the repo to GitHub.
2. In Vercel: **Add New → Project → import the repo** (framework auto-detected as Next.js).
3. **Storage → Create / Connect a KV (Upstash Redis) store → link it to the project.**
   Vercel injects the env vars automatically; no keys to copy by hand.
4. **Deploy.** Open the URL on the laptop → that's the host board. Phones hit the same URL
   and tap **Join**.

Local dev: `vercel env pull` to get the KV vars, then `npm run dev`.

---

## 12. Testing

- **Unit:** `reducer.test.ts` covers strikes→steal→bank, buzz first-wins, scoring math,
  host-only guards, phase transitions.
- **Manual QA checklist:** run a full mock game across 2–3 phones + laptop, verify sync
  latency, buzz fairness, reconnect, and the curation flow before family night.

---

## 13. Explicitly out of scope for v1

Fast Money round, accounts/auth, persistent game history, double/triple point rounds,
auto-matching typed guesses (host adjudicates instead). All are clean add-ons later given
the reducer architecture.

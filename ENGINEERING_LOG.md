# BK Games Engineering Log

This is the public engineering log for BK Games.

It is intentionally sanitized for portfolio use. The private thread handoff log remains local-only and is not committed.

## Project Principles

- Free-point games only: no cash, exchange, transfer, or marketplace.
- Server-authoritative game state for realtime play. Solo games with no shared state, like today's BK Derby, blackjack, and baccarat, may settle on the device instead.
- Wallet changes must go through an append-only point ledger.
- Idempotency keys are required for retryable wallet/game commands.
- Public table state and private wallet state are separated.
- AI agents are used with explicit scope, ownership boundaries, verification, and commits.

## AI Collaboration Model

The project uses an agent rule file instead of ad-hoc prompting.

Key controls:

- Report task scope before work starts.
- Stop and report when scope expands.
- Keep backend and frontend ownership boundaries explicit.
- Stage only task-related paths; never stage all changes.
- Commit after verified file changes.
- Keep private notes out of public implementation docs.
- Keep local thread handoff logs separate from public engineering notes.

This workflow was used to coordinate backend, frontend, documentation, troubleshooting, and portfolio cleanup work across multiple AI-assisted sessions.

## Major Architecture Decisions

### Split Web And Realtime Server

BK Games uses a Next.js web app plus a separate NestJS game server.

Reasoning:

- Realtime table games need long-lived Socket.IO connections.
- Game state, timers, rooms, private wallet events, and reconnect handling are cleaner in a dedicated game server.
- The web app can focus on UI, auth-facing routes, and session ownership.

### Better Auth Plus Game Token Bridge

Better Auth owns browser login and PostgreSQL-backed sessions.

The game server does not trust browser-provided user ids. Instead:

- The authenticated browser requests a short-lived game token from the web app.
- The game server verifies the token during Socket.IO connection.
- Game commands use the verified identity from the token.

This separates authentication from game authorization and keeps wallet actions tied to trusted server-side identity.

### Ledger-Backed Wallet

Point movement is modeled as wallet balance plus ledger entries.

Important rules:

- Wallet rows are locked during mutation.
- Idempotency is checked before and after the lock.
- Debits cannot make balance negative.
- Bet, refund, payout, reward, and admin adjustment reasons are explicit ledger types.
- Game settlement and wallet mutation happen in database transactions.

### Server-Authoritative Realtime Games

Realtime games are designed so clients render state but do not decide outcomes.

Clients may animate, interpolate, and display effects. The server owns:

- Active phase
- Legal actions
- Race state
- Wallet debits and credits
- Final result
- Settlement

## Implemented Milestones

### Foundation

- Monorepo with `apps/web`, `apps/game-server`, `packages/db`, `packages/shared`, and `packages/game-engine`.
- Docker Compose PostgreSQL for local development.
- Drizzle schema and migrations.
- Better Auth session integration.
- User profile and wallet bootstrap.

### Wallet And Rewards

- Transaction-safe wallet mutation helper.
- Point ledger model.
- Daily reward claim flow.
- Idempotency conflict handling.
- Smoke tests for wallet and daily rewards.

### Horse Racing

- Racing schema, seed data, and table config.
- Fixed 4-minute race cycle.
- Multiple bet types: win, place, quinella, exacta, quinella place, trio, trifecta.
- Deterministic per-tick race simulation with overtakes.
- Server `RACE_TICK` broadcast at table tick interval.
- Server `PRESTART_TICK` broadcast during the final five seconds before race start.
- 25-second server race movement window with 35-second result display.
- Today-based race history and horse statistics APIs.

### Blackjack And Baccarat

- Built as realtime tables on the same wallet, ledger, and socket infrastructure as BK Derby.
- Switched off by default on 2026-10-01; the server code, tests, tables, and migrations remain in the repository.
- Back since 2026-12-05 as single-player tables on the device, with the same rules, table screens, and pacing (see the 2026-12-05 entry below). The switch now gates only their server versions.
- Their milestone and troubleshooting entries moved to `docs/archive/card-games/ENGINEERING_LOG_CARD_GAMES.md`.

### Future Game Specs

- Boxing backend spec with server-authoritative broadcast model.

## Troubleshooting And Corrections

### Shared Package Dev Runtime

Problem:

- Game-server dev runtime failed when importing shared package source files because source-watch mode expected `.js` re-export shims.

Correction:

- Added matching source shim coverage so `@bk-games/shared` can be imported in local dev/watch mode.

### Racing Tick Authority

Problem:

- The racing gateway had a `RACE_TICK` event, but the emit path was tied to a 5-second lifecycle scheduler.
- That meant the event existed, but the game was not truly broadcasting live authoritative ticks at the table tick interval.

Correction:

- Added an independent race tick loop during `RUNNING`.
- The game server now emits `RACE_TICK` at the table `tickIntervalMs`.
- Main racing timing was aligned so the server source of truth matches the intended faster visual pace.

Lesson:

- A socket event name is not the same thing as a server-authoritative realtime loop.
- Completion criteria must include producer cadence, two-client synchronization, and settlement consistency.

### Racing Countdown Gap

Problem:

- The frontend countdown used `scheduledStartAt`, but the backend only started `RACE_TICK` after the 5-second lifecycle scheduler observed `RUNNING`.
- This could leave a visible gap after countdown reached zero.

Correction:

- Added a server-side `PRESTART_TICK` event for the final five seconds before `scheduledStartAt`.
- The prestart timer now advances the race to `RUNNING` immediately when remaining time reaches zero, emits `TABLE_STATE`, and starts the first `RACE_TICK` without waiting for the scheduler fallback.

### Racing Ticket History API

Problem:

- The frontend could only display tickets from local React state and the current socket session's `BET_PLACED` events.
- After leaving and re-entering the BK Derby page, the persisted user ticket history had no backend read path.

Correction:

- Added authenticated `GET /racing/bets?tableId=main&limit=20`.
- The endpoint requires a verified game token and returns only the current user's persisted racing bets, race number, table code, point amounts, status, settlement timestamp, and ordered selections.
- The API returns the existing persisted `PLACED` status for open tickets instead of inventing a new `PENDING` status.

### Orchestrator Protocol Enforcement

Problem:

- The active Codex orchestration workflow was documented in `docs/17_ORCHESTRATOR_PROTOCOL.md` and thread prompts, but not enforced by `AGENTS.md`.

Correction:

- `AGENTS.md` now references `docs/17_ORCHESTRATOR_PROTOCOL.md` for Work Orders, Gate Review, Orchestrator/Worker/Updater roles, callbacks, and Board Event ownership.
- Worker threads must not update the board directly; the Orchestrator owns Board Events to the Updater thread.
- `.orchestrator/` remains an operational board artifact and requires explicit approval before being included in public Git history.

### Dev Server Runtime Ownership (Superseded)

Problem:

- Development server start/stop/restart touches shared local resources: ports, PIDs, terminal processes, logs, browser QA, and backend health.
- Letting individual worker threads stop or kill shared dev servers can interfere with other active work.

Earlier correction, now superseded:

- `AGENTS.md` and `docs/17_ORCHESTRATOR_PROTOCOL.md` briefly defined a Runtime Manager role.
- This was replaced by the manual-operation rule below because runtime thread delegation created too much overhead.
- Runtime state and logs are local-only `.orchestrator/` artifacts unless explicitly approved for public Git.

### Dev Server Manual Operation

Problem:

- Even delegated dev server start/stop/restart adds too much orchestration overhead for the current workflow.

Correction:

- Dev server start/stop/restart is now user-operated.
- Runtime Helper is a user-owned thread. Orchestrator, Worker, and Updater threads must not send messages to it.
- Agents and worker threads may request that the user start, restart, or inspect a server, but must not start, stop, restart, kill, or message the Runtime Helper thread without explicit user instruction.
- `runtime-state` is treated as an observation record, not process ownership.

### Orchestration Default Mode Toggle

Correction:

- Updated `AGENTS.md` so orchestration is no longer forced by default.
- The default mode is now `Direct Agent Mode` with `ORCHESTRATION_MODE: off`.
- Work Order dispatch, Board Events, and worker/updater thread messages now require an explicit user request or one-off `$issue-ticket` / `$dispatch-ticket` invocation.
- The user can later re-enable or disable orchestration with explicit mode commands.

### Orchestration Rules Archived Locally

Correction:

- Removed the orchestration-specific operating sections from `AGENTS.md` so deployment-adjacent agent work follows direct repository rules only.
- Kept normal safeguards for scope reporting, shared file edits, explicit pathspec staging, commits, and manual dev server control.
- Archived the previous orchestration rule snapshot, protocol document, board/runtime artifacts, local ticket skills, and local runtime-helper skill into `private/orchestration-archive/`, which remains local-only and ignored by Git.
- Removed the active project-local orchestration skills and public orchestration protocol document from the repository tree after archiving them.

### BK Derby Demo Cadence

Correction:

- Shortened the main BK Derby table seed timing from a 4-minute cycle to a 2-minute demo-friendly cycle.
- New main timing: 30 seconds betting, 30 seconds pre-start betting lock/countdown, and 60 seconds race/result display.
- Kept race distance, 100ms tick cadence, bet types, odds, wallet, settlement, socket contract, and race simulation behavior unchanged.

### Backend Deployment Readiness

Correction:

- Updated the game-server bootstrap to support PaaS-provided `PORT` values while keeping `GAME_SERVER_PORT` as an explicit override.
- Production game-server host now defaults to `0.0.0.0`; local development still defaults to `localhost`.
- Fixed the production start script to point at the actual Nest build output, `dist/src/main.js`.
- Added `railway.json` so Railway deploys the monorepo backend with the intended game-server build/start commands and `/health` health check.
- Cleaned the example game-server URL to use the base backend URL without a Socket.IO namespace suffix.
- Added a backend deployment checklist covering required secrets, production environment variables, DB migration/seed order, build/start commands, health checks, and MVP scaling limits.

### Local Tailscale Dev Origin

Correction:

- Added the local Tailscale host to Next.js `allowedDevOrigins` so Next dev resources are not blocked when the web app is opened through the Tailscale IP.
- Expanded Better Auth trusted origins in non-production development to allow `localhost`, `127.0.0.1`, and the local Tailscale web origin.
- Kept production trusted origins constrained to configured deployment URLs.

### Agent Guide Refresh

Correction:

- Replaced the repository agent guide with a concise English version focused on the current repository map, task-specific source routing, executable validation commands, and completion criteria.
- Reclassified `docs/10_FIRST_TASKS.md` as historical setup guidance and added routing for the then-current Blackjack, Baccarat, horse racing, boxing, deployment, and Next.js PPR documentation. The Blackjack and Baccarat routes were later replaced by one archive pointer (see the 2026-10-01 entry).
- Preserved the repository's critical wallet, settlement, socket privacy, explicit Git staging, commit, and manual dev-server ownership safeguards while removing repeated templates and obsolete orchestration-era ceremony.

### Lineup Narrowed To BK Derby (2026-10-01)

Correction:

- Narrowed the product lineup to BK Derby. Blackjack and Baccarat are now switched off by default behind a single server-side switch, `CARD_GAMES_ENABLED`, which enables them only when set to exactly `true`.
- With the switch off, the game server does not load the card game modules, the data layer refuses blackjack and baccarat entry points before touching the database, and the web app answers the card game routes, admin table API, and card image assets with 404 and lists only BK Derby.
- Kept the card game source, unit tests, table definitions, and migrations so the games can be revived; wallet, ledger, settlement, socket contract, and racing behavior were not changed.
- Moved the card game specs and log entries to `docs/archive/card-games/`, with `00_INDEX.md` as the revival runbook, and tagged the last all-games commit as `archive/card-games-2026-10-01`.

### BK Derby Goes Single-Player (2026-12-04)

Problem:

- BK Derby's shared race table needed a long-running NestJS Socket.IO server, so the game could not run serverless. On Render's free plan, that server slept after 15 idle minutes and took about a minute to wake.
- The race seed was derived from the race id and number, so anyone could compute a result before the race.

Correction:

- Turned BK Derby into a single-player game. Each player gets a private racing table (`racing_tables.owner_user_id`), fills a slip of up to ten tickets, and starts races whenever they like.
- Moved racing into Next.js route handlers under `/api/racing/solo`, so BK Derby runs on Vercel and PostgreSQL alone. The game server now serves only the card games, which stay off by default.
- A start places every ticket, draws a seed from `node:crypto` only after the tickets are locked, runs the shared deterministic simulation, and settles, all in one database transaction. A retried start with the same `commandId` returns the same race (`racing_races.start_command_id`, migration `0011`); the same id with different tickets is refused.
- The browser replays the race from the returned seed on a 100 ms clock aligned to the server time. It holds the payout and ticket results back until the last horse crosses the line on screen, and race history leaves the race out until then, so a reload mid-race resumes the replay instead of spoiling the result.
- Guests, and players who start with an empty slip, run practice races in the browser without points.
- Removed the racing gateway, scheduler, runner, tick broadcast, the `/racing` socket contract, and their smoke scripts, and added `smoke:racing-solo`. Wallet and ledger rules, ticket types, multipliers, and per-ticket stake limits are unchanged. The multiplayer build is in the git history up to `da6a4dc`.

Lesson:

- Once no other player shares the race, the server no longer needs to own a clock. Deciding the result in the start request and letting the client replay a deterministic simulation keeps the server authoritative without a long-running process.

### BK Derby Moves Onto The Device (2026-12-04)

Problem:

- The goal was a game to install and play alone for a few minutes a day with free daily points. Accounts, a database, and a server stood between the player and the first race, and every race needed the network.

Correction:

- Moved the race start onto the device. `packages/shared/src/racing-local.ts` is a pure engine over a stored state: it checks the slip with the same order and error codes as the HTTP API, draws the seed only after the tickets are fixed, settles with the ticket rules now shared in `packages/shared/src/racing-tickets.ts`, and returns the same response types, so the race screen barely changed.
- `apps/web/src/lib/bk-derby-local.ts` keeps the state in `localStorage` and applies each change once inside a Web Lock, so tabs cannot double-spend. Starts stay idempotent by `commandId`, and a refused slip changes nothing.
- Removed sign-in from the UI (`/auth` redirects to `/`). The daily reward of 1,000 points per Korea-time day is claimed on the device. Better Auth, the server wallet, and the server BK Derby stay in the code, dormant.
- Made the database client and Better Auth lazy, and moved session reads behind `getRequestSession()`, which reads the request headers first. Vercel preview builds had failed without `DATABASE_URL` and `BETTER_AUTH_SECRET`; now every deployment builds and serves the full game with no environment variables.
- Made the app an installable PWA: a manifest, icons, and a hand-written service worker that caches the pages with every `/_next` file they reference plus the racing art and audio, so BK Derby plays offline. A page is cached only together with its files, page loads go network first with a three-second fallback, each build gets its own cache through a versioned worker URL, and audio ranges are cut from the cached file for Safari.

Lesson:

- A free-points solo game has nothing to protect from its own player. Dropping server authority there removed accounts, the database, and the network from the play loop, while the shared engine kept the rules, idempotency, and all-or-nothing starts. The trade-off is that points live and die with the browser's storage.

### Blackjack And Baccarat Move Onto The Device (2026-12-05)

Problem:

- Blackjack and baccarat were realtime multiplayer tables on the NestJS game server, behind sign-in and switched off since 2026-10-01. Bringing them back to the install-and-play-alone app meant running them without an account, a database, or a server, while keeping how they played: the rules, the table screens, and the pacing of every card.

Correction:

- Added pure table engines, `packages/shared/src/blackjack-local.ts` and `packages/shared/src/baccarat-local.ts`, that deal and pay with the existing `packages/game-engine` rules and answer in the game server's socket-contract types. The table screens kept their server-era components; a hook replaced the socket on each page.
- Every phase the server's timers ran now happens inside the command that starts it: the blackjack deal, the dealer's turn and settlement after the last decision, and the whole baccarat round. The stored table rests only between rounds or on a player decision, so closing the page never strands a bet. The command also returns every update the server would have sent, each with its time, and `apps/web/src/lib/step-player.ts` replays them at the server's pace: 650 ms per dealt card and 750 ms per dealer step in blackjack, 1.5 seconds per baccarat reveal.
- Where the server waited for other players, the solo table waits for the player: blackjack has a Deal button in place of the betting timer and no turn timer, and placing a baccarat bet deals the round. A baccarat round can also be dealt without a bet, to follow the roads.
- Moved every game into one device document, `bk-games:device:v1` (`packages/shared/src/device-local.ts`, `apps/web/src/lib/device-store.ts`), with one balance and one daily reward. BK Derby's earlier document carries over on the first read and is removed on the first write. Each change still runs once inside a Web Lock, so a bet and the points it spends are always saved together.
- Opened `/blackjack` and `/baccarat` to everyone and listed all three games on the lobby. `CARD_GAMES_ENABLED` now gates only the card games' server side, and the proxy covers just the blackjack admin API. The service worker caches both tables and the 52 card faces, so they play offline.
- Removed the web app's Socket.IO client and the tables' sign-in entry. The server versions stay in the repository, and their web code can be restored from `7cba3da`.
- Added `packages/game-engine` as a dependency of `packages/shared`, and replaced BigInt literals with `BigInt()` calls in code the web app compiles, since it targets ES2017.
- Kept `packages/game-engine` in the Vercel upload. `.vercelignore` had left it out while only the game server used it, so the first preview build failed with `Can't resolve '@bk-games/game-engine'`.

Lesson:

- A realtime table's timers exist to coordinate players. Alone, the same rules can run straight to the next decision, and replaying the server's own updates on its schedule keeps the feel of the table with no clock anywhere but the screen.
- `.vercelignore` decides which workspace packages the deployed app can import. When a package the app ships gains a dependency, check that the upload still keeps it.

### BK Derby Countdown And Result Board On Phones (2026-12-07)

Problem:

- The soundtrack is timed to start 14 seconds before the gates open, which the server table covered with its betting countdown. The single-player start counted down only five seconds, so every race cut the first nine seconds of the intro.
- On a phone the result board covered almost half of the track as soon as the winner crossed, hiding the race for second and third that place tickets depend on, and it stayed over the gate until the next race started.

Correction:

- The on-device countdown is now ten seconds, shown on the track, and the soundtrack plays at 1.4x with its pitch kept: the 14-second intro fills the countdown, the race theme still lands on the start, and the race keeps the same tempo.
- On a phone the board waits until the last horse is in, and the status bar shows the first three finishers meanwhile. On every screen the board now belongs to the race on screen: it stays through the result and is gone before the next race.

Lesson:

- A solo flow inherits timings that a shared schedule used to hide, like a soundtrack lead that ran under the betting countdown. Walking every phase at phone size catches what a desktop check misses.

### Blackjack And Baccarat Hidden (2026-12-07)

Problem:

- Played on the device, blackjack and baccarat held attention less than BK Derby, yet the lobby billed all three games equally.

Correction:

- The lobby lists only BK Derby: the two tables are marked `hidden` in `apps/web/src/app/_home/game-list.tsx`, and the lobby's loading skeleton draws one card.
- `apps/web/next.config.ts` redirects `/blackjack` and `/baccarat` to the lobby, as it does `/auth`.
- `apps/web/public/sw.js` no longer caches their pages or the 52 card faces at install.
- The tables, their engines and tests, and the dormant server versions stay in the code. A blackjack bet left down, or a hand left waiting on a decision, stays on the device until the table returns; baccarat settles each round inside its command, so it holds no points.

Lesson:

- A page the service worker caches at install must answer 200: once a page redirects, every new install fails. Hiding a page means taking it out of `SHELL_PAGES` as well.

### BK Derby Quick Start (2026-12-07)

Problem:

- The ten-second countdown carries the soundtrack's intro, but it also makes every race wait ten seconds, which a player starting race after race may not want.
- The whole soundtrack played at 1.4x, the intro's pace, so the race theme ran faster than it needed to once the gates opened.

Correction:

- A Countdown toggle by the start button picks ten seconds or three. The choice is a setting for the browser, in its own storage key (`bk-games:bk-derby:countdown`), apart from the device document.
- The on-device engine takes the countdown as a start option, not as part of the HTTP start request, and each race stores the `prestartMs` it was started with. The race screen reads the countdown from the race, so a reload mid-countdown, a retried start, and races from before the toggle all replay the way they started.
- The quick countdown sounds start beeps made with Web Audio, three short low ones and a long high one as the gates open, and the soundtrack comes in at its race theme. Over the ten-second countdown the intro still plays at 1.4x so the theme lands on the start; from the start the soundtrack plays at 1.2x.

Lesson:

- Keep the timing a replay depends on with the race, not in a screen constant: then a new option, or a new default, never misreads the races already stored.

### BK Underground Fight Nights (2026-12-07)

Problem:

- A second game was wanted where reading the competitors pays off: an underground fight league whose fighters hide their stats and traits, where upsets happen, and where the odds follow only what a spectator can see.

Correction:

- `packages/game-engine/src/underground` holds 40 fictional fighters with hidden stats and traits (some fight nothing like they look), a seeded bout simulation that hands out only a public timeline of strikes, knockdowns, and stumbles, never HP, and an Elo league with matchmaking, records, and odds with no house margin.
- `packages/shared/src/underground-local.ts` runs five bouts a night on the device. One slip picks one to five winners and pays the product of their odds only if every pick wins. The night settles when it starts, the screen replays every bout from the seed and holds each result back until it happens on screen, and the device keeps the latest 30 nights, every bout replayable.
- `/underground` has the fight card and slip, a live arena with a ring switcher and Korean commentary, the results, the 40-fighter roster, and the history. The flags come from flag-icons (MIT). The lobby lists it beside BK Derby, and the service worker caches it and the flags.
- The design and the backlog (highlight reels of 20 seconds or less) are in `docs/22_BK_UNDERGROUND_DESIGN.md`.

Lesson:

- Odds priced from Elo ratings on the ratings' own scale came out overconfident: records carry luck, so favourites were too short and underdogs too long, and backing every underdog returned about 106% of the stakes over 100,000 simulated bouts. Reading the rating gap on a wider scale brought both sides to about 100%. Check a "no house margin" price against simulated play, not just against its formula.

### BK Underground Combos And Knockouts (2026-12-07)

Problem:

- Playing the first version felt slow: more than half the bouts (54%) went to the judges, only 29% ended by KO, and fighters threw one punch at a time, so nothing like a one-two ever happened.

Correction:

- The engine (now `underground-engine-v2`) throws combos of two to four punches, adds the uppercut, opens the guard and adds damage with every punch that lands in a row, lets a combo's last power punch drop a fighter, and makes a count harder to beat. Over 40,000 league bouts, 51% end by KO and 32% go the distance, with 3.6 landed combos a bout.
- The arena shows a hit counter that drives the other fighter back, an uppercut pose, and commentary that calls each combo once and names the one that ends in a knockdown. Nights played before the change keep their results but no longer replay.
- The favourite still wins 63% of priced bouts, and the odds scale needed no change: backing every favourite or every underdog still returns about the stake.

Lesson:

- Fair odds and a balanced roster do not make a bout fun to watch. Measure how bouts play from the public timeline, how they end, when, and how often punches come in combinations, beside the fairness numbers.

### BK BMX Races (2026-12-07)

Problem:

- A BMX race prototype built on claude.ai, with eight riders, jumps, berms, crashes, and a broadcast-style canvas, was a standalone page with its own 10,000 practice points and odds worked out while the page loaded. To join the lineup it had to spend the shared device points, settle like the other on-device games, and hold its result back until the race ends on screen.

Correction:

- `packages/game-engine/src/bmx` ports the prototype's race model unchanged: a 380 m track with four jumps and three berms, eight riders with public stats, and a seeded 60 Hz simulation in which riders case and overshoot landings, wash out, tangle in the berms, and crash, and a crash in front can bring down the riders behind. Over 400 practice races it matches the prototype's numbers, about 18.7 mistakes and 4.2 crashes a race.
- Fixed win odds come from those 400 seeded practice races: 90% of each rider's fair price, rounded down to a tenth, from x4.1 to x11.6. The counts are pinned in code, and a test runs the races again and fails if one win or crash moves, so the odds cannot drift from the model.
- `packages/shared/src/bmx-local.ts` takes one win bet per race on the shared device wallet (100 to 1,000 points, or a pick for nothing), draws the seed only after the bet is checked, runs and settles the race, and stores it under the device document's new `bmx` key. The device keeps the latest 30 races.
- A playback plan worked out from the race and the rider backed sets the gate call, the slow motion on big crashes and photo finishes, and the fast-forward after the podium. The start stores when the last rider will be in on screen, and the screen holds the result and the payout until then, or until the player skips ahead.
- `/bmx` draws the race on a canvas with a crash camera, Korean commentary, and Web Audio sound, in the light theme with Barlow Condensed served by `next/font`. The lobby lists it as the third game, and the service worker caches it for offline play. The design is in `docs/23_BK_BMX_DESIGN.md`.

Lesson:

- Slow motion and fast-forward move the moment the finish appears on screen, so the reveal time has to come from the same plan the screen plays, worked out once when the race starts. An odds table counted from simulation stays honest only while a test recounts it against the model.

### BK Slalom Duels (2026-12-08)

Problem:

- The next game was to be a snowboard parallel giant slalom with no rider entries and fixed odds of x1.97 on both sides. With fixed odds a side is a free bet as soon as it wins more than 50.76% of races, and an imbalance that size comes from small details: who moves first in a step, who gets a tie, whether the two courses are truly identical, floating-point drift. BK Underground had already shown that odds that are fair on paper can pay one side 106% in simulation.

Correction:

- The 50:50 is structural rather than tuned. `packages/game-engine/src/slalom` races riders A and B, the same model with the same numbers, and the seed's last hex digit, which the race never reads, decides whether A takes the red course or the blue one. The race runs in the red course's frame and the rider on blue is mirrored at the end, so the colour can never change the race. Every roll hashes the seed, the rider, the gate, and what it decides, so one rider's mistake never moves the other's luck. Red's chance is exactly half whatever the model favours, and a test checks that flipping the last digit swaps only the colours, frame by frame.
- The race is a 60 Hz model of 20 gates over 420 m: start reactions, the day's form, a line judged at every gate (clean, late, edge catch, fall, or a missed gate and a DSQ), and pressure that makes the rider behind faster and more error-prone. Over 10,000 practice races red wins 50.50%, 18.6% are decided by 0.10 s or less and 43.1% by 0.30 s, the lead changes after the splits in 43.6%, 14.9% are won from behind at gate 15, 13.7% have a fall, and 2.9% a DSQ or DNF, around a median winning time of 25.00 s. A test reruns the 10,000 races in about three seconds.
- `packages/shared/src/slalom-local.ts` takes one bet a race on a side, 100 to 1,000 points or a pick for nothing, draws the seed only after the bet is checked, runs and settles the race at x1.97, and stores it under the device document's new `slalom` key with the latest 30 races. The playback plan (a three-second start signal, slow motion on falls and photo finishes, fast-forward after a DSQ) fixes when the winner crosses the line on screen, and the result, the payout, and the race's dot in the recent-results strip wait for that moment.
- `/slalom` draws the duel on a canvas with a chase camera, split times, English callouts, Korean commentary, and Web Audio sound, and shows the last 20 races with the current streak. The lobby lists it as the fourth game, and the service worker caches it for offline play. The design is in `docs/24_BK_SLALOM_DESIGN.md`.

Lesson:

- When the odds are fixed and the game should be even, make the evenness a property of the setup instead of a number to tune: let the seed draw which identical rider takes which side, keep that draw out of the race, and test that flipping it changes nothing but the colours.

### Winnings Held Until Shown (2026-12-08)

Problem:

- BK Derby, BK Underground, BK BMX, and BK Slalom settle a bet when it starts and credit the shared balance at once, and only the game's own page left a payout out of its balance until the result appeared on screen. Opening the lobby or another game mid-race showed the settled balance and gave the result away, and a bet there could already spend the winnings.

Correction:

- Each of those games' modules says which of its winnings are still held and until when, by exactly its screen's reveal rule: BK Derby's winning tickets until the last horse crosses the line, a BK Underground slip until it is decided on screen, a BK BMX or BK Slalom bet until its result goes up. Skipping ahead ends the hold.
- `device-local.ts` adds them up (`getDeviceLocalHeldWinnings`, with one game left out on request) and gives the balance to show (`getDeviceLocalShownBalance`). The lobby shows it; each game page shows its own screen-synced balance less the other games' held winnings, and reads again when the first of them is shown or another tab changes the device.
- Every spend, BK Derby's slips and tipster picks and the other games' bets, takes the held amount and is refused with `INSUFFICIENT_BALANCE` when it is more than the balance less it. No points move, a retried command still returns what it made, and blackjack and baccarat are unchanged.

Lesson:

- A result one screen hides is still given away by every other screen that shows its effect. When outcomes are decided before they are shown, keep what is hidden in the shared code that knows each game's reveal moment, and let spending follow the same rule as the balance on screen.

### Parallel Slalom Courses (2026-12-08)

Problem:

- BK Slalom set its two courses as mirror images, so the riders turned towards each other and apart again. A parallel event sets both courses the same way side by side, and its riders turn the same way at the same moment.

Correction:

- BLUE's course is now RED's moved 12 m to the right (`getSlalomCourseX` replaces `mirrorSlalomX`): the same gates and ideal line, and the rider on BLUE keeps RED-frame heading and turn instead of having them flipped. The race still runs in RED's frame, so no result, odds, or the 50:50 changes; a stored race replays the same, on parallel courses.
- The fence easing now holds a rider inside both sides of the lane, since RED's inner side is where BLUE's fence stands once the run is moved across. The lobby card's art was regenerated with the blue course and rider set the same way as red's.

Lesson:

- When two copies of a course must be fair, check which symmetry the real sport uses before picking one: a mirror and a translation are both fair, but only one looks right.

### Slalom Snow Stops With The Replay (2026-12-08)

Problem:

- When a BK Slalom replay stopped, the screen held its last frame but kept the clock for the moving parts running, so the winner went on celebrating. The snow off the boards ran on that clock too, and a winner held in the middle of the skid stop kept throwing snow for as long as the result stayed up, as did a race skipped to its result. The board sound already stopped with the replay.
- Before the stop, too, the winner threw a growing skid-stop spray while already celebrating, at its biggest just as the replay stopped.

Correction:

- The stage now tells the renderer how long the replay has been stopped. The spray fades out over 0.4 s and no more is drawn, and a rider held in a wobble holds still. The celebration and the judges' flags keep moving.
- The winner celebrates instead of skidding to a stop, so their board throws no snow once across the line; the other rider's skid stop still throws it. Neither the race nor its recorded frames changed.

Lesson:

- When a replay holds its last frame, every animation still running on a clock has to say whether it comes from the riding, which stops, or from the people, who go on.

### Slalom Photo-Finish Review (2026-12-08)

Problem:

- A BK Slalom race decided by a whisker gave its result away the moment the first board crossed the line: the finish board lit the winner's time and gold 1, the horn and the big cheer went off, the winner began to celebrate, and the 중계 printed both finish lines, while the two riders were still too close to tell apart. A close finish should stay open until a photo settles it, and the photo should be there to look at frame by frame; a dead heat to the 1/1000 s that just named a winner beside two equal times read as rigged.

Correction:

- `planSlalomPlayback` sends a race decided at the line by less than 0.05 s, a dead heat included (`hasSlalomPhotoReview`, 9.53% of 10,000 practice races), to a 4-second review once the replay stops. `reviewWall` is the replay's stop, and `decidedWall`, when the result is in on screen, moves to the review's end; the replay itself plays and stops as before. The device's `finishedAt` follows `decidedWall`, so the result, the held winnings, and the recent-results strip wait for the review. The start signal to the result now averages 28.72 s instead of 28.16 s.
- Until then only the photo itself shows who reached the line first; nothing else names the winner: both finish-board cells read PHOTO, the clock stops on the first time without saying whose, the 중계 holds both finish lines back, both riders skid to a stop, and the horn and the big cheer wait. With the result the winner's celebration blends in over 0.6 s, and the verdict fades out before the result board comes up rather than under it.
- Once the result is in, a reviewed race reads to the 1/1000 s on the finish board, the result board, the 중계, and the race card, as the photo did; read on hundredths, a 0.005 s photo turned into +0.01 as soon as the panel went. Only a reviewed race carries PHOTO FINISH (the callout in its slow motion, the result board's badge) and the 중계's 사진 판정 wording: a close finish of 0.05 to 0.15 s keeps its slow motion but no longer promises a photo it never shows.
- A race stored before the review existed has its `finishedAt` at the crossing. If it is still running when the new screen opens it, it plays without the review, so its result never shows after the strip and the balance already have it.
- `slalom-photo.ts` builds the review from the recorded frames: RED's and BLUE's finish lines side by side at the same race time, 12 to 14 steps from just before the first board reaches the line to just after the second, each stamped to 1/1000 s, then the decisive frame with the gap the other board is short by. Each crossing is found by bisection on the frames, and each crop draws its line where the board's tip touches it at that instant, so the photo agrees with the official time: over all 953 reviews the frames' crossings land within 0.5 ms of it, in the same order wherever the times differ. A skipped race never shows the review, a replay shows it again, and reduced motion shows only the decisive frame.

Lesson:

- Hiding a close result means holding back everything on screen that reacts to the winner, the board, the clock, the feed, the sound, and the riders, until one shared moment, and the evidence shown then has to come from the same frames and the same instant as the official time, or the photo and the clock will disagree. Once the photo has spoken, every number after it has to read the race the way the photo did, and a label that names the photo belongs only where the photo is shown.

### Slalom v2 Race Model: Speed, Turns, and Close Racing (2026-12-08)

Problem:

- BK Slalom looked slow next to a real parallel giant slalom: the riders averaged about 60 km/h and held a near-steady speed through every gate, so a turn read as a wiggle rather than a brake and a drive. The lead changed between splits in only 44% of races, 0.10 s finishes were under one race in five, and a rider's day form (±1% speed) often decided the race from the top. Speeding the playback up was not the answer; the riders themselves had to go faster and the corners had to bite.
- A dead heat to the 1/1000 s went to rider A by rule, even when the frames showed the other board on the line first.

Correction:

- `slalom-v2` raises the section top speeds (about 83 km/h on the steep top, 77 in the middle, 84 on the bottom steep) and adds a turn rhythm: each turn scrubs speed from 5 m before the pole to 4 m after it and drives it back down to the next turn, both in proportion to u^2, so a turn takes the same share of the speed at any pace. Each turn's sharpness is rolled per rider and gate (1 ± 0.53 times an average turn), so a sharper turn carries speed out and a scrappy one costs it. The speed swings about 16% within a turn, peaks over 90 km/h driving out of the bottom turns (race peak median about 94 km/h), and the winning time median is 20.50 s (about 74 km/h).
- Day form shrinks to ±0.2%, the clean-line speed kick goes, and the pressure rule becomes a chase: a rider more than 0.02 s behind at the last gate rides faster the further back they are, up to 3.5% more top speed flat out from 0.08 s, with mistakes up to 1.5 times as likely. Over 10,000 practice races the lead changes between splits in 69.00% of races (was 43.64%), the rider behind at gate 15 wins 29.20% (was 14.90%), 30.25% finish within 0.10 s (was 18.59%), and 16.35% within 0.05 s. Falls (13.54%) and riders out (2.77%) stay as they were, and RED still wins 50.29% by the course draw.
- The first board across the line wins even when both times read the same to the 1/1000 s: the winner compares the exact crossings, so the photo-finish review always shows the winner reaching the line first. Only an exact tie would go to A. The 14 dead heats in the practice races split 8 to A and 6 to B, and the decisive frame now marks how far short the other board is in centimetres, since the time gap reads +0.000.
- The photo-finish slow motion uses the review's 0.05 s threshold (`photoGap`), so a PHOTO FINISH always comes with the photo. The start signal to the result averages 24.58 s (was 28.72 s), with the review on about one race in six. The carve sound's top speed follows the new peak.
- The version bump retires every stored race from before the photo-finish review: those now show their stored result, so the screen's guard for a pre-review record playing without its review is gone.

Lesson:

- A sense of speed is not the playback rate: it comes from speed that changes, slow into the pole and fast out of it, and close racing comes from many small swings both riders can win or lose rather than one big difference set at the start.

### Slalom Sense of Speed (2026-12-08)

Problem:

- `slalom-v2` gave the BK Slalom riders their speed and their turns, but the screen hardly showed either. The groomed corduroy and the worn grooves run down the fall line, the way the camera moves, so at 90 km/h the slope itself barely seemed to move; a brake into a pole and the drive out of it could only be read from the riders' spacing. In a close race the camera sat on the leader, so a rider a few metres behind slid under the clock and split plates, and the boards' hiss was the only sound of speed.
- The first version's framing camera made the view whip: it moved the leader down or back up the view as fast as the gap behind them changed, with nothing to bound it against the riders' speed, so after a fall, an edge catch, a DSQ or a DNF the view crawled at 2 to 3 m/s and then swept on at up to 79 m/s, more than 1.25 times the faster rider's speed in 76 of 300 practice races (3.2 times at worst). It also kept the rider behind clear of the split plate even while no plate was up. The streaks and the snow in the air vanished in two frames when the replay stopped, the slapped pole's wobble was drawn only on the side toward the panel, the speed chip widened by 4 px at 100 km/h, and the readout went blank half a second before a missed gate's DSQ call.

Correction:

- The lane labels under the course read each rider's speed in km/h like a broadcast: the race's speed down the fall line, averaged over the last 0.2 s of race time and read 8 times a second, so it steps from about 75 km/h round a gate to about 87 out of it (93 at a rider's best, as a median) without flickering. It goes blank during the start signal, while a rider is down, once a rider is called out (a rider who missed a gate reads on as they pull up, until the call), past the line, and once the replay stops. In a race going to a photo-finish review both go blank together as its slow motion begins, so neither the speeds at the line nor which readout goes first gives the winner away. The chip is as wide as three digits and its unit's own box, so it never changes width. On phones narrower than 360 px a label with 내 픽 and its chip ran past the edge of the view (and into the other label at 280 px), so there the chip stands on its own plate over the label.
- The camera frames close racing from a track worked out once per race and screen size from the recorded frames: at each frame it wants the leader at 38% of the view, or lower (at most 56%) to keep the board of a close rider behind 2.2 m clear of the clock row, or of a split plate from 0.9 s before one shows until it goes; only riders both riding or across the line are framed together, and past what fits the view goes back to the leader alone over 8 m of gap. The leader moves down the view at most a quarter of the faster rider's speed and back up at most a fifth (counted from at least 8 m/s), and the track is averaged over 0.3 s of race time. Each step is limited by the slowest the faster rider gets over the 0.3 s that step is averaged into, so a limit set while a rider was fast never carries into frames where both have braked: taken from each step's own speed, an edge catch beside a wobbling rider let the view run at 1.36 times the faster rider. Before the result, in 3,000 practice races with slow motion included, no frame with the faster rider over 5 m/s runs the view faster than 1.25 times that rider (1.2 at worst). Over 300 practice races a rider 0.2 to 0.4 s behind is under the HUD for 0.2% of the time instead of 49%.
- Known limit: on a phone held sideways the stage is taller than the screen (an existing page layout), so a leader the framing lowers sits below the fold in about 9% of frames before the result, against about 6% with a camera on the leader alone.
- The snow shows the speed. Grains fixed on the slope are smeared into streaks by how far the view moved over a 1/30 s shutter, fainter the longer they are so they never read as rain, and a few flakes in three layers between the camera and the slope slide past 1.35 to 2.5 times as fast as the ground. Speed lines trail a rider above 72 km/h along their path, the scrub through a gate throws a fan of snow off the board's outside edge, trailing back along the slide and drawn without an outline, and a panel the rider's shoulder slaps bends, wobbles both ways for about 0.4 s (held short by the taut panel on the far side), and throws a puff of snow, timed from when that rider's board passed the pole. Once the replay stops the shutter keeps its last opening and all of it fades with the spray over 0.4 s; none of it is drawn for a race skipped to its result, all of it slows with the slow motion, and reduced motion drops the flakes, the puffs, and the panels' wobble.
- A wind layer rises and brightens with the riders' path speed and drops in slow motion, and the boards' hiss swells on the drive out of a turn and takes on a scrape through the scrub.
- Everything here comes from the recorded frames at the race time on screen, so a replay or a reload shows it exactly the same at any frame rate. The speed lines and the scrub's fan follow the board's own heading rather than the pose blend over a change of state, which runs from the screen frame that first showed the change: drawn by the blend, they differed for about 0.25 s after one between a live run, its replay, and a jump in time, as the rider and the snow off the board still do. Neither the race, its frames, nor the playback plan changed. A camera that lagged the leader by their speed, to show the brake and the drive as a surge, was tried and dropped: it swung the view's own speed about three times as much as the riders' and made the streaks longest just as a rider braked.
- Drawing a frame at 390x844 CSS px and DPR 2 (seeds 0 and 258, every 1/60 s, three passes, the middle of three runs) went from a median 2.57 ms (p95 4.40 ms) to 2.93 ms (p95 4.71 ms). An early version took 3.90 ms, about 1 ms of it the grains as stroked lines; filling each grain as a small rectangle in two shades, in about a third of the cells, brought it down.

Lesson:

- Speed reads from what the camera passes, not from the camera: snow and gates that stay put while the view sweeps over them, and a number that drops into every turn and climbs out of it. A camera that changes what it frames must bound how fast it changes it against the riders' own speed, or every fall turns into a whip; working the framing out once over the race's frames gives that bound and still plays the same on every replay.

### Slalom Speeds to Scale (2026-12-09)

Problem:

- BK Slalom's speed readout gave the engine's speed as it was: about 75 km/h round a gate and 87 out of it, a rider's best at 93 as a median and up to 99. Real parallel giant slalom is slower than that, so the numbers read as unreal, while the length of a race (about 20.5 s to the line) and how fast it moves on screen were right. The engine's course is 420 m; at that length and time the speeds cannot come down without the course reading shorter.

Correction:

- The screen reads the course to scale: one engine metre is 0.75 real metres (`SLALOM_REAL_SCALE` in `apps/web/src/app/slalom/slalom-motion.ts`), so it is a 315 m course run in about 20.5 s. The readout steps from about 56 km/h round a gate to about 65 out of it (58 to 67 on the bottom steep and the finish pitch), a rider's best is 70 km/h as a median (95% 72, at most 74), and a race averages about 55 km/h. A dead heat's centimetres in the photo-finish review use the same scale.
- Only the numbers read out changed. The race, its frames and times, the odds, the camera, the snow, and the sound, all worked in engine metres, are as they were. The design document still measures the course in engine metres and gives the real figures to the scale.

Lesson:

- When a race's time and look are right but a number on screen reads wrong, scale the number, not the race: slowing the engine would have changed the times, the odds, and every test that pins them, for a figure the player only reads.

### Slalom v3 Race Model: Real Turns, Races Open to the End (2026-12-09)

Problem:

- Playing `slalom-v2`, a rider who caught an edge almost never caught up again, and the race was often settled long before the line: the leader at gate 15 won 71% of races, and only one race in six went to the photo. Real parallel giant slalom also brakes far less into a turn than v2's 15% speed swing: GNSS work on the Swiss World Cup team (3,716 turns) puts a turn's entry-to-exit change at about ±1 km/h, a point-mass estimate gives 2 to 4% from fastest to slowest on a flat pitch and 5 to 7% on a tight steep one, and real mistakes cost tenths (a hand down at gate 6 lost an Olympic quarter-final by only 0.06 s; a rider 0.32 s down at the second split won a World Cup final by 0.20 s). The 2026 Olympic heats, scaled to a 20.5 s run, finish 28% within 0.05 s and 50% within 0.10 s.

Correction:

- `slalom-v3` softens every turn (`TURN` 0.034 to 0.01, times 1.25 on the steep pitches, 0.7 in the middle, 0.9 on the finish pitch): the speed swing within a turn is 6.1% as a median (7.0% on the steep top, 4.0% in the middle, 6.7% on the bottom steep), and the section top speeds read about 61 km/h on the top, 57 in the middle, 63 on the bottom steep, and 65 on the finish pitch, the fastest. A race still averages about 55 km/h; a rider's best readout is 67 as a median (95% 70, at most 74).
- An edge catch costs 0.1 to 0.3 s instead of 0.3 to 0.8 s, and falls come about half as often: a fall in 6.64% of races (was 13.54%). A rider is out in 1.94% (was 2.77%), and missed gates barely change (1.33%, was 1.53%).
- Each turn flows a little better or worse: its top speed is 1 + flow times the section's, with flow drawn per rider and turn around 0 (3.5%, about 2 km/h) and carrying 30% of the last turn's. These small gains and losses swap the lead turn after turn.
- The chase follows the gap as it is, not as it was at the last gate: while both race, a rider behind pushes in proportion to the gap read as time at the two riders' mean speed, flat out from 0.12 s (5.5% more top speed, mistakes 1.15 times as likely), building and easing with a 0.4 s time constant. A chase that lagged the gap by 2.5 s overshot: the rider behind drew level and kept pushing past, so leading at gate 10 made a rider less likely to win (about 39%). With the quick chase the leader at a split wins about half through gate 10 and more after it: 50.6%, 50.7%, and 56.5% at gates 5, 10, and 15, then 74.5%, 84.3%, and 94.1% at gates 18 to 20. A small overshoot remains, as a rider who draws level takes a few tenths to ease off: a rider up to 0.2 s ahead at gate 10 wins 49.3% (60,000 practice races).
- Over 10,000 practice races: 54.58% finish within 0.10 s (was 30.25%) and 87.29% within 0.30 s (was 57.99%), 30.34% go to the photo-finish review (was 16.35%) with 32 dead heats, the lead changes between splits in 81.66% (was 69.00%), the rider behind at gate 15 wins 42.80% (was 29.20%), and on screen, until the first rider reaches the line, the leader changes 1.52 times a race (was 1.24), twice or more in 48.0% (was 36.2%). A rider who alone caught an edge wins 28.0% (was 7.0%). RED wins 49.96% by the course draw, the winning time median stays 20.50 s, and the start signal to the result averages 25.42 s (was 24.58) with the review on three races in ten. All 3,034 reviews' crossing frames match the official times, and in the 32 dead heats the other board is short at the decisive frame.
- The fixed seeds in the engine tests were found again for their roles under v3 (a both-DNF race is now rare: `both-out|578360`), and the camera, the speed lines, and the sound were re-measured on v3 races: in 3,000 practice races no frame runs the view faster than 1.25 times the faster rider (1.2 at worst), and in 300 a rider 0.2 to 0.4 s behind is under the HUD for under 0.05% of the time (44% with a camera on the leader alone). The version bump retires stored `slalom-v2` races to their stored results; their settlement stands.

Lesson:

- A race stays open when it is decided by many small swings both riders can win back, so a mistake should cost what it costs in real racing, not the race. A rider behind who chases must stop chasing once level: a push that lags the gap overshoots and turns the leader at a split into the likelier loser, which reads as unfair even when the 50:50 holds. Check the leader's chances by the size of the lead, not only overall: the overall rate at gate 10 (50.7%) hid the small overshoot left for leads under 0.2 s.

### Slalom Photo-Finish Replay (2026-12-09)

Problem:

- A photo finish could be watched only once, or by replaying the whole race from the start signal.

Correction:

- After a race that went to the photo-finish review, the race card offers 사진 판독 다시 보기 (with a camera icon) once the result is in. It joins the race's own playback plan 2.5 s of screen time before the photo-finish slow motion, with no start signal, and plays the run to the line, the slow motion, the frame-by-frame review, and the result as they played, on the screen only. 결과로 건너뛰기 ends it. The button stays hidden while a race runs, since showing it would tell that race goes to the photo.

Lesson:

- A replay that joins late must hand the stage the time the gates opened, not the time the button was pressed, so every surface keyed to race time (the clock, the splits, the photo) picks up exactly where that moment of the race was.

### Slalom Photo Panel From the Result Board (2026-12-09)

Problem:

- The photo-finish panel's verdict, the winner's crop framed in gold, was on screen for half a second before the result board took over, and the PHOTO FINISH badge on the board did nothing when tapped. Seeing the photo again meant replaying the run to the line from the race card.

Correction:

- The result board's PHOTO FINISH badge is now a button, with a small chevron. Tapping it puts the photo-finish panel back in place of the board: the frames step as the review played them, the decisive frame follows, and the verdict comes 4 s in and stays until the panel's close button brings the board back. The stage keeps its own clock for this (`PhotoAgain`, read by the frame loop), so the race's scene, the sound, the race card, the commentary, and the stored races stay as they are. It also opens after 결과로 건너뛰기 and at the end of a replay; starting a new race or a replay closes it.
- Opened again, or played in a replay, the panel's header reads 다시 보기 instead of 결승선 판독 중, since the result is already in. The rule line under the photo (보드 앞코가 결승선에 먼저 닿는 쪽이 이겨요) is gone from every review: the line under the photo now shows only a dead heat on the decisive frame and then the verdict (the winner and the gap).
- The frame loop paints the photo canvas only while the HUD shows the panel. React takes the canvas down a frame after a close, and painting it in that frame on the race clock flashed the verdict in a panel closed before its verdict.
- The HUD is hidden from assistive technology and lets taps through, so the two buttons turn pointer events back on (`pointer-events: auto`) and stay out of the tab order: they take taps and clicks only, and a press leaves focus where it was (`preventDefault` on `mousedown`) instead of moving it into the hidden HUD. From the keyboard, the race card's 사진 판독 다시 보기 still plays the photo again; the panel itself is inside the hidden HUD, so a screen reader does not read it either way. Both buttons' rules use two classes (`.boardBadge.boardBadgeButton`, `.photoHead .photoClose`), since the page's button reset (`.page :where(button)`, which sets `color` and `font` to inherit) has the specificity of one class and comes later in the built CSS.
- The board's head wraps: where the title and the badge do not fit side by side (phones under about 340 px wide, or a long race number), the badge goes under the title instead of over it. It never shrinks, so its chevron stays inside the gold. Before, from race 10 on a 320 px phone, the badge covered the title's last letter and the chevron stuck out of the pill.
- Browser checks (69, production build): the panel opens straight away, steps through distinct frames, keeps its header until its verdict, reaches 판독 완료 with the winner and the gap, holds it, and closes back to the board. Closed before its verdict (at 0.9, 1.5, and 2.1 s), nothing is painted on its canvas between the click and the panel going 10 to 14 ms later. No oscillator or buffer source is made while it is open (the result's horn and cheer make them, as a control), and focus never moves into the hidden HUD. The stored document, the balance, and the race card are unchanged. A new race and 다시 보기 close it; it opens after a skip and after 사진 판독 다시 보기; non-review boards have no button; reduced motion and the wide layout work. From 280 to 390 px with races 1, 42, 123, and 1234, the title and the badge never overlap, the chevron stays inside the badge, and the badge still opens the panel at 280 px. After the header and foot change, 10 more: the live review reads 결승선 판독 중, the reopened panel and 사진 판독 다시 보기 read 다시 보기, nothing sits under the photo while the frames step, and each verdict reads 판독 완료 over 레드 승 · 0.024초 차.

Lesson:

- Run a view the player reopens on its own clock rather than rewinding the race's: rewinding the race clock past the decision would sound the horn and replay the result everywhere that reads race time.
- Paint a canvas only while its panel is meant to be up: a panel React has yet to take down still shows whatever the frame loop paints on it.

### Root Lint Leaves Out the Dormant Game Server (2026-12-09)

Problem:

- `corepack pnpm lint` failed on 23 errors in the dormant game server (Prettier formatting and a few lint rules in its blackjack and baccarat code), which no live game uses. Every repository check went red for code nobody runs, which would hide a real lint error elsewhere.

Correction:

- The game server's lint script is now `lint:legacy`, so turbo's `lint` task no longer finds it and the root lint runs the web package only. The server code is untouched, its typecheck and tests still run from the root, and `corepack pnpm --filter game-server lint:legacy` lints it on demand.

Lesson:

- Keep dormant code out of the default checks rather than letting its known failures turn every run red.

### Slalom Split Plate Reads Like an Olympic Timing Board (2026-12-09)

Problem:

- At each split the plate under the race clock showed the gap only on the trailing side, in that side's colour (BLUE +0.15). At a glance it looked as if that side was the one ahead.

Correction:

- The plate now reads like an Olympic timing board: SPLIT 2 over 기문 10 on the left, then one row per rider in the order they went through the gate, with their place (a gold 1, a grey 2), their lane chip, and their time to the gate from the start, and +0.15 at the end of the second row in a muted grey that belongs to neither side. Riders level to 1/1000 s are both first, red then blue, with no gap.
- The times read to hundredths, or to thousandths when the hundredths tie, as on the finish board. They never switch to thousandths because the race goes to the photo-finish review, so a split cannot give that away. The gap is the difference of the two times shown, so it always agrees with them.
- One helper (`readSlalomSplit` in `slalom-commentary.ts`) reads each split for both the plate and the 중계 line. That line used to truncate the engine's raw gap, which is 0.01 less than the difference of the two shown times in 45.7% of splits (20,000 races). It would have said 0.03 under a plate reading 6.58 and 6.62 +0.04.
- The plate is 53 px tall where the old one was 40 px, so it ends 113 px down the view (119 px from 601 px wide). `HUD_SPLIT_BOTTOM` was re-measured to match. Callouts keep clear of the plate, and the framing camera keeps the board of a rider behind 2.2 m under it. On a phone the camera now frames both riders under a plate up to about 8.4 m (0.35 s) apart, where it was about 9 m (0.4 s).
- Browser checks (production build): 390, 320, and 1280 px wide, with a race whose three splits are an ordinary gap, a hundredths tie read to thousandths, and a dead heat, plus two photo-review races. Every plate row and every 중계 split line matched an independent reading of the engine's split times. The plate held its height at 53 px. The widest plate (11.006 / 11.009 +0.003) left 17 px on each side at 320 px, and no visible callout came within 6 px of a plate.

Lesson:

- Put both riders' times and places on a gap display, not just a delta on one side: a lone number in a side's colour reads as that side's score.
- Derive every on-screen gap from the times shown beside it, and send all the surfaces that show one through the same function.

### BMX Roller Manuals and Forward Pedaling (2026-12-09)

Problem:

- Feedback on BK BMX: there was no manual, the pro technique of lifting the front wheel to ride the rollers on the back wheel. The only trace of one was a cosmetic tilt for riders with pump 8 or more, which changed nothing in the race. The riders also pedaled backwards on screen: the crank angle rose while the wheels turned clockwise.

Correction:

- `bmx-v2` adds the manual to the race model, first tuned in the prototype and ported unchanged. On a roller, a rider at 8.5 m/s or more who is not wobbling may lift the front wheel and ride one to three joined rollers on the back wheel, more often and longer the better their manual skill (85% pump, 15% air) and the bolder they are. Clean, it carries more speed than pumping; the gain leans less on pumping skill, so a strong pumper gains mostly by failing less. A front wheel dropped into a roller face (nose in) or a loop-out costs speed and sometimes ends in a crash. A lead taken within 1.5 s of a manual is told as a manual pass.
- Over the 400 practice races every rider manuals, about 36 times a race (63% over one roller, 24% over two, 13% over three), and 4.9% of manuals fail. A race averages 19.1 mistakes (was 18.7) and 4.2 crashes; the holeshot rider wins 31.5% (was 30.3%) and 20.3% are won wire to wire (was 19%). The odds were counted again: 레오 x8.1, 미카 x4.1, 요나스 x15.6, 루비 x9.0, 테오 x4.3, 카이 x9.7, 김하나 x6.7, 덱스 x10.5.
- The crank angle now falls while pedaling, so the cranks turn clockwise on screen with the wheels and the riders pedal forward.
- `/bmx` draws a manual as the bike pivoting up on the back wheel's contact patch with the hips back over the rear axle, and a loop-out as the front wheel kicking higher. With about 36 manuals a race, only three-roller ones, two-roller ones by a rider in the top three, and every one by the rider backed get a commentary line, a smaller and shorter callout (MANUAL), and a line in 중계; nose-ins (NOSE IN!), loop-outs (LOOP OUT!), and manual passes (MANUAL PASS) are always told. Stored `bmx-v1` races keep their results and settlement and are no longer replayed.

Lesson:

- A technique the riders choose changes the odds through who is best at it: the first tuning in the prototype gave the best manual riders too much (미카 26.3% and 테오 21.4% of wins), and the field stayed close only once the manual's gain leaned less on the skill that decides who manuals well.

### Slalom Gates Planted the Right Way Round (2026-12-11)

Problem:

- Every gate on the course and on the lobby card stood the wrong way round. The tall pole stood on the riders' line, and the flag sloped down from its tip to a short pole inside the turn, hanging there above the snow. A parallel snowboard course (FIS parallel giant slalom) sets each gate the other way. A short flexible turning pole (a stubby) stands where the rider turns, and a tall rigid outer pole stands inside the turn. The flag is fastened at the bottom of the gate: its base runs along the snow, its short side runs up the stubby in a sleeve, and its long side runs up the outer pole, which stands well above it. The riders' line and the side the flag points to were already right.

Correction:

- `drawSlalomGate` now stands a 0.5 m stubby where the turning pole was, on the rider's line, and the 1.8 m outer pole 1.15 m toward the lane centre. The flag's base sits 5 cm above the snow, its short side runs up the stubby to 0.47 m, and its long side runs up the outer pole to 1.1 m. That leaves 0.7 m of pole above the flag, close to the FIS flag (45 cm short side, 110 cm long side, fastened at the bottom of the gate). The gate's footprint, the riders' line, and every position and time in a race are unchanged.
- A close pass now knocks the stubby toward the flag, about 45 degrees at the hardest slap (the tall pole went about 22). The flag's short side bends with it, its top edge goes slack and droops with a crease, and the outer pole stays still. The motion arcs, the snow puff, the spring back held short by the flag, and reduced motion work as before. The BK mark is painted upright on the flag, across the slope and up the outer pole, 60% of the way out, where the flag is tall enough for it.
- The top edge's length at rest is measured to the same point on the unbent stubby that the drawing uses. A first version took it 0.6 cm off that point, so every standing flag drew the slack crease and a 2.8 cm droop, which a review caught before release.
- The lobby card's 14 gates and the side-pick icon are reshaped the same way, in the same proportions. The art kit's, renderer's, motion's, and stage's comments and the design document now describe the gate as it is.
- Turned round, the card's gates put every tall pole near the middle of its rider's swing, so five pairs of gates in a row on one course met end to end and read as one long pole flagged on both sides. The card's gates are now 20% smaller and placed again:
  - Between the two farthest gates of each course and its rider, each short pole stands between 0.43 and 1.1 flag widths inside its rider's apex (the game's is 0.43), as near the apex as leaves its foot about 0.15 card units clear of the trail. The 1.1 limit holds one gate's foot to 0.12.
  - The red course's third-nearest gate stands further in, 0.73 flag widths inside its apex, so that its tall pole's tip stands 0.82 units from the left edge's dashes. At 0.42 units, where the previous placement left it, the tip rendered as touching a dash at two and three times the card's pixel density.
  - At the second-farthest gates, the trail, drawn as wide there as near the riders, is nearly as wide as the gate, so the short pole's foot stands on it wherever it goes. The short pole stands only as near the apex as keeps its tall pole 1.3 card units from the neighbouring gate's.
  - The farthest gates' short poles stand where they stood when the gates were first turned round, where the turning poles stood before, with the run-in from the start running along their base.
  - Every two gates are at least 1.3 card units apart (a pole is 0.8 wide). Each tall pole stands more than a pole's width to the side of the next gate's on the same course, or well above it.
  - The dashed lines start one unit into their pattern, so no dash ends against a pole's tip. No pole or flag overlaps a dash; three tall poles' tips and the farthest red gate's short pole did when the gates were first turned round. Every tall pole stands at least 0.8 units from a dash. Only the farthest red gate's short pole, beside the left edge's first dash where that dash meets the run-in, comes within 0.35 units of one.
  - The gates and riders are drawn far to near, so the blue course's next gate, nearer than its rider, stands in front of the rider's spray.
- Fastening the flags at the bottom of the gate lowered the flag of the blue gate just above its rider's head onto the rider's helmet, so the rider seemed to wear it. The blue rider now stands 1.2 card units lower, with the start of its trail eased down to meet it, and its helmet clears that gate's flag by 1.3 units and its poles by 1.4.
- Four earlier placements each left something a review caught:
  - The first made the gates 12% smaller and put each passed gate's short pole 0.43 of a flag's width inside its rider's apex, or 1.4 card units at the four farthest. That stood four more gates' feet on the trail, besides the four farthest, whose feet stand on it in every version. It also moved one tall pole's tip onto a dash, left another on one and a third touching one, and left the two farthest red gates' tall poles 0.59 card units apart, end to end. The script that cleared it measured the trail only at each apex, while the trail passes closest to a foot a little before or after its apex.
  - The second cleared those feet but left two pairs of tall poles end to end, 0.50 and 0.54 card units apart, which at the card's size read as stepped poles. It also left one tall pole's tip on a dash, with two more touching one.
  - The third made the gates 20% smaller and parted one of those pairs, but left the other 0.78 apart, still a stepped pole at the card's size, and one tip touching a dash. Shrinking the gates also bared a depth error: the blue course's next gate, nearer than its rider, was drawn under the rider's spray, which now cut its tall pole in two.
  - The fourth parted the last pair, moved the dashes, and drew the card far to near, but left the red course's third-nearest gate's tall pole tip 0.42 units from a dash, which rendered as touching it, and the blue rider's helmet under a flag.
- Checks:
  - Web typecheck, lint, and build pass.
  - A side-by-side sheet shows red and blue, both flips, at rest, slapped either way, and leaning with the view's perspective. It shows each flag on the snow, low at the stubby, with the outer pole above it and no crease at rest.
  - In the production build, a race's frames show each stubby 0.5 m inside its rider's line and the tall pole 1.15 m toward the lane centre. The lobby card's trails pass every gate but the farthest on each course on its short pole's side.
  - A script over the card's gates measures every pole, flag, and flag edge as drawn. It finds every two gates at least 1.3 card units apart, no pole or flag overlapping a dash of the course edges or the centre line, every tall pole at least 0.8 units from one, and every short pole's foot clear of its trail by 0.12 units or more, except at the two farthest gates of each course. The reviewer's own script gives the same foot gaps and dash clearances.
  - Rendered at the card's size, at two and three times its pixel density, and zoomed, no tall pole lines up with the next gate's, no dash ends against or touches a tall pole, the blue course's next gate stands whole in front of its rider's spray, and the blue rider's helmet stands clear of the flag above it.
  - A review in four parts (drawing code, every other depiction of a gate, the FIS rules and race photos, the merge with main), each finding checked by a second reviewer, confirmed the orientation and found the rest-length bug, the flag's height, and four stale comments, all fixed here.

Lesson:

- Check sports equipment against how the real thing is set before drawing it, in plan and in elevation: the first fix turned the gates round and still left the flags hanging off the pole tips.
- Take a rest state from the same curve the drawing uses: a rest length measured to a point a few millimetres off put a slack crease on every standing flag.
- After moving parts of a drawing, look at the whole picture at the size people see it: swapping each gate's poles was right gate by gate and still lined the card's tall poles up into one long pole.
- Measure a check against the thing it claims: a script that looked only at each apex passed short poles whose feet stood on the trail.
- Judge a gap by how it renders, not by its sign: tall poles 0.54 and then 0.78 card units apart, end to end, still read as one at the card's size, and a pole's tip 0.42 units from a dash read as touching it.
- Draw a scene far to near: a gate nearer than a rider was drawn under the rider's spray, which went unseen until the gate shrank and the spray cut its pole in two.

## Current Public Status

Ready to show as portfolio material:

- Architecture and implementation docs
- AI agent workflow rules
- Auth/game token bridge explanation
- Wallet ledger documentation
- Horse racing backend and APIs (dormant server version)
- On-device BK Derby as an installable, offline PWA
- On-device blackjack and baccarat with the server's rules, table screens, and pacing, sharing one device wallet (hidden from players since 2026-12-07)
- On-device BK Underground fight nights with hidden fighter stats, record-based odds, and replays from the seed
- On-device BK BMX races with public rider stats, fixed odds counted from 400 practice races, and a broadcast-style canvas replay
- On-device BK Slalom duels at fixed x1.97 odds, with a 50:50 guaranteed by a course draw in the seed, checked over 10,000 races

Still worth improving:

- Production deployment plan and cost model
- Public demo environment
- Admin UI polish
- More deterministic end-to-end scenario tests
- Resuming a card-table replay after a reload mid-round, which now shows the finished table

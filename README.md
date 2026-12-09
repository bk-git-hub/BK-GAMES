# BK Games

BK Games is a set of single-player games played with free points: BK Derby horse racing, BK Underground fight nights, BK BMX races, BK Slalom snowboard duels, blackjack, and baccarat. There is no sign-up: the player opens the app, claims the day's free points, and plays. Every game runs on the device, and all six share one wallet there. Each BK Derby race has a card: six of forty fictional horses, with fixed odds that the crowd sets from the horses' records. The engine draws the finish order from strengths the crowd cannot see, settles every ticket, and replays the drawn race as the animation. BK Underground locks in the slip, draws the night's seed only afterwards, simulates five bouts between fighters whose stats stay hidden and whose odds come from their public records alone, settles the slip, and replays the bouts from the same seed. BK BMX races the same eight riders every time over four jumps and three berms: the player backs one rider to win at fixed odds, the engine draws the seed only once the bet is in, runs and settles the race at once, and the screen plays it back from that seed through a random-start gate call. BK Slalom sends two identical snowboarders down red and blue parallel giant slalom courses set the same way side by side: the player backs a side at x1.97 either way, and a course draw hidden in the seed, which the race itself never reads, decides which rider takes which course, so either side wins exactly half the time. Blackjack and baccarat deal from a shoe shuffled on the device, with the rules, pacing, and table screens of the earlier real-time server. The app installs as a PWA and plays offline.

Blackjack and baccarat are hidden from players for now: the lobby lists only BK Derby, BK Underground, BK BMX, and BK Slalom, `/blackjack` and `/baccarat` redirect to it, and the offline cache leaves them out. Their tables, engines, and tests stay in the repository.

Points are free and have no cash value. There is no way to deposit, withdraw, exchange, or transfer them.

The repository and its workspace packages are named `bk-games` (`@bk-games/db`, `@bk-games/shared`, `@bk-games/game-engine`).

## What This Project Is

BK Games is a portfolio-scale full-stack project focused on deterministic game logic and point-wallet correctness.

- Free points only
- No cash deposits or withdrawals
- No point exchange, point transfer, or marketplace
- Fictional horses, fighters, and riders only
- No account: points, tickets, table seats, and history stay in the browser on the device
- Installable PWA that plays offline
- Idempotent, all-or-nothing commands with integer payout math

The core loop is simple: open the app, claim the daily free points, and pick a game. In BK Derby, read the next race's card, buy a tipster's pick if you like, add tickets to the slip, press start, watch the countdown (ten seconds, or three with the quick start) and the race, and see the tickets settle as the last horse crosses the line; practice races need no points. In BK Underground, pick winners in one to five of the night's bouts on one slip, start the night, and watch the five bouts at once; the slip pays the product of its odds only if every pick wins. In BK BMX, pick a rider and a stake (or 구경만 to follow the rider for nothing, or no rider to just watch), press 출발, and watch the gate call and the race; the result and any payout appear as the last rider comes in. In BK Slalom, pick 레드 or 블루 and a stake (or 구경만, or no side to just watch), press 출발, and watch the start signal and the duel; the result and any payout appear as the winner crosses the line, or, when the line decides it by less than 0.05 s, once a frame-by-frame photo-finish review has run, and the strip of the last 20 races shows who is on a streak. At the blackjack table, take a seat, bet, press Deal, and play the hand against the dealer. At the baccarat table, bet on Player, Banker, or Tie and watch the cards turn one by one.

The repository also keeps the earlier server versions of these games: Better Auth accounts, a PostgreSQL wallet and ledger, Next.js route handlers for BK Derby, and the NestJS real-time server for blackjack and baccarat. They still build, but the app does not use them; see [Dormant Server Features](#dormant-server-features).

## Screenshots

| BK Derby |
|---|
| <img src="./docs/screenshots/readme/bk-derby.png" alt="BK Derby racing screen" width="640" /> |

Screenshots are local development snapshots.

## Product Surfaces

| Route | Purpose |
|---|---|
| `/` | Lobby: a top bar with the install button, one card with the device's points, daily reward, and coupon box, and the listed games |
| `/racing/bk-derby` | BK Derby screen: track, daily reward, the next race's card with each horse's odds and record, paid tipsters, ticket slip and start button, race history, and ticket history |
| `/underground` | BK Underground: the night's five bouts and the slip, the live arena with a ring switcher and commentary, the results, the 40-fighter roster, and replays of the last 30 nights |
| `/bmx` | BK BMX: the track feed with the gate call, slow motion, a crash camera, and the result board; the race card with the pick, stakes, and start; the eight riders with their stats and odds; and the commentary list |
| `/slalom` | BK Slalom: the course view with the start signal, split times, slow motion on falls and photo finishes, the photo-finish review and its replay, and the result board; the race card with the side, stakes, and start; the last 20 races with the current streak; and the commentary list |
| `/blackjack` | Hidden for now: redirects to `/` (`apps/web/next.config.ts`). Blackjack table: seven seats, chips, Deal, player actions, the dealer's turn, result review, and the table's event feed |
| `/baccarat` | Hidden for now: redirects to `/`. Baccarat table: Player, Banker, and Tie bets, card-by-card reveals, the roads, and recent rounds |
| `/lobby` | Legacy redirect to `/` |
| `/auth` | Redirects to `/`; sign-in is hidden |

None of these pages needs an account.

## Tech Stack

| Area | Stack |
|---|---|
| Web app | Next.js 16, React 19, TypeScript, App Router, React Compiler, Cache Components; static pages, with every game running in the browser |
| Offline and install | Web app manifest and a hand-written service worker (`apps/web/public/sw.js`) |
| Styling and UI | Tailwind CSS 4, Base UI, shadcn/ui primitives |
| Device storage | One `localStorage` document for every game, changed under a Web Lock |
| Race simulation | Deterministic seeded TypeScript model in `packages/shared`, run once to settle and again to animate |
| Fight simulation | Deterministic seeded TypeScript model in `packages/game-engine`, run once to settle each night and again to replay each bout |
| BMX simulation | Deterministic seeded TypeScript model in `packages/game-engine`, stepped 60 times a second, run once to settle and again with its frames to play back on a canvas |
| Slalom simulation | Deterministic seeded TypeScript model in `packages/game-engine`: two identical riders on parallel courses set the same way, stepped 60 times a second, run once to settle and again with its frames to play back on a canvas |
| Card rules | Blackjack and baccarat rules in `packages/game-engine`, run on the device by table engines in `packages/shared` |
| Card-game server | NestJS 11, Socket.IO 4, for the dormant server versions of blackjack and baccarat |
| Dormant server stack | PostgreSQL 17, Drizzle ORM, node-postgres, Better Auth (email and password), JOSE-issued game tokens for the card-game sockets |
| Monorepo | pnpm 10 workspaces, Turbo 2 |
| Local infra | Docker Compose PostgreSQL |
| Quality gates | TypeScript typecheck, ESLint, Jest game-server tests, Vitest and Node test-runner package tests, PostgreSQL smoke scripts |

## BK Derby Features

- A stable of forty fictional horses, each with its own running style. Each race has a card: six of the horses, a distance from 1,000 to 2,000 meters, and the pace their running styles make. A card depends only on its race number, race numbers count up on the device, and no horse runs two races in a row, so the next card never depends on how the last race ended.
- A daily reward of 1,000 points per Korea-time day, shared by every game and claimed on the lobby, the race screen, or either card table.
- A coupon box on the lobby: a coupon code adds its points every time it is redeemed, an unlimited refill, and BK99 adds 10,000.
- No schedule and no ticket window. The player starts each race: a ten-second countdown, then the race, about 35 to 45 seconds by distance, then ten seconds of result. The soundtrack's 14-second intro plays at 1.4x over the countdown, so its race theme lands on the start, and the race plays at 1.2x.
- A quick start for players who would rather not wait: the Countdown toggle by the start button picks three seconds instead of ten. The quick countdown sounds start beeps, three short low ones and a long high one as the gates open, and the soundtrack comes in at its race theme. The toggle is a setting for the browser (`bk-games:bk-derby:countdown`), and each race stores the countdown it ran with.
- Up to ten tickets per race, of the seven types below. Each ticket stakes 100 to 6,000 points, and the slip's total must fit the balance less any winnings still held for a result not yet on screen. A slip that breaks a rule is refused whole.
- Each horse's record on the card: starts, wins, and average finish, its average finish in sprints (1,000 to 1,200 m), middle distances (1,400 to 1,600 m), and long races (1,800 to 2,000 m), and its last five finishes. Every device starts from the same 60-race pre-season, and the device's own races add to it.
- Fixed odds from the card. The crowd rates each horse's chance to win from its record, mixing its recent finishes, its career average, and its average at the distance. A ticket's odds are the inverse of its chance to hit at those ratings, times a 90% payout rate, rounded down to a tenth, from 1.0x to 999.9x. A ticket keeps the odds it was sold at as an integer numerator, and payouts use integer math.
- A result the crowd cannot fully read. Each horse's strength also counts its condition on the day and its current form, which the screen never shows, and the finish order is drawn from those strengths. The crowd is right on average and wrong in any one race: its favorite wins about 27% of races.
- Three paid tipsters, who sell their first, second, and third picks for each race: 올인 신사 (the All-in Gentleman) for 3,000 points, 엑셀 오과장 (Excel Manager Oh) for 1,000, and 경마장 죽돌이 (the Racetrack Regular) for 200. Their first pick wins about 60%, 40%, and 20% of races. A bought pick can go on the slip as any ticket type, a race charges for each tipster's pick once, and the screen counts each tipster's hits over the device's last 30 finished races. A pick never changes the odds.
- Practice races on the next race's card, which cost nothing and are not recorded. They draw their result from the crowd's ratings, so they tell nothing the card does not.
- Recent race history and ticket history on the race screen; the device keeps the latest 50 races, each with all three tipsters' picks. Tapping a past race shows its finish again: each horse's time and its gap to the horse just ahead.
- No spoilers: the payout, the ticket results, and the race's place in history appear only once the race finishes on screen, including after a reload mid-race.

| Ticket | Picks | Wins when |
|---|---|---|
| `WIN` | 1 | The horse finishes first |
| `PLACE` | 1 | The horse finishes in the top two (top three in a field of eight or more) |
| `QUINELLA` | 2 | Both horses finish in the top two, in either order |
| `EXACTA` | 2 | The horses finish first and second in the chosen order |
| `QUINELLA_PLACE` | 2 | Both horses finish in the top three |
| `TRIO` | 3 | The three horses fill the top three, in any order |
| `TRIFECTA` | 3 | The horses finish first, second, and third in the chosen order |

## BK Underground Features

- Forty fictional fighters from 22 countries, each with a ring name, a real name, a flag beside the name (from [flag-icons](https://github.com/lipis/flag-icons), MIT), a background, and a build. Their stats and traits stay hidden, and some of them fight nothing like they look.
- Five bouts a night, all at once, with the strongest pairing as the main event. A bout is three 20-second rounds and ends by KO, TKO, or a three-judge decision. Each night opens with an eight-second walkout and keeps its results up for ten seconds.
- One slip per night with one to five picks, staking 100 to 6,000 points. It pays the stake times the product of the picked odds, rounded down once, and only if every pick wins.
- Odds from public records alone. Every fighter starts on the same Elo rating, so a first bout pays x2.00 either way. The odds are the fair price of the ratings' win chance, read on a wider scale than the ratings move on, so that backing every favourite or every underdog returns about the stake. There is no house margin; odds run from x1.10 to x15.00 and are fixed when the night is booked.
- No HP bar or number anywhere. The arena shows strikes, combos (one-two, one-two-hook, uppercuts) with a hit counter, blocks, knockdowns, stumbles, taunts, and fouls with Korean ring commentary, and a fighter's condition shows only in how they move.
- No spoilers: each bout's result appears when that bout ends on screen, the slip's outcome and payout when its first miss or its last pick ends, and the new records once the night's results come down. A skip button shows every result at once.
- Records with no season reset: wins, losses, KO wins, streaks, the last ten opponents, and a league ranking across all forty fighters.
- Every bout of the last 30 nights replays from its seed, with pause, seek, and 1x/2x/4x speeds.

## BK BMX Features

- Eight fictional riders who line up for every race, each with a style and seven stats from 1 to 10 that the screen shows: gate, speed, air, pump, berm, stamina, and risk. A bolder rider sends more jumps and fights harder for lines, and so falls more often.
- A 380-meter track: the start hill, a double, rollers, the first berm, a rhythm section, a tabletop, the second berm, a step-up, a pro double, the third berm, and the finish rollers. The seed draws the start gates and each rider's form on the day.
- Manuals like the pros: over the rollers every rider can lift the front wheel and ride the back wheel across one to three rollers, which carries more speed than pumping them. Better rhythm riders try it more, hold it longer, and fail less; bolder riders try it more and fail more. A front wheel dropped into a roller or a loop-out costs speed and sometimes ends in a crash, and a manual can win the lead.
- Racing that goes wrong: riders slip a pedal off the gate, case or overshoot landings, miss pumps, drop or loop out of manuals, wash out, bump and block in the berms, tangle, and crash, and a crash in front can bring down the riders behind. From the first berm on, a rider tucked in behind another meets less air and can pull out to pass. Over 400 practice races, a race averages about 19.1 mistakes, 4.2 crashes, and 36 manuals, the rider first into the first berm wins about 31% of races, and about one race in five is won wire to wire.
- One win bet per race: pick a rider and stake 100, 500, or 1,000 points. It pays the stake times the rider's odds, rounded down and stake included, if the rider finishes first. 구경만 follows the rider for nothing, and with no pick the race just runs.
- Fixed odds counted from 400 practice races: each rider's odds pay 90% of the fair price of their share of the wins, rounded down to a tenth, never below x1.2. They run from x4.1 (#2 미카 사토) to x15.6 (#3 요나스 베리). A test runs the 400 races again and fails if a single win or crash moves.
- A random-start gate call: "OK riders, random start", "riders ready", "watch the gate", a wait drawn from the seed, then four lights 0.12 seconds apart. The gate drops with the fourth, 3.2 to 4.5 seconds after the start button.
- A broadcast feed: 0.3x slow motion on big crashes (in the top three, the rider backed, pile-ups, and tangles) and once on a photo finish, 3x fast-forward from a second after the third rider is in until the last, a crash camera for crashes off screen, Korean commentary, the order on track beside the riders, and crowd, light, and crash sounds made with Web Audio once sound is on.
- No spoilers: the result, the bet's outcome, and the payout in the balance appear as the last rider comes in on screen, including after a reload mid-race, and 결과로 건너뛰기 shows them at once. 다시 보기 plays the last race again on the screen only, with a short gate call. The device keeps the latest 30 races.

## BK Slalom Features

- Snowboard parallel giant slalom with no entries: two riders with no names, stats, or records race side by side, red on the left course and blue on the right. The courses are set the same way side by side, as in a real parallel event, so both riders turn the same way at the same moment: 20 gates over 315 meters, a steep top, a flatter middle with a roll, the steepest bottom, and the finish pitch.
- One bet per race: pick 레드 or 블루 and stake 100, 500, or 1,000 points. Either side pays x1.97, stake included and rounded down, so 1,000 points come back as 1,970. 구경만 follows a side for nothing, and with no side the race just runs. Every race has exactly one winner, so nothing is ever refunded.
- An exact 50:50. The two riders are the same model, and the seed's last hex digit, which the race never reads, decides which course each one takes. Whatever the model favours, red wins half the time, and a 10,000-race test checks it stays within 48.5% to 51.5%. At x1.97 every way of betting returns about 98.5% of the stakes.
- Fast, close racing set from real parallel giant slalom: about 55 km/h on average, with a top speed near 67 (70 in 95% of races, 74 at most) on the bottom steep and the finish pitch. Every turn scrubs a little speed round the pole and drives out of it, about 6% from fastest to slowest as in a carved giant slalom turn; each turn flows a little better or worse, and a rider behind chases harder the further back they are, faster but with more mistakes. An edge catch costs a tenth or two that can be won back. The lead changes in about four races in five, the rider behind at gate 15 wins more than two in five, and about three in ten are decided by less than 0.05 s.
- Racing that goes wrong: start reactions, late lines, edge catches, falls with a slide and a get-up (in about one race in fifteen), and missed gates that disqualify.
- A three-second start signal: RIDERS READY, ATTENTION, three beeps, and the gates open on a high beep.
- A broadcast course view: a chase camera, split times at gates 5, 10, and 15 with the gap beside the side behind, 0.4x slow motion on falls, 0.3x on a photo finish, 2x after a disqualification or a DNF until the other rider is home, English callouts over the riders, Korean commentary, and sound made with Web Audio once sound is on.
- The last 20 races as a strip of red and blue dots, with each side's wins and who is on a streak ("레드 3연승 중"), counted only from results already shown.
- No spoilers: the result, the bet's outcome, the payout in the balance, and the race's dot in the strip appear as the winner crosses the line on screen, or, for a finish decided by less than 0.05 s, once a frame-by-frame photo-finish review has shown whose board reached the line first, including after a reload mid-race, and 결과로 건너뛰기 shows them at once. 다시 보기 plays the last race again on the screen only, and after a photo finish 사진 판독 다시 보기 plays its run to the line, the slow motion, and the review again; the result board's PHOTO FINISH badge opens the frame-by-frame photo again, held on its verdict until closed. The device keeps the latest 30 races.

## Blackjack Features

- The earlier server's main-table rules: six decks shuffled fresh every round, the dealer stands on soft 17 and checks for blackjack under an ace or a ten-value card, blackjack pays 3:2, and there is no insurance or even money.
- Hit, stand, double on the first two cards, late surrender, and split up to four hands, including any two ten-value cards. Split aces take one card each and are not split again, and there is no double after a split.
- Seven seats, as many of them as the player wants. Each seat's opening bet is 100 to 6,000 points, and with doubles and splits a seat's bets stay within 24,000 points and the player's within 42,000.
- The player presses Deal once the bets are in, where the server's betting timer used to deal. There is no turn timer: the table waits for each decision.
- Dealt at the server's pace, one card every 650 ms and one dealer step every 750 ms, then 6.5 seconds of result review before the next bets. Seats stay taken between rounds and visits.

## Baccarat Features

- The earlier server's main-table rules: an eight-deck shoe with the cut card at 75%, a fresh shoe when it runs low, and the standard third-card rules.
- One bet per round on Player, Banker, or Tie, from 100 to 6,000 points. Player pays 1:1, Banker 0.95:1, and Tie 8:1; Player and Banker bets push on a tie.
- No betting window: placing a bet deals the round. A round can also be dealt without a bet, to follow the roads before betting.
- Revealed at the server's pace: a short pause after the bet, then 1.5 seconds per card and five seconds of result.
- Big road, bead plate, and recent results from the last 72 rounds, kept on the device with the shoe.

## Planned Work

- Add BK Underground highlight reels: up to 20 seconds of a bout's key moments, so a player who backed several bouts can watch one in full and catch up on the rest ([backlog](./docs/22_BK_UNDERGROUND_DESIGN.md)).
- Add an automated web test suite. Its `test` script is a placeholder; the on-device engines are covered by `packages/shared` tests.
- Add blackjack and baccarat table screenshots to this README.
- Add runtime schema validation for the Socket.IO payloads of the dormant card-game server, whose gateways validate them by hand.

## Architecture

```text
apps/web
  Next.js app: the lobby, the BK Derby, BK Underground, BK BMX, and BK Slalom screens, the
  blackjack and baccarat tables, the device store they share, the PWA manifest and service worker, and the
  dormant auth pages and API route handlers.

apps/game-server
  NestJS + Socket.IO runtime for the dormant server versions of blackjack and baccarat, off by
  default. The live games do not use it.

packages/shared
  The on-device engines for BK Derby, BK Underground, BK BMX, BK Slalom, blackjack, and baccarat
  and the device wallet they share,
  BK Derby's ticket rules, the deterministic race simulation and replay timeline, the BK Derby
  HTTP contract, and the card-game socket contracts, whose shapes the device tables reuse.

packages/db
  Drizzle schema, wallet ledger helpers, and the dormant server race transaction, ticket placement,
  settlement, seed scripts, and smoke scripts.

packages/game-engine
  Framework-free TypeScript game-logic modules with Vitest tests, including the blackjack and
  baccarat rules the device tables run, BK Underground's fighters, bout simulation, league,
  and odds, BK BMX's track, riders, race simulation, odds, and playback plan, and BK Slalom's
  course, race simulation, odds, and playback plan. BK Derby's race does not import this package.
```

Runtime dependencies in the browser:

```mermaid
flowchart LR
  Derby["BK Derby page"]
  Underground["BK Underground page"]
  Bmx["BK BMX page"]
  Slalom["BK Slalom page"]
  Tables["Blackjack and baccarat pages (hidden)"]
  DerbyStore["apps/web/src/lib/bk-derby-local.ts"]
  UndergroundStore["apps/web/src/lib/bk-underground-local.ts"]
  BmxStore["apps/web/src/lib/bk-bmx-local.ts"]
  SlalomStore["apps/web/src/lib/bk-slalom-local.ts"]
  TableStores["apps/web/src/lib/blackjack-local.ts + baccarat-local.ts"]
  DeviceStore["apps/web/src/lib/device-store.ts"]
  Engines["packages/shared device-local + racing-local + underground-local + bmx-local + slalom-local + blackjack-local + baccarat-local"]
  Rules["packages/game-engine blackjack + baccarat rules, underground fights, bmx races, slalom races"]
  Storage["localStorage (device)"]
  Worker["Service worker cache"]

  Derby --> DerbyStore
  Underground --> UndergroundStore
  Bmx --> BmxStore
  Slalom --> SlalomStore
  Tables --> TableStores
  DerbyStore --> DeviceStore
  UndergroundStore --> DeviceStore
  BmxStore --> DeviceStore
  SlalomStore --> DeviceStore
  TableStores --> DeviceStore
  DeviceStore --> Storage
  DerbyStore --> Engines
  UndergroundStore --> Engines
  BmxStore --> Engines
  SlalomStore --> Engines
  TableStores --> Engines
  Engines --> Rules
  Worker -. "serves pages, scripts, art, and flags offline" .-> Derby
  Worker -.-> Underground
  Worker -.-> Bmx
  Worker -.-> Slalom
```

The server is needed only to download the app. After the first visit, the service worker serves it from the cache.

## Race Model

The on-device engine in `packages/shared/src/racing-local.ts` is the source of truth for the race cards and their odds, the tipsters' picks, accepted tickets, the race seed, the finish order, and settlement. It builds on the stable (`racing-stable.ts`), the cards and their hidden strengths (`racing-card.ts`), the records and the crowd's ratings that set the odds (`racing-form.ts`), the tipsters (`racing-tipsters.ts`), and the result draw and race replay (`racing-card-simulation.ts`), all in `packages/shared/src`. It is pure: it takes the stored state and returns the next state, and `apps/web/src/lib/bk-derby-local.ts` stores the result in the device document. Its responses use the same types and error codes as the server's HTTP contract (`packages/shared/src/racing-solo.ts`), so the race screen renders both the same way.

A start, step by step:

1. **Slip.** The race screen hands the slip, the race number of the card it was made for, and a `commandId` to the store. The store takes a Web Lock and re-reads the stored state, so two open tabs never spend the same points.
2. **Tickets.** `startRacingLocalRace` checks the request shape, returns the earlier race if this `commandId` already started one (and refuses the id if the tickets differ), refuses the slip with `RACE_CARD_CHANGED` if its card has already run in another tab, then checks the slip's total against the balance less held winnings (any live game's winnings whose result is not on screen yet) and each ticket's stake limits, in the same order as the server. A slip that breaks a rule changes nothing. Each ticket is sold at the card's odds.
3. **Seed.** The race has one random seed (`crypto.getRandomValues`): the one drawn when the first tipster's pick was bought, which the tipsters read, or else one drawn now that the tickets are fixed. The seed draws the finish order from the card's hidden strengths, a Plackett-Luce draw (the winner in proportion to its strength, then the runner-up from the rest, and so on), and finish times a few tenths of a second apart. Every horse finishes, so a race is never drawn again or cancelled; races stored before race cards may still show a cancellation that refunded every stake.
4. **Settlement.** The engine debits the stakes (a pick's price was debited when it was bought), marks each ticket won or lost with the rules in `packages/shared/src/racing-tickets.ts`, credits the payouts, adds the result to the horses' records, and records the race. The store writes this new state once, so a start happens completely or not at all. The race's `finishedAt` is the moment its last horse crosses the line on screen.
5. **Replay.** The race screen runs the race toward that result from the same seed and the stored finish times, and plays it on a 100 ms clock: the countdown the race was started with, ten seconds or three, then the race. Each horse runs to its style, front runners breaking fast and closers kicking home, and in about one race in five a horse that ends in the first three charges from the back in the final stretch. Races stored before race cards replay with the earlier simulation (`packages/shared/src/racing-simulation.ts`).
6. **Result.** The screen holds the result back until the race finishes on screen. Every balance on the device, the lobby and the other games included, leaves out the pending payout and no bet can spend it, the race's tickets stay pending, and race history leaves the race out until its `finishedAt`. A reload mid-race resumes the replay instead of showing the result.

Practice races run on the next race's card with a seed drawn in the browser, never the one a bought pick drew, and draw their result from the crowd's ratings instead of the hidden strengths. They touch no points and are not recorded.

The draw and the replay are deterministic: the same seed always draws the same result and runs the same race toward it, so the animation always matches the settled result.

## Fight Night Model

The on-device engine in `packages/shared/src/underground-local.ts` is the source of truth for the league, the nights, and the slips. The fighters, the bout simulation, the matchmaking, and the odds live in `packages/game-engine/src/underground`. Like the race engine, it is pure, and `apps/web/src/lib/bk-underground-local.ts` stores its result in the device document under the Web Lock.

1. **Card.** Each night is booked when the one before it starts: five matchups drawn from the standings, fewest bouts first and close in rating, with their odds fixed.
2. **Slip.** `startUndergroundLocalFight` checks the request, returns the earlier night for a retried `commandId` (and refuses the id if the slip differs), then checks the stake against the balance less held winnings and the limits. A refused slip changes nothing and draws no seed.
3. **Seed and settlement.** Only then does the engine draw the seed. It simulates the five bouts, moves every record and rating, settles the slip, and books the next night, and the store writes all of it once.
4. **Replay.** The screen rebuilds each bout from the seed. The simulation hands out only a public timeline of what a spectator could see, so HP and stamina never reach the screen.
5. **Result.** The screen holds back each result, the slip's outcome, the payout in the balance, and the new records until their moment on screen; until the slip is decided on screen its payout is held, so the lobby and the other games leave it out too and no bet can spend it. A reload resumes the replay.

## BMX Race Model

The on-device engine in `packages/shared/src/bmx-local.ts` is the source of truth for BK BMX's races and bets. The track, the riders, the race simulation, the odds, and the playback plan live in `packages/game-engine/src/bmx`, and `bmx-local.ts` re-exports what the screen needs, so the web app reads BK BMX through that one module. Like the other engines it is pure, and `apps/web/src/lib/bk-bmx-local.ts` stores its result in the device document under the Web Lock.

1. **Bet.** `startBmxLocalRace` checks the request (a rider from 1 to 8 or none, and points only with a rider), returns the stored race for a retried `commandId` (and refuses the id if the bet differs), refuses a race that has already run (`RACE_CLOSED`) or a start while the last race is still on screen (`RACE_IN_PROGRESS`), then checks the stake against the balance less held winnings and the 100 to 1,000 point limits. A refused bet changes nothing and draws no seed.
2. **Seed and settlement.** Only then does the engine draw the seed, 32 random bytes from `crypto.getRandomValues`. It runs the race at 60 steps a second, settles the bet at the rider's fixed odds, and records the result in finishing order, and the store writes the race and the points once.
3. **Timing.** The start also works out the playback plan, so the record knows when the gate drops after the gate call (`startedAt`) and when the last rider is in or out on screen (`finishedAt`).
4. **Replay.** The screen runs the race again from the seed with every frame and plays it on the plan: slow motion on big crashes and a photo finish, fast-forward after the podium. The plan only changes how fast race time passes on screen, never the race.
5. **Result.** The screen holds back the result, the bet's outcome, and the payout in the balance until `finishedAt`, or until the player skips ahead (`revealedAt`); until then the payout is held, so the lobby and the other games leave it out too and no bet can spend it. A reload mid-race resumes the playback.

A race stored by another engine version (`bmxEngineVersion`), or one this engine no longer runs the same way, shows its stored result without the playback.

## Slalom Race Model

The on-device engine in `packages/shared/src/slalom-local.ts` is the source of truth for BK Slalom's races and bets. The course, the race simulation, the odds, and the playback plan live in `packages/game-engine/src/slalom`, and `slalom-local.ts` re-exports what the screen needs, so the web app reads BK Slalom through that one module. Like the other engines it is pure, and `apps/web/src/lib/bk-slalom-local.ts` stores its result in the device document under the Web Lock.

1. **Bet.** `startSlalomLocalRace` checks the request (`RED`, `BLUE`, or no side, and points only with a side), returns the stored race for a retried `commandId` (and refuses the id if the bet differs), refuses a race that has already run (`RACE_CLOSED`) or a start while the last race is still on screen (`RACE_IN_PROGRESS`), then checks the stake against the balance less held winnings and the 100 to 1,000 point limits. A refused bet changes nothing and draws no seed.
2. **Seed and course draw.** Only then does the engine draw the seed, 32 random bytes written as 64 hex digits. The race reads the first 63. The last digit's parity is the course draw: even puts rider A on the red course, odd on the blue one. The riders are the same model, so red's chance is exactly half whatever the model does.
3. **Race and settlement.** Both riders run at 60 steps a second in one course's frame, and whichever rider is on the other course is moved across onto it at the end, so the colour can never change the race. Each rider's luck is rolled from the seed, the rider, and the gate, so one rider's mistake never shifts the other's rolls. The first rider across the line wins, timed to the thousandth by stepping back to the line, and when both times read the same to the thousandth the earlier exact crossing still wins, as the photo-finish review shows; if both are out, the rider with more gates passed wins, then the one who passed that gate first. The engine settles the bet at x1.97, and the store writes the race and the points once.
4. **Timing.** The start also works out the playback plan, so the record knows when the gates open (`startedAt`, three seconds after the start) and when the result is in on screen (`finishedAt`): as the winner crosses the line, or, for a race decided at the line by less than 0.05 s, as the photo-finish review ends, four seconds after the replay stops.
5. **Replay.** The screen runs the race again from the seed with every frame and plays it on the plan: slow motion on falls and a photo finish, fast-forward after a disqualification, and for a whisker finish the review, the two riders at the line side by side frame by frame as the evidence, while the boards, the clock, the commentary, the riders, and the sound keep the winner back until it ends; such a race then reads to the thousandth everywhere, as the photo did, and only it carries the PHOTO FINISH labels. The plan only changes how fast race time passes on screen, never the race.
6. **Result.** The screen holds back the result, the bet's outcome, the payout in the balance, and the race's place in the recent strip and streak until `finishedAt`, or until the player skips ahead (`revealedAt`); until then the payout is held, so the lobby and the other games leave it out too and no bet can spend it. A reload mid-race resumes the playback.

A race stored by another engine version (`slalomEngineVersion`), or one this engine no longer runs the same way, shows its stored result without the playback.

## Card Table Model

The blackjack and baccarat engines in `packages/shared/src/blackjack-local.ts` and `packages/shared/src/baccarat-local.ts` are the source of truth for their tables. They deal and settle with the rules in `packages/game-engine`, and they answer in the game server's socket-contract types (`packages/shared/src/socket-events.ts`), so the server-era table screens render them unchanged. A hook replaces the socket on each page.

A command, step by step:

1. **Command.** A seat, bet, deal, or player action goes to the table's store (`apps/web/src/lib/blackjack-local.ts` or `apps/web/src/lib/baccarat-local.ts`) with a `commandId`. The store takes the device's Web Lock and re-reads the stored state.
2. **Rules.** The engine checks the command as the server did, with the same error codes. A refused command changes nothing, and a retried `commandId` changes nothing either.
3. **Automated phases.** Everything the server's timers did runs inside the command that starts it: the blackjack deal, and the dealer's turn and settlement after the last decision; the whole baccarat round, from the deal through the payout. The shoe is shuffled with `crypto.getRandomValues`. The store writes the result once, so the stored table rests only between rounds or on a player decision, and closing the page mid-round never loses a bet or a payout.
4. **Steps.** The command also returns every update the server would have sent, each with its time: the table snapshot, the table event, and the wallet update. `apps/web/src/lib/step-player.ts` plays them at the server's pace, then the page reads the stored table back, which also picks up a daily reward or another tab's change made meanwhile.

A reload during the animation shows the table where the round ends, without replaying the rest. The page runs one command at a time, as the server handled a socket's commands in order, and drops a click made while steps are still playing, since that click acted on a table that is already out of date.

## Wallet And Points

Every game's points live in one `localStorage` document, `bk-games:device:v1`, together with BK Derby's race history, the horses' records, the picks bought for the next race, BK Underground's league and nights, BK BMX's and BK Slalom's races, and both card tables. BK Derby's earlier document, `bk-games:bk-derby:v1`, is read once and carried over with its points, reward date, and races; the first write removes it. The rules stay conservative:

- The daily reward creates free points for play: 1,000 points per Korea-time day, claimable once per day, shared by every game.
- Every change re-reads the stored document inside a Web Lock and writes the new document once, so tabs cannot interleave and a change is never half applied. A bet and the points it spends are always saved together.
- A race start validates the whole slip, draws the seed if no bought pick has drawn it yet, and settles in one change; so do a BK Underground night, a BK BMX race, and a BK Slalom race. A blackjack or baccarat command runs its automated phases in one change too.
- Commands are idempotent by `commandId`: a retried start, pick, or bet returns the earlier result and charges once.
- Cancellation refunds use the stake stored on the ticket.
- A damaged race history, league, or table starts over on its own, and the points survive it.
- Nothing about the wallet is sent anywhere.

The device is the only authority, so a player can edit their own points in browser storage. The points are free, have no value, and never leave the device, so there is nothing to protect. Clearing the site's data or changing devices starts over at zero.

The app asks the browser to keep this storage persistent, which installed apps are usually granted. If storage is blocked, as in some private windows, the games still run from memory until the page closes.

The server wallet and ledger in `packages/db` keep their stricter rules (one database transaction per point mutation, idempotency keys, append-only ledger rows); see [WALLET_TRANSACTIONS.md](./WALLET_TRANSACTIONS.md). No live game uses them.

## Install And Offline

The app is an installable PWA. `apps/web/src/app/manifest.ts` describes it, and `apps/web/public/sw.js` caches it:

- The lobby, BK Derby, BK Underground, BK BMX, and BK Slalom pages are cached at install together with every `/_next` file they reference, plus the racing art and audio and the fighters' flags. BK BMX and BK Slalom draw on a canvas and make their sound with Web Audio, so their pages and build files, their self-hosted fonts included, are all they need. A page is stored only once its files are cached, so a cached page always opens offline. An install-time page must answer 200, so the hidden card tables, which redirect, and their card faces are left out.
- Page loads try the network first and fall back to the cache after three seconds or on failure. An uncached page redirects to the lobby offline.
- The app registers the worker as `/sw.js?v=<build>`, with a version that changes on every build, so each deploy installs a fresh cache. Racing art, audio, and flags live in a separate cache and are revalidated with conditional requests rather than downloaded again.
- Audio byte ranges are served from the cached file, which Safari needs to play the race music offline.
- The lobby's top bar has an Install app button: it opens the browser's install prompt where there is one, and shows the Share-menu steps on iPhone Safari.

The worker registers only in production builds.

## Dormant Server Features

These stay in the repository and still build, but the app no longer uses them:

- Better Auth accounts. `/auth` redirects to `/`, and the lobby shows no sign-in.
- The server BK Derby: the route handlers under `apps/web/src/app/api/racing/solo`, `apps/web/src/lib/racing-solo.ts`, and `packages/db/src/racing-solo.ts`, which place tickets, draw the seed, and settle in one PostgreSQL transaction.
- The server wallet, ledger, and daily reward in `packages/db`.
- The server versions of blackjack and baccarat: the NestJS game server's socket namespaces, their settlement in `packages/db`, the game-token route, and the blackjack admin API, off unless `CARD_GAMES_ENABLED=true`. The tables in the app do not depend on that switch.

The database client and Better Auth are created on first use, so the web app builds and serves every game without `DATABASE_URL` or `BETTER_AUTH_SECRET`.

## Local Development

Install dependencies:

```bash
corepack pnpm install
```

Run the web app:

```bash
corepack pnpm --filter web dev
```

Every game needs only the web app: no database and no environment variables. The service worker registers only in production builds; to try install and offline play locally, run `corepack pnpm --filter web build` and `corepack pnpm --filter web start`.

The dormant server features need more. Create a `.env` file at the repository root from `.env.example`, replace the placeholder secrets, then start PostgreSQL and apply the migrations:

```bash
docker compose up -d postgres
corepack pnpm db:migrate
```

Start the game server (`corepack pnpm --filter game-server dev`) only to work on the server versions of the card games, which also need `CARD_GAMES_ENABLED=true`.

Default local URLs:

| Service | URL |
|---|---|
| Web | `http://localhost:3000` |
| Game server (dormant card-game server only) | `http://localhost:4000` |

Useful checks:

```bash
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm --filter game-server test
corepack pnpm --filter @bk-games/db smoke:wallet
corepack pnpm --filter @bk-games/db smoke:daily-reward
corepack pnpm --filter @bk-games/db smoke:racing-wallet
corepack pnpm --filter @bk-games/db smoke:racing-solo
```

Automated tests run in `apps/game-server` (Jest), `packages/game-engine` (Vitest), and `packages/db` and `packages/shared` (Node test runner). The `packages/shared` tests cover the on-device engines. For BK Derby: the daily reward's Korea-time day, refused slips that change nothing, idempotent retries, settlement and payouts, replay determinism, history timing, and parsing stored state. For blackjack and baccarat: dealing, player actions, splits, doubles, surrender, the dealer's turn, payouts, refused bets that change nothing, idempotent retries, server-paced steps, the shoe, and parsing stored tables. For BK BMX: winning and losing bets, watching and picking for nothing, a bet checked before the seed is drawn, idempotent retries, when the result goes up and skipping ahead, replaying the settled race, the 30 races kept, and parsing stored races; its race model, odds, and playback plan have Vitest tests in `packages/game-engine`, including a fresh count of the 400 practice races behind the odds. For BK Slalom: winning and losing bets on either side, watching and picking for nothing, a bet checked before the seed is drawn, idempotent retries, when the result goes up and skipping ahead, the last 20 revealed races and the current streak leaving out a race still on screen, replaying the settled race, the 30 races kept, and parsing stored races; its Vitest tests in `packages/game-engine` check that flipping only the course draw swaps the colours and nothing else, that every race has one winner, red's share over 10,000 races, the balance ranges, the playback plan, and the payouts. For the device document: the shared wallet and daily reward, the coupon that pays every time, carrying BK Derby's earlier document over, a document from before BK BMX or BK Slalom getting a new race history, a damaged table or race history starting over without losing the points, and winnings held until their result is on screen: left out of every shown balance and refused to every live game's spend, then released at each game's own reveal or skip. The web package has typecheck and lint coverage, while its `test` script does not yet run unit tests. The root lint leaves out the dormant game server; its own lint, with known errors left while the server is off, is `corepack pnpm --filter game-server lint:legacy`. Database smoke scripts require a configured PostgreSQL instance and matching schema state, and cover the dormant server wallet and server BK Derby.

## Documentation Map

| Document | Purpose |
|---|---|
| [AGENTS.md](./AGENTS.md) | AI agent working rules, scope reporting, and commit discipline |
| [ENGINEERING_LOG.md](./ENGINEERING_LOG.md) | Public engineering progress log |
| [AUTH_STRUCTURE.md](./AUTH_STRUCTURE.md) | Auth, session, and game-token architecture (dormant) |
| [WALLET_TRANSACTIONS.md](./WALLET_TRANSACTIONS.md) | Wallet ledger and transaction strategy, server and on-device |
| [apps/web/README.md](./apps/web/README.md) | Web app routes, validation commands, and deployment notes |
| [apps/game-server/README.md](./apps/game-server/README.md) | Dormant card-game server modules, socket namespaces, and environment |
| [docs/archive/card-games/00_INDEX.md](./docs/archive/card-games/00_INDEX.md) | Card-game specs and the runbook for turning their server versions back on |
| [docs/15_HORSE_RACING_BACKEND_SPEC.md](./docs/15_HORSE_RACING_BACKEND_SPEC.md) | Original BK Derby design spec for a shared, scheduled race, written before implementation. The live game is single-player, so its schedule, socket, and broadcast sections no longer apply |
| [docs/17_BACKEND_TECHNICAL_OVERVIEW.md](./docs/17_BACKEND_TECHNICAL_OVERVIEW.md) | Backend technical overview (Korean) |
| [docs/22_BK_UNDERGROUND_DESIGN.md](./docs/22_BK_UNDERGROUND_DESIGN.md) | BK Underground design: the night, bout rules, hidden stats, record-based odds, the parlay slip, and the backlog (Korean) |
| [docs/23_BK_BMX_DESIGN.md](./docs/23_BK_BMX_DESIGN.md) | BK BMX design: the track, the riders, the race model, the fixed odds, the win bet, the gate call and playback plan, when the result shows, and the changes from the prototype (Korean) |
| [docs/24_BK_SLALOM_DESIGN.md](./docs/24_BK_SLALOM_DESIGN.md) | BK Slalom design: the two courses, the x1.97 odds and the course draw behind the exact 50:50, the race model, the start signal and playback plan, when the result shows, the recent-results strip and streak, and the measured balance (Korean) |
| [docs/18_BACKEND_DEPLOYMENT_CHECKLIST.md](./docs/18_BACKEND_DEPLOYMENT_CHECKLIST.md) | Deployment checklist (Korean) |
| [docs/19_NEXT16_PPR_ADOPTION_PLAN.md](./docs/19_NEXT16_PPR_ADOPTION_PLAN.md) | Next.js 16 Cache Components and Partial Prerendering adoption plan (Korean) |
| [docs/21_PPR_FINAL_PERFORMANCE_REPORT.md](./docs/21_PPR_FINAL_PERFORMANCE_REPORT.md) | Partial Prerendering final performance report (Korean) |
| [docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md](./docs/11_AI_AGENT_IMPLEMENTATION_DECISIONS.md) | Implementation decisions on idempotency, the ledger schema, refunds, private socket events, and stake limits (Korean) |
| [docs/06_POINT_WALLET.md](./docs/06_POINT_WALLET.md) | Early point-wallet policy draft (Korean), written before the racing build; its point amounts predate the current values |
| [docs/02_ARCHITECTURE.md](./docs/02_ARCHITECTURE.md) | Early monorepo architecture draft (Korean), written before the racing build |

## Portfolio Framing

BK Games demonstrates:

- Full-stack monorepo design across a Next.js frontend, a shared package for game rules and contracts, and a database package, with a NestJS real-time server kept for the dormant server versions of the card games.
- Three games moved from servers to the device with no account: BK Derby from a live multiplayer Socket.IO server, through server-authoritative single-player route handlers, to an on-device engine, and blackjack and baccarat from the Socket.IO server to on-device tables, each keeping its rules, contract types, error codes, and pacing.
- A deterministic seeded race model, so the animation and the settled result come from the same inputs, and a seed drawn only after the tickets are locked in.
- An on-device fight league with hidden fighter stats, odds from public records calibrated by simulation to carry no house margin, and a public event timeline that keeps HP off the screen.
- An on-device BMX race on a 60 Hz seeded physics model, with fixed odds counted from 400 practice races and pinned by a test, and a playback plan that times the slow motion and fast-forward so the stored finish matches the moment on screen.
- An on-device snowboard duel at fixed x1.97 odds on both sides, whose exact 50:50 comes from a course draw in the seed that the race never reads, not from tuning, and is checked over 10,000 races.
- Wallet reasoning around idempotency, all-or-nothing commands, integer multipliers, settlement, and refund, on PostgreSQL and on the device (Web Locks, one document and one write per change), and a payout display that never runs ahead of the game on screen.
- An installable, offline PWA built on a hand-written service worker that never caches a page without the files it needs.
- Measured rendering work with Next.js 16 Cache Components and Partial Prerendering.
- AI-assisted development with explicit scope control, cross-thread coordination, and reviewable work units.

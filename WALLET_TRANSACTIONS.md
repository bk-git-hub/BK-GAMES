# BK Games Wallet Transactions

Last updated: 2026-12-05

This document explains the current wallet mutation helper and the flows built on it.

No live game uses this server wallet: BK Derby, blackjack, and baccarat keep one shared wallet on the device (see [On-Device Wallet](#on-device-wallet) below). The server wallet, ledger, daily reward, server BK Derby, and the card games' server settlement described here stay in `packages/db` and still pass their tests, but the app does not call them. The database client is created on first use, so importing `@bk-games/db` no longer needs `DATABASE_URL` until a query runs.

## Goal

The wallet transaction layer answers:

```text
How do points move safely?
```

Implemented helper:

- `packages/db/src/wallet-transactions.ts`
- `packages/db/src/daily-rewards.ts`
- `packages/db/src/racing-betting.ts`
- `packages/db/src/racing-solo.ts`
- Exported from `@bk-games/db`

## Current Scope

Implemented:

- Transaction-safe wallet balance mutation.
- PostgreSQL row lock using `select ... for update`.
- Idempotency by `userId + idempotencyKey`.
- Wallet status check.
- Balance and locked-balance safety check.
- Ledger insert and wallet update in the same DB transaction.
- Wallet version increment on successful mutation.
- Daily reward claim service using the wallet mutation helper inside the same transaction.
- Manual smoke script: `pnpm --filter @bk-games/db smoke:wallet`
- Daily reward smoke script: `pnpm --filter @bk-games/db smoke:daily-reward`
- Racing ticket placement, settlement, and cancellation refund helpers: `packages/db/src/racing-betting.ts`
- Racing wallet smoke script: `pnpm --filter @bk-games/db smoke:racing-wallet`
- Single-player race start that places the slip, draws the seed, and settles in one transaction (dormant server BK Derby): `packages/db/src/racing-solo.ts`
- Single-player racing smoke script: `pnpm --filter @bk-games/db smoke:racing-solo`
- Admin point adjustment helper and API route: `packages/db/src/admin.ts`, `POST /api/admin/users/[userId]/points/adjust`

Not implemented yet:

- Locked-balance hold/release helper.
- Admin point adjustment UI.

## Main API

```ts
applyWalletMutation(input);
claimDailyReward(input);
placeRacingBet(input);
settleRacingRace(input);
cancelRacingRace(input);
startSoloRacingRace(input);
```

Important input fields:

- `userId`: must come from trusted server auth/session.
- `category`: `GAME`, `REWARD`, `ADMIN`, or `SYSTEM`.
- `gameType`: required only when `category = GAME`.
- `type`: ledger movement type, e.g. `DAILY_REWARD`, `BET`, `PAYOUT`.
- `delta`: point movement amount.
- `idempotencyKey`: unique command key for retry safety.
- `referenceType` and `referenceId`: what caused the movement.

Daily reward uses:

```text
category = REWARD
type = DAILY_REWARD
delta = DEFAULT_DAILY_REWARD_AMOUNT
idempotencyKey = daily-reward:{userId}:{claimDate}
referenceType = daily_reward
referenceId = daily-reward:{userId}:{claimDate}
```

Default daily reward policy:

- Amount: `1000`
- Claim date timezone: `Asia/Seoul`
- Caller may pass an explicit `claimDate` for tests or future policy control.

## Transaction Flow

```text
begin transaction
  check existing ledger by userId + idempotencyKey
  if same ledger exists, return it as idempotent

  lock wallet row with FOR UPDATE

  check existing ledger again after the lock
  if same ledger exists, return it as idempotent

  check wallet status is ACTIVE
  calculate balance_after
  reject if balance_after < 0
  reject if balance_after < locked_balance

  insert point_ledger
  update wallet balance and version
commit
```

Daily reward wraps the wallet mutation in a parent transaction:

```text
begin transaction
  apply DAILY_REWARD wallet mutation
  insert daily_reward_claims row
commit
```

This keeps `wallets`, `point_ledgers`, and `daily_reward_claims` atomic.

Racing uses the same pattern. Each flow runs in one transaction and passes that transaction to the wallet mutation helper:

```text
placeRacingBet
  lock race and table rows
  check the table is open and the ticket window is open
  lock wallet row and check stake limits against available balance
  apply BET wallet mutation
  insert racing_bets and racing_bet_selections rows

settleRacingRace
  lock race row
  write final ranks
  for each ticket: apply PAYOUT wallet mutation if it won, mark it WON or LOST
  mark race SETTLED

cancelRacingRace
  lock race row
  for each ticket: apply CANCEL_REFUND wallet mutation for the stored stake, mark it CANCELLED
  mark race CANCELLED
```

Racing idempotency keys:

```text
racing:bet:{raceId}:{userId}:{commandId}
racing:settlement:{raceId}:{betId}
racing:cancel:{raceId}:{betId}
```

Losing tickets do not create a settlement ledger row. Calling settlement or cancellation again for a finished race returns the stored result instead of moving points twice.

The dormant server BK Derby runs all three steps in one transaction, using the `InTransaction` variants of the same helpers:

```text
startSoloRacingRace
  lock the player's private racing table
  return the stored race if this commandId already started one
  lock wallet row and check the slip's total against available balance
  create the race and its entries
  for each ticket: placeRacingBetInTransaction (BET)
  draw a random seed and run the race simulation
  settleRacingRaceInTransaction (PAYOUT for each winner)
    or cancelRacingRaceInTransaction (CANCEL_REFUND) when no seed finishes in time
```

The start's `commandId` is unique per private table (`racing_races.start_command_id`), and ticket `n` on the slip uses `{commandId}:{n}` in its `racing:bet` key. A retry with the same `commandId` returns the stored race without moving points; the same `commandId` with different tickets fails with `IDEMPOTENCY_CONFLICT`. If any ticket is refused, the whole start rolls back.

## On-Device Wallet

The live games, BK Derby, BK Underground, BK BMX, BK Slalom, blackjack, and baccarat, keep one wallet in the browser. `packages/shared/src/device-local.ts` defines the device document, and `apps/web/src/lib/device-store.ts` stores it in `localStorage` under `bk-games:device:v1`:

```text
{ version: 1, balance, lastDailyRewardDate,
  racing: { nextRaceNo, races: [{ commandId, fingerprint, race }], records, nextRace },
  blackjack: { phase, seats, round, recentCommandIds, ... },
  baccarat: { shoe, nextRoundNo, recentRounds, recentCommandIds, ... },
  underground: { version, nextFight, standings, fights },
  bmx: { version, nextRaceNo, races },
  slalom: { version, nextRaceNo, races } }
```

`records` holds every stable horse's record, which sets BK Derby's odds, and `nextRace` holds the next race's seed and the tipsters' picks bought for it, once one is bought. `underground` holds BK Underground's next night, the fighters' standings, and its latest 30 nights. `bmx` holds BK BMX's next race number and its latest 30 races, each with its seed, pick, bet, and result. `slalom` holds BK Slalom's next race number and its latest 30 races the same way; the recent-results strip and the current streak are counted from those races and never stored. The game rules are pure functions over this document: `packages/shared/src/racing-local.ts` for BK Derby, `packages/shared/src/underground-local.ts` for BK Underground, `packages/shared/src/bmx-local.ts` for BK BMX, `packages/shared/src/slalom-local.ts` for BK Slalom, and `packages/shared/src/blackjack-local.ts` and `packages/shared/src/baccarat-local.ts` for the tables, which deal and pay with `packages/game-engine`. BK Derby's earlier document, `bk-games:bk-derby:v1` (`{ version: 1, balance, lastDailyRewardDate, nextRaceNo, races }`), is read when the new one is missing and carried over unchanged (`migrateRacingLocalState`); the first write removes it. A document from before the records gets them rebuilt from the pre-season and its stored races.

The server wallet's rules carry over in on-device form:

- **One write per change.** Each change runs inside a Web Lock (`bk-games:device`), re-reads the stored document, computes the next document, and writes it once. Two tabs cannot interleave, a change is never half applied, and a bet is never saved apart from the points it spends.
- **All-or-nothing starts.** `startRacingLocalRace` validates the whole slip before anything changes: request shape, then idempotency, then the slip's total against the balance, then each ticket's stake limits, the same order and error codes as the server. A refused slip leaves the document untouched. `startBmxLocalRace` checks a BK BMX bet the same way: request shape, idempotency, the race number, a race still on screen, the balance, then the stake limits. `startSlalomLocalRace` checks a BK Slalom bet in the same order.
- **All-or-nothing table commands.** A blackjack or baccarat command checks its bet against the table limits and the balance before anything changes, with the server's error codes. A command that starts an automated phase runs it to the end in the same change: the blackjack deal, the dealer's turn and settlement after the last decision, and the whole baccarat round. The stored table rests only between rounds or on a player decision, so closing the page never strands a bet.
- **Idempotency.** A race start is keyed by its `commandId`. Retrying returns the stored race without charging again; the same `commandId` with different tickets (compared by a fingerprint of type, horses, and stake) fails with `IDEMPOTENCY_CONFLICT`. A tipster's pick is bought with its own `commandId` the same way, and a race charges for each tipster's pick once. A BK BMX start is keyed by its `commandId` too, with a fingerprint of the race number, the pick, and the stake, and so is a BK Slalom start, with the side picked in place of the rider. Each table keeps its latest 32 command ids, and a retried table command changes nothing.
- **Settlement in the same change.** A pick's price is debited when it is bought. The race start debits the stakes, takes the seed drawn when the first pick was bought or draws one after the tickets are fixed, settles each ticket with integer payout math (`packages/shared/src/racing-tickets.ts`), and credits the payouts. Every horse finishes, so a race is never cancelled; races stored before race cards may still show a cancellation that refunded each ticket's stored stake. A BK BMX start debits the stake, draws the seed only after the bet is checked, runs the race, and credits a winning bet's payout, the stake times the fixed odds rounded down, in the same change; a BMX race is never cancelled either. A BK Slalom start does the same at x1.97 on either side (the stake times 197, divided by 100 and rounded down); every slalom race has exactly one winner, so it is never cancelled or refunded. Table payouts use the server's integer math too, rounding down any fraction: blackjack pays 3:2, baccarat's banker 0.95:1 and tie 8:1.
- **Held winnings.** BK Derby, BK Underground, BK BMX, and BK Slalom settle a bet when it starts and credit its winnings at once, but show the result only later, on screen. Until then the winnings are held: no balance on the device shows them and nothing may spend them. Each game's module says what it holds and until when, by exactly its screen's reveal rule (`getRacingLocalHeldWinnings`: the winning tickets of the race still running, until its last horse crosses the line; `getUndergroundLocalHeldWinnings`: a winning slip, until the slip is decided on screen; `getBmxLocalHeldWinnings` and `getSlalomLocalHeldWinnings`: a winning bet, until the result goes up), and skipping ahead ends the hold at once. `getDeviceLocalHeldWinnings` adds them up, with the earliest moment one ends, optionally leaving one game out, and `getDeviceLocalShownBalance` is the balance less all of them, never below 0. The lobby shows that balance, and each game page shows its own screen-synced balance less the other games' held winnings. Every spend command, a BK Derby slip or tipster pick and a BK Underground, BK BMX, or BK Slalom bet, takes the held amount (`held`, a decimal string, `"0"` when left out) and refuses with `INSUFFICIENT_BALANCE`, at its usual balance check, when the spend is more than the balance less it; a retried command still returns what it made, whatever is held. The points never move: they count as soon as their result is shown. Blackjack and baccarat show every result as it is dealt, hold nothing, and spend without looking at holds.
- **Daily reward.** 1,000 points once per Korea-time (UTC+9) day, shared by every game; claiming again the same day changes nothing.
- **Coupons.** A coupon code adds its points every time it is redeemed, an unlimited refill; BK99 adds 10,000. The code is read in any case, width, or spacing, and a code that is not a coupon changes nothing (`redeemDeviceLocalCoupon`). A code that pays only once would need a server to remember it, since another device or browser never sees this document. The first version of coupons paid once per device and kept a `redeemedCoupons` list; reading a document leaves that list behind.
- **Bounded history.** The device keeps the latest 50 races and 72 baccarat rounds. A damaged race history or table is dropped when the document is read and starts over, and the points survive it; only an unreadable wallet starts the whole document over. Race numbers keep counting up.

There is no ledger: each race record carries its tickets, stakes, and payouts, which is the history the race screen shows, and the tables show each change in their event feed and wallet updates while the page is open. If storage is blocked, the games run from memory until the page closes. The store asks the browser to keep the storage persistent (`navigator.storage.persist()`), which installed apps are usually granted.

The device is the authority, so a player can edit their own balance. That is acceptable here: the points are free, have no value, never leave the device, and buy nothing. Clearing site data or switching devices starts over at zero.

## Why Existing Ledger Is Checked Twice

Two identical requests can arrive at almost the same time.

The first request may insert the ledger while the second request is waiting for the wallet lock.

So the helper checks idempotency:

```text
before lock
after lock
```

This keeps retries safe and avoids double-applying the same command.

## Error Codes

The helper throws `WalletMutationError` with these codes:

- `INVALID_MUTATION`
- `WALLET_NOT_FOUND`
- `WALLET_NOT_ACTIVE`
- `INSUFFICIENT_BALANCE`
- `IDEMPOTENCY_CONFLICT`

## Delta Direction Rules

Debit types must use a negative `delta`:

- `BET`
- `DOUBLE_BET`
- `SPLIT_BET`
- `INSURANCE_BET`

Credit types must use a positive `delta`:

- `DAILY_REWARD`
- `SURRENDER_REFUND`
- `PAYOUT`
- `PUSH_REFUND`
- `CANCEL_REFUND`

`ADMIN_ADJUST` can be positive or negative, but not zero.

The racing flow uses `BET`, `PAYOUT`, and `CANCEL_REFUND`.

## Verification

Run:

```text
pnpm --filter @bk-games/db smoke:wallet
pnpm --filter @bk-games/db smoke:daily-reward
pnpm --filter @bk-games/db smoke:racing-wallet
pnpm --filter @bk-games/db smoke:racing-solo
```

The wallet smoke script creates a temporary user, profile, and wallet, then checks:

- `DAILY_REWARD +100` succeeds.
- Repeating the same reward with the same idempotency key returns the existing ledger.
- Two concurrent `BET -80` requests against a `100` balance allow only one success.
- Final balance is `20`.
- Ledger count is `2`.
- Temporary test data is deleted afterward.

Expected shape:

```json
{
  "rewardBalance": "100",
  "rewardRetryIdempotent": true,
  "debitFulfilled": 1,
  "debitRejected": 1,
  "debitRejectCodes": ["INSUFFICIENT_BALANCE"],
  "finalBalance": "20",
  "ledgerCount": 2
}
```

The daily reward smoke script checks:

- Two concurrent claims for the same date create one ledger and one claim.
- A retry for the same date returns as idempotent.
- A claim for the next date succeeds.
- Final balance is `2000`.
- Ledger count is `2`.
- Claim count is `2`.
- Temporary test data is deleted afterward.

Expected shape:

```json
{
  "sameDateIdempotentCount": 2,
  "retryIdempotent": true,
  "nextDateBalance": "2000",
  "finalBalance": "2000",
  "ledgerCount": 2,
  "claimCount": 2,
  "firstDateClaimCount": 1,
  "secondDateClaimCount": 1,
  "firstDateLedgerCount": 1
}
```

The racing wallet smoke script checks:

- A temporary user, wallet, racing table, and race can accept a ticket of every type.
- Retrying a ticket with the same `commandId` returns the same ticket and ledger without a second debit.
- Reusing a `commandId` with a different amount is rejected with `IDEMPOTENCY_CONFLICT`.
- Each ticket stores the expected multiplier numerator over a `10000` denominator.
- Settlement pays each winning ticket once, pays nothing for a losing ticket, and is idempotent when repeated.
- Cancelling a second race refunds its ticket once, and repeating the cancellation is idempotent.
- Final balance is `31070` after a `10000` grant, with `18` ledger rows.
- Temporary test data is deleted afterward.

The single-player racing smoke script checks:

- A start places the slip and settles it: the balance moves by the payout minus the stake, with one `BET` row per ticket and one `PAYOUT` row per winning ticket.
- Replaying the race from its seed lands on the settled finish order.
- Retrying a start with the same `commandId` charges once, including a retry that races the original.
- Reusing a `commandId` with different tickets fails with `IDEMPOTENCY_CONFLICT`; a wrong selection count or a stake under the minimum is refused.
- A slip that costs more than the wallet holds, or holds a ticket over the stake limit, is refused as a whole, leaving the wallet and the race count unchanged.
- While the race is on screen, the state returns it with its seed; afterwards it appears in race and ticket history.
- Each player has a private table, so another player starts from race 1.
- Concurrent starts by one player are serialized on the private table.
- Temporary test data is deleted afterward.

## Next Work

Open follow-ups:

```text
locked-balance hold/release helper
admin point adjustment UI
database-level protection against UPDATE or DELETE on point_ledgers
```

Recommended boundary:

```text
Use trusted server session/user identity.
Do not accept userId from browser payload.
Keep frontend UI work in the frontend thread.
```

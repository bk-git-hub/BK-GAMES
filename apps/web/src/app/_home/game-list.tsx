import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Club } from "lucide-react";

import { bmxRoster } from "@bk-games/shared/src/bmx-local";

import { getUndergroundPortraitUri } from "../underground/underground-art";

type Game = {
  description: string;
  // Left out of the lobby; next.config.ts also sends the game's route back
  // here and public/sw.js leaves it out of the offline cache.
  hidden?: boolean;
  href: string;
  kind: "cards" | "derby" | "underground" | "bmx" | "baccarat";
  name: string;
  status: string;
};

const games: Game[] = [
  {
    description: "Track-side racing tickets, camera chase, and result boards.",
    href: "/racing/bk-derby",
    kind: "derby",
    name: "BK Derby",
    status: "Open",
  },
  {
    description:
      "Five underground bouts a night with hidden stats. Pick one or all five on one slip.",
    href: "/underground",
    kind: "underground",
    name: "BK Underground",
    status: "New",
  },
  {
    description:
      "Eight riders, four jumps, three berms, and a random-start gate. Back one rider to win at fixed odds.",
    href: "/bmx",
    kind: "bmx",
    name: "BK BMX",
    status: "New",
  },
  {
    description:
      "Seven seats with splits and doubles, dealt at table pace against the dealer.",
    hidden: true,
    href: "/blackjack",
    kind: "cards",
    name: "Blackjack",
    status: "Open",
  },
  {
    description:
      "Player, Banker, and Tie bets with card-by-card reveals and live roads.",
    hidden: true,
    href: "/baccarat",
    kind: "baccarat",
    name: "Baccarat",
    status: "Open",
  },
];

const listedGames = games.filter((game) => !game.hidden);

export function GameList() {
  return (
    <section className="rounded-[1.35rem] border-[2px] border-[#111827] bg-[#fff8ed] p-5 shadow-[8px_9px_0_#0b3b73] sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Club className="size-5 text-[#c8272e]" />
            <h2 className="text-3xl font-black tracking-normal text-[#111827]">
              Games
            </h2>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-6 font-bold text-[#4b5874]">
            Pick a game and play with your free points.
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {listedGames.map((game) => (
          <GameCard game={game} key={game.name} />
        ))}
      </div>
    </section>
  );
}

function GameCard({ game }: { game: Game }) {
  return (
    <Link
      href={game.href}
      className="group flex flex-col overflow-hidden rounded-[1.25rem] border-[2px] border-[#111827] bg-[#fffaf0] shadow-[6px_7px_0_#0b3b73] transition hover:-translate-y-1 hover:shadow-[8px_10px_0_#c8272e] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#c8272e]"
    >
      <div className="border-b border-[#d8c09a] bg-white p-4">
        <GameVisual game={game} />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-xl font-black tracking-normal text-[#111827] lg:text-2xl">
            {game.name}
          </h3>
          <span className="rounded-full border border-[#0b3b73] bg-[#d8ecff] px-3 py-1 text-xs font-black tracking-normal text-[#0b3b73] uppercase">
            {game.status}
          </span>
        </div>
        <p className="mt-3 min-h-16 text-sm leading-6 text-[#4b5874]">
          {game.description}
        </p>
        <span className="mt-auto inline-flex items-center gap-2 self-start pt-5 text-sm font-black tracking-normal text-[#c8272e] uppercase transition group-hover:gap-3">
          Open
          <ArrowRight className="size-4" />
        </span>
      </div>
    </Link>
  );
}

function GameVisual({ game }: { game: Game }) {
  if (game.kind === "cards") {
    return (
      <div className="relative grid h-44 place-items-center overflow-hidden rounded-2xl bg-[#071c3f]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(216,236,255,0.28),transparent_35%),radial-gradient(circle_at_80%_10%,rgba(200,39,46,0.38),transparent_28%)]" />
        <div className="relative flex items-center justify-center gap-2">
          <Image
            alt=""
            className="h-auto w-20 rotate-[-8deg]"
            height={588}
            src="/cards/royal-noir/AS.svg"
            width={420}
          />
          <Image
            alt=""
            className="h-auto w-20 rotate-[8deg]"
            height={588}
            src="/cards/royal-noir/KH.svg"
            width={420}
          />
        </div>
      </div>
    );
  }

  if (game.kind === "underground") {
    return (
      <div className="relative grid h-44 place-items-center overflow-hidden rounded-2xl bg-[#171d29]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(255,230,168,0.34),transparent_55%)]" />
        <div className="relative flex items-center gap-3">
          <Image
            alt=""
            className="h-auto w-20 rounded-xl border-[3px] border-[#d8323a]"
            height={128}
            src={getUndergroundPortraitUri("taxi", "chubby")}
            unoptimized
            width={120}
          />
          <span className="text-2xl font-black text-[#f5c95f] italic">VS</span>
          <Image
            alt=""
            className="h-auto w-20 rounded-xl border-[3px] border-[#2f6fd6]"
            height={128}
            src={getUndergroundPortraitUri("nyang", "small")}
            unoptimized
            width={120}
          />
        </div>
      </div>
    );
  }

  if (game.kind === "bmx") {
    return (
      <div className="relative h-44 overflow-hidden rounded-2xl bg-[linear-gradient(180deg,#232a52_0%,#8c4e78_68%,#d98b5f_100%)]">
        <svg
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-24 w-full"
          preserveAspectRatio="none"
          viewBox="0 0 400 96"
        >
          <path
            d="M0 96V58q34 0 58-20h26q22 26 52 26 30 0 52-34h26q26 38 64 38 28 0 46-14 22-14 76-10v52Z"
            fill="#b26d40"
          />
          <path d="M0 96V76q100-8 200 0t200-2v22Z" fill="#7a4523" />
          <path d="M318 96V28h4v68Z" fill="#f4f6fb" />
          <path d="M322 28h26l-6 8 6 8h-26Z" fill="#c8272e" />
        </svg>
        <div className="absolute inset-x-4 top-6 mx-auto grid max-w-[18.5rem] grid-cols-8 gap-1.5">
          {bmxRoster.map((rider) => (
            <span
              className="grid aspect-square place-items-center rounded-md text-base font-black italic shadow-[inset_0_-3px_0_rgba(0,0,0,0.22)]"
              key={rider.id}
              style={{ background: rider.color, color: rider.ink }}
            >
              {rider.id}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (game.kind === "derby") {
    return (
      <div className="relative h-44 overflow-hidden rounded-2xl bg-[#c8272e]">
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[#f5c95f]" />
        <div className="absolute inset-x-0 bottom-[34%] h-1 bg-[#111827]/20" />
        <Image
          alt=""
          className="absolute top-1/2 left-1/2 z-10 h-auto w-[720%] max-w-none -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_16px_14px_rgba(7,28,63,0.42)]"
          height={181}
          src="/racing/generated-reference-style/horse-01-red-gallop-7f.png"
          width={1442}
        />
      </div>
    );
  }

  return (
    <div className="relative grid h-44 place-items-center overflow-hidden rounded-2xl bg-[#0b3b73]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(216,236,255,0.32),transparent_32%),radial-gradient(circle_at_78%_70%,rgba(200,39,46,0.4),transparent_35%)]" />
      <div className="absolute inset-x-4 top-3 flex items-center justify-between text-[0.62rem] font-black tracking-normal text-[#d8ecff] uppercase">
        <span>Player</span>
        <span>Banker</span>
      </div>
      <div className="relative flex items-center justify-center gap-2">
        <Image
          alt=""
          className="h-auto w-18 rotate-[-9deg]"
          height={588}
          src="/cards/royal-noir/9D.svg"
          width={420}
        />
        <div className="grid size-12 place-items-center rounded-full border border-[#f5c95f] bg-[#fff8ed] text-xs font-black text-[#0b3b73] shadow-[0_7px_0_rgba(7,28,63,0.22)]">
          Tie
        </div>
        <Image
          alt=""
          className="h-auto w-18 rotate-[9deg]"
          height={588}
          src="/cards/royal-noir/8C.svg"
          width={420}
        />
      </div>
    </div>
  );
}

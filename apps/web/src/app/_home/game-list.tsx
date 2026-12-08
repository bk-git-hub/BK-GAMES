import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Club } from "lucide-react";

import {
  getUndergroundArenaMarkup,
  getUndergroundSpriteMarkup,
} from "../underground/underground-art";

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

// BK Underground's card: two fighters squaring off in the game's own basement
// arena (brick wall, chain-link cage, hanging lamps, the crowd). The arena is
// drawn on a 1000 x 560 stage whose floor line is y 470.
const undergroundCardArt =
  getUndergroundArenaMarkup("lobby-arena") +
  `<ellipse cx="400" cy="472" rx="66" ry="13" fill="#000" opacity=".38"/>` +
  `<ellipse cx="600" cy="472" rx="66" ry="13" fill="#000" opacity=".38"/>` +
  `<g transform="translate(400 470)">${getUndergroundSpriteMarkup({
    fighterId: "taxi",
    build: "chubby",
    corner: "RED",
    pose: "guard",
    idPrefix: "lobby-red",
  })}</g>` +
  `<g transform="translate(600 470) scale(-1 1)">${getUndergroundSpriteMarkup({
    fighterId: "nyang",
    build: "small",
    corner: "BLUE",
    pose: "guard",
    idPrefix: "lobby-blue",
  })}</g>`;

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
      <div className="relative h-44 overflow-hidden rounded-2xl bg-[#111722]">
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full"
          dangerouslySetInnerHTML={{ __html: undergroundCardArt }}
          preserveAspectRatio="xMidYMid slice"
          viewBox="50 44 900 440"
        />
      </div>
    );
  }

  if (game.kind === "bmx") {
    return (
      <div className="relative h-44 overflow-hidden rounded-2xl bg-[#8c4e78]">
        <BmxHelmetArt />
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

// BK BMX's card: a BK full-face race helmet (peak, goggles, chin bar) resting
// on the dirt hills at dusk, beside the start flag.
function BmxHelmetArt() {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 400 200"
    >
      <defs>
        <linearGradient id="bmx-card-sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#232a52" />
          <stop offset=".68" stopColor="#8c4e78" />
          <stop offset="1" stopColor="#d98b5f" />
        </linearGradient>
        <radialGradient cx=".5" cy=".5" id="bmx-card-sun" r=".5">
          <stop offset="0" stopColor="#ffd98c" stopOpacity=".85" />
          <stop offset="1" stopColor="#ffd98c" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="bmx-card-lens" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#ffe08a" />
          <stop offset=".5" stopColor="#e5684f" />
          <stop offset="1" stopColor="#3f2a78" />
        </linearGradient>
        <linearGradient id="bmx-card-shell" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#e3363d" />
          <stop offset="1" stopColor="#b01f29" />
        </linearGradient>
      </defs>
      <rect fill="url(#bmx-card-sky)" height="200" width="400" />
      <circle cx="292" cy="132" fill="url(#bmx-card-sun)" r="74" />
      <path
        d="M0 200V146q34 0 58-20h26q22 26 52 26 30 0 52-34h26q26 38 64 38 28 0 46-14 22-14 76-10v58Z"
        fill="#b26d40"
      />
      <path d="M0 200V178q100-8 200 0t200-2v24Z" fill="#7a4523" />
      <path d="M318 200V122h4v78Z" fill="#f4f6fb" />
      <path d="M322 122h24l-6 8 6 8h-24Z" fill="#c8272e" />
      <ellipse cx="200" cy="181" fill="#3b1f10" opacity=".5" rx="84" ry="7" />
      <g
        stroke="#111827"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="4.5"
        transform="translate(90 38) scale(0.82) rotate(-4 133 90)"
      >
        {/* shell */}
        <path
          d="M34 158C14 132 8 84 30 54 52 22 104 6 150 12 186 17 208 36 214 62L218 108 246 118C252 122 252 130 248 134L236 154C232 162 224 166 214 166L120 172C80 174 50 170 34 158Z"
          fill="url(#bmx-card-shell)"
        />
        {/* chin bar and its vents */}
        <path
          d="M190 112L218 108 246 118C252 122 252 130 248 134L236 154C232 162 224 166 214 166L192 167C184 150 183 128 190 112Z"
          fill="#fff8ed"
        />
        <path d="M222 122l15 5M220 133l15 5M218 144l13 5" strokeWidth="3.5" />
        {/* crown stripe and shine */}
        <path d="M58 40C98 22 150 22 198 46" fill="none" strokeWidth="12" />
        <path
          d="M58 40C98 22 150 22 198 46"
          fill="none"
          stroke="#f5c95f"
          strokeWidth="6"
        />
        <path
          d="M40 74C46 56 58 44 74 36"
          fill="none"
          opacity=".6"
          stroke="#fff8ed"
          strokeWidth="5"
        />
        {/* goggle strap and goggles */}
        <path
          d="M20 98C68 84 128 78 180 74L180 98C130 100 72 108 24 124Z"
          fill="#0b3b73"
        />
        <text
          fill="#f5c95f"
          fontSize="18"
          fontStyle="italic"
          fontWeight="900"
          stroke="none"
          transform="rotate(-6 70 100)"
          x="70"
          y="104"
        >
          BK
        </text>
        <path
          d="M174 68C174 63 178 60 184 60H222C230 60 236 66 236 74V100C236 108 230 113 222 113H184C178 113 174 109 174 103Z"
          fill="#1f2937"
        />
        <path
          d="M182 71C182 68 184 67 187 67H221C225 67 228 70 228 74V99C228 103 225 106 221 106H187C184 106 182 104 182 101Z"
          fill="url(#bmx-card-lens)"
          strokeWidth="2.5"
        />
        <path
          d="M189 76h13M191 85h25"
          opacity=".8"
          stroke="#fff8ed"
          strokeWidth="3"
        />
        {/* peak */}
        <path
          d="M148 30C182 26 222 30 258 40L250 53C224 55 196 58 176 62 160 56 150 46 148 30Z"
          fill="#0b3b73"
        />
        <circle cx="164" cy="44" fill="#f5c95f" r="3.4" strokeWidth="2.2" />
        {/* race number */}
        <text
          fill="#fff8ed"
          fontSize="32"
          fontStyle="italic"
          fontWeight="900"
          paintOrder="stroke"
          strokeWidth="3"
          x="92"
          y="152"
        >
          99
        </text>
      </g>
    </svg>
  );
}

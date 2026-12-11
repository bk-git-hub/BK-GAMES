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
  kind: "cards" | "derby" | "underground" | "bmx" | "slalom" | "baccarat";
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
      "Two riders on red and blue courses, side by side. Back a side at ×1.97 — first across the line wins.",
    href: "/slalom",
    kind: "slalom",
    name: "BK Slalom",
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

  if (game.kind === "slalom") {
    return (
      <div className="relative h-44 overflow-hidden rounded-2xl bg-[#dcebfa]">
        <SlalomSlopeArt />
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

// BK Slalom's card: a groomed slope under a winter sky, ringed by snowy
// pines, with two riders carving the same way down the red and blue courses,
// set the same way side by side as in a parallel event, through their gates.
// As on a parallel course, each gate's short turning pole stands just inside
// the rider's turn and its tall outer pole further inside, with the flag
// fastened at the bottom of the gate: its base on the snow, low at the short
// pole and high at the tall one, which stands well above it. Each short pole
// stands clear of its trail, except at the two farthest gates of each course:
// the run-in from the start runs along the farthest gate's base, and at the
// next the trail, drawn as wide there as near the riders, is nearly as wide
// as the gate. Each tall pole stands more than a pole's width to the side of
// the next gate's, or well above it, so none reads as one long pole flagged
// on both sides. The dashed lines start a unit into their pattern, so that no
// dash ends against a pole's tip, and the gates and riders are drawn far to
// near, so that a gate nearer than a rider stands in front of its spray.
function SlalomSlopeArt() {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 400 176"
    >
      <defs>
        <linearGradient id="slalom-card-sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#86b6ea" />
          <stop offset="1" stopColor="#dcebfa" />
        </linearGradient>
        <linearGradient id="slalom-card-snow" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#eef4fb" />
          <stop offset=".45" stopColor="#ffffff" />
          <stop offset="1" stopColor="#f3f7fc" />
        </linearGradient>
        <radialGradient cx=".5" cy=".5" id="slalom-card-sun" r=".5">
          <stop offset="0" stopColor="#fffef6" />
          <stop offset=".45" stopColor="#fff9e4" stopOpacity=".9" />
          <stop offset="1" stopColor="#fff9e4" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect fill="url(#slalom-card-sky)" height="176" width="400" />
      <circle cx="338" cy="24" fill="url(#slalom-card-sun)" r="22" />
      <circle cx="338" cy="24" fill="#fffef8" r="8.5" />
      <path
        d="M0 50L26 38L48 44L82 18L104 33L126 26L156 42L190 22L214 35L238 28L266 44L300 12L326 33L350 27L376 39L400 31V76H0Z"
        fill="#a5bfe4"
      />
      <path
        d="M74 25L82 18L92 27L86 26L82 30L78 26Z M183 28L190 22L198 29L193 28L190 31L186 28Z M290 21L300 12L311 22L305 21L300 25L295 21Z"
        fill="#fff"
      />
      <path
        d="M0 62L34 48L62 56L102 41L138 56L172 47L202 58L236 45L270 58L310 43L346 56L374 49L400 55V82H0Z"
        fill="#6b8fc6"
      />
      <path
        d="M94 46L102 41L111 48L106 47L102 50L98 47Z M228 50L236 45L244 51L239 50L236 53L232 50Z M302 48L310 43L319 49L314 48L310 51L306 48Z"
        fill="#eef4fb"
      />
      <path
        d="M0 70C110 58 290 58 400 70V176H0Z"
        fill="url(#slalom-card-snow)"
      />
      <path d="M0 158C110 148 290 148 400 158V176H0Z" fill="#e4edf9" />
      <g fill="#dde7f4">
        <ellipse cx="47.5" cy="90" rx="6.8" ry="1.5" />
        <ellipse cx="59.2" cy="86" rx="5.4" ry="1.2" />
        <ellipse cx="35.3" cy="94" rx="5.8" ry="1.3" />
        <ellipse cx="355.5" cy="90" rx="6.8" ry="1.5" />
        <ellipse cx="343.2" cy="86" rx="5.4" ry="1.2" />
        <ellipse cx="367.3" cy="94" rx="5.8" ry="1.3" />
      </g>
      <g fill="#24506b">
        <path d="M46 71L49.5 77.8L47.9 77.5L50.9 83.5L49.1 83.2L51.9 88.1L46.9 88.1L46.9 90L45.1 90L45.1 88.1L40.1 88.1L42.9 83.2L41.1 83.5L44.1 77.5L42.5 77.8Z" />
        <path d="M58 71L60.8 76.4L59.5 76.1L61.9 80.9L60.4 80.6L62.6 84.5L58.7 84.5L58.7 86L57.3 86L57.3 84.5L53.4 84.5L55.6 80.6L54.1 80.9L56.5 76.1L55.2 76.4Z" />
        <path d="M34 78L37 83.8L35.6 83.4L38.2 88.6L36.6 88.2L39 92.4L34.8 92.4L34.8 94L33.2 94L33.2 92.4L29 92.4L31.4 88.2L29.8 88.6L32.4 83.4L31 83.8Z" />
        <path d="M354 71L357.5 77.8L355.9 77.5L358.9 83.5L357.1 83.2L359.9 88.1L354.9 88.1L354.9 90L353.1 90L353.1 88.1L348.1 88.1L350.9 83.2L349.1 83.5L352.1 77.5L350.5 77.8Z" />
        <path d="M342 71L344.8 76.4L343.5 76.1L345.9 80.9L344.4 80.6L346.6 84.5L342.7 84.5L342.7 86L341.3 86L341.3 84.5L337.4 84.5L339.6 80.6L338.1 80.9L340.5 76.1L339.2 76.4Z" />
        <path d="M366 78L369 83.8L367.6 83.4L370.2 88.6L368.6 88.2L371 92.4L366.8 92.4L366.8 94L365.2 94L365.2 92.4L361 92.4L363.4 88.2L361.8 88.6L364.4 83.4L363 83.8Z" />
      </g>
      <g fill="#f4f8fd">
        <path d="M46 71L47.6 74.2L46.6 73.7L46 74.6L45.3 73.7L44.4 74.2ZM46 77.8L48.4 79.5L46.8 79L46 79.9L45.1 79L43.6 79.5ZM46 83.2L49.2 84.7L47.1 84.1L46 85.1L44.7 84.1L42.8 84.7Z" />
        <path d="M58 71L59.3 73.5L58.5 73.1L58 73.8L57.5 73.1L56.7 73.5ZM58 76.4L59.9 77.8L58.7 77.3L58 78L57.3 77.3L56.1 77.8ZM58 80.6L60.5 81.8L58.9 81.3L58 82.1L57 81.3L55.5 81.8Z" />
        <path d="M34 78L35.4 80.7L34.5 80.2L34 81L33.4 80.2L32.6 80.7ZM34 83.8L36 85.2L34.7 84.7L34 85.5L33.2 84.7L32 85.2ZM34 88.2L36.7 89.5L34.9 89L34 89.8L32.9 89L31.3 89.5Z" />
        <path d="M354 71L355.6 74.2L354.6 73.7L354 74.6L353.3 73.7L352.4 74.2ZM354 77.8L356.4 79.5L354.8 79L354 79.9L353.1 79L351.6 79.5ZM354 83.2L357.2 84.7L355.1 84.1L354 85.1L352.7 84.1L350.8 84.7Z" />
        <path d="M342 71L343.3 73.5L342.5 73.1L342 73.8L341.5 73.1L340.7 73.5ZM342 76.4L343.9 77.8L342.7 77.3L342 78L341.3 77.3L340.1 77.8ZM342 80.6L344.5 81.8L342.9 81.3L342 82.1L341 81.3L339.5 81.8Z" />
        <path d="M366 78L367.4 80.7L366.5 80.2L366 81L365.4 80.2L364.6 80.7ZM366 83.8L368 85.2L366.7 84.7L366 85.5L365.2 84.7L364 85.2ZM366 88.2L368.7 89.5L366.9 89L366 89.8L364.9 89L363.3 89.5Z" />
      </g>
      <g
        fill="none"
        stroke="#bccfea"
        strokeDasharray="3.5 3"
        strokeDashoffset="1"
        strokeWidth="1.3"
      >
        <path d="M188.1 66.4L7 195.2" />
        <path d="M211.9 66.4L393 195.2" />
        <path d="M200 63V176" />
      </g>
      <g fill="none" strokeLinecap="round">
        <path
          d="M122.4 142.3 L124.4 141.7 L128.4 140.6 L133.8 139.1 L140.1 137.3 L147.1 135.4 L154.4 133.3 L161.5 131.1 L168.1 128.8 L173.5 126.5 L177.4 124.3 L179.4 122 L179.4 119.8 L177.8 117.6 L174.5 115.5 L169.9 113.5 L164.4 111.5 L158.6 109.5 L153.1 107.7 L148.6 105.9 L145.8 104.2 L145.2 102.6 L146.9 101 L149.9 99.5 L154 98.1 L159 96.7 L164.5 95.4 L170.3 94.1 L175.9 93 L181 91.8 L185.3 90.7 L188.3 89.7 L190 88.7 L190.3 87.7 L189.9 86.8 L188.8 85.9 L187.2 85.1 L185.1 84.3 L182.8 83.5 L180.5 82.8 L178.3 82.1 L176.3 81.4 L174.8 80.8 L173.9 80.2 L173.6 79.6 L174 79 L174.9 78.4 L176.2 77.9 L177.7 77.4 L179.4 76.9 L181.4 76.4 L183.4 76 L185.5 75.6 L187.5 75.1 L189.4 74.7 L191.2 74.3 L192.7 74 L193.8 73.6 L194.7 73.3 L195.2 72.9 L195.3 72.6 L195.2 72.3 L195 72 L194.6 71.7 L194.1 71.4 L193.5 71.1 L192.8 70.8 L192.1 70.6 L191.3 70.3 L190.5 70.1 L189.7 69.8 L189 69.6 L188.4 69.4 L187.9 69.2 L187.5 69 L187.2 68.8 L187.1 68.6 L187.2 68.4 L192.1 68.2 L192.2 68 L192.3 67.8"
          stroke="#bfd1ea"
          strokeWidth="1.8"
        />
        <path
          d="M243.1 110.4 L242.2 110.2 L240.3 109.8 L237.7 109.3 L234.7 108.6 L231.4 107.9 L227.9 107.1 L224.4 106.2 L221.2 105.3 L218.3 104.4 L216 103.4 L214.5 102.4 L214 101.4 L214.1 100.4 L214.8 99.4 L216 98.4 L217.7 97.4 L219.9 96.5 L222.5 95.5 L225.3 94.6 L228.3 93.6 L231.1 92.7 L233.6 91.9 L235.7 91 L237.2 90.1 L237.9 89.3 L237.7 88.5 L236.7 87.8 L235.3 87 L233.4 86.3 L231.1 85.6 L228.6 84.9 L225.8 84.2 L222.8 83.6 L219.9 82.9 L217 82.3 L214.3 81.8 L211.9 81.2 L209.8 80.6 L208.3 80.1 L207.3 79.6 L206.8 79.1 L206.8 78.6 L207 78.1 L207.5 77.7 L208.3 77.2 L209.2 76.8 L210.3 76.4 L211.4 76 L212.7 75.6 L213.9 75.2 L215.1 74.9 L216.2 74.5 L217.1 74.2 L217.8 73.8 L218.3 73.5 L218.5 73.2 L218.4 72.9 L218.1 72.6 L217.6 72.3 L217 72 L216.2 71.8 L215.4 71.5 L214.5 71.3 L213.5 71 L212.5 70.8 L211.5 70.5 L210.4 70.3 L209.3 70.1 L208.3 69.9 L207.3 69.7 L206.4 69.5 L205.6 69.3 L204.9 69.1 L204.3 68.9 L203.8 68.7 L203.5 68.5 L203.3 68.3 L207.9 68.2 L207.8 68 L207.7 67.8"
          stroke="#bfd1ea"
          strokeWidth="1.8"
        />
      </g>
      <g>
        <ellipse
          cx="189.3"
          cy="68.4"
          fill="#c9d9ee"
          opacity=".8"
          rx="1.1"
          ry="0.2"
        />
        <path d="M190 66.7L188.5 67.6L188.5 68.2L190 68.2Z" fill="#c8272e" />
        <path d="M190 68.2L188.5 68.2" stroke="#8e1a20" strokeWidth="0.6" />
        <path
          d="M190 68.3V65.7M188.5 68.3V67.6"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="205.3"
          cy="68.4"
          fill="#c9d9ee"
          opacity=".8"
          rx="1.1"
          ry="0.2"
        />
        <path d="M206 66.7L204.5 67.6L204.5 68.2L206 68.2Z" fill="#1f5fd1" />
        <path d="M206 68.2L204.5 68.2" stroke="#123d8f" strokeWidth="0.6" />
        <path
          d="M206 68.3V65.7M204.5 68.3V67.6"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="193"
          cy="72.9"
          fill="#c9d9ee"
          opacity=".8"
          rx="1.7"
          ry="0.4"
        />
        <path
          d="M191.9 70.6L194.1 71.9L194.1 72.7L191.9 72.7Z"
          fill="#c8272e"
        />
        <path d="M191.9 72.7L194.1 72.7" stroke="#8e1a20" strokeWidth="0.6" />
        <path
          d="M191.9 72.8V69.2M194.1 72.8V71.8"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="215.9"
          cy="72.9"
          fill="#c9d9ee"
          opacity=".8"
          rx="1.7"
          ry="0.4"
        />
        <path d="M214.8 70.6L217 71.9L217 72.7L214.8 72.7Z" fill="#1f5fd1" />
        <path d="M214.8 72.7L217 72.7" stroke="#123d8f" strokeWidth="0.6" />
        <path
          d="M214.8 72.8V69.2M217 72.8V71.8"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="178.7"
          cy="79.3"
          fill="#c9d9ee"
          opacity=".8"
          rx="2.3"
          ry="0.6"
        />
        <path d="M180.3 75.9L177.1 77.7L177.1 79L180.3 79Z" fill="#c8272e" />
        <path d="M180.3 79L177.1 79" stroke="#8e1a20" strokeWidth="0.6" />
        <path
          d="M180.3 79.1V73.9M177.1 79.1V77.7"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="211.5"
          cy="79.3"
          fill="#c9d9ee"
          opacity=".8"
          rx="2.3"
          ry="0.6"
        />
        <path d="M213 75.9L209.9 77.7L209.9 79L213 79Z" fill="#1f5fd1" />
        <path d="M213 79L209.9 79" stroke="#123d8f" strokeWidth="0.6" />
        <path
          d="M213 79.1V73.9M209.9 79.1V77.7"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="185.5"
          cy="88.5"
          fill="#c9d9ee"
          opacity=".8"
          rx="3.4"
          ry="0.8"
        />
        <path
          d="M183.2 83.8L187.8 86.4L187.8 88.1L183.2 88.1Z"
          fill="#c8272e"
        />
        <path d="M183.2 88.1L187.8 88.1" stroke="#8e1a20" strokeWidth="0.6" />
        <path
          d="M183.2 88.3V80.9M187.8 88.3V86.2"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="232.4"
          cy="88.5"
          fill="#c9d9ee"
          opacity=".8"
          rx="3.4"
          ry="0.8"
        />
        <path
          d="M230.1 83.8L234.6 86.4L234.6 88.1L230.1 88.1Z"
          fill="#1f5fd1"
        />
        <path d="M230.1 88.1L234.6 88.1" stroke="#123d8f" strokeWidth="0.6" />
        <path
          d="M230.1 88.3V80.9M234.6 88.3V86.2"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="152.6"
          cy="102"
          fill="#c9d9ee"
          opacity=".8"
          rx="4.9"
          ry="1.2"
        />
        <path
          d="M155.9 95.2L149.3 98.9L149.3 101.4L155.9 101.4Z"
          fill="#c8272e"
        />
        <path d="M155.9 101.4L149.3 101.4" stroke="#8e1a20" strokeWidth="0.7" />
        <path
          d="M155.9 101.7V91.1M149.3 101.7V98.7"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g>
        <ellipse
          cx="220.1"
          cy="102"
          fill="#c9d9ee"
          opacity=".8"
          rx="4.9"
          ry="1.2"
        />
        <path
          d="M223.3 95.2L216.8 98.9L216.8 101.4L223.3 101.4Z"
          fill="#1f5fd1"
        />
        <path d="M223.3 101.4L216.8 101.4" stroke="#123d8f" strokeWidth="0.7" />
        <path
          d="M223.3 101.7V91.1M216.8 101.7V98.7"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="0.8"
        />
      </g>
      <g transform="translate(243.1 110.4) scale(0.5 0.5)">
        <ellipse cx="2" cy="2.5" fill="#bcd0ea" opacity=".75" rx="25" ry="5" />
        <g fill="#c3d5ee">
          <circle cx="15.6" cy="-1.1" r="6.1" />
          <circle cx="21.6" cy="-6.1" r="5.5" />
          <circle cx="27.6" cy="-1.6" r="4.9" />
          <circle cx="25.6" cy="-12.1" r="4.5" />
          <circle cx="32.6" cy="-7.1" r="4.1" />
          <circle cx="36.6" cy="-14.1" r="3.5" />
          <circle cx="30.6" cy="-19.1" r="3.3" />
          <circle cx="39.6" cy="-2.1" r="3.1" />
          <circle cx="20.6" cy="-16.1" r="3.7" />
          <circle cx="42.6" cy="-10.1" r="2.7" />
          <circle cx="35.6" cy="-23.1" r="2.5" />
          <circle cx="45.6" cy="-17.1" r="2.2" />
        </g>
        <g fill="#fff">
          <circle cx="15" cy="-2" r="5.2" />
          <circle cx="21" cy="-7" r="4.6" />
          <circle cx="27" cy="-2.5" r="4" />
          <circle cx="25" cy="-13" r="3.6" />
          <circle cx="32" cy="-8" r="3.2" />
          <circle cx="36" cy="-15" r="2.6" />
          <circle cx="30" cy="-20" r="2.4" />
          <circle cx="39" cy="-3" r="2.2" />
          <circle cx="20" cy="-17" r="2.8" />
          <circle cx="42" cy="-11" r="1.8" />
          <circle cx="35" cy="-24" r="1.6" />
          <circle cx="45" cy="-18" r="1.3" />
        </g>
        <path
          d="M8 -1 Q 26 -8 44 -26"
          fill="none"
          opacity=".95"
          stroke="#dbe7f6"
          strokeLinecap="round"
          strokeWidth="7"
        />
        <g transform="rotate(-26)">
          <rect
            fill="#1d2433"
            height="6.8"
            rx="3.4"
            transform="rotate(8)"
            width="44"
            x="-22"
            y="-3.4"
          />
          <path
            d="M-20.5 -2.6 L19.5 3.1"
            stroke="#5f6f8c"
            strokeLinecap="round"
            strokeWidth="1.2"
            transform="rotate(8)"
          />
          <path
            d="M-9 -1.5 L-7.5 -13 L0 -21 M8 0.6 L8.5 -11.5 L0 -21"
            fill="none"
            stroke="#24304a"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="6.4"
          />
          <path
            d="M0 -21 L-2.5 -35"
            stroke="#1f5fd1"
            strokeLinecap="round"
            strokeWidth="10.5"
          />
          <path
            d="M-1.2 -24 L-2.4 -31"
            opacity=".55"
            stroke="#123d8f"
            strokeLinecap="round"
            strokeWidth="3.2"
          />
          <path
            d="M-3 -33 L-12.5 -25.5 L-19 -16.5"
            fill="none"
            stroke="#1f5fd1"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4.6"
          />
          <circle cx="-19.6" cy="-15.6" fill="#1d2433" r="2.6" />
          <path
            d="M-1.5 -33.5 L7.5 -31 L14.5 -33.5"
            fill="none"
            stroke="#1f5fd1"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4.6"
          />
          <circle cx="15.4" cy="-33.8" fill="#1d2433" r="2.6" />
          <circle
            cx="-3.6"
            cy="-42.6"
            fill="#fff"
            r="6.2"
            stroke="#1d2433"
            strokeWidth="1.6"
          />
          <path
            d="M-9.4 -42.2 Q-3.6 -39.4 2.2 -42.2 L2 -39.6 Q-3.6 -37 -9.2 -39.6Z"
            fill="#1d2433"
          />
          <path
            d="M-7 -40.6 Q-4.6 -39.6 -2.6 -40.4"
            fill="none"
            stroke="#f2c230"
            strokeLinecap="round"
            strokeWidth="1.3"
          />
        </g>
      </g>
      <g>
        <ellipse
          cx="170.6"
          cy="122.3"
          fill="#c9d9ee"
          opacity=".8"
          rx="7.1"
          ry="1.8"
        />
        <path
          d="M165.8 112.3L175.3 117.7L175.3 121.4L165.8 121.4Z"
          fill="#c8272e"
        />
        <path d="M165.8 121.4L175.3 121.4" stroke="#8e1a20" strokeWidth="1.1" />
        <path
          d="M165.8 121.8V106.2M175.3 121.8V117.5"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="1.2"
        />
      </g>
      <g>
        <ellipse
          cx="266.7"
          cy="122.3"
          fill="#c9d9ee"
          opacity=".8"
          rx="7.1"
          ry="1.8"
        />
        <path
          d="M261.9 112.3L271.4 117.7L271.4 121.4L261.9 121.4Z"
          fill="#1f5fd1"
        />
        <path d="M261.9 121.4L271.4 121.4" stroke="#123d8f" strokeWidth="1.1" />
        <path
          d="M261.9 121.8V106.2M271.4 121.8V117.5"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="1.2"
        />
      </g>
      <g transform="translate(122.4 142.3) scale(0.8 0.8)">
        <ellipse cx="2" cy="2.5" fill="#bcd0ea" opacity=".75" rx="25" ry="5" />
        <g fill="#c3d5ee">
          <circle cx="15.6" cy="-1.1" r="6.1" />
          <circle cx="21.6" cy="-6.1" r="5.5" />
          <circle cx="27.6" cy="-1.6" r="4.9" />
          <circle cx="25.6" cy="-12.1" r="4.5" />
          <circle cx="32.6" cy="-7.1" r="4.1" />
          <circle cx="36.6" cy="-14.1" r="3.5" />
          <circle cx="30.6" cy="-19.1" r="3.3" />
          <circle cx="39.6" cy="-2.1" r="3.1" />
          <circle cx="20.6" cy="-16.1" r="3.7" />
          <circle cx="42.6" cy="-10.1" r="2.7" />
          <circle cx="35.6" cy="-23.1" r="2.5" />
          <circle cx="45.6" cy="-17.1" r="2.2" />
        </g>
        <g fill="#fff">
          <circle cx="15" cy="-2" r="5.2" />
          <circle cx="21" cy="-7" r="4.6" />
          <circle cx="27" cy="-2.5" r="4" />
          <circle cx="25" cy="-13" r="3.6" />
          <circle cx="32" cy="-8" r="3.2" />
          <circle cx="36" cy="-15" r="2.6" />
          <circle cx="30" cy="-20" r="2.4" />
          <circle cx="39" cy="-3" r="2.2" />
          <circle cx="20" cy="-17" r="2.8" />
          <circle cx="42" cy="-11" r="1.8" />
          <circle cx="35" cy="-24" r="1.6" />
          <circle cx="45" cy="-18" r="1.3" />
        </g>
        <path
          d="M8 -1 Q 26 -8 44 -26"
          fill="none"
          opacity=".95"
          stroke="#dbe7f6"
          strokeLinecap="round"
          strokeWidth="7"
        />
        <g transform="rotate(-26)">
          <rect
            fill="#1d2433"
            height="6.8"
            rx="3.4"
            transform="rotate(8)"
            width="44"
            x="-22"
            y="-3.4"
          />
          <path
            d="M-20.5 -2.6 L19.5 3.1"
            stroke="#5f6f8c"
            strokeLinecap="round"
            strokeWidth="1.2"
            transform="rotate(8)"
          />
          <path
            d="M-9 -1.5 L-7.5 -13 L0 -21 M8 0.6 L8.5 -11.5 L0 -21"
            fill="none"
            stroke="#24304a"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="6.4"
          />
          <path
            d="M0 -21 L-2.5 -35"
            stroke="#c8272e"
            strokeLinecap="round"
            strokeWidth="10.5"
          />
          <path
            d="M-1.2 -24 L-2.4 -31"
            opacity=".55"
            stroke="#8e1a20"
            strokeLinecap="round"
            strokeWidth="3.2"
          />
          <path
            d="M-3 -33 L-12.5 -25.5 L-19 -16.5"
            fill="none"
            stroke="#c8272e"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4.6"
          />
          <circle cx="-19.6" cy="-15.6" fill="#1d2433" r="2.6" />
          <path
            d="M-1.5 -33.5 L7.5 -31 L14.5 -33.5"
            fill="none"
            stroke="#c8272e"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4.6"
          />
          <circle cx="15.4" cy="-33.8" fill="#1d2433" r="2.6" />
          <circle
            cx="-3.6"
            cy="-42.6"
            fill="#fff"
            r="6.2"
            stroke="#1d2433"
            strokeWidth="1.6"
          />
          <path
            d="M-9.4 -42.2 Q-3.6 -39.4 2.2 -42.2 L2 -39.6 Q-3.6 -37 -9.2 -39.6Z"
            fill="#1d2433"
          />
          <path
            d="M-7 -40.6 Q-4.6 -39.6 -2.6 -40.4"
            fill="none"
            stroke="#f2c230"
            strokeLinecap="round"
            strokeWidth="1.3"
          />
        </g>
      </g>
      <g>
        <ellipse
          cx="88"
          cy="166.2"
          fill="#c9d9ee"
          opacity=".8"
          rx="12"
          ry="2.9"
        />
        <path d="M96 149.3L80 158.4L80 164.6L96 164.6Z" fill="#c8272e" />
        <path d="M96 164.6L80 164.6" stroke="#8e1a20" strokeWidth="1.8" />
        <path
          d="M96 165.3V139.1M80 165.3V158"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="2"
        />
      </g>
      <g>
        <ellipse
          cx="255.3"
          cy="166.2"
          fill="#c9d9ee"
          opacity=".8"
          rx="12"
          ry="2.9"
        />
        <path
          d="M263.3 149.3L247.3 158.4L247.3 164.6L263.3 164.6Z"
          fill="#1f5fd1"
        />
        <path d="M263.3 164.6L247.3 164.6" stroke="#123d8f" strokeWidth="1.8" />
        <path
          d="M263.3 165.3V139.1M247.3 165.3V158"
          stroke="#2c3a52"
          strokeLinecap="round"
          strokeWidth="2"
        />
      </g>
    </svg>
  );
}

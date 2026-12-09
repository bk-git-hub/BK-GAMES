import type { ReactElement } from "react";

import type { RacingTipsterId } from "@bk-games/shared/src/racing-tipsters";

// The tipsters' profile pictures. They are drawn here, not served as files, so
// they show offline without another file for the service worker to cache.
// Each face fills a 100 by 100 square; the frame's class crops it to a circle.
// Shapes use flat colors, with no ids, so a face can show twice on a page.
const faces: Record<RacingTipsterId, ReactElement> = {
  // The Chairman.
  chairman: (
    <>
      {/* His box in the stands: deep green behind a gold rail. */}
      <rect width="100" height="100" fill="#123a2f" />
      <circle cx="50" cy="44" r="38" fill="#1a4d3e" />
      <path d="M0 71 H100" stroke="#c9a244" strokeWidth="2.2" />
      <path
        d="M10 71 V100 M30 71 V100 M70 71 V100 M90 71 V100"
        stroke="#c9a244"
        strokeWidth="1.2"
        opacity="0.6"
      />
      {/* A charcoal suit, a white shirt and a gold tie. */}
      <path
        d="M8 100 C10 84 26 77 50 77 C74 77 90 84 92 100 Z"
        fill="#2b2f36"
      />
      <path d="M39 78 L50 99 L61 78 Z" fill="#fbfbf7" />
      <path d="M46.5 78.5 H53.5 L52.4 82.8 H47.6 Z" fill="#b8892c" />
      <path d="M47.6 82.6 H52.4 L55 95 L50 100 L45 95 Z" fill="#d6a63a" />
      <path d="M39 78 L50 99 L44.5 101 L31 82 Z" fill="#1d2026" />
      <path d="M61 78 L50 99 L55.5 101 L69 82 Z" fill="#1d2026" />
      {/* An owner's rosette on the lapel. */}
      <path
        d="M67 91 L65.4 98.5 L68.3 96.6 Z M71 91 L72.6 98.5 L69.7 96.6 Z"
        fill="#c8323f"
      />
      <circle cx="69" cy="88" r="4.4" fill="#c8323f" />
      <circle cx="69" cy="88" r="2.1" fill="#f6d27a" />
      {/* Neck, ears and head. */}
      <rect x="43.5" y="64" width="13" height="15" fill="#e2b38f" />
      <ellipse cx="28.5" cy="50" rx="3.6" ry="5.6" fill="#ebc29f" />
      <ellipse cx="71.5" cy="50" rx="3.6" ry="5.6" fill="#ebc29f" />
      <ellipse cx="50" cy="48" rx="21.5" ry="24.5" fill="#f1cdaa" />
      {/* Silver hair at the temples. */}
      <path d="M28.6 48 C28 39 30 34 34.5 31.5 L35.5 42 Z" fill="#d9dde3" />
      <path d="M71.4 48 C72 39 70 34 65.5 31.5 L64.5 42 Z" fill="#d9dde3" />
      {/* A grey fedora with a black band. */}
      <ellipse cx="50" cy="31.5" rx="30" ry="5.6" fill="#454a53" />
      <path
        d="M32.5 31 C32.5 18 39.5 11 50 11 C60.5 11 67.5 18 67.5 31 Z"
        fill="#5a606b"
      />
      <path d="M33 25.8 H67 V31 H33 Z" fill="#17191d" />
      <path
        d="M43.5 12.6 Q50 16.4 56.5 12.6"
        stroke="#3f444c"
        strokeWidth="1.4"
        fill="none"
        strokeLinecap="round"
      />
      {/* Silver brows. */}
      <path
        d="M35 39.4 Q40 37.4 45 39.2"
        stroke="#c9ced6"
        strokeWidth="2.3"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M55 39.2 Q60 37.4 65 39.4"
        stroke="#c9ced6"
        strokeWidth="2.3"
        fill="none"
        strokeLinecap="round"
      />
      {/* Knowing, half-shut eyes behind gold-rimmed glasses. */}
      <circle cx="40.5" cy="46.5" r="6" fill="#fff8e6" opacity="0.32" />
      <circle cx="59.5" cy="46.5" r="6" fill="#fff8e6" opacity="0.32" />
      <path
        d="M37 47.2 Q40.5 45 44 47.2"
        stroke="#2a2420"
        strokeWidth="1.9"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M56 47.2 Q59.5 45 63 47.2"
        stroke="#2a2420"
        strokeWidth="1.9"
        fill="none"
        strokeLinecap="round"
      />
      <circle
        cx="40.5"
        cy="46.5"
        r="6"
        fill="none"
        stroke="#c9a244"
        strokeWidth="1.6"
      />
      <circle
        cx="59.5"
        cy="46.5"
        r="6"
        fill="none"
        stroke="#c9a244"
        strokeWidth="1.6"
      />
      <path d="M46.5 46.2 H53.5" stroke="#c9a244" strokeWidth="1.4" />
      {/* Nose, a silver moustache and a small, satisfied smile. */}
      <path
        d="M50 49 L48.4 55.4 L51.4 55.8"
        stroke="#cf9670"
        strokeWidth="1.7"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M39.5 60 Q45 56 50 58.6 Q55 56 60.5 60 Q55 62 50 60.8 Q45 62 39.5 60 Z"
        fill="#d9dde3"
      />
      <path
        d="M44.5 64.2 Q50 67 55.5 64.2"
        stroke="#8a4b3a"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
      />
    </>
  ),
  // The All-in Gentleman.
  granny: (
    <>
      {/* A spotlit lounge in wine red. */}
      <rect width="100" height="100" fill="#43162d" />
      <circle cx="50" cy="44" r="38" fill="#5c1f3d" />
      <path
        d="M17 27 l1.3 3 l3 1.3 l-3 1.3 l-1.3 3 l-1.3 -3 l-3 -1.3 l3 -1.3 Z"
        fill="#f6d27a"
      />
      <path
        d="M84 20 l1 2.3 l2.3 1 l-2.3 1 l-1 2.3 l-1 -2.3 l-2.3 -1 l2.3 -1 Z"
        fill="#f6d27a"
      />
      <path
        d="M87 57 l0.9 2 l2 0.9 l-2 0.9 l-0.9 2 l-0.9 -2 l-2 -0.9 l2 -0.9 Z"
        fill="#f6d27a"
      />
      {/* A navy suit, a white shirt and a red tie with a gold clip. */}
      <path
        d="M8 100 C10 84 26 77 50 77 C74 77 90 84 92 100 Z"
        fill="#26365f"
      />
      <path d="M39 78 L50 99 L61 78 Z" fill="#fbfbf7" />
      <path d="M46.5 78.5 H53.5 L52.4 82.8 H47.6 Z" fill="#a32535" />
      <path d="M47.6 82.6 H52.4 L55 95 L50 100 L45 95 Z" fill="#c8323f" />
      <rect x="45.2" y="88" width="9.6" height="2" rx="0.6" fill="#f2c14e" />
      <path d="M39 78 L50 99 L44.5 101 L31 82 Z" fill="#1b2747" />
      <path d="M61 78 L50 99 L55.5 101 L69 82 Z" fill="#1b2747" />
      {/* Betting tickets fanned in his breast pocket. */}
      <g transform="rotate(-22 71 93)">
        <rect x="68" y="83" width="6" height="9.5" rx="0.8" fill="#fff4d6" />
        <path d="M69 86 H73" stroke="#d33b4c" strokeWidth="1" />
      </g>
      <g transform="rotate(-3 71 93)">
        <rect x="68" y="82.5" width="6" height="10" rx="0.8" fill="#fffaf0" />
        <path d="M69 85.5 H73" stroke="#d33b4c" strokeWidth="1" />
      </g>
      <g transform="rotate(16 71 93)">
        <rect x="68" y="83" width="6" height="9.5" rx="0.8" fill="#fff4d6" />
        <path d="M69 86 H73" stroke="#d33b4c" strokeWidth="1" />
      </g>
      <path
        d="M65.5 93 L76.5 91.6"
        stroke="#16203d"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* Neck, ears and head. */}
      <rect x="43.5" y="64" width="13" height="15" fill="#e8bb95" />
      <ellipse cx="28.5" cy="49" rx="3.6" ry="5.6" fill="#efc7a5" />
      <ellipse cx="71.5" cy="49" rx="3.6" ry="5.6" fill="#efc7a5" />
      <ellipse cx="50" cy="47" rx="21.5" ry="25" fill="#f4d3b3" />
      {/* Slicked-back hair with a pomade shine. */}
      <path
        d="M28.5 45 C27 25 37 16 50 16 C63 16 73 25 71.5 45 C70.5 37 68.5 32.5 64 30 C56 27.5 44 27.5 36 30 C31.5 32.5 29.5 37 28.5 45 Z"
        fill="#191b22"
      />
      <path
        d="M38 28.5 Q40 21 47 17.6 M46 27.8 Q48 21 55 17.4 M54 27.8 Q57 21.5 63.5 19.6"
        stroke="#343947"
        strokeWidth="1.1"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M33.5 30 Q35 22.5 42 19"
        stroke="#7c8597"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      {/* Brows, one raised. */}
      <path
        d="M34.5 38.8 Q39.5 37.3 45 38.8"
        stroke="#191b22"
        strokeWidth="2.4"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M55 37 Q60.5 32.5 66 35.5"
        stroke="#191b22"
        strokeWidth="2.4"
        fill="none"
        strokeLinecap="round"
      />
      {/* Wide bloodshot eyes with pinpoint pupils, over the bags of many late nights. */}
      <ellipse cx="40" cy="44.6" rx="4" ry="3.3" fill="#ffffff" />
      <path
        d="M36.4 44.8 L38.3 45.3 M43.6 44 L42 45.1 M37.2 46.6 L38.7 46"
        stroke="#e46a6a"
        strokeWidth="0.6"
        strokeLinecap="round"
      />
      <circle cx="40.4" cy="44.8" r="1.25" fill="#1d1712" />
      <path
        d="M35.7 43.6 Q40 40.5 44.4 43.3"
        stroke="#191b22"
        strokeWidth="1.9"
        fill="none"
        strokeLinecap="round"
      />
      <ellipse cx="60" cy="44" rx="4" ry="3.6" fill="#ffffff" />
      <path
        d="M56.4 44.2 L58.3 44.8 M63.6 43.4 L62 44.6 M62.8 46.4 L61.4 45.6"
        stroke="#e46a6a"
        strokeWidth="0.6"
        strokeLinecap="round"
      />
      <circle cx="60.4" cy="44.2" r="1.25" fill="#1d1712" />
      <path
        d="M55.7 42.7 Q60 39.4 64.4 42.4"
        stroke="#191b22"
        strokeWidth="1.9"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M35.8 49.2 Q40 51.6 44.3 49.2"
        stroke="#a4708d"
        strokeWidth="1.4"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M36.9 51.9 Q40 53.4 43.2 51.9"
        stroke="#c491a9"
        strokeWidth="1"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M55.7 49.2 Q60 51.6 64.3 49.2"
        stroke="#a4708d"
        strokeWidth="1.4"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M56.8 51.9 Q60 53.4 63.1 51.9"
        stroke="#c491a9"
        strokeWidth="1"
        fill="none"
        strokeLinecap="round"
      />
      {/* Nose and a grin a little too wide. */}
      <path
        d="M50 46.5 L48.2 54.5 L51.5 55"
        stroke="#d39a74"
        strokeWidth="1.8"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M40 58.2 Q50 61.4 60.8 57.2 Q57.6 66.6 50 66.6 Q42.6 66.6 40 58.2 Z"
        fill="#fffdf7"
        stroke="#6e2b22"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M41.4 60.7 Q50 63.4 59.6 59.7"
        stroke="#d6c4b2"
        strokeWidth="0.8"
        fill="none"
      />
      <path
        d="M45.5 60.4 V65.2 M50 61.3 V66 M54.6 60.8 V65.4"
        stroke="#e3d5c6"
        strokeWidth="0.7"
      />
    </>
  ),
  // Excel Manager Oh.
  excel: (
    <>
      {/* A spreadsheet, with one cell selected. */}
      <rect width="100" height="100" fill="#e9f5ed" />
      <rect width="100" height="10" fill="#cfe7d6" />
      <path
        d="M0 10 H100 M0 20 H100 M0 30 H100 M0 40 H100 M0 50 H100 M0 60 H100 M0 70 H100 M0 80 H100 M0 90 H100"
        stroke="#a8d5b6"
        strokeWidth="0.7"
      />
      <path
        d="M10 0 V100 M30 0 V100 M50 0 V100 M70 0 V100 M90 0 V100"
        stroke="#a8d5b6"
        strokeWidth="0.7"
      />
      <rect
        x="70"
        y="60"
        width="20"
        height="10"
        fill="#fff6b0"
        stroke="#1f7a45"
        strokeWidth="2"
      />
      <rect x="88" y="68" width="3.5" height="3.5" fill="#1f7a45" />
      <path
        d="M73 66.5 V63.5 M76 66.5 V62 M79 66.5 V64.5 M82 66.5 V61.5"
        stroke="#1f7a45"
        strokeWidth="1.6"
      />
      {/* A gray suit, a green tie and his office ID card. */}
      <path
        d="M8 100 C10 85 26 78 50 78 C74 78 90 85 92 100 Z"
        fill="#3d4654"
      />
      <path d="M38 79 L50 100 L62 79 Z" fill="#ffffff" />
      <path d="M46.5 79 H53.5 L52.4 83.2 H47.6 Z" fill="#17603a" />
      <path d="M47.6 83 H52.4 L55 96 L50 101 L45 96 Z" fill="#1f7a45" />
      <path d="M41 79.5 L33 93" stroke="#2c6ed5" strokeWidth="2" />
      <rect
        x="25"
        y="90"
        width="14"
        height="11"
        rx="1.5"
        fill="#ffffff"
        stroke="#2c6ed5"
        strokeWidth="1.2"
      />
      <rect x="27.5" y="93" width="4" height="4" fill="#9fb3c8" />
      <path d="M33 94 H37 M33 96.5 H36" stroke="#9fb3c8" strokeWidth="1" />
      {/* Neck, ears and head. */}
      <rect x="43" y="66" width="14" height="14" fill="#e6b994" />
      <ellipse cx="27" cy="50" rx="4" ry="6" fill="#efc7a5" />
      <ellipse cx="73" cy="50" rx="4" ry="6" fill="#efc7a5" />
      <rect x="27" y="22" width="46" height="52" rx="20" fill="#f3d2b3" />
      {/* Side-parted hair with one strand standing up. */}
      <path
        d="M27 45 C25 26 36 18 52 18 C67 18 76 27 73 42 C71 33 64 28.5 56 29 C46 29 34 33 29 45 Z"
        fill="#1f2328"
      />
      <path
        d="M39 21 Q41.5 26 38 32"
        stroke="#f3d2b3"
        strokeWidth="1.7"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M56 18.5 Q58 11 65 11.5"
        stroke="#1f2328"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
      />
      {/* Worried brows. */}
      <path
        d="M32.5 37.5 L43 35.5"
        stroke="#1f2328"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M57 35.5 L67.5 37.5"
        stroke="#1f2328"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Tired eyes with dark circles. */}
      <circle cx="39" cy="46" r="2.3" fill="#1f2328" />
      <circle cx="61" cy="46" r="2.3" fill="#1f2328" />
      <path
        d="M35 50.5 Q39 53 43 50.5"
        stroke="#b48ab0"
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M57 50.5 Q61 53 65 50.5"
        stroke="#b48ab0"
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
      />
      {/* Square glasses. */}
      <rect
        x="31"
        y="39.5"
        width="16"
        height="13"
        rx="3"
        fill="#dff3ff"
        fillOpacity="0.35"
        stroke="#222831"
        strokeWidth="2.3"
      />
      <rect
        x="53"
        y="39.5"
        width="16"
        height="13"
        rx="3"
        fill="#dff3ff"
        fillOpacity="0.35"
        stroke="#222831"
        strokeWidth="2.3"
      />
      <path
        d="M47 45 H53 M31 44 L27.5 43 M69 44 L72.5 43"
        stroke="#222831"
        strokeWidth="2"
      />
      <path
        d="M55.5 49.5 L61 42"
        stroke="#ffffff"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.85"
      />
      {/* Nose and a nervous wavy mouth. */}
      <path
        d="M50 49 L48 56 L51 56.5"
        stroke="#d39a74"
        strokeWidth="1.8"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M41 63 Q43 60.5 45 63 T49 63 T53 63 T57 63 T59 62"
        stroke="#7a3b2e"
        strokeWidth="2.1"
        fill="none"
        strokeLinecap="round"
      />
      {/* A cold sweat. */}
      <path
        d="M77.5 27 Q73 34 75.5 37.5 Q79 39.5 81 36 Q82 32 77.5 27 Z"
        fill="#8fd0ff"
        stroke="#3a8fd6"
        strokeWidth="0.9"
      />
      <path
        d="M76.6 33.5 Q76.4 35.5 77.6 36.4"
        stroke="#ffffff"
        strokeWidth="0.9"
        fill="none"
        strokeLinecap="round"
      />
    </>
  ),
  // The Racetrack Regular.
  dream: (
    <>
      {/* The racetrack: sky, turf and the white rail. */}
      <rect width="100" height="100" fill="#a9d9f0" />
      <rect y="60" width="100" height="40" fill="#78b86a" />
      <rect y="55" width="100" height="4" fill="#ffffff" />
      <rect y="66" width="100" height="3" fill="#ffffff" />
      <path
        d="M9 55 V82 M25 55 V82 M75 55 V82 M91 55 V82"
        stroke="#ffffff"
        strokeWidth="2.4"
      />
      {/* Losing tickets, torn up, in the wind. */}
      <path
        d="M11 23 L20 21 L21.3 27 L19.6 26.4 L18.3 28.1 L16.6 27.2 L15 28.7 L13.4 27.6 L12.2 28.8 Z"
        fill="#fff8e1"
      />
      <path d="M12.4 24.8 L19.6 23.3" stroke="#e05a4f" strokeWidth="0.9" />
      <path
        d="M80 14 L88 16 L86.8 21.4 L85.3 20.4 L83.8 21.8 L82.4 20.6 L80.8 21.6 L79.3 20 Z"
        fill="#fff8e1"
      />
      <path d="M81.2 16.2 L87.1 17.7" stroke="#e05a4f" strokeWidth="0.9" />
      <path
        d="M86 33 L92 33.6 L91.6 38 L90.2 37.2 L89 38.3 L87.6 37.4 L86.2 38.1 Z"
        fill="#fff8e1"
      />
      {/* A khaki jumper with a zip. */}
      <path
        d="M8 100 C10 85 26 78 50 78 C74 78 90 85 92 100 Z"
        fill="#8f8257"
      />
      <path
        d="M36 79 L44 87.5 L50 80.5 L56 87.5 L64 79 Q50 75.5 36 79 Z"
        fill="#6f6442"
      />
      <path d="M50 81 V100" stroke="#5c5236" strokeWidth="1.4" />
      {/* His racing form, marked in red. */}
      <g transform="translate(4 -2) rotate(-12 24 91)">
        <rect
          x="10"
          y="80"
          width="27"
          height="23"
          fill="#f3efe2"
          stroke="#c9c2ac"
          strokeWidth="0.6"
        />
        <path d="M13 83.5 H30" stroke="#3b3b3b" strokeWidth="2.2" />
        <path
          d="M13 87.5 H34 M13 91 H31 M13 94.5 H34 M13 98 H29"
          stroke="#8a8a8a"
          strokeWidth="1.1"
        />
        <ellipse
          cx="25"
          cy="92.2"
          rx="6.2"
          ry="3.4"
          fill="none"
          stroke="#e53935"
          strokeWidth="1.5"
        />
      </g>
      {/* The red pen behind his ear. */}
      <path
        d="M80.5 31 L73.8 60"
        stroke="#e53935"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M80.5 31 L79.4 35.8"
        stroke="#a61f1f"
        strokeWidth="3.3"
        strokeLinecap="round"
      />
      {/* Neck, ears, a tanned head and stubble. */}
      <rect x="43" y="65" width="14" height="15" fill="#d9a37c" />
      <ellipse cx="26.5" cy="51" rx="4" ry="6" fill="#e2ad86" />
      <ellipse cx="73.5" cy="51" rx="4" ry="6" fill="#e2ad86" />
      <ellipse cx="50" cy="50" rx="23" ry="24.5" fill="#ebb991" />
      <path
        d="M28 52 Q29.5 72.5 50 74.6 Q70.5 72.5 72 52 Q66 60.5 58 59 Q50 57.5 42 59 Q34 60.5 28 52 Z"
        fill="#5f5a63"
        opacity="0.28"
      />
      {/* A faded red cap with a lucky horseshoe. */}
      <path
        d="M26.5 43 C25.5 23 37 14 50.5 14 C64 14 75.5 23 74 43 Z"
        fill="#c9503f"
      />
      <path
        d="M34 21 Q38 30 37.5 42.5 M67 21 Q63 30 63.5 42.5"
        stroke="#ad3f31"
        strokeWidth="1"
        fill="none"
      />
      <circle cx="50.5" cy="14.6" r="2.2" fill="#ad3f31" />
      <rect x="44" y="25" width="13" height="10" rx="2" fill="#fff4dc" />
      <path
        d="M46.6 26.8 L47.3 30.4 Q47.6 33.6 50.5 33.6 Q53.4 33.6 53.7 30.4 L54.4 26.8"
        stroke="#b98a2c"
        strokeWidth="2.3"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="47.6" cy="29.6" r="0.45" fill="#fff4dc" />
      <circle cx="53.4" cy="29.6" r="0.45" fill="#fff4dc" />
      <circle cx="48.9" cy="32.6" r="0.45" fill="#fff4dc" />
      <circle cx="52.1" cy="32.6" r="0.45" fill="#fff4dc" />
      <path
        d="M23 43.5 Q50 34 77.5 43.5 Q76.8 48.6 74 48 Q50 41.2 26 48 Q23.4 48.6 23 43.5 Z"
        fill="#a33a2d"
      />
      {/* Brows raised in hope over sleepy eyes. */}
      <path
        d="M34.5 48.6 Q39 46.2 43.5 47.6"
        stroke="#4a3b30"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M56.5 47.6 Q61 46.2 65.5 48.6"
        stroke="#4a3b30"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="39.5" cy="53.3" r="1.6" fill="#2b2018" />
      <circle cx="60.5" cy="53.3" r="1.6" fill="#2b2018" />
      <path
        d="M35.5 52.4 Q39.5 50.4 43.5 52.4"
        stroke="#2b2018"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M56.5 52.4 Q60.5 50.4 64.5 52.4"
        stroke="#2b2018"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M35.6 56.2 Q39.5 58.2 43.4 56.2"
        stroke="#a7735a"
        strokeWidth="1.3"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M56.6 56.2 Q60.5 58.2 64.4 56.2"
        stroke="#a7735a"
        strokeWidth="1.3"
        fill="none"
        strokeLinecap="round"
      />
      {/* A drinker's nose and a gap-toothed grin with a toothpick. */}
      <ellipse cx="50" cy="58" rx="3.6" ry="2.7" fill="#e0927a" />
      <path d="M41 63 Q50 71 59 62.5 Z" fill="#6e2a22" />
      <rect x="43.6" y="63" width="3.6" height="2.6" fill="#f6efd9" />
      <rect x="51.2" y="62.8" width="3.6" height="2.6" fill="#f6efd9" />
      <path
        d="M57.5 63.6 L67.5 60"
        stroke="#e9d3a3"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </>
  ),
};

export function TipsterAvatar({
  className,
  tipsterId,
}: {
  className?: string;
  tipsterId: RacingTipsterId;
}) {
  return (
    <span aria-hidden="true" className={className}>
      <svg focusable="false" viewBox="0 0 100 100">
        {faces[tipsterId]}
      </svg>
    </span>
  );
}

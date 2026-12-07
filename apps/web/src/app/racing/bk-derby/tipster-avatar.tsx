import type { ReactElement } from "react";

import type { RacingTipsterId } from "@bk-games/shared/src/racing-tipsters";

// The tipsters' profile pictures. They are drawn here, not served as files, so
// they show offline without another file for the service worker to cache.
// Each face fills a 100 by 100 square; the frame's class crops it to a circle.
// Shapes use flat colors, with no ids, so a face can show twice on a page.
const faces: Record<RacingTipsterId, ReactElement> = {
  granny: (
    <>
      {/* A gold sunburst behind the house's best. */}
      <rect width="100" height="100" fill="#f2b630" />
      <path
        d="M50 46 L50.0 -49.0 L74.6 -45.8 Z M50 46 L97.5 -36.3 L117.2 -21.2 Z M50 46 L132.3 -1.5 L141.8 21.4 Z M50 46 L145.0 46.0 L141.8 70.6 Z M50 46 L132.3 93.5 L117.2 113.2 Z M50 46 L97.5 128.3 L74.6 137.8 Z M50 46 L50.0 141.0 L25.4 137.8 Z M50 46 L2.5 128.3 L-17.2 113.2 Z M50 46 L-32.3 93.5 L-41.8 70.6 Z M50 46 L-45.0 46.0 L-41.8 21.4 Z M50 46 L-32.3 -1.5 L-17.2 -21.2 Z M50 46 L2.5 -36.3 L25.4 -45.8 Z"
        fill="#ffd45e"
      />
      <circle cx="50" cy="46" r="34" fill="#ffe28a" opacity="0.55" />
      <path
        d="M13 21 l1.3 3 l3 1.3 l-3 1.3 l-1.3 3 l-1.3 -3 l-3 -1.3 l3 -1.3 Z"
        fill="#fffbe6"
      />
      <path
        d="M87 27 l1 2.3 l2.3 1 l-2.3 1 l-1 2.3 l-1 -2.3 l-2.3 -1 l2.3 -1 Z"
        fill="#fffbe6"
      />
      {/* A purple hanbok with a white collar and a red ribbon. */}
      <path
        d="M8 100 C10 86 26 79 50 79 C74 79 90 86 92 100 Z"
        fill="#7b3fa0"
      />
      <path
        d="M37 80 L50 95 L63 80"
        stroke="#fffdf4"
        strokeWidth="5"
        fill="none"
        strokeLinejoin="round"
      />
      <path
        d="M53 93 Q60 94 63 101"
        stroke="#d9363e"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M53 93 Q58 99 55 102"
        stroke="#d9363e"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      {/* Neck. */}
      <rect x="43" y="66" width="14" height="15" fill="#e8b089" />
      {/* A gray bun held by a jade hairpin. */}
      <circle cx="50" cy="17" r="11" fill="#c7c8d0" />
      <path
        d="M42 12 Q50 8 58 12"
        stroke="#a8a9b3"
        strokeWidth="1.5"
        fill="none"
      />
      <rect
        x="28"
        y="15"
        width="44"
        height="4"
        rx="2"
        fill="#f5c542"
        stroke="#9a6a00"
        strokeWidth="0.8"
      />
      <circle
        cx="29.5"
        cy="17"
        r="3.6"
        fill="#2fa36b"
        stroke="#16603d"
        strokeWidth="0.8"
      />
      {/* Ears. */}
      <ellipse cx="25.5" cy="50" rx="4" ry="6" fill="#f1c39b" />
      <ellipse cx="74.5" cy="50" rx="4" ry="6" fill="#f1c39b" />
      {/* Head. */}
      <ellipse cx="50" cy="48" rx="25" ry="27" fill="#f6cfa6" />
      {/* Hair. */}
      <path
        d="M25 47 C23 27 36 20 50 20 C64 20 77 27 75 47 C71 35 61 30 50 31 C39 30 29 35 25 47 Z"
        fill="#d6d7de"
      />
      <path d="M50 21 L50 31" stroke="#a8a9b3" strokeWidth="1.4" />
      {/* Fifty years of reading faces. */}
      <path
        d="M41 35.5 Q50 33.5 59 35.5"
        stroke="#dcaa80"
        strokeWidth="1.1"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M29 47 l-3 -1.5 M29 49.5 l-3.4 0.3"
        stroke="#d9a37a"
        strokeWidth="1"
        strokeLinecap="round"
      />
      {/* Left eye: a sly squint. */}
      <path
        d="M32.5 41 Q38 38 43.5 40.5"
        stroke="#9e9fa8"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M33 48 Q38 44.5 43 48"
        stroke="#3b2a20"
        strokeWidth="2.6"
        fill="none"
        strokeLinecap="round"
      />
      {/* Rosy cheeks. */}
      <circle cx="35" cy="56" r="5" fill="#f28b82" opacity="0.45" />
      <circle cx="66" cy="58" r="4.5" fill="#f28b82" opacity="0.4" />
      {/* Nose. */}
      <path
        d="M50 49 Q46.5 55 50.5 57"
        stroke="#d48f63"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      {/* A grin with one gold tooth. */}
      <path d="M35 60 Q50 78 65 60 Z" fill="#6e2424" />
      <ellipse cx="50" cy="69.5" rx="7" ry="2.8" fill="#e56b6b" />
      <rect x="41" y="60" width="4.3" height="4.8" rx="0.8" fill="#fffdf4" />
      <rect x="45.6" y="60" width="4.3" height="4.8" rx="0.8" fill="#fffdf4" />
      <rect
        x="50.2"
        y="60"
        width="4.3"
        height="4.8"
        rx="0.8"
        fill="#ffd23f"
        stroke="#b07a00"
        strokeWidth="0.5"
      />
      <rect x="54.8" y="60" width="4.3" height="4.8" rx="0.8" fill="#fffdf4" />
      <circle cx="51.4" cy="61.4" r="0.7" fill="#fffbe0" />
      {/* Right eye, huge behind the magnifying glass she reads faces with. */}
      <path
        d="M71 56 L83 71"
        stroke="#5b3a1a"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      <circle cx="62" cy="45" r="12" fill="#d8f2ff" fillOpacity="0.55" />
      <path
        d="M54 33.5 Q61 29.5 68.5 32.5"
        stroke="#9e9fa8"
        strokeWidth="2.4"
        fill="none"
        strokeLinecap="round"
      />
      <ellipse
        cx="62"
        cy="45.5"
        rx="7"
        ry="7.5"
        fill="#ffffff"
        stroke="#3b2a20"
        strokeWidth="1"
      />
      <circle cx="63" cy="46.5" r="4.2" fill="#4a2f1d" />
      <circle cx="63.4" cy="46.9" r="2.1" fill="#140c07" />
      <circle cx="61.4" cy="44.6" r="1.4" fill="#ffffff" />
      <circle
        cx="62"
        cy="45"
        r="12"
        fill="none"
        stroke="#5b3a1a"
        strokeWidth="3.6"
      />
      <path
        d="M54.5 40 Q56.5 35.5 61 34.5"
        stroke="#ffffff"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        opacity="0.9"
      />
    </>
  ),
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
  dream: (
    <>
      {/* The night sky. */}
      <rect width="100" height="100" fill="#251f52" />
      <circle cx="50" cy="118" r="66" fill="#3b2f7c" />
      {/* Stars. */}
      <path
        d="M12 14 l1.2 2.8 l2.8 1.2 l-2.8 1.2 l-1.2 2.8 l-1.2 -2.8 l-2.8 -1.2 l2.8 -1.2 Z"
        fill="#fff4b8"
      />
      <circle cx="30" cy="8" r="1.1" fill="#ffffff" />
      <circle cx="7" cy="40" r="1" fill="#ffffff" />
      <path
        d="M90 60 l1 2.2 l2.2 1 l-2.2 1 l-1 2.2 l-1 -2.2 l-2.2 -1 l2.2 -1 Z"
        fill="#fff4b8"
      />
      <circle cx="12" cy="72" r="1.2" fill="#ffffff" />
      <circle cx="94" cy="82" r="1" fill="#ffffff" />
      {/* Zzz. */}
      <path
        d="M74 31 H81 L74 38.5 H81"
        stroke="#ffe08a"
        strokeWidth="2.4"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M83.5 19 H88.5 L83.5 24.5 H88.5"
        stroke="#ffe08a"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M90.5 9 H94 L90.5 13 H94"
        stroke="#ffe08a"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* A cotton robe. */}
      <path
        d="M8 100 C10 86 26 79 50 79 C74 79 90 86 92 100 Z"
        fill="#ece6d2"
      />
      <path d="M37 80 L53 101" stroke="#5a4636" strokeWidth="4.5" />
      <path d="M63 80 L49 97" stroke="#5a4636" strokeWidth="4.5" />
      {/* Neck, ears and head. */}
      <rect x="43" y="66" width="14" height="14" fill="#e3b28d" />
      <ellipse cx="27" cy="52" rx="4" ry="6" fill="#edc199" />
      <ellipse cx="73" cy="52" rx="4" ry="6" fill="#edc199" />
      <ellipse cx="50" cy="51" rx="23" ry="24" fill="#f2c9a2" />
      {/* A nightcap drooping to a pompom. */}
      <path d="M74 39 Q70 9 44 10 Q20 12 13 44 Q21 33 30 37 Z" fill="#6f5bd6" />
      <path
        d="M30 37 Q22 34 15.5 41"
        stroke="#8f7ff0"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M60 15 Q52 24 56 38 M44 11 Q37 22 41 38"
        stroke="#8f7ff0"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="13" cy="46" r="5.5" fill="#fffdf5" />
      <rect x="25" y="34" width="50" height="8.5" rx="4.2" fill="#fffdf5" />
      {/* Long drooping brows over closed eyes. */}
      <path
        d="M44 44.5 Q37 43 32.5 52"
        stroke="#ffffff"
        strokeWidth="3.6"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M56 44.5 Q63 43 67.5 52"
        stroke="#ffffff"
        strokeWidth="3.6"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M36.5 51 Q40.5 54.5 44.5 51"
        stroke="#3b2a20"
        strokeWidth="2.3"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M55.5 51 Q59.5 54.5 63.5 51"
        stroke="#3b2a20"
        strokeWidth="2.3"
        fill="none"
        strokeLinecap="round"
      />
      {/* A red nose. */}
      <ellipse cx="50" cy="58" rx="4.3" ry="3.4" fill="#ea8a78" />
      {/* A long white beard and mustache. */}
      <path
        d="M33 63 Q35 82 50 97 Q65 82 67 63 Q59 71 50 71 Q41 71 33 63 Z"
        fill="#f8f8f6"
        stroke="#d9d9d4"
        strokeWidth="0.8"
      />
      <path
        d="M44 85 Q47 89 50 85 M50 92 Q52 89 55 87"
        stroke="#d9d9d4"
        strokeWidth="1"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M50 61.5 Q41 58.5 32.5 65.5 Q42 67 50 63.5 Q58 67 67.5 65.5 Q59 58.5 50 61.5 Z"
        fill="#ffffff"
        stroke="#d9d9d4"
        strokeWidth="0.8"
      />
      {/* A snot bubble: he is fast asleep. */}
      <circle
        cx="58.5"
        cy="60"
        r="7.5"
        fill="#bfe6ff"
        fillOpacity="0.75"
        stroke="#7cc0ea"
        strokeWidth="1"
      />
      <path
        d="M55 56.5 Q57 54.6 59.5 54.8"
        stroke="#ffffff"
        strokeWidth="1.4"
        fill="none"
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

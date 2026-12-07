import type {
  UndergroundBuild,
  UndergroundCorner,
} from "@bk-games/shared/src/underground-local";

// BK Underground's drawings, made in code: a bust portrait for every fighter,
// a full-body sprite in a set of poses for the arena, and the arena itself.
// Everything here builds SVG markup from the constants below; nothing a player
// types ever reaches it.

const INK = "#12161f";
const SVG_NS = "http://www.w3.org/2000/svg";

type Point = readonly [number, number];

type HairStyle =
  | "buzz"
  | "messy"
  | "side"
  | "bowl"
  | "slick"
  | "pomp"
  | "oldman"
  | "hightop"
  | "topknot"
  | "mohawk"
  | "curly"
  | "idol"
  | "combover";

type HatStyle =
  | "cap"
  | "beret"
  | "chef"
  | "cook"
  | "beanie"
  | "cowboy"
  | "helmet"
  | "headband"
  | "mongkol"
  | "towel"
  | "sauna"
  | "army"
  | "visor"
  | "fur"
  | "feathers"
  | "flatcap"
  | "bowler"
  | "catears"
  | "mask";

type TopStyle =
  | "bare"
  | "tee"
  | "tank"
  | "shirt"
  | "suit"
  | "hoodie"
  | "stripes"
  | "gi"
  | "jersey"
  | "army"
  | "vest"
  | "apron"
  | "robe"
  | "chef"
  | "polo"
  | "sweater";

type Expression =
  | "neutral"
  | "smug"
  | "angry"
  | "sleepy"
  | "happy"
  | "smile"
  | "worried"
  | "drunk"
  | "blank"
  | "shout"
  | "cat"
  | "grin"
  | "crazy"
  | "effort"
  | "ouch"
  | "dizzy"
  | "ko"
  | "taunt"
  | "rage"
  | "win";

type Look = {
  skin: string;
  face: Expression;
  top: TopStyle;
  hair?: HairStyle;
  hc?: string;
  hairBack?: "long";
  hat?: HatStyle;
  hatc?: string;
  hatc2?: string;
  pom?: boolean;
  beard?: "stubble" | "goatee" | "full" | "long" | "braid";
  bc?: string;
  stache?: "thick" | "thin" | "curl";
  eyewear?: "shades" | "glasses" | "monocle";
  tc?: string;
  tc2?: string;
  trim?: string;
  tie?: string;
  tieTilt?: number;
  bow?: string;
  open?: boolean;
  num?: string;
  live?: boolean;
  scarf?: string;
  blush?: 1 | 2;
  circles?: boolean;
  sweat?: boolean;
  sparkle?: boolean;
  scar?: boolean;
  steam?: boolean;
  towel?: boolean;
  chain?: boolean;
  whistle?: boolean;
  bib?: string;
  mic?: boolean;
  headset?: string;
  spoon?: boolean;
  whiskers?: boolean;
  paint?: boolean;
  cauli?: boolean;
};

type Bust = {
  R: number;
  hy: number;
  top: number;
  sw: number;
  neck: number;
  trap: number;
  belly: number;
  wx: number;
};

// prettier-ignore
const BUSTS: Record<UndergroundBuild, Bust> = {
  small: { R: 27, hy: 58, top: 104, sw: 34, neck: 9, trap: 0, belly: 0, wx: 0 },
  skinny: { R: 24, hy: 54, top: 100, sw: 31, neck: 8, trap: 0, belly: 0, wx: -1 },
  lean: { R: 25, hy: 54, top: 99, sw: 40, neck: 10, trap: 2, belly: 0, wx: 0 },
  average: { R: 25, hy: 54, top: 99, sw: 45, neck: 11, trap: 3, belly: 0, wx: 1 },
  muscular: { R: 25, hy: 53, top: 97, sw: 54, neck: 14, trap: 9, belly: 0, wx: 1 },
  chubby: { R: 26, hy: 54, top: 100, sw: 50, neck: 15, trap: 3, belly: 6, wx: 4 },
  giant: { R: 23, hy: 50, top: 92, sw: 60, neck: 17, trap: 14, belly: 0, wx: 1 },
};

const SK = {
  a: "#f7d9c4",
  b: "#f2c9a6",
  c: "#eab58e",
  d: "#d9a074",
  e: "#c48a5e",
  f: "#a8714b",
  h: "#5a3620",
};
const HC = {
  blk: "#1c1a22",
  dbr: "#3b2a20",
  br: "#6b4a2f",
  bl: "#e2c46a",
  gin: "#c0622b",
  gr: "#b9bac4",
  wh: "#f1f1f1",
};

// prettier-ignore
const LOOKS: Record<string, Look> = {
  onepunch: { skin: SK.c, hair: "buzz", hc: HC.blk, face: "blank", beard: "stubble", bc: HC.blk, top: "apron", tc: "#8d96a3", tc2: "#f4f1ea" },
  zombie: { skin: "#e6cdb3", hair: "messy", hc: HC.blk, face: "sleepy", circles: true, top: "shirt", tc: "#e9eef4", tie: "#3c5a9a", tieTilt: 16 },
  gymrat: { skin: "#dca27a", hair: "buzz", hc: HC.blk, hat: "headband", hatc: "#c8272e", face: "smug", top: "tank", tc: "#1d2433" },
  goguma: { skin: SK.b, hair: "bowl", hc: HC.dbr, face: "blank", sweat: true, top: "tee", tc: "#7c4a8c" },
  nightshift: { skin: SK.b, hair: "side", hc: HC.blk, face: "sleepy", circles: true, top: "vest", tc: "#f4f1ea", tc2: "#2f9e5a" },
  makgeolli: { skin: "#e8bd98", hair: "oldman", hc: HC.gr, face: "drunk", blush: 1, beard: "long", bc: HC.wh, top: "tee", tc: "#e8e2d6" },
  taxi: { skin: "#f2b98b", hat: "cap", hatc: "#f5c518", hatc2: "#1d2433", eyewear: "shades", stache: "thick", bc: HC.blk, face: "grin", top: "tank", tc: "#f4f1ea" },
  trainee: { skin: SK.a, hair: "idol", hc: "#e7a7c4", face: "smile", sparkle: true, top: "tee", tc: "#1d2433" },
  scrub: { skin: SK.c, hat: "towel", hatc: "#f6a8b8", face: "smile", blush: 1, top: "bare" },
  sergeant: { skin: SK.c, hat: "army", hatc: "#5f6f3c", face: "smug", top: "army", tc: "#6b7b45" },
  goldspoon: { skin: SK.a, hair: "side", hc: HC.dbr, face: "smug", spoon: true, top: "suit", tc: "#1f2c4c", bow: "#c8272e" },
  backstab: { skin: SK.c, hair: "slick", hc: HC.blk, face: "smug", scar: true, top: "tee", tc: "#4a3b5c" },
  soccer: { skin: SK.d, hair: "combover", hc: HC.blk, face: "happy", whistle: true, top: "jersey", tc: "#c8272e", num: "10" },
  gamer: { skin: "#f3d6c0", hair: "messy", hc: HC.blk, face: "blank", circles: true, headset: "#2fd17a", top: "hoodie", tc: "#5d6675" },
  commuter: { skin: SK.b, hair: "side", hc: HC.blk, face: "angry", eyewear: "glasses", sweat: true, top: "suit", tc: "#4b5563", tie: "#1f3a6b" },
  sumo: { skin: SK.b, hair: "topknot", hc: HC.blk, face: "happy", top: "bare" },
  nyang: { skin: SK.a, hair: "bowl", hc: HC.br, hat: "catears", hatc: "#1d2433", face: "cat", whiskers: true, top: "tee", tc: "#f5c95f" },
  dimsum: { skin: SK.b, hat: "cook", hatc: "#f4f1ea", face: "happy", top: "chef", tc: "#f4f1ea" },
  mahjong: { skin: SK.c, hair: "oldman", hc: HC.gr, hat: "visor", hatc: "#2f9e5a", eyewear: "glasses", face: "smug", beard: "goatee", bc: HC.gr, top: "tank", tc: "#f4f1ea" },
  herder: { skin: SK.d, hat: "fur", hatc: "#8a4b2a", face: "neutral", blush: 1, top: "robe", tc: "#2b5fa8", tc2: "#f5c95f" },
  elephant: { skin: SK.e, hair: "buzz", hc: HC.blk, hat: "mongkol", face: "angry", top: "bare" },
  scooter: { skin: SK.d, hat: "helmet", hatc: "#7fb8e6", face: "happy", top: "tee", tc: "#2a8c82" },
  karaoke: { skin: SK.e, hair: "pomp", hc: HC.blk, face: "shout", mic: true, top: "shirt", tc: "#e95f9a", open: true },
  cricket: { skin: SK.f, hat: "cap", hatc: "#22356b", hatc2: "#1a2850", stache: "thin", bc: HC.blk, face: "neutral", top: "polo", tc: "#f4f1ea", tc2: "#22356b" },
  kebab: { skin: SK.d, hair: "curly", hc: HC.blk, stache: "thick", bc: HC.blk, face: "grin", top: "apron", tc: "#c8272e", tc2: "#f4f1ea" },
  marathon: { skin: SK.h, hair: "buzz", hc: "#141018", hat: "headband", hatc: "#2f9e5a", face: "neutral", bib: "37", top: "tank", tc: "#c8272e" },
  sprinter: { skin: SK.h, hair: "hightop", hc: "#141018", face: "smug", chain: true, top: "tank", tc: "#1d8a3a", trim: "#f5c518" },
  samba: { skin: SK.f, hair: "curly", hc: HC.dbr, hat: "feathers", face: "happy", chain: true, top: "bare" },
  groundgame: { skin: SK.e, hair: "buzz", hc: HC.dbr, beard: "full", bc: HC.dbr, cauli: true, face: "neutral", top: "gi", tc: "#f4f1ea" },
  burrito: { skin: SK.e, hat: "mask", hatc: "#c8272e", hatc2: "#f5c518", face: "grin", top: "bare" },
  streamer: { skin: SK.b, hair: "mohawk", hc: "#9be15d", face: "shout", headset: "#e9eef4", live: true, top: "hoodie", tc: "#2a2f3a" },
  brisket: { skin: "#efb08a", hat: "cowboy", hatc: "#7a4a24", beard: "full", bc: HC.gin, face: "smug", top: "apron", tc: "#a33b2e", tc2: "#3b2a20" },
  sorry: { skin: SK.a, hair: "side", hc: HC.br, hat: "beanie", hatc: "#c8272e", pom: true, face: "worried", blush: 1, top: "hoodie", tc: "#8c2f2f" },
  earlgrey: { skin: SK.a, hair: "side", hc: HC.br, hat: "bowler", hatc: "#1d2433", eyewear: "monocle", stache: "curl", bc: HC.br, face: "smug", top: "suit", tc: "#2b2f3a", tie: "#7c2d3a" },
  clover: { skin: SK.a, hat: "flatcap", hatc: "#56704a", beard: "full", bc: HC.gin, face: "happy", blush: 1, top: "tee", tc: "#2f8f4e" },
  mime: { skin: SK.a, hat: "beret", hatc: "#1d2433", paint: true, face: "worried", top: "stripes" },
  oven: { skin: SK.c, hat: "chef", hatc: "#f4f1ea", stache: "thick", bc: HC.blk, face: "grin", top: "chef", tc: "#f4f1ea", scarf: "#c8272e" },
  punctual: { skin: SK.a, hair: "side", hc: HC.bl, eyewear: "glasses", face: "neutral", top: "shirt", tc: "#cfe0f2", tie: "#1d2433" },
  viking: { skin: SK.a, hat: "beanie", hatc: "#2b3a55", hairBack: "long", hc: "#d6a24e", beard: "braid", bc: "#d6a24e", face: "neutral", top: "sweater", tc: "#e8e0cc" },
  sauna: { skin: "#f2b39a", hat: "sauna", hatc: "#cdb79a", face: "crazy", blush: 2, steam: true, towel: true, top: "bare" },
};

const fallbackLook: Look = {
  skin: SK.c,
  hair: "buzz",
  hc: HC.blk,
  face: "neutral",
  top: "tee",
  tc: "#5d6675",
};

const TRUNKS = [
  "#1d2433",
  "#f4f1ea",
  "#f5c518",
  "#2f9e5a",
  "#7c4a8c",
  "#e8772e",
  "#2a8c82",
  "#5d6675",
];

export const undergroundGloveColors: Record<UndergroundCorner, string> = {
  RED: "#d8323a",
  BLUE: "#2f6fd6",
};

function lookOf(fighterId: string) {
  return LOOKS[fighterId] ?? fallbackLook;
}

function trunksOf(fighterId: string) {
  let hash = 0;

  for (const char of fighterId) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }

  return TRUNKS[hash % TRUNKS.length] ?? TRUNKS[0];
}

function fmt(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function add(a: Point, b: Point): Point {
  return [a[0] + b[0], a[1] + b[1]];
}

function pathOf(points: readonly Point[]) {
  return `M${points.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join(" L")}`;
}

function shade(hex: string, amount: number) {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (c: number) =>
    Math.max(
      0,
      Math.min(
        255,
        Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount),
      ),
    );

  return `#${[value >> 16, (value >> 8) & 255, value & 255]
    .map((c) => channel(c).toString(16).padStart(2, "0"))
    .join("")}`;
}

function luminance(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);

  return (
    (0.299 * (value >> 16) +
      0.587 * ((value >> 8) & 255) +
      0.114 * (value & 255)) /
    255
  );
}

function stroke(width = 2.2) {
  return `stroke="${INK}" stroke-width="${width}" stroke-linejoin="round"`;
}

function limb(points: readonly Point[], width: number, color: string) {
  const d = pathOf(points);

  return (
    `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width + 8}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
  );
}

function glove(elbow: Point, wrist: Point, radius: number, color: string) {
  const dx = wrist[0] - elbow[0];
  const dy = wrist[1] - elbow[1];
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const center: Point = [
    wrist[0] + ux * radius * 0.4,
    wrist[1] + uy * radius * 0.4,
  ];

  return (
    limb(
      [
        [wrist[0] - ux * radius * 0.9, wrist[1] - uy * radius * 0.9],
        [wrist[0] - ux * radius * 0.35, wrist[1] - uy * radius * 0.35],
      ],
      radius * 0.9,
      "#f4f1ea",
    ) +
    `<circle cx="${fmt(center[0])}" cy="${fmt(center[1])}" r="${radius}" fill="${color}" stroke="${INK}" stroke-width="4"/>` +
    `<ellipse cx="${fmt(center[0] - radius * 0.3)}" cy="${fmt(center[1] - radius * 0.38)}" rx="${fmt(radius * 0.34)}" ry="${fmt(radius * 0.22)}" fill="#fff" fill-opacity=".38"/>`
  );
}

// ---- Heads, shared by the portraits and the arena sprites ----

const FACES: Record<Expression, readonly [string, string, string]> = {
  neutral: ["dot", "flat", "line"],
  smug: ["half", "smug", "smirk"],
  angry: ["dot", "angry", "frown"],
  sleepy: ["closed", "droop", "o"],
  happy: ["happy", "raised", "open"],
  smile: ["dot", "raised", "smile"],
  worried: ["dot", "worried", "wavy"],
  drunk: ["closed", "worried", "smile"],
  blank: ["small", "none", "flat"],
  shout: ["wide", "raised", "big"],
  cat: ["happy", "none", "cat"],
  grin: ["dot", "angry", "grin"],
  crazy: ["crazy", "raised", "grin"],
  effort: ["dot", "angry", "grin"],
  ouch: ["closed", "worried", "big"],
  dizzy: ["crazy", "worried", "wavy"],
  ko: ["x", "none", "o"],
  taunt: ["half", "smug", "grin"],
  rage: ["wide", "angry", "big"],
  win: ["happy", "raised", "open"],
};

function eyes(kind: string, hy: number, dark: boolean) {
  const ey = hy + 1;

  return [-1, 1]
    .map((sign) => {
      const x = 60 + sign * 9;
      const white =
        dark && (kind === "dot" || kind === "small" || kind === "half")
          ? `<circle cx="${x}" cy="${ey}" r="4" fill="#fff"/>`
          : "";

      if (white) {
        return (
          white +
          (kind === "half"
            ? `<circle cx="${x}" cy="${ey + 0.6}" r="2.2" fill="${INK}"/><path d="M${x - 4.2} ${ey - 1.6} L${x + 4.2} ${ey - 1.6}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`
            : `<circle cx="${x}" cy="${ey}" r="2.2" fill="${INK}"/>`)
        );
      }

      switch (kind) {
        case "dot":
          return `<circle cx="${x}" cy="${ey}" r="2.6" fill="${INK}"/>`;
        case "small":
          return `<circle cx="${x}" cy="${ey}" r="1.7" fill="${INK}"/>`;
        case "wide":
          return `<circle cx="${x}" cy="${ey}" r="4.2" fill="#fff" ${stroke(1.8)}/><circle cx="${x}" cy="${ey}" r="1.9" fill="${INK}"/>`;
        case "half":
          return `<circle cx="${x}" cy="${ey + 0.6}" r="2.4" fill="${INK}"/><path d="M${x - 4} ${ey - 1.4} L${x + 4} ${ey - 1.4}" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
        case "closed":
          return `<path d="M${x - 4} ${ey} Q${x} ${ey + 2.6} ${x + 4} ${ey}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
        case "happy":
          return `<path d="M${x - 4} ${ey + 1.5} Q${x} ${ey - 3.6} ${x + 4} ${ey + 1.5}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
        case "crazy":
          return `<circle cx="${x}" cy="${ey}" r="4.8" fill="#fff" ${stroke(1.8)}/><circle cx="${x + sign * 1.6}" cy="${ey - 1}" r="1.2" fill="${INK}"/>`;
        case "x":
          return `<path d="M${x - 3.5} ${ey - 3.5} L${x + 3.5} ${ey + 3.5} M${x + 3.5} ${ey - 3.5} L${x - 3.5} ${ey + 3.5}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
        default:
          return "";
      }
    })
    .join("");
}

function brows(kind: string, hy: number, color: string) {
  if (kind === "none") {
    return "";
  }

  const y = hy - 7;
  const a = 51;
  const b = 69;
  const segment = (x1: number, y1: number, x2: number, y2: number) =>
    `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>`;
  const arc = (x: number, lift = 4) =>
    `<path d="M${x - 5} ${y} Q${x} ${y - lift} ${x + 5} ${y}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>`;

  switch (kind) {
    case "flat":
      return segment(a - 5, y, a + 4, y) + segment(b - 4, y, b + 5, y);
    case "droop":
      return (
        segment(a - 5, y + 1.5, a + 4, y) + segment(b - 4, y, b + 5, y + 1.5)
      );
    case "raised":
      return arc(a, 5) + arc(b, 5);
    case "angry":
      return (
        segment(a - 5, y - 2, a + 4, y + 2) +
        segment(b - 4, y + 2, b + 5, y - 2)
      );
    case "worried":
      return (
        segment(a - 5, y + 1, a + 4, y - 3) +
        segment(b - 4, y - 3, b + 5, y + 1)
      );
    case "smug":
      return segment(a - 5, y, a + 4, y) + arc(b, 5);
    default:
      return "";
  }
}

function mouth(kind: string, hy: number, dark: boolean): string {
  const m = hy + 15;
  const line = `fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round"`;
  const outlined = ["line", "flat", "smirk", "smile", "frown", "wavy", "cat"];

  if (dark && outlined.includes(kind)) {
    return mouth(kind, hy, false).replace(
      /<path d="([^"]+)"/,
      (all, d: string) =>
        `<path d="${d}" fill="none" stroke="#f2d3c2" stroke-width="5" stroke-linecap="round" opacity=".9"/>${all}`,
    );
  }

  switch (kind) {
    case "line":
      return `<path d="M55 ${m} L65 ${m}" ${line}/>`;
    case "flat":
      return `<path d="M56.5 ${m} L63.5 ${m}" ${line}/>`;
    case "smirk":
      return `<path d="M54 ${m} Q60 ${m + 2.5} 67 ${m - 3}" ${line}/>`;
    case "smile":
      return `<path d="M53 ${m - 1.5} Q60 ${m + 5} 67 ${m - 1.5}" ${line}/>`;
    case "open":
      return `<path d="M52 ${m - 2} Q60 ${m + 10} 68 ${m - 2} Z" fill="#7d161b" ${stroke(2)}/><path d="M54 ${m - 0.8} L66 ${m - 0.8}" stroke="#fff" stroke-width="2"/>`;
    case "frown":
      return `<path d="M54 ${m + 2} Q60 ${m - 3} 66 ${m + 2}" ${line}/>`;
    case "o":
      return `<ellipse cx="60" cy="${m + 1}" rx="2.6" ry="2.2" fill="${INK}"/>`;
    case "big":
      return `<ellipse cx="60" cy="${m + 2}" rx="5.5" ry="6.5" fill="#7d161b" ${stroke(2)}/><ellipse cx="60" cy="${m + 5.5}" rx="3" ry="2" fill="#e8796b"/>`;
    case "wavy":
      return `<path d="M53 ${m} Q56 ${m - 3} 59.5 ${m} Q63 ${m + 3} 67 ${m}" ${line}/>`;
    case "grin":
      return `<path d="M51 ${m - 3} L69 ${m - 3} Q67 ${m + 6} 60 ${m + 6} Q53 ${m + 6} 51 ${m - 3} Z" fill="#fff" ${stroke(2)}/><path d="M52 ${m + 0.5} L68 ${m + 0.5}" stroke="${INK}" stroke-width="1.2" opacity=".6"/>`;
    case "cat":
      return `<path d="M54 ${m - 1} Q57 ${m + 3} 60 ${m - 1} Q63 ${m + 3} 66 ${m - 1}" ${line}/>`;
    default:
      return "";
  }
}

function headBase(look: Look, bust: Bust) {
  const { hy, R } = bust;
  const rx = R + bust.wx;
  let markup = [-1, 1]
    .map(
      (sign) =>
        `<circle cx="${60 + sign * (rx - 1)}" cy="${hy + 3}" r="${look.cauli ? 6.5 : 5}" fill="${look.skin}" ${stroke()}/>` +
        (look.cauli
          ? `<path d="M${60 + sign * (rx + 1)} ${hy} q${sign * 3} 3 0 6" fill="none" stroke="${INK}" stroke-width="1.4"/>`
          : ""),
    )
    .join("");

  markup += `<ellipse cx="60" cy="${hy}" rx="${rx}" ry="${R}" fill="${look.skin}" ${stroke(2.5)}/>`;

  if (bust.wx >= 4) {
    markup += `<path d="M48 ${hy + R - 3} Q60 ${hy + R + 3} 72 ${hy + R - 3}" fill="none" stroke="${INK}" stroke-width="1.8" opacity=".5"/>`;
  }

  return markup;
}

function mask(look: Look, bust: Bust) {
  const { hy, R } = bust;
  const rx = R + bust.wx;
  const top = hy - R;
  const main = look.hatc ?? "#c8272e";
  const trim = look.hatc2 ?? "#f5c518";

  return (
    `<ellipse cx="60" cy="${hy}" rx="${rx}" ry="${R}" fill="${main}" ${stroke(2.5)}/>` +
    `<path d="M60 ${top + 1} L54 ${hy - 8} L60 ${hy - 4} L66 ${hy - 8} Z" fill="${trim}" ${stroke(1.5)}/>` +
    [-1, 1]
      .map(
        (sign) =>
          `<ellipse cx="${60 + sign * 9}" cy="${hy + 1}" rx="7.5" ry="5.8" fill="#f4f1ea" stroke="${trim}" stroke-width="2.6"/>`,
      )
      .join("") +
    `<ellipse cx="60" cy="${hy + 15}" rx="10" ry="6.5" fill="${look.skin}" stroke="${trim}" stroke-width="2.6"/>`
  );
}

function beard(look: Look, bust: Bust) {
  const { hy, R } = bust;
  const rx = R + bust.wx;
  const color = look.bc ?? HC.blk;

  switch (look.beard) {
    case "stubble":
      return `<path d="M${60 - rx + 4} ${hy + 5} Q${60 - rx + 5} ${hy + R - 1} 60 ${hy + R + 1} Q${60 + rx - 5} ${hy + R - 1} ${60 + rx - 4} ${hy + 5} Q70 ${hy + 20} 60 ${hy + 19} Q50 ${hy + 20} ${60 - rx + 4} ${hy + 5} Z" fill="${color}" opacity=".22"/>`;
    case "goatee":
      return `<path d="M55 ${hy + 19} Q60 ${hy + 28} 65 ${hy + 19} Q60 ${hy + 21} 55 ${hy + 19} Z" fill="${color}" ${stroke(1.4)}/>`;
    case "full":
    case "long":
    case "braid": {
      const tip = look.beard === "long" ? hy + R + 22 : hy + R + 7;
      let markup =
        `<path d="M${60 - rx + 1} ${hy + 1} Q${60 - rx} ${hy + R + 3} 60 ${tip} Q${60 + rx} ${hy + R + 3} ${60 + rx - 1} ${hy + 1} Q${60 + rx - 6} ${hy + 10} 69 ${hy + 10} Q60 ${hy + 8} 51 ${hy + 10} Q${60 - rx + 6} ${hy + 10} ${60 - rx + 1} ${hy + 1} Z" fill="${color}" ${stroke(2)}/>` +
        `<ellipse cx="60" cy="${hy + 15}" rx="7" ry="3.6" fill="${look.skin}"/>`;

      if (look.beard === "braid") {
        for (let index = 0; index < 4; index += 1) {
          markup += `<ellipse cx="60" cy="${hy + R + 9 + index * 5.5}" rx="4.2" ry="3.4" fill="${color}" ${stroke(1.4)}/>`;
        }

        markup += `<rect x="56" y="${hy + R + 28}" width="8" height="3.5" rx="1" fill="#8a4b2a" ${stroke(1.2)}/>`;
      }

      return markup;
    }
    default:
      return "";
  }
}

function faceParts(look: Look, bust: Bust, expression: Expression) {
  const { hy } = bust;
  const [eyeKind, browKind, mouthKind] = FACES[expression];
  const browColor = look.hc === HC.gr || look.bc === HC.wh ? "#8d8f99" : INK;
  const dark = luminance(look.skin) < 0.33;
  let markup = "";

  if (look.blush) {
    markup += [-1, 1]
      .map(
        (sign) =>
          `<ellipse cx="${60 + sign * 14}" cy="${hy + 8}" rx="4.6" ry="2.7" fill="#e8796b" opacity="${look.blush === 2 ? 0.9 : 0.55}"/>`,
      )
      .join("");
  }

  if (look.circles) {
    markup += [-1, 1]
      .map(
        (sign) =>
          `<path d="M${60 + sign * 9 - 4.5} ${hy + 5} Q${60 + sign * 9} ${hy + 8} ${60 + sign * 9 + 4.5} ${hy + 5}" fill="none" stroke="#7c5c8c" stroke-width="1.8" opacity=".85"/>`,
      )
      .join("");
  }

  if (look.eyewear !== "shades") {
    markup += eyes(eyeKind, hy, dark);
  }

  markup += brows(browKind, hy, browColor);
  markup += `<path d="M61 ${hy + 3} Q64 ${hy + 8} 59 ${hy + 9}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" opacity=".65"/>`;
  markup += mouth(mouthKind, hy, dark);

  if (look.whiskers) {
    markup += [-1, 1]
      .map(
        (sign) =>
          `<path d="M${60 + sign * 13} ${hy + 10} L${60 + sign * 23} ${hy + 8} M${60 + sign * 13} ${hy + 13} L${60 + sign * 23} ${hy + 14}" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/>`,
      )
      .join("");
  }

  if (look.paint) {
    markup += `<path d="M50 ${hy + 6} q2 4 0 6.5 q-2 -2.5 0 -6.5 Z" fill="${INK}"/>`;
  }

  return markup;
}

function stache(look: Look, bust: Bust) {
  const { hy } = bust;
  const color = look.bc ?? HC.blk;
  const thick = `<path d="M47 ${hy + 13} Q53 ${hy + 6} 60 ${hy + 10} Q67 ${hy + 6} 73 ${hy + 13} Q67 ${hy + 14} 60 ${hy + 12} Q53 ${hy + 14} 47 ${hy + 13} Z" fill="${color}" ${stroke(1.4)}/>`;

  switch (look.stache) {
    case "thick":
      return thick;
    case "thin":
      return `<path d="M51 ${hy + 12} Q60 ${hy + 8} 69 ${hy + 12}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>`;
    case "curl":
      return (
        thick +
        `<path d="M47 ${hy + 13} q-5 -1 -3 -6 M73 ${hy + 13} q5 -1 3 -6" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>`
      );
    default:
      return "";
  }
}

function hairFront(look: Look, bust: Bust) {
  const { hy, R } = bust;
  const rx = R + bust.wx;
  const top = hy - R;
  const color = look.hc ?? HC.blk;
  const dome = (
    side: number,
    front: number,
    fill = color,
    opacity = 1,
    outlined = true,
  ) =>
    `<path d="M${60 - rx - 1} ${hy - side} Q${60 - rx - 1} ${top - 2} 60 ${top - 2} Q${60 + rx + 1} ${top - 2} ${60 + rx + 1} ${hy - side} Q60 ${hy - front} ${60 - rx - 1} ${hy - side} Z" fill="${fill}" opacity="${opacity}" ${outlined ? stroke(2) : ""}/>`;
  const shine = `<ellipse cx="51" cy="${top + 6}" rx="6" ry="2.6" fill="#fff" opacity=".45"/>`;
  const sideTufts = () =>
    [-1, 1]
      .map(
        (sign) =>
          `<path d="M${60 + sign * (rx + 2)} ${hy + 5} Q${60 + sign * (rx + 4)} ${hy - 10} ${60 + sign * (rx - 7)} ${hy - 15} Q${60 + sign * (rx - 4)} ${hy - 4} ${60 + sign * (rx - 3)} ${hy + 6} Z" fill="${color}" ${stroke(1.8)}/>`,
      )
      .join("");

  switch (look.hair) {
    case "buzz":
      return dome(3, 12, color, 0.92);
    case "messy": {
      let d = `M${60 - rx - 1} ${hy - 4}`;

      for (let index = 0; index <= 7; index += 1) {
        const x = 60 - rx + (2 * rx * index) / 7;
        const y = top + Math.abs(x - 60) * 0.3;

        d += ` L${fmt(x - 3)} ${fmt(y + 4)} L${fmt(x)} ${fmt(y - 6 - (index % 2) * 3)}`;
      }

      return `<path d="${d} L${60 + rx + 1} ${hy - 4} Q60 ${hy - 12} ${60 - rx - 1} ${hy - 4} Z" fill="${color}" ${stroke(2)}/>`;
    }
    case "side":
      return `<path d="M${60 - rx - 1} ${hy - 1} Q${60 - rx - 2} ${top - 3} 58 ${top - 3} Q${60 + rx + 2} ${top - 3} ${60 + rx + 1} ${hy - 2} L${60 + rx - 3} ${hy - 7} Q70 ${hy - 17} 52 ${hy - 12} Q${60 - rx + 6} ${hy - 11} ${60 - rx + 2} ${hy - 1} Z" fill="${color}" ${stroke(2)}/><path d="M51 ${top - 1} Q49 ${top + 6} 48 ${hy - 12}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>`;
    case "bowl":
      return `<path d="M${60 - rx - 2} ${hy + 3} Q${60 - rx - 2} ${top - 4} 60 ${top - 4} Q${60 + rx + 2} ${top - 4} ${60 + rx + 2} ${hy + 3} L${60 + rx - 2} ${hy + 3} L${60 + rx - 3} ${hy - 7} L${60 - rx + 3} ${hy - 7} L${60 - rx + 2} ${hy + 3} Z" fill="${color}" ${stroke(2)}/>`;
    case "slick":
      return (
        dome(2, 14) +
        `<path d="M50 ${hy - 13} Q56 ${top + 2} 68 ${top} M62 ${hy - 14} Q68 ${top + 4} 76 ${top + 3}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1.6"/>`
      );
    case "pomp":
      return (
        dome(3, 12) +
        `<path d="M${60 - rx + 3} ${hy - 9} Q${60 - rx - 2} ${top - 14} 64 ${top - 13} Q${60 + rx + 8} ${top - 11} ${60 + rx - 1} ${hy - 7} Q64 ${hy - 18} ${60 - rx + 3} ${hy - 9} Z" fill="${color}" ${stroke(2)}/>`
      );
    case "oldman":
      return sideTufts() + (look.hat ? "" : shine);
    case "hightop":
      return (
        `<path d="M${60 - rx} ${hy - 2} L${60 - rx - 1} ${top - 7} Q${60 - rx - 1} ${top - 16} ${60 - rx + 8} ${top - 16} L${60 + rx - 8} ${top - 16} Q${60 + rx + 1} ${top - 16} ${60 + rx + 1} ${top - 7} L${60 + rx} ${hy - 2} Q60 ${hy - 13} ${60 - rx} ${hy - 2} Z" fill="${color}" ${stroke(2)}/>` +
        `<path d="M49 ${top - 10} q3 -2.5 6 0 M61 ${top - 11} q3 -2.5 6 0 M55 ${top - 3} q3 -2.5 6 0 M67 ${top - 2} q3 -2.5 6 0" fill="none" stroke="#3a3340" stroke-width="2" stroke-linecap="round"/>`
      );
    case "topknot":
      return (
        dome(2, 14) +
        `<ellipse cx="60" cy="${top - 5}" rx="7" ry="5.5" fill="${color}" ${stroke(2)}/><rect x="57" y="${top - 3}" width="6" height="4" fill="#f4f1ea" ${stroke(1.2)}/>`
      );
    case "mohawk":
      return (
        dome(3, 12, "#1c1a22", 0.3, false) +
        `<path d="M54 ${hy - 9} L53 ${top - 15} Q60 ${top - 24} 67 ${top - 15} L66 ${hy - 9} Z" fill="${color}" ${stroke(2)}/>`
      );
    case "curly": {
      let markup = "";

      for (let index = 0; index <= 8; index += 1) {
        const angle = Math.PI * (1.06 + (0.88 * index) / 8);

        markup += `<circle cx="${fmt(60 + (rx + 1) * Math.cos(angle))}" cy="${fmt(hy - 2 + (R + 1) * Math.sin(angle))}" r="6.5" fill="${color}" ${stroke(1.8)}/>`;
      }

      return markup + dome(3, 11, color, 1, false);
    }
    case "idol":
      return (
        dome(0, 10) +
        [-1, 1]
          .map(
            (sign) =>
              `<path d="M${60 + sign * (rx + 2)} ${hy - 4} L${60 + sign * (rx + 3)} ${hy + 10} Q${60 + sign * (rx - 2)} ${hy + 12} ${60 + sign * (rx - 3)} ${hy + 2} Z" fill="${color}" ${stroke(1.8)}/>`,
          )
          .join("") +
        `<path d="M${60 - rx - 1} ${hy - 4} Q54 ${hy - 20} ${60 + rx + 1} ${hy - 6} Q${60 + rx + 2} ${hy + 6} ${60 + rx - 5} ${hy + 6} Q70 ${hy - 6} 56 ${hy - 9} Q47 ${hy - 7} ${60 - rx - 1} ${hy - 4} Z" fill="${color}" ${stroke(2)}/>`
      );
    case "combover":
      return (
        sideTufts() +
        `<path d="M${60 - rx + 3} ${hy - 9} Q56 ${top - 3} ${60 + rx - 4} ${top + 7} M${60 - rx + 2} ${hy - 5} Q60 ${top + 1} ${60 + rx - 2} ${hy - 12} M${60 - rx + 5} ${hy - 13} Q58 ${top - 5} ${60 + rx - 8} ${top + 3}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>` +
        shine
      );
    default:
      return "";
  }
}

function hat(look: Look, bust: Bust) {
  const { hy, R } = bust;
  const rx = R + bust.wx;
  const top = hy - R;
  const color = look.hatc ?? "#888888";
  const second = look.hatc2 ?? shade(color, -0.25);

  switch (look.hat) {
    case "cap":
      return (
        `<path d="M${60 - rx - 1} ${hy - 6} Q${60 - rx - 1} ${top - 6} 60 ${top - 6} Q${60 + rx + 1} ${top - 6} ${60 + rx + 1} ${hy - 6} Z" fill="${color}" ${stroke()}/><path d="M60 ${top - 6} L60 ${hy - 8}" stroke="${INK}" stroke-opacity=".3" stroke-width="1.5"/>` +
        `<path d="M${60 - rx - 3} ${hy - 6} Q62 ${hy + 1} ${60 + rx + 9} ${hy - 4} Q${60 + rx + 4} ${hy - 11} 60 ${hy - 10} Q${60 - rx + 1} ${hy - 10} ${60 - rx - 3} ${hy - 6} Z" fill="${second}" ${stroke()}/><circle cx="60" cy="${top - 6}" r="2.6" fill="${second}" ${stroke(1.4)}/>`
      );
    case "beret":
      return `<g transform="rotate(-12 60 ${top})"><ellipse cx="63" cy="${top + 2}" rx="${rx + 4}" ry="9" fill="${color}" ${stroke()}/><rect x="61" y="${top - 11}" width="3.5" height="5" rx="1" fill="${color}" ${stroke(1.4)}/></g>`;
    case "chef":
    case "cook": {
      const height = look.hat === "chef" ? 1 : 0.55;

      return (
        `<path d="M${60 - rx + 2} ${hy - 14} Q${60 - rx - 8} ${top - 16 * height} 51 ${top - 15 * height} Q58 ${top - 30 * height} 69 ${top - 15 * height} Q${60 + rx + 8} ${top - 16 * height} ${60 + rx - 2} ${hy - 14} Z" fill="${color}" ${stroke(2)}/>` +
        `<rect x="${60 - rx + 2}" y="${hy - 16}" width="${2 * rx - 4}" height="10" rx="3" fill="${color}" ${stroke(2)}/>`
      );
    }
    case "beanie":
      return (
        `<path d="M${60 - rx - 2} ${hy - 6} Q${60 - rx - 2} ${top - 7} 60 ${top - 7} Q${60 + rx + 2} ${top - 7} ${60 + rx + 2} ${hy - 6} Z" fill="${color}" ${stroke()}/>` +
        `<rect x="${60 - rx - 3}" y="${hy - 13}" width="${2 * rx + 6}" height="9" rx="4" fill="${shade(color, -0.18)}" ${stroke(2)}/>` +
        Array.from(
          { length: 7 },
          (_, index) =>
            `<path d="M${fmt(60 - rx + 2 + (index * (2 * rx - 4)) / 6)} ${hy - 12} l0 7" stroke="${INK}" stroke-opacity=".3" stroke-width="1.3"/>`,
        ).join("") +
        (look.pom
          ? `<circle cx="60" cy="${top - 8}" r="5.5" fill="#f4f1ea" ${stroke(1.8)}/>`
          : "")
      );
    case "cowboy":
      return (
        `<path d="M45 ${hy - 12} L47 ${top - 10} Q54 ${top - 14} 60 ${top - 9} Q66 ${top - 14} 73 ${top - 10} L75 ${hy - 12} Z" fill="${color}" ${stroke(2)}/><path d="M46 ${hy - 16} L74 ${hy - 16}" stroke="${INK}" stroke-width="3"/>` +
        `<path d="M${60 - rx - 14} ${hy - 13} Q60 ${hy - 2} ${60 + rx + 14} ${hy - 13} Q60 ${hy - 20} ${60 - rx - 14} ${hy - 13} Z" fill="${second}" ${stroke(2)}/>`
      );
    case "helmet":
      return (
        `<path d="M${60 - rx - 3} ${hy - 2} Q${60 - rx - 3} ${top - 8} 60 ${top - 8} Q${60 + rx + 3} ${top - 8} ${60 + rx + 3} ${hy - 2} Q60 ${hy - 8} ${60 - rx - 3} ${hy - 2} Z" fill="${color}" ${stroke()}/>` +
        `<path d="M60 ${top - 8} L60 ${hy - 7}" stroke="#fff" stroke-width="4"/><path d="M${60 - rx + 1} ${hy - 2} L51 ${hy + R - 2} M${60 + rx - 1} ${hy - 2} L69 ${hy + R - 2}" stroke="${INK}" stroke-width="1.5"/>`
      );
    case "headband":
    case "mongkol": {
      const band = look.hat === "mongkol" ? "#f4f1ea" : color;
      let markup = `<path d="M${60 - rx - 1} ${hy - 9} Q60 ${hy - 16} ${60 + rx + 1} ${hy - 9} L${60 + rx + 1} ${hy - 3} Q60 ${hy - 10} ${60 - rx - 1} ${hy - 3} Z" fill="${band}" ${stroke(2)}/>`;

      markup +=
        look.hat === "mongkol"
          ? `<path d="M${60 - rx + 2} ${hy - 6} Q60 ${hy - 13} ${60 + rx - 2} ${hy - 6}" fill="none" stroke="#c8272e" stroke-width="2" stroke-dasharray="3 3"/><circle cx="60" cy="${hy - 13}" r="3.6" fill="#1f5fbf" ${stroke(1.4)}/>`
          : `<path d="M${60 + rx} ${hy - 6} l8 5 M${60 + rx} ${hy - 6} l9 -1" stroke="${color}" stroke-width="3.2" stroke-linecap="round"/>`;

      return markup;
    }
    case "towel":
      return (
        `<path d="M${60 - rx - 1} ${hy - 6} Q${60 - rx} ${top - 2} 60 ${top - 3} Q${60 + rx} ${top - 2} ${60 + rx + 1} ${hy - 6} Q60 ${hy - 13} ${60 - rx - 1} ${hy - 6} Z" fill="${color}" ${stroke(2)}/>` +
        [-1, 1]
          .map(
            (sign) =>
              `<circle cx="${60 + sign * (rx - 4)}" cy="${top + 4}" r="9.5" fill="${color}" ${stroke(2)}/><path d="M${60 + sign * (rx - 4)} ${top + 4} m-4 0 a4 4 0 1 1 4 4" fill="none" stroke="${INK}" stroke-opacity=".45" stroke-width="1.5"/>`,
          )
          .join("")
      );
    case "sauna":
      return (
        `<path d="M${60 - rx - 7} ${hy - 6} Q${60 - rx - 1} ${hy - 11} ${60 - rx + 3} ${top + 2} Q60 ${top - 14} ${60 + rx - 3} ${top + 2} Q${60 + rx + 1} ${hy - 11} ${60 + rx + 7} ${hy - 6} Q60 ${hy - 1} ${60 - rx - 7} ${hy - 6} Z" fill="${color}" ${stroke(2)}/>` +
        `<path d="M${60 - rx + 2} ${hy - 9} Q60 ${hy - 14} ${60 + rx - 2} ${hy - 9}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="1.3" stroke-dasharray="2.5 2.5"/>`
      );
    case "army":
      return (
        `<path d="M${60 - rx - 1} ${hy - 7} L${60 - rx + 1} ${top - 7} L${60 + rx - 1} ${top - 7} L${60 + rx + 1} ${hy - 7} Z" fill="${color}" ${stroke()}/>` +
        `<path d="M${60 - rx + 1} ${hy - 7} Q60 ${hy} ${60 + rx - 1} ${hy - 7} Q60 ${hy - 10} ${60 - rx + 1} ${hy - 7} Z" fill="${second}" ${stroke(2)}/>` +
        [0, 1, 2, 3]
          .map(
            (index) =>
              `<path d="M55 ${fmt(top - 2 + index * 2.6)} L65 ${fmt(top - 2 + index * 2.6)}" stroke="#1d2433" stroke-width="1.5"/>`,
          )
          .join("")
      );
    case "visor":
      return (
        `<path d="M${60 - rx} ${hy - 9} Q60 ${top - 2} ${60 + rx} ${hy - 9}" fill="none" stroke="${color}" stroke-width="3"/>` +
        `<path d="M${60 - rx - 2} ${hy - 10} Q60 ${hy - 14} ${60 + rx + 2} ${hy - 10} L${60 + rx + 5} ${hy - 4} Q60 ${hy + 1} ${60 - rx - 5} ${hy - 4} Z" fill="${color}" opacity=".78" ${stroke(1.8)}/>`
      );
    case "fur":
      return (
        `<path d="M${60 - rx + 2} ${hy - 10} Q${60 - rx + 2} ${top - 12} 60 ${top - 13} Q${60 + rx - 2} ${top - 12} ${60 + rx - 2} ${hy - 10} Z" fill="${color}" ${stroke(2)}/><circle cx="60" cy="${top - 13}" r="3.2" fill="#c8272e" ${stroke(1.4)}/>` +
        `<rect x="${60 - rx - 4}" y="${hy - 17}" width="${2 * rx + 8}" height="11" rx="5.5" fill="#efe6d2" ${stroke(2)}/>`
      );
    case "feathers": {
      const colors = ["#f5c518", "#2f9e5a", "#e95f9a", "#1f8fd6"];
      let markup = "";

      for (let index = 0; index < 7; index += 1) {
        markup += `<ellipse cx="60" cy="${top - 8}" rx="5" ry="15" fill="${colors[index % 4]}" ${stroke(1.6)} transform="rotate(${-60 + index * 20} 60 ${top + 6})"/>`;
      }

      return (
        markup +
        `<path d="M${60 - rx} ${hy - 9} Q60 ${hy - 15} ${60 + rx} ${hy - 9}" fill="none" stroke="#e7b322" stroke-width="4"/><circle cx="60" cy="${hy - 12}" r="3.2" fill="#e95f9a" ${stroke(1.3)}/>`
      );
    }
    case "flatcap":
      return (
        `<path d="M${60 - rx - 2} ${hy - 6} Q${60 - rx - 2} ${top - 3} 62 ${top - 4} Q${60 + rx + 6} ${top - 2} ${60 + rx + 8} ${hy - 9} L${60 + rx + 9} ${hy - 5} Q60 ${hy - 1} ${60 - rx - 2} ${hy - 6} Z" fill="${color}" ${stroke(2)}/>` +
        (
          [
            [0, -2.2],
            [2.2, 0],
            [0, 2.2],
            [-2.2, 0],
          ] as const
        )
          .map(
            ([dx, dy]) =>
              `<circle cx="${48 + dx}" cy="${fmt(hy - 11 + dy)}" r="2.1" fill="#3cb043" stroke="${INK}" stroke-width=".8"/>`,
          )
          .join("")
      );
    case "bowler":
      return `<path d="M${60 - rx + 3} ${hy - 11} Q${60 - rx + 2} ${top - 12} 60 ${top - 12} Q${60 + rx - 2} ${top - 12} ${60 + rx - 3} ${hy - 11} Z" fill="${color}" ${stroke(2)}/><ellipse cx="60" cy="${hy - 11}" rx="${rx + 5}" ry="3.6" fill="${color}" ${stroke(2)}/>`;
    case "catears":
      return (
        `<path d="M${60 - rx + 1} ${hy - 6} Q60 ${top - 10} ${60 + rx - 1} ${hy - 6}" fill="none" stroke="${color}" stroke-width="3.5"/>` +
        [-1, 1]
          .map(
            (sign) =>
              `<path d="M${60 + sign * (rx - 2)} ${top + 5} L${60 + sign * (rx - 1)} ${top - 12} L${60 + sign * (rx - 15)} ${top - 2} Z" fill="${color}" ${stroke(1.8)}/><path d="M${60 + sign * (rx - 4)} ${top + 1} L${60 + sign * (rx - 3)} ${top - 7} L${60 + sign * (rx - 11)} ${top - 1} Z" fill="#f29bc0"/>`,
          )
          .join("")
      );
    default:
      return "";
  }
}

function eyewear(look: Look, bust: Bust) {
  const { hy } = bust;
  const rx = bust.R + bust.wx;

  switch (look.eyewear) {
    case "shades":
      return (
        [-1, 1]
          .map((sign) => {
            const x = 60 + sign * 9;

            return `<path d="M${x - 6.5} ${hy - 3} L${x + 6.5} ${hy - 3} Q${x + 6.5} ${hy + 5} ${x} ${hy + 6} Q${x - 6.5} ${hy + 5} ${x - 6.5} ${hy - 3} Z" fill="#1d2433" stroke="#c9a227" stroke-width="1.8"/><path d="M${x - 3.5} ${hy - 1} L${x} ${hy - 1}" stroke="#fff" stroke-width="1.5" opacity=".7"/>`;
          })
          .join("") +
        `<path d="M57.5 ${hy - 2} L62.5 ${hy - 2} M44.5 ${hy - 2} L${60 - rx} ${hy} M75.5 ${hy - 2} L${60 + rx} ${hy}" stroke="#c9a227" stroke-width="1.8"/>`
      );
    case "glasses":
      return (
        [-1, 1]
          .map(
            (sign) =>
              `<circle cx="${60 + sign * 9}" cy="${hy + 1}" r="5.6" fill="#fff" fill-opacity=".22" ${stroke(1.8)}/>`,
          )
          .join("") +
        `<path d="M56.4 ${hy} L63.6 ${hy} M45.4 ${hy} L${60 - rx} ${hy + 1} M74.6 ${hy} L${60 + rx} ${hy + 1}" stroke="${INK}" stroke-width="1.6"/>`
      );
    case "monocle":
      return `<circle cx="69" cy="${hy + 1}" r="6" fill="#fff" fill-opacity=".22" stroke="#c9a227" stroke-width="2"/><path d="M75 ${hy + 3} Q82 ${hy + 20} 74 ${hy + bust.R + 12}" fill="none" stroke="#c9a227" stroke-width="1.2"/>`;
    default:
      return "";
  }
}

function extras(look: Look, bust: Bust, withMic: boolean) {
  const { hy, R } = bust;
  const rx = R + bust.wx;
  const top = hy - R;
  let markup = "";

  if (look.spoon) {
    markup += `<path d="M62 ${hy + 15} L78 ${hy + 25}" stroke="#d4a017" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="61" cy="${hy + 14.5}" rx="4" ry="2.6" fill="#f5c518" ${stroke(1.2)}/>`;
  }

  if (look.sparkle) {
    markup += `<path d="M${60 + rx + 6} ${hy - 19} l1.6 4.4 l4.4 1.6 l-4.4 1.6 l-1.6 4.4 l-1.6 -4.4 l-4.4 -1.6 l4.4 -1.6 Z" fill="#f5c95f" ${stroke(1)}/><path d="M${60 - rx - 6} ${hy - 6} l1 2.8 l2.8 1 l-2.8 1 l-1 2.8 l-1 -2.8 l-2.8 -1 l2.8 -1 Z" fill="#fff"/>`;
  }

  if (look.sweat) {
    markup += `<path d="M${60 + rx - 3} ${hy - 14} q4 6 0 9 q-4 -3 0 -9 Z" fill="#8fd3ff" ${stroke(1.2)}/>`;
  }

  if (look.scar) {
    markup += `<path d="M45 ${hy + 1} L51 ${hy + 10}" stroke="#a24a3c" stroke-width="2" stroke-linecap="round"/><path d="M46 ${hy + 5} l3 -1 M48 ${hy + 8} l3 -1" stroke="#a24a3c" stroke-width="1.2"/>`;
  }

  if (look.steam) {
    markup += [44, 60, 76]
      .map(
        (x) =>
          `<path d="M${x} ${top - 10} q-3 -4 0 -7 q3 -3 0 -7" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2" stroke-linecap="round"/>`,
      )
      .join("");
  }

  if (look.mic && withMic) {
    markup += `<path d="M80 128 L69 ${hy + 23}" stroke="#3b3f4a" stroke-width="5" stroke-linecap="round"/><circle cx="68" cy="${hy + 20}" r="5.5" fill="#9aa3ad" ${stroke(1.6)}/><path d="M64 ${hy + 19} L72 ${hy + 19} M64 ${hy + 21.5} L72 ${hy + 21.5}" stroke="${INK}" stroke-opacity=".4" stroke-width="1"/>`;
  }

  if (look.headset) {
    markup +=
      `<path d="M${60 - rx - 1} ${hy + 2} Q60 ${top - 16} ${60 + rx + 1} ${hy + 2}" fill="none" stroke="${look.headset}" stroke-width="3.6"/>` +
      [-1, 1]
        .map(
          (sign) =>
            `<rect x="${60 + sign * (rx + 1) - 3.5}" y="${hy - 4}" width="7" height="13" rx="3" fill="${look.headset}" ${stroke(1.4)}/>`,
        )
        .join("") +
      `<path d="M${60 - rx - 1} ${hy + 7} Q${60 - rx + 3} ${hy + 20} 52 ${hy + 17}" fill="none" stroke="${look.headset}" stroke-width="2"/><circle cx="52" cy="${hy + 17}" r="2.3" fill="#9be15d" ${stroke(1)}/>`;
  }

  return markup;
}

function hairBack(look: Look, bust: Bust) {
  if (look.hairBack !== "long") {
    return "";
  }

  const { hy, R } = bust;
  const rx = R + bust.wx;

  return [-1, 1]
    .map(
      (sign) =>
        `<path d="M${60 + sign * (rx + 3)} ${hy - 8} L${60 + sign * (rx + 6)} ${hy + R + 14} Q${60 + sign * (rx - 4)} ${hy + R + 18} ${60 + sign * (rx - 10)} ${hy + R + 8} L${60 + sign * (rx - 8)} ${hy} Z" fill="${look.hc ?? HC.blk}" ${stroke(2)}/>`,
    )
    .join("");
}

// The head alone, in portrait coordinates (centred on x 60). A portrait draws
// long hair itself, behind the shoulders.
function head(
  look: Look,
  bust: Bust,
  expression: Expression,
  options: { withMic: boolean; withHairBack: boolean },
) {
  return [
    options.withHairBack ? hairBack(look, bust) : "",
    headBase(look, bust),
    look.hat === "mask" ? mask(look, bust) : "",
    look.paint
      ? `<ellipse cx="60" cy="${bust.hy + 1}" rx="${bust.R + bust.wx - 2}" ry="${bust.R - 2}" fill="#fbfbf8"/>`
      : "",
    beard(look, bust),
    faceParts(look, bust, expression),
    stache(look, bust),
    hairFront(look, bust),
    look.hat === "mask" ? "" : hat(look, bust),
    eyewear(look, bust),
    extras(look, bust, options.withMic),
  ].join("");
}

// ---- Bust portraits ----

function bodyPath(bust: Bust) {
  const { top, sw: w, neck: n, trap, belly } = bust;

  return `M${60 - w - belly} 130 C${60 - w - belly} ${top + 12} ${60 - w + 1} ${top + 1} ${60 - w + 15} ${top - 2} L${60 - n - 4} ${top - 7 - trap} L${60 + n + 4} ${top - 7 - trap} L${60 + w - 15} ${top - 2} C${60 + w - 1} ${top + 1} ${60 + w + belly} ${top + 12} ${60 + w + belly} 130 Z`;
}

function bustTorso(look: Look, bust: Bust) {
  const fill =
    look.top === "bare" || look.top === "tank"
      ? look.skin
      : look.top === "stripes"
        ? "url(#stripes)"
        : (look.tc ?? "#5d6675");

  return `<path d="${bodyPath(bust)}" fill="${fill}" ${stroke(2.5)}/>`;
}

function topDetail(look: Look, bust: Bust) {
  const { top: t, sw: w, neck: n, trap } = bust;
  const nt = t - 7 - trap;
  const shirt = look.tc ?? "#5d6675";
  const second = look.tc2 ?? "#f4f1ea";
  const neckline = (depth = 7) =>
    `<path d="M${60 - n - 3} ${nt} Q60 ${t + depth} ${60 + n + 3} ${nt} Z" fill="${look.skin}" ${stroke(2)}/>`;
  const collars = (color: string) =>
    `<path d="M${60 - n - 3} ${nt} L59 ${t + 7} L${60 - n - 10} ${t + 5} Z M${60 + n + 3} ${nt} L61 ${t + 7} L${60 + n + 10} ${t + 5} Z" fill="${color}" ${stroke(1.8)}/>`;
  const tie = (color: string, tilt = 0) =>
    `<g transform="rotate(${tilt} 60 ${t + 3})"><path d="M57 ${t + 3} L63 ${t + 3} L62 ${t + 9} L58 ${t + 9} Z M58 ${t + 9} L62 ${t + 9} L65 ${t + 33} L60 ${t + 39} L55 ${t + 33} Z" fill="${color}" ${stroke(1.6)}/></g>`;
  const bow = (color: string) =>
    `<path d="M60 ${t + 2} L51 ${t - 3} L51 ${t + 7} Z M60 ${t + 2} L69 ${t - 3} L69 ${t + 7} Z" fill="${color}" ${stroke(1.6)}/><circle cx="60" cy="${t + 2}" r="2.4" fill="${color}" ${stroke(1.4)}/>`;

  switch (look.top) {
    case "bare":
      if (trap >= 9) {
        return `<path d="M${fmt(60 - w * 0.62)} ${t + 10} Q${fmt(60 - w * 0.3)} ${t + 24} 58 ${t + 12} M${fmt(60 + w * 0.62)} ${t + 10} Q${fmt(60 + w * 0.3)} ${t + 24} 62 ${t + 12} M60 ${t + 14} L60 130" fill="none" stroke="${INK}" stroke-opacity=".42" stroke-width="2"/>`;
      }

      if (bust.belly) {
        return `<path d="M${fmt(60 - w * 0.6)} ${t + 16} Q${fmt(60 - w * 0.3)} ${t + 30} 55 ${t + 18} M${fmt(60 + w * 0.6)} ${t + 16} Q${fmt(60 + w * 0.3)} ${t + 30} 65 ${t + 18}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="2"/>`;
      }

      return `<path d="M${60 - n - 12} ${t + 4} Q${60 - n - 4} ${t + 8} 57 ${t + 6} M${60 + n + 12} ${t + 4} Q${60 + n + 4} ${t + 8} 63 ${t + 6}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="1.8"/>`;
    case "tee":
      return neckline();
    case "tank":
      return `<path d="M${60 - w + 12} 130 L${60 - w + 13} ${t + 14} Q${60 - n - 9} ${t + 8} ${60 - n - 3} ${nt + 2} L${60 - n + 3} ${nt + 3} Q60 ${t + 15} ${60 + n - 3} ${nt + 3} L${60 + n + 3} ${nt + 2} Q${60 + n + 9} ${t + 8} ${60 + w - 13} ${t + 14} L${60 + w - 12} 130 Z" fill="${shirt}" stroke="${look.trim ?? INK}" stroke-width="${look.trim ? 3 : 2}" stroke-linejoin="round"/>`;
    case "shirt":
      return (
        (look.open
          ? `<path d="M${60 - n + 1} ${nt} L60 ${t + 15} L${60 + n - 1} ${nt} Z" fill="${look.skin}" ${stroke(1.6)}/>`
          : "") +
        collars(shade(shirt, 0.35)) +
        (look.tie
          ? tie(look.tie, look.tieTilt ?? 0)
          : look.open
            ? ""
            : `<path d="M60 ${t + 8} L60 130" stroke="${INK}" stroke-opacity=".3" stroke-width="1.5"/>`)
      );
    case "suit":
      return (
        `<path d="M${60 - n - 2} ${nt} L60 ${t + 26} L${60 + n + 2} ${nt} Z" fill="#f4f1ea" ${stroke(1.8)}/>` +
        (look.tie ? tie(look.tie) : "") +
        (look.bow ? bow(look.bow) : "") +
        `<path d="M${60 - n - 3} ${nt} L${60 - n - 12} ${t + 6} L${60 - n - 6} ${t + 10} L56 ${t + 30} L60 ${t + 27} Z M${60 + n + 3} ${nt} L${60 + n + 12} ${t + 6} L${60 + n + 6} ${t + 10} L64 ${t + 30} L60 ${t + 27} Z" fill="${shade(shirt, -0.25)}" ${stroke(1.8)}/>`
      );
    case "hoodie":
      return (
        neckline(6) +
        `<path d="M55 ${t + 3} L54 ${t + 20} M65 ${t + 3} L66 ${t + 20}" stroke="#f4f1ea" stroke-width="2" stroke-linecap="round"/>` +
        (look.live
          ? `<rect x="44" y="${t + 16}" width="32" height="11" rx="5.5" fill="#e0313a" stroke="#fff" stroke-width="1.4"/><text x="60" y="${t + 24.3}" text-anchor="middle" font-family="sans-serif" font-size="7.5" font-weight="900" fill="#fff">LIVE</text>`
          : "")
      );
    case "stripes":
      return `<path d="M${60 - n - 7} ${nt + 1} Q60 ${t + 3} ${60 + n + 7} ${nt + 1} Z" fill="${look.skin}" ${stroke(1.8)}/>`;
    case "gi":
      return (
        `<path d="M${60 - n - 2} ${nt} L60 ${t + 22} L${60 + n + 2} ${nt} Z" fill="${look.skin}"/>` +
        limb(
          [
            [60 + n + 4, nt],
            [50, 130],
          ],
          8,
          "#e2dccf",
        ) +
        limb(
          [
            [60 - n - 4, nt],
            [70, 130],
          ],
          8,
          "#e2dccf",
        )
      );
    case "jersey":
      return (
        `<path d="M${60 - n - 1} ${nt} L60 ${t + 11} L${60 + n + 1} ${nt} Z" fill="${look.skin}"/><path d="M${60 - n - 3} ${nt} L60 ${t + 14} L${60 + n + 3} ${nt}" fill="none" stroke="#fff" stroke-width="3.5"/>` +
        `<text x="60" y="${t + 31}" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="15" fill="#fff" stroke="${INK}" stroke-width=".8">${look.num ?? ""}</text>`
      );
    case "army":
      return (
        collars(shade(shirt, -0.2)) +
        `<rect x="${fmt(60 - w * 0.62)}" y="${t + 13}" width="15" height="11" rx="2" fill="none" stroke="${INK}" stroke-opacity=".5" stroke-width="1.5"/><rect x="${fmt(60 + w * 0.62 - 15)}" y="${t + 13}" width="15" height="11" rx="2" fill="none" stroke="${INK}" stroke-opacity=".5" stroke-width="1.5"/>` +
        `<rect x="${fmt(60 + w * 0.62 - 15)}" y="${t + 8}" width="15" height="4" fill="#1d2433"/>`
      );
    case "vest":
      return (
        neckline() +
        `<path d="M${60 - w} 130 L${60 - w + 2} ${t + 6} Q${60 - w + 8} ${t - 1} ${60 - n - 5} ${nt + 1} L54 130 Z M${60 + w} 130 L${60 + w - 2} ${t + 6} Q${60 + w - 8} ${t - 1} ${60 + n + 5} ${nt + 1} L66 130 Z" fill="${second}" ${stroke(2)}/>` +
        `<rect x="68" y="${t + 14}" width="11" height="6" rx="1" fill="#fff" ${stroke(1.2)}/>`
      );
    case "apron":
      return (
        neckline() +
        `<path d="M${fmt(60 - w * 0.55)} 130 L${fmt(60 - w * 0.5)} ${t + 18} Q60 ${t + 14} ${fmt(60 + w * 0.5)} ${t + 18} L${fmt(60 + w * 0.55)} 130 Z" fill="${second}" ${stroke(2)}/>` +
        `<path d="M${fmt(60 - w * 0.45)} ${t + 18} L${60 - n - 2} ${nt + 2} M${fmt(60 + w * 0.45)} ${t + 18} L${60 + n + 2} ${nt + 2}" stroke="${second}" stroke-width="3"/>`
      );
    case "robe":
      return (
        neckline(5) +
        `<path d="M${60 - n - 4} ${nt} Q60 ${t + 6} ${60 + n + 4} ${nt}" fill="none" stroke="${second}" stroke-width="4"/>` +
        `<path d="M${60 - n + 2} ${t + 3} Q66 ${t + 16} ${fmt(60 + w * 0.55)} ${t + 24}" fill="none" stroke="${second}" stroke-width="4"/><circle cx="${fmt(60 + w * 0.3)}" cy="${t + 19}" r="2" fill="${INK}"/>`
      );
    case "chef":
      return (
        `<path d="M${60 - n - 3} ${nt} L${60 - n - 3} ${nt + 6} Q60 ${nt + 10} ${60 + n + 3} ${nt + 6} L${60 + n + 3} ${nt} Z" fill="#fff" ${stroke(1.6)}/>` +
        (
          [
            [52, 14],
            [52, 24],
            [68, 14],
            [68, 24],
          ] as const
        )
          .map(
            ([x, y]) =>
              `<circle cx="${x}" cy="${t + y}" r="1.9" fill="${INK}"/>`,
          )
          .join("") +
        (look.scarf
          ? `<path d="M${60 - n - 2} ${nt + 5} L${60 + n + 2} ${nt + 5} L60 ${t + 15} Z" fill="${look.scarf}" ${stroke(1.6)}/>`
          : "")
      );
    case "polo":
      return (
        `<path d="M${60 - n + 1} ${nt} L60 ${t + 12} L${60 + n - 1} ${nt} Z" fill="${look.skin}"/><path d="M${60 - n - 2} ${nt} L60 ${t + 13} L${60 + n + 2} ${nt}" fill="none" stroke="${second}" stroke-width="3"/>` +
        collars("#fff")
      );
    case "sweater":
      return (
        `<path d="M${60 - n - 4} ${nt - 2} L${60 + n + 4} ${nt - 2} L${60 + n + 5} ${nt + 6} Q60 ${nt + 9} ${60 - n - 5} ${nt + 6} Z" fill="${shade(shirt, -0.12)}" ${stroke(1.8)}/>` +
        `<path d="M${60 - w + 6} ${t + 16} ${Array.from({ length: 10 }, (_, index) => `l${fmt(w / 5)} ${index % 2 ? 5 : -5}`).join(" ")}" fill="none" stroke="#7a6a52" stroke-width="2"/>`
      );
    default:
      return "";
  }
}

function neckWear(look: Look, bust: Bust) {
  const { top: t, neck: n } = bust;
  const nt = t - 7 - bust.trap;
  let markup = "";

  if (look.chain) {
    markup += `<path d="M${60 - n - 5} ${nt + 3} Q60 ${t + 18} ${60 + n + 5} ${nt + 3}" fill="none" stroke="#e7b322" stroke-width="2.6"/><circle cx="60" cy="${t + 13}" r="3" fill="#f5c518" ${stroke(1.2)}/>`;
  }

  if (look.towel) {
    markup += limb(
      [
        [60 - n - 9, t + 32],
        [60 - n - 9, nt + 4],
        [60, nt - 1],
        [60 + n + 9, nt + 4],
        [60 + n + 9, t + 32],
      ],
      7,
      "#f4f1ea",
    );
  }

  if (look.bib) {
    markup += `<rect x="47" y="${t + 13}" width="26" height="17" rx="2" fill="#fff" ${stroke(1.6)}/><text x="60" y="${t + 26}" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="12" fill="${INK}">${look.bib}</text>`;
  }

  if (look.whistle) {
    markup += `<path d="M${60 - n - 2} ${nt + 2} L60 ${t + 16} L${60 + n + 2} ${nt + 2}" fill="none" stroke="#c9a227" stroke-width="1.5"/><rect x="56" y="${t + 15}" width="9" height="5" rx="2" fill="#cfd6df" ${stroke(1.2)}/>`;
  }

  return markup;
}

function hood(look: Look, bust: Bust) {
  if (look.top !== "hoodie") {
    return "";
  }

  const { neck: n, hy, R } = bust;

  return `<path d="M${60 - n - 16} ${bust.top - 2} Q${60 - n - 18} ${hy + R - 16} 60 ${hy + R - 12} Q${60 + n + 18} ${hy + R - 16} ${60 + n + 16} ${bust.top - 2} Z" fill="${shade(look.tc ?? "#5d6675", -0.2)}" ${stroke(2.5)}/>`;
}

function bustNeck(look: Look, bust: Bust) {
  const { neck: n } = bust;
  const y0 = bust.hy + bust.R - 12;
  const nt = bust.top - 7 - bust.trap;

  return (
    `<rect x="${60 - n}" y="${y0}" width="${n * 2}" height="${nt - y0 + 3}" fill="${look.skin}"/>` +
    `<path d="M${60 - n} ${y0 + 4} L${60 - n} ${nt + 1} M${60 + n} ${y0 + 4} L${60 + n} ${nt + 1}" stroke="${INK}" stroke-width="2.5"/>` +
    `<path d="M${60 - n} ${bust.hy + bust.R - 3} Q60 ${bust.hy + bust.R + 5} ${60 + n} ${bust.hy + bust.R - 3}" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="5"/>`
  );
}

const portraitDefs =
  `<defs><radialGradient id="pbg" cx=".5" cy=".28" r=".85"><stop offset="0" stop-color="#3a465c"/><stop offset=".55" stop-color="#1f2736"/><stop offset="1" stop-color="#121722"/></radialGradient>` +
  `<pattern id="stripes" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#f4f1ea"/><rect width="10" height="4.5" fill="#1f2c4c"/></pattern></defs>`;

// A fighter's bust on a dark backdrop, as a standalone SVG document (120 by
// 128). Each portrait is its own document, so its ids never meet another's.
export function getUndergroundPortraitSvg(
  fighterId: string,
  build: UndergroundBuild,
) {
  const look = lookOf(fighterId);
  const bust = BUSTS[build];
  const parts = [
    `<rect width="120" height="128" fill="url(#pbg)"/>`,
    hairBack(look, bust),
    hood(look, bust),
    bustTorso(look, bust),
    bustNeck(look, bust),
    topDetail(look, bust),
    neckWear(look, bust),
    head(look, bust, look.face, { withMic: true, withHairBack: false }),
  ];

  return `<svg xmlns="${SVG_NS}" viewBox="0 0 120 128">${portraitDefs}${parts.join("")}</svg>`;
}

const portraitUris = new Map<string, string>();

export function getUndergroundPortraitUri(
  fighterId: string,
  build: UndergroundBuild,
) {
  const key = `${fighterId}:${build}`;
  let uri = portraitUris.get(key);

  if (!uri) {
    uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(getUndergroundPortraitSvg(fighterId, build))}`;
    portraitUris.set(key, uri);
  }

  return uri;
}

// ---- Arena sprites ----

export type UndergroundPose =
  | "guard"
  | "jab"
  | "straight"
  | "hook"
  | "uppercut"
  | "windup"
  | "haymaker"
  | "flurry"
  | "dirty"
  | "hit"
  | "hurt"
  | "block"
  | "dodge"
  | "wobble"
  | "down"
  | "taunt"
  | "stumble"
  | "tired"
  | "rage"
  | "win"
  | "rest";

type Frame = {
  scale: number;
  shoulderY: number;
  hipY: number;
  chest: number;
  waist: number;
  belly: number;
  legW: number;
  armW: number;
  gloveR: number;
  stance: number;
  headR: number;
  neck: number;
  reach: number;
  muscle: number;
};

// prettier-ignore
const FRAMES: Record<UndergroundBuild, Frame> = {
  small: { scale: 0.84, shoulderY: -236, hipY: -112, chest: 40, waist: 36, belly: 0, legW: 24, armW: 19, gloveR: 21, stance: 36, headR: 37, neck: 9, reach: 0.84, muscle: 0 },
  skinny: { scale: 0.98, shoulderY: -252, hipY: -122, chest: 36, waist: 28, belly: 0, legW: 19, armW: 15, gloveR: 21, stance: 36, headR: 32, neck: 8, reach: 0.98, muscle: 0 },
  lean: { scale: 1, shoulderY: -252, hipY: -120, chest: 46, waist: 35, belly: 0, legW: 24, armW: 20, gloveR: 22, stance: 40, headR: 32, neck: 10, reach: 1, muscle: 1 },
  average: { scale: 1, shoulderY: -248, hipY: -116, chest: 50, waist: 42, belly: 6, legW: 26, armW: 21, gloveR: 23, stance: 42, headR: 33, neck: 11, reach: 1, muscle: 0 },
  muscular: { scale: 1.03, shoulderY: -250, hipY: -116, chest: 62, waist: 42, belly: 0, legW: 30, armW: 27, gloveR: 25, stance: 46, headR: 32, neck: 14, reach: 1.04, muscle: 2 },
  chubby: { scale: 1, shoulderY: -244, hipY: -112, chest: 56, waist: 58, belly: 26, legW: 30, armW: 25, gloveR: 25, stance: 46, headR: 35, neck: 14, reach: 0.94, muscle: 0 },
  giant: { scale: 1.14, shoulderY: -258, hipY: -118, chest: 70, waist: 50, belly: 4, legW: 34, armW: 31, gloveR: 27, stance: 50, headR: 31, neck: 17, reach: 1.1, muscle: 2 },
};

type Arm = { e: Point; w: Point };

type PoseSpec = {
  lead: Arm;
  rear: Arm;
  lean: number;
  rot?: number;
  dx?: number;
  dy?: number;
  rearFront: boolean;
  face: Expression | null;
  ghosts?: "lead" | "rear" | "both";
};

const guardLead: Arm = { e: [40, 36], w: [66, -8] };
const guardRear: Arm = { e: [44, 46], w: [72, 6] };

// prettier-ignore
const POSES: Record<UndergroundPose, PoseSpec> = {
  guard: { lead: guardLead, rear: guardRear, lean: 3, rearFront: true, face: null },
  jab: { lead: { e: [64, -18], w: [126, -42] }, rear: guardRear, lean: 8, rearFront: true, face: "effort", ghosts: "lead" },
  straight: { lead: { e: [36, 40], w: [58, 4] }, rear: { e: [74, -12], w: [146, -36] }, lean: 13, rearFront: true, face: "effort", ghosts: "rear" },
  hook: { lead: { e: [72, -34], w: [118, -4] }, rear: guardRear, lean: 11, rot: 2, rearFront: true, face: "effort" },
  uppercut: { lead: { e: [26, 36], w: [36, -36] }, rear: { e: [76, 56], w: [126, -12] }, lean: 14, dy: -6, rearFront: true, face: "effort", ghosts: "rear" },
  windup: { lead: { e: [34, 44], w: [62, 14] }, rear: { e: [-46, 6], w: [-80, -46] }, lean: -12, rearFront: false, face: "effort" },
  haymaker: { lead: { e: [24, 52], w: [44, 30] }, rear: { e: [84, -30], w: [168, -50] }, lean: 20, rearFront: true, face: "effort", ghosts: "rear" },
  flurry: { lead: { e: [64, -8], w: [124, -28] }, rear: { e: [62, 2], w: [120, -18] }, lean: 9, rearFront: true, face: "effort", ghosts: "both" },
  dirty: { lead: { e: [34, 52], w: [64, 66] }, rear: { e: [30, 56], w: [56, 70] }, lean: 26, rearFront: true, face: "taunt" },
  hit: { lead: { e: [30, 50], w: [62, 30] }, rear: { e: [22, 56], w: [44, 28] }, lean: -14, rot: -3, rearFront: true, face: "ouch" },
  hurt: { lead: { e: [20, 56], w: [40, 72] }, rear: { e: [10, 60], w: [28, 76] }, lean: -24, rot: -6, rearFront: true, face: "ouch" },
  block: { lead: { e: [30, 22], w: [50, -30] }, rear: { e: [38, 28], w: [58, -24] }, lean: 6, dy: 8, rearFront: true, face: null },
  dodge: { lead: { e: [36, 40], w: [60, 0] }, rear: { e: [40, 48], w: [66, 10] }, lean: -26, dx: -14, rearFront: true, face: null },
  wobble: { lead: { e: [24, 58], w: [46, 86] }, rear: { e: [14, 60], w: [30, 88] }, lean: -8, rot: 5, rearFront: true, face: "dizzy" },
  down: { lead: { e: [16, -58], w: [34, -116] }, rear: { e: [-10, -58], w: [-4, -118] }, lean: 0, rearFront: false, face: "ko" },
  taunt: { lead: { e: [52, -26], w: [92, -70] }, rear: { e: [-44, -26], w: [-84, -70] }, lean: -6, rearFront: false, face: "taunt" },
  stumble: { lead: { e: [52, -40], w: [84, -82] }, rear: { e: [-30, 30], w: [-52, 62] }, lean: 12, rot: 9, rearFront: false, face: "drunk" },
  tired: { lead: { e: [24, 60], w: [44, 104] }, rear: { e: [14, 62], w: [30, 106] }, lean: 20, rearFront: true, face: "sleepy" },
  rage: { lead: { e: [54, -6], w: [46, -62] }, rear: { e: [-44, -6], w: [-36, -62] }, lean: 0, rearFront: false, face: "rage" },
  win: { lead: { e: [30, -62], w: [42, -124] }, rear: { e: [-22, -62], w: [-24, -124] }, lean: -2, rearFront: false, face: "win" },
  rest: { lead: { e: [12, 60], w: [16, 118] }, rear: { e: [-6, 60], w: [-8, 118] }, lean: 0, rearFront: false, face: null },
};

function scaled(point: Point, by: number): Point {
  return [point[0] * by, point[1] * by];
}

function spriteTorso(look: Look, frame: Frame, clipId: string) {
  const sy = frame.shoulderY;
  const wy = frame.hipY - 30;
  const left = -frame.chest;
  const right = frame.chest * 0.92;
  const midY = (sy + wy) / 2;
  const d =
    `M${fmt(left + 10)} ${sy - 6} Q${fmt(left - 6)} ${sy} ${fmt(left - 4)} ${sy + 30}` +
    ` Q${fmt(-frame.waist - 6)} ${fmt(midY + 20)} ${-frame.waist} ${wy}` +
    ` L${fmt(frame.waist + frame.belly * 0.4)} ${wy}` +
    ` Q${fmt(right + frame.belly + 6)} ${fmt(midY + 30)} ${fmt(right + 2)} ${sy + 30}` +
    ` Q${fmt(right + 4)} ${sy} ${fmt(right - 10)} ${sy - 6}` +
    ` Q0 ${sy - 16} ${fmt(left + 10)} ${sy - 6} Z`;
  const clothed = look.top !== "bare" && look.top !== "tank";
  const fill =
    look.top === "stripes"
      ? "#f4f1ea"
      : clothed
        ? (look.tc ?? "#5d6675")
        : look.skin;
  let markup = `<path d="${d}" fill="${fill}" ${stroke(4)}/>`;
  const details: string[] = [];

  if (look.top === "tank") {
    details.push(
      `<path d="M${fmt(left + 14)} ${wy + 2} L${fmt(left + 12)} ${sy + 26} Q${fmt(left + 22)} ${sy + 4} ${fmt(left + 30)} ${sy - 8} L${fmt(right - 30)} ${sy - 8} Q${fmt(right - 22)} ${sy + 4} ${fmt(right - 12)} ${sy + 26} L${fmt(right + frame.belly * 0.6 - 10)} ${wy + 2} Z" fill="${look.tc ?? "#f4f1ea"}" stroke="${look.trim ?? INK}" stroke-width="${look.trim ? 5 : 3}" stroke-linejoin="round"/>`,
    );
  }

  if (look.top === "stripes") {
    for (let y = sy; y < wy; y += 22) {
      details.push(
        `<rect x="${left - 20}" y="${y + 6}" width="${frame.chest * 2 + frame.belly + 40}" height="9" fill="#1f2c4c"/>`,
      );
    }
  }

  if (look.top === "apron" || look.top === "chef" || look.top === "gi") {
    const color = look.top === "apron" ? (look.tc2 ?? "#f4f1ea") : "#f4f1ea";

    details.push(
      `<path d="M${fmt(-frame.waist * 0.4)} ${wy + 4} L${fmt(-frame.chest * 0.25)} ${sy + 34} L${fmt(right * 0.7)} ${sy + 34} L${fmt(frame.waist * 0.6 + frame.belly * 0.5)} ${wy + 4} Z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`,
    );
  }

  if (look.tie || look.bow) {
    details.push(
      look.tie
        ? `<path d="M${fmt(right * 0.35)} ${sy - 2} l6 0 l4 46 l-7 9 l-7 -9 Z" fill="${look.tie}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`
        : `<path d="M${fmt(right * 0.38)} ${sy + 2} l-12 -7 l0 14 Z M${fmt(right * 0.38)} ${sy + 2} l12 -7 l0 14 Z" fill="${look.bow}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`,
    );
  }

  if (!clothed) {
    if (frame.muscle >= 2) {
      details.push(
        `<path d="M${fmt(-frame.chest * 0.6)} ${sy + 22} Q${fmt(-frame.chest * 0.2)} ${sy + 44} ${fmt(frame.chest * 0.1)} ${sy + 26} M${fmt(frame.chest * 0.1)} ${sy + 26} Q${fmt(frame.chest * 0.45)} ${sy + 46} ${fmt(right * 0.8)} ${sy + 22} M${fmt(frame.chest * 0.12)} ${sy + 52} L${fmt(frame.chest * 0.12)} ${wy - 6} M${fmt(-frame.chest * 0.18)} ${sy + 76} L${fmt(frame.chest * 0.4)} ${sy + 76} M${fmt(-frame.chest * 0.16)} ${sy + 96} L${fmt(frame.chest * 0.38)} ${sy + 96}" fill="none" stroke="${INK}" stroke-opacity=".4" stroke-width="3" stroke-linecap="round"/>`,
      );
    } else if (frame.belly >= 12) {
      details.push(
        `<path d="M${fmt(-frame.chest * 0.2)} ${fmt(midY + 34)} Q${fmt(right * 0.5)} ${fmt(midY + 52)} ${fmt(right + frame.belly * 0.6)} ${fmt(midY + 24)}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/><circle cx="${fmt(right * 0.55 + frame.belly * 0.4)}" cy="${fmt(midY + 22)}" r="3" fill="${INK}" opacity=".45"/>`,
      );
    } else {
      details.push(
        `<path d="M${fmt(-frame.chest * 0.5)} ${sy + 24} Q${fmt(-frame.chest * 0.1)} ${sy + 34} ${fmt(frame.chest * 0.05)} ${sy + 26} M${fmt(frame.chest * 0.1)} ${sy + 26} Q${fmt(frame.chest * 0.4)} ${sy + 34} ${fmt(right * 0.7)} ${sy + 24}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round"/>`,
      );
    }
  }

  if (look.chain) {
    details.push(
      `<path d="M${fmt(-frame.neck - 6)} ${sy - 6} Q${fmt(right * 0.2)} ${sy + 34} ${fmt(frame.neck + 14)} ${sy - 6}" fill="none" stroke="#e7b322" stroke-width="4"/>`,
    );
  }

  if (details.length > 0) {
    markup += `<clipPath id="${clipId}"><path d="${d}"/></clipPath><g clip-path="url(#${clipId})">${details.join("")}</g><path d="${d}" fill="none" ${stroke(4)}/>`;
  }

  return markup;
}

function spriteTrunks(frame: Frame, color: string) {
  const wy = frame.hipY - 30;
  const front = frame.waist + frame.belly * 0.4;

  return (
    `<path d="M${-frame.waist - 4} ${wy - 2} L${fmt(front + 4)} ${wy - 2} L${fmt(frame.waist + 10)} ${frame.hipY + 30} Q8 ${frame.hipY + 38} 3 ${frame.hipY + 20} L-3 ${frame.hipY + 20} Q-12 ${frame.hipY + 38} ${-frame.waist - 10} ${frame.hipY + 30} Z" fill="${color}" ${stroke(4)}/>` +
    `<rect x="${-frame.waist - 6}" y="${wy - 10}" width="${fmt(frame.waist + front + 12)}" height="14" rx="6" fill="${shade(color, color === "#f4f1ea" ? -0.3 : 0.35)}" ${stroke(3.5)}/>`
  );
}

function spriteLegs(look: Look, frame: Frame) {
  const back: Point[] = [
    [-frame.stance * 0.35, frame.hipY],
    [-frame.stance * 0.72, frame.hipY * 0.5],
    [-frame.stance, -12],
  ];
  const front: Point[] = [
    [frame.stance * 0.35, frame.hipY],
    [frame.stance * 0.82, frame.hipY * 0.52],
    [frame.stance * 1.05, -12],
  ];
  const shoe = ([x, y]: Point) =>
    `<ellipse cx="${fmt(x + 9)}" cy="${y + 4}" rx="25" ry="11" fill="#2a2f3a" stroke="${INK}" stroke-width="4"/>`;

  return (
    limb(back, frame.legW, look.skin) +
    shoe(back[2] as Point) +
    limb(front, frame.legW, look.skin) +
    shoe(front[2] as Point)
  );
}

// One fighter in a pose, facing right with the feet at (0, 0). The caller
// places it, mirrors it for the blue corner and lays it down when it falls.
export function getUndergroundSpriteMarkup(input: {
  fighterId: string;
  build: UndergroundBuild;
  corner: UndergroundCorner;
  pose: UndergroundPose;
  idPrefix: string;
}) {
  const look = lookOf(input.fighterId);
  const frame = FRAMES[input.build];
  const bust = BUSTS[input.build];
  const pose = POSES[input.pose];
  const gloveColor = undergroundGloveColors[input.corner];
  const sy = frame.shoulderY;
  const right = frame.chest * 0.92;
  const leadShoulder: Point = [right - 14, sy + 10];
  const rearShoulder: Point = [-frame.chest + 16, sy + 10];
  const reach = frame.reach;
  const arm = (shoulder: Point, spec: Arm, ghosts: boolean) => {
    const elbow = add(shoulder, scaled(spec.e, reach));
    const wrist = add(shoulder, scaled(spec.w, reach));
    const trail = ghosts
      ? (
          [
            [-10, 26, 0.36],
            [-18, -24, 0.22],
          ] as const
        )
          .map(
            ([dx, dy, opacity]) =>
              `<g opacity="${opacity}">${glove(elbow, add(wrist, [dx, dy]), frame.gloveR, gloveColor)}</g>`,
          )
          .join("")
      : "";

    return (
      trail +
      limb([shoulder, elbow, wrist], frame.armW, look.skin) +
      glove(elbow, wrist, frame.gloveR, gloveColor)
    );
  };
  const rear = arm(
    rearShoulder,
    pose.rear,
    pose.ghosts === "rear" || pose.ghosts === "both",
  );
  const lead = arm(
    leadShoulder,
    pose.lead,
    pose.ghosts === "lead" || pose.ghosts === "both",
  );
  const headScale = frame.headR / bust.R;
  const headX = 10;
  const headY = sy - frame.headR - 10;
  const neck = `<rect x="${headX - frame.neck - 2}" y="${fmt(headY + frame.headR * 0.5)}" width="${frame.neck * 2 + 4}" height="${fmt(sy - headY - frame.headR * 0.5 + 6)}" rx="6" fill="${look.skin}" ${stroke(4)}/>`;
  const faceExpression = pose.face ?? look.face;
  const headMarkup = `<g transform="translate(${fmt(headX - 60 * headScale)} ${fmt(headY - bust.hy * headScale)}) scale(${fmt(headScale)})">${head(look, bust, faceExpression, { withMic: false, withHairBack: true })}</g>`;
  const upper =
    (pose.rearFront ? "" : rear) +
    neck +
    spriteTorso(look, frame, `${input.idPrefix}-torso`) +
    headMarkup +
    (pose.rearFront ? rear : "") +
    lead;

  return (
    `<g transform="translate(${pose.dx ?? 0} ${pose.dy ?? 0}) scale(${frame.scale}) rotate(${pose.rot ?? 0})">` +
    spriteLegs(look, frame) +
    spriteTrunks(frame, trunksOf(input.fighterId)) +
    `<g transform="rotate(${pose.lean} 0 ${frame.hipY})">${upper}</g>` +
    `</g>`
  );
}

// How tall a fighter stands, for placing effects at head height.
export function getUndergroundSpriteHeadY(build: UndergroundBuild) {
  const frame = FRAMES[build];

  return (frame.shoulderY - frame.headR - 10) * frame.scale;
}

// ---- The arena ----

export function getUndergroundArenaMarkup(idPrefix: string) {
  const id = (name: string) => `${idPrefix}-${name}`;
  let markup =
    `<defs>` +
    `<linearGradient id="${id("wall")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e2737"/><stop offset="1" stop-color="#111722"/></linearGradient>` +
    `<linearGradient id="${id("floor")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d362f"/><stop offset="1" stop-color="#231e1a"/></linearGradient>` +
    `<radialGradient id="${id("pool")}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd98c" stop-opacity=".45"/><stop offset="1" stop-color="#ffd98c" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="${id("cone")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe6a8" stop-opacity=".26"/><stop offset="1" stop-color="#ffe6a8" stop-opacity="0"/></linearGradient>` +
    `<pattern id="${id("chain")}" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0H24M0 0V24" stroke="#a4b0c2" stroke-width="2.2" stroke-opacity=".34" fill="none"/></pattern>` +
    `</defs>`;

  markup += `<rect width="1000" height="345" fill="url(#${id("wall")})"/>`;

  for (let y = 30; y < 345; y += 36) {
    markup += `<path d="M0 ${y}H1000" stroke="#263247" stroke-width="2"/>`;
  }

  for (let row = 0, y = 30; y < 345; y += 36, row += 1) {
    for (let x = (row % 2) * 60; x < 1000; x += 120) {
      markup += `<path d="M${x} ${y}V${y + 36}" stroke="#263247" stroke-width="2"/>`;
    }
  }

  markup += `<text x="70" y="205" font-family="sans-serif" font-weight="900" font-size="150" fill="#c8272e" opacity=".2" transform="rotate(-7 160 160)">BK</text>`;
  markup += `<text x="640" y="96" font-family="sans-serif" font-weight="900" font-size="34" fill="#f5c95f" opacity=".13">지하 격투장</text>`;

  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const crowd = (
    base: number,
    radius: number,
    color: string,
    count: number,
  ) => {
    let people = "";

    for (let index = 0; index < count; index += 1) {
      const x =
        index * (1000 / count) +
        random() * 18 -
        9 +
        (base % 2 ? 0 : 1000 / count / 2);
      const size = radius + random() * 6;
      const top = base - 58 - random() * 14;
      const cheering = random() < 0.35;

      if (cheering) {
        people += `<path d="M${fmt(x + 14)} ${fmt(top + 20)} L${fmt(x + 26)} ${fmt(top - 34)}" stroke="${color}" stroke-width="12" stroke-linecap="round"/><circle cx="${fmt(x + 27)}" cy="${fmt(top - 38)}" r="9" fill="${color}"/>`;
      }

      people += `<circle cx="${fmt(x)}" cy="${fmt(top)}" r="${fmt(size)}" fill="${color}"/><rect x="${fmt(x - size * 1.6)}" y="${fmt(top + size * 0.7)}" width="${fmt(size * 3.2)}" height="80" rx="${fmt(size)}" fill="${color}"/>`;
    }

    return people;
  };

  markup += crowd(300, 15, "#0b1019", 26) + crowd(352, 20, "#070a10", 18);
  markup += `<rect y="118" width="1000" height="230" fill="url(#${id("chain")})"/><path d="M0 118H1000" stroke="#7c879a" stroke-width="7"/><path d="M0 118H1000" stroke="#12161f" stroke-width="2"/>`;

  for (const x of [52, 330, 670, 948]) {
    markup += `<rect x="${x - 6}" y="104" width="12" height="245" rx="3" fill="#5d6778" stroke="${INK}" stroke-width="2.5"/>`;
  }

  for (const x of [230, 500, 770]) {
    markup += `<path d="M${x - 26} 76 L${x + 26} 76 L${x + 190} 560 L${x - 190} 560 Z" fill="url(#${id("cone")})"/>`;
    markup += `<path d="M${x} 0V54" stroke="#05070b" stroke-width="3"/><path d="M${x - 20} 70 Q${x} 44 ${x + 20} 70 Z" fill="#2b3240" stroke="${INK}" stroke-width="2.5"/><circle cx="${x}" cy="74" r="8" fill="#fff0c2"/>`;
  }

  markup += `<rect y="345" width="1000" height="215" fill="url(#${id("floor")})"/><path d="M0 345H1000" stroke="#0b0f15" stroke-width="5"/>`;
  markup += `<ellipse cx="500" cy="452" rx="390" ry="78" fill="url(#${id("pool")})"/>`;
  markup += `<ellipse cx="500" cy="450" rx="340" ry="62" fill="none" stroke="#efe6d2" stroke-opacity=".3" stroke-width="4" stroke-dasharray="20 13"/>`;

  return markup;
}

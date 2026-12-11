import {
  bmxModes,
  bmxRoster,
  sampleBmxFrame,
  type BmxRace,
  type BmxRaceEvent,
  type BmxRaceResult,
  type BmxRiderFrame,
} from "@bk-games/shared/src/bmx-local";

// What the BK BMX commentary says: a Korean line for every race event (for
// the commentary bar on the track and the 중계 list), the English callouts
// that pop over the riders, and the live order shown beside the riders.

export type BmxTone = "crash" | "miss" | "good" | "fin" | "info";

// A race event; a run of contacts in one berm is told as one, with every
// rider in it.
export type BmxTextEvent = BmxRaceEvent & { ids?: readonly number[] };

// Korean particles: whether the last syllable has a final consonant.
function jong(word: string) {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
}
function j(word: string, withFinal: string, withoutFinal: string) {
  return word + (jong(word) ? withFinal : withoutFinal);
}
function nm(id: number) {
  return "#" + id + " " + bmxRoster[id - 1].name;
}
function secs(t: number) {
  return t.toFixed(2);
}

export function evText(e: BmxTextEvent): [string, BmxTone] {
  const n = e.id ? nm(e.id) : "";
  const o = e.other ? nm(e.other) : "";
  const jump = e.jump ?? "";
  const sec = e.sec ?? "";

  switch (e.type) {
    case "slip":
      return [n + ", 게이트에서 페달이 빠졌습니다!", "miss"];
    case "holeshot":
      return [j(n, "이", "가") + " 홀샷! 1번 베름을 먼저 차지합니다", "good"];
    case "lead":
      if (e.how === "manual") {
        return ["선두 교체! " + j(n, "이", "가") + " 매뉴얼로 속도를 붙여 앞서 나갑니다", "good"];
      }
      if (e.how === "draft") {
        return ["선두 교체! " + j(n, "이", "가") + " 슬립스트림을 타고 치고 나옵니다", "good"];
      }
      return ["선두 교체! " + j(n, "이", "가") + " 앞으로 나섭니다", "good"];
    case "case":
      return [n + ", " + jump + " 케이스! 착지가 짧아 속도를 잃습니다", "miss"];
    case "over":
      return [n + ", " + jump + " 오버슈트. 평지에 떨어집니다", "miss"];
    case "wobble":
      return [n + ", " + jump + " 착지에서 휘청입니다", "info"];
    case "whip":
      return [n + ", " + jump + "에서 휩! 관중이 환호합니다", "good"];
    case "roll":
      return [n + ", 속도가 모자라 " + j(jump, "을", "를") + " 굴러서 넘습니다", "info"];
    case "send":
      return [n + ", 속도가 모자란데도 " + j(jump, "을", "를") + " 그대로 뜁니다!", "miss"];
    case "pumpmiss":
      return [n + ", " + sec + " 펌핑 타이밍을 놓칩니다", "miss"];
    case "manual":
      if ((e.n ?? 1) >= 3) return [n + ", " + sec + "에서 매뉴얼! 롤러 세 개를 한 번에 넘습니다", "good"];
      if (e.n === 2) return [n + ", " + sec + "에서 매뉴얼! 롤러 두 개를 앞바퀴 들고 넘습니다", "good"];
      return [n + ", " + sec + "에서 앞바퀴를 들고 매뉴얼로 넘습니다", "info"];
    case "mandrop":
      return [n + ", 매뉴얼 중 앞바퀴가 떨어져 롤러에 박힙니다", "miss"];
    case "loopout":
      return [n + ", 매뉴얼에서 뒤로 넘어갈 뻔! 브레이크로 겨우 버팁니다", "miss"];
    case "washout":
      return [n + ", " + sec + "에서 앞바퀴가 미끄러집니다", "miss"];
    case "contact": {
      const ids = e.ids ?? [e.id, e.other ?? 0].filter((id) => id > 0);
      return [sec + " 진입, 몸싸움! " + ids.map((id) => "#" + id).join(" "), "info"];
    }
    case "block":
      return [n + ", " + sec + "에서 블록 패스로 " + j(o, "을", "를") + " 제칩니다", "good"];
    case "tangle":
      return [j(n, "과", "와") + " " + o + ", " + sec + "에서 핸들이 엉킵니다!", "crash"];
    case "crash": {
      const c = e.cause;
      if (c === "pileup") return [n + ", 넘어진 " + o + "에 걸려 연쇄 크래시!", "crash"];
      if (c === "tangle") return [n + ", 엉킨 채로 넘어집니다", "crash"];
      if (c === "washout") return [n + " 크래시! " + sec + "에서 미끄러져 넘어집니다", "crash"];
      if (c === "nosedive") return [n + " 크래시! " + sec + "에서 앞으로 고꾸라집니다", "crash"];
      if (c === "mandrop") return [n + " 크래시! 매뉴얼 앞바퀴가 롤러에 박혀 고꾸라집니다", "crash"];
      if (c === "loopout") return [n + " 크래시! 매뉴얼에서 뒤로 넘어갑니다 (루프아웃)", "crash"];
      if (c === "case") return [n + " 크래시! " + sec + " 케이스 충격을 버티지 못합니다", "crash"];
      if (c === "over") return [n + " 크래시! " + sec + " 평지 착지에서 넘어집니다", "crash"];
      return [n + " 크래시! " + sec + "에서 넘어집니다", "crash"];
    }
    case "avoid":
      return [n + ", 넘어진 " + j(o, "을", "를") + " 간신히 피합니다", "info"];
    case "remount":
      return [n + ", 다시 자전거에 오릅니다", "info"];
    case "dnf":
      return [n + ", 레이스를 포기합니다 (DNF)", "crash"];
    case "finish":
      return [
        e.place === 1
          ? n + " 우승! " + secs(e.t) + "초"
          : n + " " + e.place + "위 · " + secs(e.t) + "초",
        "fin",
      ];
    default:
      return [n, "info"];
  }
}

// The callout over a rider for each kind of event: label and color. A pile-up,
// a slipstream pass and a manual pass get their own.
export const CALL: Readonly<Record<string, readonly [string, string]>> = {
  slip: ["PEDAL SLIP", "#ff8c1a"],
  holeshot: ["HOLESHOT", "#16a571"],
  lead: ["LEAD", "#16a571"],
  draft: ["SLIPSTREAM", "#16a571"],
  case: ["CASED!", "#ff8c1a"],
  over: ["OVERSHOT", "#ff8c1a"],
  wobble: ["WOBBLE", "#64748b"],
  whip: ["WHIP!", "#16a571"],
  roll: ["ROLL", "#64748b"],
  send: ["SEND IT!", "#ff8c1a"],
  pumpmiss: ["PUMP MISS", "#ff8c1a"],
  manual: ["MANUAL", "#16a571"],
  manpass: ["MANUAL PASS", "#16a571"],
  mandrop: ["NOSE IN!", "#ff8c1a"],
  loopout: ["LOOP OUT!", "#ff8c1a"],
  washout: ["WASHOUT", "#ff8c1a"],
  block: ["BLOCK PASS", "#16a571"],
  tangle: ["TANGLE!", "#e5383b"],
  crash: ["CRASH!", "#e5383b"],
  pileup: ["PILE-UP!", "#e5383b"],
  avoid: ["DODGE", "#64748b"],
  dnf: ["DNF", "#e5383b"],
};

// Riders manual the rollers about 36 times a race. A three-roller manual, a
// two-roller one in the top three, and every manual by the rider backed get a
// line and a callout; the rest show only as the front wheel coming up.
export function isBmxManualTold(e: BmxRaceEvent, pick: number | null): boolean {
  const n = e.n ?? 1;
  return n >= 3 || (n === 2 && (e.rank ?? 9) <= 3) || (pick !== null && pick === e.id);
}

// A manual line gives way to anything but small talk (a wobble, a dodge, a
// remount) when lines pile up on the commentary bar.
export const MANUAL_TICK_PRI = 1.2;

export const ORD: readonly string[] = ["1ST", "2ND", "3RD", "4TH", "5TH", "6TH", "7TH", "8TH"];

// The commentary bar: which lines outrank which when a burst piles up, and
// the accent color of each.
export const TICK_PRI: Readonly<Record<BmxTone, number>> = {
  crash: 4,
  fin: 3,
  good: 2,
  miss: 2,
  info: 1,
};
export const TICK_COL: Readonly<Record<BmxTone, string>> = {
  crash: "#e5383b",
  miss: "#ff8c1a",
  good: "#1fb57a",
  fin: "#f2c230",
  info: "#94a3b8",
};

export type BmxStanding = {
  r: BmxRiderFrame;
  // The rider's result once they are over the line.
  fin: BmxRaceResult | null;
};

// The order at race time t: riders over the line by finish time, then the
// rest by position, riders out of the race last.
export function getBmxStandings(
  race: BmxRace | null,
  rs: readonly BmxRiderFrame[],
  t: number,
): BmxStanding[] {
  const fin = new Map<number, BmxRaceResult>();
  if (race) {
    for (const r of race.results) if (r.time !== null && r.time <= t) fin.set(r.id, r);
  }
  return rs
    .slice()
    .sort((a, b) => {
      const fa = fin.get(a.i + 1);
      const fb = fin.get(b.i + 1);
      if (fa && fb) return (fa.time ?? 0) - (fb.time ?? 0);
      if (fa) return -1;
      if (fb) return 1;
      const da = a.mode === bmxModes.dnf ? 1 : 0;
      const db = b.mode === bmxModes.dnf ? 1 : 0;
      if (da !== db) return da - db;
      return b.x - a.x;
    })
    .map((r) => ({ r, fin: fin.get(r.i + 1) ?? null }));
}

export type BmxFeedItem = {
  key: string;
  // Race time of the event, in seconds.
  t: number;
  text: string;
  tone: BmxTone;
};

// The 중계 list at race time t, newest first, for a race backing `pick` (or
// none). Contacts in the same section within 2 s of the first are told as one
// line naming every rider in them; most manuals are left out
// (isBmxManualTold).
export function buildBmxFeed(race: BmxRace, t: number, pick: number | null): BmxFeedItem[] {
  const items: BmxFeedItem[] = [];
  let lastContact: { t: number; sec: string | undefined; ids: number[]; index: number } | null =
    null;

  for (let k = 0; k < race.ev.length; k += 1) {
    const e = race.ev[k];
    if (e.t > t) break;
    if (e.type === "manual" && !isBmxManualTold(e, pick)) continue;
    if (e.type === "contact") {
      const pair = [e.id, e.other ?? 0].filter((id) => id > 0);
      if (lastContact && lastContact.sec === e.sec && e.t - lastContact.t < 2) {
        for (const id of pair) if (!lastContact.ids.includes(id)) lastContact.ids.push(id);
        lastContact.ids.sort((a, b) => a - b);
        items[lastContact.index].text = evText({ ...e, ids: lastContact.ids })[0];
        continue;
      }
      lastContact = { t: e.t, sec: e.sec, ids: pair.sort((a, b) => a - b), index: items.length };
      const [text, tone] = evText({ ...e, ids: lastContact.ids });
      items.push({ key: String(k), t: e.t, text, tone });
      continue;
    }
    const [text, tone] = evText(e);
    items.push({ key: String(k), t: e.t, text, tone });
  }

  return items.reverse();
}

export type BmxLiveRow = {
  riderId: number;
  // Place in the order now, from 1.
  rank: number;
  text: string;
  state: "lead" | "ride" | "down" | "dnf" | "fin";
};

// Every rider's line in the order at race time t, leader first: "1위 · 선두",
// the gap to the leader, "넘어짐", "DNF", or the place and time once over the
// line.
export function getBmxLiveRows(race: BmxRace, t: number): BmxLiveRow[] {
  if (!race.frames) {
    return race.results.map((r) => ({
      riderId: r.id,
      rank: r.place,
      text:
        r.status === "fin" && r.time !== null
          ? r.place + "위 · " + r.time.toFixed(2) + "s"
          : r.status === "dnf"
            ? "DNF"
            : r.place + "위",
      state: r.status === "fin" ? "fin" : r.status === "dnf" ? "dnf" : "ride",
    }));
  }

  const sd = getBmxStandings(race, sampleBmxFrame(race, t), t);
  const lead = sd[0].r;

  return sd.map((s, k) => {
    const md = s.r.mode;
    const riderId = s.r.i + 1;
    if (s.fin && s.fin.time !== null) {
      return { riderId, rank: k + 1, text: s.fin.place + "위 · " + s.fin.time.toFixed(2) + "s", state: "fin" };
    }
    if (md === bmxModes.dnf) return { riderId, rank: k + 1, text: "DNF", state: "dnf" };
    if (md === bmxModes.crash || md === bmxModes.down || md === bmxModes.remount) {
      return { riderId, rank: k + 1, text: k + 1 + "위 · 넘어짐", state: "down" };
    }
    if (k === 0) return { riderId, rank: 1, text: "1위 · 선두", state: "lead" };
    const gap = (lead.x - s.r.x) / Math.max(6, lead.v || 10);
    return { riderId, rank: k + 1, text: k + 1 + "위 · +" + gap.toFixed(1) + "s", state: "ride" };
  });
}

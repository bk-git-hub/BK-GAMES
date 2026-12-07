"use client";

import { useId } from "react";
import {
  undergroundBoutRules,
  type UndergroundBout,
  type UndergroundCorner,
  type UndergroundLocalFighterProfile,
} from "@bk-games/shared/src/underground-local";

import {
  getUndergroundBoutFrame,
  type UndergroundBoutEffect,
  type UndergroundBoutFrame,
  type UndergroundFighterFrame,
} from "./bout-playback";
import { Flag } from "./fighter-bits";
import {
  getUndergroundArenaMarkup,
  getUndergroundSpriteHeadY,
  getUndergroundSpriteMarkup,
} from "./underground-art";
import { getUndergroundCommentary } from "./underground-commentary";
import { formatClock, formatMethod } from "./underground-format";
import styles from "./underground.module.css";

// One bout in the cage at replay time `t`: the two fighters, what is flying
// between them, the round clock and the ringside calls. Everything on it
// comes from the public timeline; no health or stamina is ever drawn.

const floorY = 470;
const cornerX: Record<UndergroundCorner, number> = { RED: 370, BLUE: 630 };
const facing: Record<UndergroundCorner, 1 | -1> = { RED: 1, BLUE: -1 };
// A downed fighter falls backwards from here, toward their own corner.
const fallX = 100;
// How far a downed fighter is lifted so they lie on the canvas, not in it.
const lyingLift = 46;
// Half the length of a fighter lying down, from the feet.
const lyingHalf = 150;
// Words in the air stay below the top of the picture.
const topTextY = 72;

const taunts = [
  "하나도 안 아픈데?",
  "그게 다야?",
  "덤벼 봐!",
  "엄마 보고 있어?",
  "졸려…",
  "이제 몸 풀렸다!",
];

type Point = { x: number; y: number };

function hashKey(key: string) {
  let hash = 0;

  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) | 0;
  }

  return Math.abs(hash);
}

function fighterX(corner: UndergroundCorner, frame: UndergroundFighterFrame) {
  return frame.pose === "down"
    ? cornerX[corner] + facing[corner] * fallX
    : cornerX[corner] + facing[corner] * frame.offset;
}

// The middle of a downed fighter's body.
function lyingX(corner: UndergroundCorner, frame: UndergroundFighterFrame) {
  return fighterX(corner, frame) - facing[corner] * lyingHalf;
}

// Where a fighter's head is on the canvas, standing or down.
function headPoint(
  corner: UndergroundCorner,
  frame: UndergroundFighterFrame,
  fighter: UndergroundLocalFighterProfile,
): Point {
  const x = fighterX(corner, frame);
  const headY = getUndergroundSpriteHeadY(fighter.build);

  if (frame.pose === "down") {
    return { x: x + facing[corner] * headY, y: floorY - lyingLift - 10 };
  }

  return { x: x + facing[corner] * 10, y: floorY + headY };
}

function FighterSprite({
  fighter,
  corner,
  frame,
  idPrefix,
}: {
  fighter: UndergroundLocalFighterProfile;
  corner: UndergroundCorner;
  frame: UndergroundFighterFrame;
  idPrefix: string;
}) {
  const x = fighterX(corner, frame);
  const isDown = frame.pose === "down";
  const transform = `translate(${x}px, ${isDown ? floorY - lyingLift : floorY}px) scale(${facing[corner]}, 1) rotate(${isDown ? -90 : 0}deg)`;
  const motion = frame.shake
    ? styles.shake
    : frame.pose === "guard" || frame.pose === "tired"
      ? styles.bob
      : undefined;
  const markup = getUndergroundSpriteMarkup({
    fighterId: fighter.id,
    build: fighter.build,
    corner,
    pose: frame.pose,
    idPrefix: `${idPrefix}-${corner}`,
  });

  return (
    <g className={styles.fighter} style={{ transform }}>
      <g className={motion}>
        <g dangerouslySetInnerHTML={{ __html: markup }} />
      </g>
    </g>
  );
}

function Shadow({
  corner,
  frame,
}: {
  corner: UndergroundCorner;
  frame: UndergroundFighterFrame;
}) {
  const isDown = frame.pose === "down";

  return (
    <ellipse
      cx={isDown ? lyingX(corner, frame) : fighterX(corner, frame)}
      cy={floorY + 2}
      fill="#000"
      opacity={0.38}
      rx={isDown ? 175 : 66}
      ry={isDown ? 16 : 13}
    />
  );
}

function starPath(cx: number, cy: number, outer: number, points: number) {
  const inner = outer * 0.48;
  let path = "";

  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = (Math.PI * index) / points - Math.PI / 2;

    path += `${index === 0 ? "M" : "L"}${(cx + radius * Math.cos(angle)).toFixed(1)} ${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }

  return `${path}Z`;
}

function PopText({
  x,
  y,
  size,
  fill,
  children,
}: {
  x: number;
  y: number;
  size: number;
  fill: string;
  children: string;
}) {
  return (
    <text
      className={styles.popText}
      fill={fill}
      fontSize={size}
      textAnchor="middle"
      x={x}
      y={Math.max(topTextY, y)}
    >
      {children}
    </text>
  );
}

function Effect({
  effect,
  head,
  corner,
}: {
  effect: UndergroundBoutEffect;
  head: Point;
  corner: UndergroundCorner;
}) {
  // The side of the fighter that faces the other one.
  const front = facing[corner];

  switch (effect.kind) {
    case "impact": {
      const radius = [0, 26, 38, 54][effect.strength] ?? 26;
      const x = head.x + front * 34;
      const y = head.y + 6;

      return (
        <g>
          <path
            className={styles.burst}
            d={starPath(x, y, radius, effect.strength === 3 ? 12 : 9)}
            fill={effect.strength === 3 ? "#fff3a8" : "#fff8e0"}
            stroke="#d8323a"
            strokeLinejoin="round"
            strokeWidth={4}
          />
          <PopText
            fill={effect.strength === 3 ? "#ffd23f" : "#ffffff"}
            size={[0, 30, 38, 50][effect.strength] ?? 30}
            x={x}
            y={y - radius - 14}
          >
            {effect.label}
          </PopText>
        </g>
      );
    }
    case "combo": {
      const x = head.x + front * 40;
      const y = Math.max(topTextY, head.y - 112);

      return (
        <g transform={`rotate(${-front * 7} ${x} ${y})`}>
          <PopText
            fill={
              ["#ffd23f", "#ffd23f", "#ff9f1c", "#ff5a3c"][effect.strength] ??
              "#ffd23f"
            }
            size={[40, 40, 48, 58][effect.strength] ?? 40}
            x={x}
            y={y}
          >
            {effect.label}
          </PopText>
        </g>
      );
    }
    case "block":
      return (
        <g>
          <path
            className={styles.burst}
            d={`M${head.x + front * 46} ${head.y - 34} q${front * 22} 40 0 80`}
            fill="none"
            stroke="#cfe3ff"
            strokeLinecap="round"
            strokeWidth={7}
          />
          <PopText
            fill="#cfe3ff"
            size={26}
            x={head.x + front * 40}
            y={head.y - 48}
          >
            {effect.label}
          </PopText>
        </g>
      );
    case "miss":
      return (
        <PopText
          fill="#9fb6d6"
          size={30}
          x={head.x - front * 30}
          y={head.y - 40}
        >
          {effect.label}
        </PopText>
      );
    case "foul":
      return (
        <PopText fill="#ff5a5f" size={40} x={head.x} y={head.y - 70}>
          {effect.label}
        </PopText>
      );
    case "warning":
      return (
        <g className={styles.burst}>
          <rect
            fill="#f5c95f"
            height={46}
            rx={5}
            stroke="#12161f"
            strokeWidth={4}
            transform={`rotate(12 ${head.x - front * 70} ${head.y - 90})`}
            width={34}
            x={head.x - front * 70 - 17}
            y={head.y - 113}
          />
          <PopText fill="#f5c95f" size={34} x={head.x} y={head.y - 120}>
            {effect.label}
          </PopText>
        </g>
      );
    case "dizzy":
      return (
        <g className={styles.orbit}>
          {[0, 1, 2].map((index) => {
            const angle = (Math.PI * 2 * index) / 3;

            return (
              <path
                d={starPath(
                  head.x + Math.cos(angle) * 42,
                  head.y - 56 + Math.sin(angle) * 12,
                  11,
                  5,
                )}
                fill="#ffd23f"
                key={index}
                stroke="#12161f"
                strokeWidth={2.5}
              />
            );
          })}
        </g>
      );
    case "sweat":
      return (
        <g className={styles.drip}>
          {[0, 1].map((index) => {
            const x = head.x - front * (30 + index * 16);
            const y = head.y - 30 + index * 14;

            return (
              <path
                d={`M${x} ${y} q-8 12 0 16 q8 -4 0 -16 Z`}
                fill="#8fd0ff"
                key={index}
                stroke="#12161f"
                strokeWidth={2}
              />
            );
          })}
        </g>
      );
    case "rage":
      return (
        <g>
          <ellipse
            className={styles.aura}
            cx={head.x - front * 10}
            cy={floorY - 150}
            fill="#ff3b3b"
            rx={110}
            ry={190}
          />
          <PopText fill="#ff5a5f" size={42} x={head.x} y={head.y - 70}>
            {effect.label}
          </PopText>
        </g>
      );
    case "wind":
      return (
        <g>
          <ellipse
            className={styles.aura}
            cx={head.x - front * 10}
            cy={floorY - 150}
            fill="#5fe0a0"
            rx={110}
            ry={190}
          />
          <PopText fill="#7ff0b8" size={36} x={head.x} y={head.y - 70}>
            {effect.label}
          </PopText>
        </g>
      );
    case "taunt": {
      const text = taunts[hashKey(effect.key) % taunts.length] ?? taunts[0];
      const width = text.length * 26 + 40;
      const x = head.x + front * (60 + width / 2);
      const y = head.y - 70;

      return (
        <g className={styles.burst}>
          <rect
            fill="#ffffff"
            height={56}
            rx={26}
            stroke="#12161f"
            strokeWidth={4}
            width={width}
            x={x - width / 2}
            y={y - 38}
          />
          <path
            d={`M${x - front * (width / 2 - 26)} ${y + 16} l${-front * 34} 26 l${front * 10} -26 Z`}
            fill="#ffffff"
            stroke="#12161f"
            strokeLinejoin="round"
            strokeWidth={4}
          />
          <text
            fill="#12161f"
            fontSize={26}
            fontWeight={900}
            textAnchor="middle"
            x={x}
            y={y}
          >
            {text}
          </text>
        </g>
      );
    }
  }
}

function Banner({
  frame,
  winnerName,
  centerX,
}: {
  frame: UndergroundBoutFrame;
  winnerName: string | null;
  // Over the fighter on the canvas, or the middle of the cage.
  centerX: number;
}) {
  const { banner } = frame;

  if (!banner) {
    return null;
  }

  const style = {
    round: { size: 92, fill: "#ffffff", y: 238 },
    break: { size: 64, fill: "#ffffff", y: 238 },
    knockdown: { size: 104, fill: "#ff4d55", y: 212 },
    finish: { size: 118, fill: "#ff4d55", y: 230 },
  }[banner.tone];
  const isDecision = frame.result?.method === "DECISION";
  const x =
    banner.tone === "knockdown" || banner.tone === "finish" ? centerX : 500;
  const settles = banner.tone === "finish" && x === 500;

  return (
    <g className={settles ? styles.bannerSettle : undefined}>
      <text
        className={`${styles.bannerText} ${styles.bannerPop}`}
        fill={isDecision ? "#f5c95f" : style.fill}
        fontSize={style.size}
        key={banner.text}
        strokeWidth={14}
        textAnchor="middle"
        x={x}
        y={style.y}
      >
        {banner.text}
      </text>
      {banner.tone === "break" && frame.breakRemainingMs > 0 ? (
        <text
          className={styles.bannerText}
          fill="#c6cbd6"
          fontSize={34}
          strokeWidth={8}
          textAnchor="middle"
          x={x}
          y={290}
        >
          {frame.round >= undergroundBoutRules.rounds
            ? "심판 채점 중…"
            : `휴식 ${formatClock(frame.breakRemainingMs)}`}
        </text>
      ) : null}
      {banner.tone === "finish" && winnerName ? (
        <text
          className={styles.bannerText}
          fill="#f5c95f"
          fontSize={46}
          strokeWidth={10}
          textAnchor="middle"
          x={x}
          y={style.y + 62}
        >
          {`${winnerName} 승리!`}
        </text>
      ) : null}
    </g>
  );
}

function Plate({
  fighter,
  corner,
  frame,
}: {
  fighter: UndergroundLocalFighterProfile;
  corner: UndergroundCorner;
  frame: UndergroundBoutFrame;
}) {
  const isRed = corner === "RED";

  return (
    <div
      className={isRed ? styles.plate : `${styles.plate} ${styles.plateBlue}`}
    >
      <div className={styles.plateName}>
        <span
          className={`${styles.cornerTag} ${isRed ? styles.cornerTagRed : styles.cornerTagBlue}`}
        >
          {corner}
        </span>
        <Flag country={fighter.country} />
        <span>{fighter.ringName}</span>
      </div>
      <div className={styles.plateStats}>
        <span>
          유효타<strong>{frame.landed[corner]}</strong>
        </span>
        <span>
          다운<strong>{frame.knockdowns[corner]}</strong>
        </span>
      </div>
    </div>
  );
}

function Clock({
  frame,
  t,
  title,
}: {
  frame: UndergroundBoutFrame;
  t: number;
  title: string;
}) {
  if (frame.stage === "WALKOUT") {
    return (
      <div className={styles.clock}>
        <small>{title}</small>
        <strong>{formatClock(-t)}</strong>
        <span>선수 입장</span>
      </div>
    );
  }

  if (frame.result) {
    return (
      <div className={styles.clock}>
        <small>{title}</small>
        <strong>종료</strong>
        <span>{formatMethod(frame.result)}</span>
      </div>
    );
  }

  return (
    <div className={styles.clock}>
      <small>{title}</small>
      <strong>{formatClock(frame.remainingMs)}</strong>
      <span>
        {frame.stage === "BREAK"
          ? `${frame.round}라운드 종료`
          : `${frame.round}라운드 / ${undergroundBoutRules.rounds}`}
      </span>
    </div>
  );
}

export function Arena({
  bout,
  t,
  red,
  blue,
  title,
}: {
  bout: UndergroundBout;
  // Replay time from the opening bell; negative during the walk-out.
  t: number;
  red: UndergroundLocalFighterProfile;
  blue: UndergroundLocalFighterProfile;
  title: string;
}) {
  const idPrefix = `ug${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const frame = getUndergroundBoutFrame(bout, t);
  const fighters = { RED: red, BLUE: blue };
  const frames = { RED: frame.red, BLUE: frame.blue };
  const names = { RED: red.ringName, BLUE: blue.ringName };
  const lines = getUndergroundCommentary(bout, names, frame.lastEventIndex)
    .slice(-3)
    .reverse();
  // The fighter on the canvas is drawn first, so the one standing is in front.
  const order: UndergroundCorner[] =
    frame.red.pose === "down" ? ["RED", "BLUE"] : ["BLUE", "RED"];
  const winnerName = frame.result ? names[frame.result.winner] : null;
  const downed = (["RED", "BLUE"] as const).find(
    (corner) => frames[corner].pose === "down",
  );
  const bannerX = downed
    ? Math.min(820, Math.max(180, lyingX(downed, frames[downed])))
    : 500;

  return (
    <div className={styles.arena}>
      <div className={styles.hud}>
        <Plate corner="RED" fighter={red} frame={frame} />
        <Clock frame={frame} t={t} title={title} />
        <Plate corner="BLUE" fighter={blue} frame={frame} />
      </div>

      <svg
        aria-label={`${red.ringName} 대 ${blue.ringName}`}
        className={styles.arenaSvg}
        role="img"
        viewBox="0 30 1000 530"
      >
        <g
          dangerouslySetInnerHTML={{
            __html: getUndergroundArenaMarkup(`${idPrefix}-arena`),
          }}
        />
        <Shadow corner="RED" frame={frame.red} />
        <Shadow corner="BLUE" frame={frame.blue} />
        {order.map((corner) => (
          <FighterSprite
            corner={corner}
            fighter={fighters[corner]}
            frame={frames[corner]}
            idPrefix={idPrefix}
            key={corner}
          />
        ))}
        {frame.effects.map((effect) => (
          <Effect
            corner={effect.corner}
            effect={effect}
            head={headPoint(
              effect.corner,
              frames[effect.corner],
              fighters[effect.corner],
            )}
            key={effect.key}
          />
        ))}
        {frame.count ? (
          <text
            className={styles.countText}
            fill="#ffffff"
            fontSize={120}
            key={frame.count.value}
            textAnchor="middle"
            x={bannerX}
            y={floorY - 140}
          >
            {frame.count.value}
          </text>
        ) : null}
        <Banner centerX={bannerX} frame={frame} winnerName={winnerName} />
      </svg>

      {frame.stage === "WALKOUT" ? (
        <div className={styles.walkout}>
          <span className={styles.walkoutTag}>입장</span>
          <b>{red.ringName}</b> {red.realName} — {red.background}
          <br />
          <span className={`${styles.walkoutTag} ${styles.walkoutTagBlue}`}>
            입장
          </span>
          <b>{blue.ringName}</b> {blue.realName} — {blue.background}
        </div>
      ) : (
        <div className={styles.commentary} aria-live="polite">
          {lines.length === 0 ? (
            <div
              className={`${styles.commentaryLine} ${styles.commentaryLatest}`}
            >
              곧 공이 울립니다…
            </div>
          ) : (
            lines.map((line, index) => (
              <div
                className={[
                  styles.commentaryLine,
                  index === 0 ? styles.commentaryLatest : "",
                  line.tone === "big" ? styles.commentaryBig : "",
                  line.tone === "finish" ? styles.commentaryFinish : "",
                ].join(" ")}
                key={line.key}
              >
                <small>
                  {line.round}R {line.clock}
                </small>
                <span>{line.text}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

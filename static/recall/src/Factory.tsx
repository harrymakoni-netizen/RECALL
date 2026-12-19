import { accepted } from "@/core/findings";
import { moments, replay, calendar } from "@/core/timeline";
import { analyze } from "@/core/analysis";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  Focus,
  Minus,
  Plus,
  Tags,
  X,
  TableProperties,
  Box as PlantIcon,
  Play,
  Pause,
  StepForward,
  StepBack,
} from "lucide-react";
import type { ViewProps } from "@/ui";
import type { Run } from "@/contracts";
import "./factory.css";

const green = "#00957f",
  amber = "#e89318",
  gray = "#8295a6",
  verified = "#23814f";
const positions = [
  [333, 222],
  [451, 179],
  [569, 222],
];
const seq = (length: number) => Array.from({ length }, (_, i) => i);
const move = (x: number, y: number) => "translate(" + x + " " + y + ")";
const right = (x: number, y: number) => "matrix(1 .5 0 1 " + x + " " + y + ")";
const left = (x: number, y: number) => "matrix(1 -.5 0 1 " + x + " " + y + ")";
const iso = (x: number, y: number) => "matrix(1 .5 -1 .5 " + x + " " + y + ")";
const kg = (num: number) =>
  (num / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 }) + " kg";
const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Harare",
  hour: "2-digit",
  minute: "2-digit",
});
const hm = (dt: string) => fmt.format(new Date(dt));
const tankName = (id: string) =>
  /^T\d+$/.test(id) ? "Tank " + id.slice(1) : id;

function Materials() {
  const mats = {
    steel: [
      "#7893a5",
      "#a7bccb",
      "#e6edf2",
      "#fff",
      "#eef4f7",
      "#c0d1db",
      "#8eabbc",
      "#6e899e",
      "#558095",
      "#7295aa",
      "#e1ebf1",
    ],
    blue: ["#153345", "#214961", "#456c83", "#23465b", "#123246", "#26475b"],
    teal: ["#00635e", "#009382", "#16bb9f", "#00a994", "#00605a", "#008779"],
    gold: ["#a65f07", "#e89627", "#ffcf70", "#ec9119", "#aa4e03", "#ffc34f"],
    lid: ["#b2c5d2", "#f5fbff", "#fefefe", "#cfdee6", "#b2c5d2"],
    pale: ["#f2f6f9", "#ebf1f5", "#fff", "#dce7ef"],
  };
  return (
    <defs>
      {Object.entries(mats).map(([id, colors]) => (
        <linearGradient
          key={id}
          id={"fac-" + id}
          x2="100%"
          y2={["lid", "pale"].includes(id) ? "30%" : "0%"}
        >
          {colors.map((color, i) => (
            <stop key={i} offset={i / (colors.length - 1)} stopColor={color} />
          ))}
        </linearGradient>
      ))}
      <radialGradient id="fac-shadow">
        <stop stopColor="#214558" stopOpacity=".46" />
        <stop offset=".65" stopColor="#40617a" stopOpacity=".2" />
        <stop offset="1" stopColor="#40617a" stopOpacity="0" />
      </radialGradient>
      <pattern
        id="fac-grid"
        patternUnits="userSpaceOnUse"
        width="70"
        height="35"
      >
        <path
          d="M0 0L70 35M70 0L0 35"
          fill="none"
          stroke="#9bb2c4"
          strokeOpacity=".25"
          strokeWidth=".8"
        />
      </pattern>
      <pattern
        id="fac-stripe"
        patternUnits="userSpaceOnUse"
        width="9"
        height="8"
      >
        <rect width="9" height="8" fill="#fec05e" />
        <path d="M0 8L5 0M9 8L14 0" stroke="#304555" strokeWidth="5" />
      </pattern>
    </defs>
  );
}
const steel = "url(#fac-steel)",
  lid = "url(#fac-lid)",
  blue = "url(#fac-blue)",
  teal = "url(#fac-teal)",
  shade = "#456174",
  ink = "#233f51";
function Shadow({
  x = 0,
  y = 0,
  r = 80,
}: {
  x?: number;
  y?: number;
  r?: number;
}) {
  return <ellipse cx={x} cy={y} rx={r} ry={r / 2} fill="url(#fac-shadow)" />;
}
function Box({
  x = 0,
  y = 0,
  w,
  d,
  h,
  t = "#f9fbfd",
  l = "#c3d2dd",
  r = "#86a0b3",
}: {
  x?: number;
  y?: number;
  w: number;
  d: number;
  h: number;
  t?: string;
  l?: string;
  r?: string;
}) {
  return (
    <g
      transform={move(x + (d - w) / 2, y - (d + w) / 4 - h)}
      strokeLinejoin="round"
    >
      <path
        d={
          "M0 0l" +
          w +
          " " +
          w / 2 +
          " " +
          -d +
          " " +
          d / 2 +
          " " +
          -w +
          " " +
          -w / 2 +
          "Z"
        }
        fill={t}
        stroke={t}
        strokeWidth=".7"
      />
      <rect transform={right(-d, d / 2)} width={w} height={h} fill={l} />
      <rect
        transform={left(w - d, (w + d) / 2)}
        width={d}
        height={h}
        fill={r}
      />
    </g>
  );
}
// Circular details share the floor projection. Local origin is the bottom center.
function Drum({
  x = 0,
  y = 0,
  r,
  h,
  body = steel,
  top = lid,
}: {
  x?: number;
  y?: number;
  r: number;
  h: number;
  body?: string;
  top?: string;
}) {
  const ry = r * 0.435;
  return (
    <g transform={move(x, y)}>
      <path
        fill={body}
        d={`M${-r} ${-h}v${h}a${r} ${ry} 0 0 0 ${r * 2} 0v${-h}Z`}
      />
      <ellipse
        cy={-h}
        rx={r}
        ry={ry}
        fill={top}
        stroke="#fff"
        strokeOpacity=".66"
        strokeWidth=".85"
      />
    </g>
  );
}
function Ring({
  r,
  y,
  h = 2,
  body = steel,
}: {
  r: number;
  y: number;
  h?: number;
  body?: string;
}) {
  return (
    <path
      fill={body}
      d={`M${-r} ${y}a${r} ${r * 0.435} 0 0 0 ${2 * r} 0v${h}a${r} ${r * 0.435} 0 0 1 ${-2 * r} 0Z`}
    />
  );
}
function Pipe({
  d,
  color = gray,
  size = 9,
  flow = false,
}: {
  d: string;
  color?: string;
  size?: number;
  flow?: boolean;
}) {
  const danger = color === amber;
  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path
        d={d}
        stroke="#2f5266"
        transform="translate(1.5,3)"
        strokeWidth={size + 1}
        opacity=".17"
      />
      <path
        d={d}
        stroke={
          color === gray ? "#517284" : color === green ? "#005f5b" : "#ad6f09"
        }
        strokeWidth={size}
      />
      <path
        d={d}
        stroke={color}
        strokeWidth={size * 0.84}
        transform="translate(0,-.65)"
      />
      <path
        d={d}
        stroke="#fff"
        strokeWidth={size * 0.28}
        strokeOpacity=".54"
        transform="translate(0,-1.6)"
      />
      {flow && color !== gray && (
        <path
          className="fac-flow"
          d={d}
          stroke="white"
          strokeOpacity={danger ? 0.95 : 0.85}
          strokeWidth={danger ? size * 0.85 : size * 0.5}
          strokeDasharray={danger ? "6 8" : "2 37"}
        />
      )}
    </g>
  );
}
function Ladder({ x, y, h }: { x: number; y: number; h: number }) {
  return (
    <g transform={right(x, y)}>
      <rect x="-1" width="13" height={h} fill="#29485b" opacity=".25" />
      {[0, 10].map((i) => (
        <path
          key={i}
          d={`M${i} ${h}v${-h - 10}q0 -4 6 -7`}
          stroke={shade}
          strokeWidth="2.3"
          fill="none"
        />
      ))}
      {seq(Math.floor(h / 6) + 1).map((i) => (
        <path key={i} d={`M0 ${i * 6}h10`} stroke={ink} strokeWidth="1.7" />
      ))}
    </g>
  );
}
function Silo({ x, y, n }: { x: number; y: number; n: number }) {
  return (
    <g transform={move(x, y)}>
      <Shadow r={70} x={8} y={2} />
      <Drum r={40} h={4} body={shade} />
      {[-24, 0, 24].map((i) => (
        <Drum key={i} x={i} y={i === 0 ? 12 : 7} r={3.4} h={33} body={blue} />
      ))}
      <path d="M-34 -30L-5 -6L5 -6L34 -30" fill={steel} />
      <Drum y={-30} r={34} h={95} />
      <Ring r={34.6} y={-39} h={6} body={blue} />
      <Ring r={34.5} y={-118} h={6} body={teal} />
      {[-104, -79, -54].map((i) => (
        <Ring key={i} r={34.4} y={i} h={1} body="#55728466" />
      ))}
      <Drum y={-125} r={12} h={5} />
      <Drum y={-130} r={7} h={2} body={blue} />
      {seq(14).map((i) => (
        <rect
          key={i}
          x={31 * Math.sin(i * 0.45) - 0.7}
          y={13.45 * Math.cos(i * 0.45) - 136}
          width={1.5}
          height={11}
          fill={shade}
        />
      ))}
      {[-136, -131].map((i) => (
        <ellipse
          key={i}
          cy={i}
          rx={31}
          ry={13.5}
          fill="none"
          stroke={shade}
          strokeWidth={1.6}
        />
      ))}
      <Ladder x={-28} y={-115} h={101} />
      <path
        d="M29 -11v-99q0 -6 -4 -8l-13 -6"
        fill="none"
        stroke="#406279"
        strokeWidth="4"
      />
      <path
        d="M28 -11v-99q0 -6 -4 -8l-13 -6"
        fill="none"
        stroke="#bfd2dc"
        strokeWidth="1.8"
      />
      <text
        x="3"
        y="-73"
        textAnchor="middle"
        fill={ink}
        fontWeight={750}
        fontSize="10"
      >
        S0{n}
      </text>
    </g>
  );
}
function Vat({
  x,
  y,
  code,
  status,
  review,
}: {
  x: number;
  y: number;
  code: string;
  status: string;
  review: boolean;
}) {
  const band =
    status === gray ? blue : status === green ? teal : "url(#fac-gold)";
  return (
    <g transform={move(x, y)}>
      <Shadow r={83} x={10} y={3} />
      <Drum r={54} h={4} body={shade} top="#e4ebef" />
      <ellipse
        rx={52}
        ry={22}
        cy={-4}
        fill="none"
        stroke={status}
        strokeWidth="3"
      />
      {review && (
        <ellipse
          rx={58}
          ry={25}
          cy={-4}
          fill="none"
          stroke={amber}
          strokeDasharray="7 4"
          strokeWidth="3"
        />
      )}
      <Shadow y={-2} r={50} />
      {[-35, -12, 25, 38].map((i) => (
        <g key={i}>
          <Drum x={i} y={13 - Math.abs(i) * 0.28} r={5} h={3} body={blue} />
          <Drum x={i} y={10 - Math.abs(i) * 0.28} r={3.1} h={22} />
        </g>
      ))}
      <Drum r={40} y={-20} h={10} body={blue} />
      <Drum r={44} y={-26} h={71} />
      <Ring r={44.5} y={-33} h={5} body={band} />
      <Ring r={44.4} y={-92} h={11} body={band} />
      <Ring r={44.3} y={-80} h={1} body="#fff" />
      <text
        x="-4"
        y="-43"
        fill={ink}
        textAnchor="middle"
        fontSize={code.length > 3 ? 11 : 17}
        fontWeight={800}
      >
        {code.slice(0, 6)}
      </text>
      <Drum r={43} y={-97} h={2} />
      <ellipse
        cy="-99"
        rx={37}
        ry={15.8}
        stroke="#809caf"
        strokeWidth=".85"
        fill="none"
      />
      <Drum y={-99} r={14} h={3} body={blue} />
      <Drum y={-102} r={10} h={6} />
      <Drum y={-108} r={8} h={12} body={shade} />
      <Drum y={-120} r={8} h={3} body={band} />
      {seq(5).map((i) => (
        <path
          key={i}
          d={"M" + (i * 2.5 - 5) + " -117v10"}
          stroke="#bdd0d9"
          strokeWidth="1.3"
        />
      ))}
      <Drum x={-20} y={-92} h={3} r={9} body={blue} />
      <Drum x={-20} y={-95} h={2} r={7} />
      <path
        d="M18 -102v-8l13 -6v-8"
        stroke="#577487"
        strokeWidth="4"
        fill="none"
        strokeLinejoin="round"
      />
      <circle
        cx="31"
        cy="-124"
        r="5.5"
        fill="#fff"
        stroke={ink}
        strokeWidth="2"
      />
      <path d="M31 -124l2 -2" stroke={ink} strokeWidth="1.6" />
      <rect x="20" y="-64" width="6" height="35" fill="#455e71" rx="1" />
      <rect x="21.5" y="-62" width="3" height="30" fill="#f0f6f9" />
      {seq(6).map((i) => (
        <rect
          key={i}
          x="20"
          y={-59 + 4 * i}
          width="2.5"
          height="1"
          fill="#5c778b"
        />
      ))}
      <path
        d="M34 -75q7 0 7 5v39q0 5 -7 6"
        stroke="#637e90"
        strokeWidth="5"
        fill="none"
      />
      <path
        d="M34 -76q6 0 6 5v39q0 5 -6 6"
        stroke="#e4eef5"
        strokeWidth="2.4"
        fill="none"
      />
      <circle cx="39" cy="-44" r="5.5" fill={ink} />
      <circle cx="39" cy="-44" r="3.3" fill={status} />
    </g>
  );
}
function Truck({
  x,
  y,
  mirror = false,
}: {
  x: number;
  y: number;
  mirror?: boolean;
}) {
  return (
    <g transform={move(x, y) + " scale(" + (mirror ? -1 : 1) + " 1)"}>
      <ellipse
        rx="120"
        ry="33"
        transform="rotate(-26)"
        fill="url(#fac-shadow)"
      />
      <rect
        transform={iso(-90, -25)}
        width="45"
        height="138"
        x="21"
        y="-138"
        rx="5"
        fill="#34495f"
        opacity=".2"
      />
      <Box y={-8} w={42} d={124} h={9} t="#47657a" r={ink} l="#344f62" />
      {[-30, 36, 56, 71].map((i) => (
        <g transform={left(i, 17 - i * 0.5)} key={i}>
          <circle r="9.6" fill="#142d3b" />
          <circle r="6" fill="#829bab" />
          <circle r="3.4" fill="#d6e0e6" />
          <circle r="1.6" fill="#425969" />
        </g>
      ))}
      <Box
        x={16}
        y={-26}
        w={44}
        d={96}
        h={45}
        t="#f6fafc"
        l="#dbe5ea"
        r="#b3c6d4"
      />
      <g transform={left(-10, 0)}>
        <rect width={96} height={7} fill="#057a75" />
        {seq(24).map((i) => (
          <rect
            key={i}
            x={i * 4}
            y="-38"
            width="1.7"
            height="36"
            fill="#f7fbff"
            opacity=".42"
          />
        ))}
        <rect x={93} width={3} y="-38" height="44" fill="#7e95a4" />
        <rect x="67" y="-33" width="17" height="9" fill="#eef7fa" />
        <path d="M70 -30h11M70 -27h8" stroke="#64869b" strokeWidth="1.4" />
      </g>
      <Box
        x={-49}
        y={10}
        w={42}
        d={28}
        h={41}
        t="#2baba4"
        l="#098981"
        r="#066a68"
      />
      <Box
        x={-47}
        y={-31}
        w={32}
        d={19}
        h={4}
        t="#6ac5b7"
        l="#169b8a"
        r="#0c8077"
      />
      <g transform={right(-84, -32)}>
        <path d="M2 4H40V19H2Z" fill="#1c3a4e" />
        <path d="M6 5H31L19 17H4Z" fill="#477185" />
        <rect x="7" y="23" width="28" height="11" fill="#172c3a" />
        <path d="M9 25h24M9 28h24M9 31h24" stroke="#7896a6" strokeWidth="1" />
        <path d="M1 36h40" stroke="#fff" strokeWidth="5" />
        <path d="M0 40h42" stroke="#344f61" strokeWidth="4" />
        <path d="M0 31h6M36 31h6" stroke="#ffd181" strokeWidth="4" />
      </g>
      <g transform={left(-42, -11)}>
        <path d="M2 3H24V15L2 19Z" fill="#172f3f" />
        <rect x="4" y="5" width="13" height="8" fill="#466375" />
        <path
          d="M2 20h4v11M22 2v27h-3M21 19h-5"
          stroke="#003f46"
          fill="none"
          strokeWidth="1.4"
        />
        <rect x="-3" y="12" width="5" height="7" fill="#142a38" rx="2" />
      </g>
    </g>
  );
}
function Pallet({ x, y }: { x: number; y: number }) {
  return (
    <g transform={move(x, y)}>
      <Shadow r={32} />
      <Box w={25} d={23} h={4} t="#d7b283" l="#96673c" r="#694e33" />
      {seq(2).map((i) =>
        seq(2).map((j) => (
          <g key={i + "-" + j}>
            <Box
              x={i * 12 - j * 11}
              y={(i + j) * 5.6 - 9}
              w={11.5}
              d={10.5}
              h={21}
              t="#ffdda4"
              l="#e6ae64"
              r="#ba7d3e"
            />
            <path
              d={`M${i * 12 - j * 11} ${(i + j) * 5.6 - 9}v-21l-11 -5.5`}
              stroke="#8f6028"
              strokeWidth=".7"
              fill="none"
            />
          </g>
        )),
      )}
      <path
        d="M-23 -26l24 12 22 -11M-23 -20l24 12 22 -11"
        stroke="#91683c"
        strokeWidth="1.2"
        fill="none"
      />
    </g>
  );
}
function Warehouse() {
  return (
    <g transform={move(748, 186)}>
      <Shadow r={135} x={5} y={9} />
      <Box w={134} d={98} h={80} l="#d1dfe8" r="#93a9ba" />
      <g transform={right(-116, -89)}>
        {seq(32).map((i) => (
          <path
            key={i}
            d={"M" + 4 * i + " 0v80"}
            stroke="#afc3d1"
            strokeWidth="1.5"
          />
        ))}
        <rect width="134" height="10" y="70" fill={shade} />
        <rect width="134" height="8" y="6" fill={ink} />
        {[12, 70].map((i) => (
          <g key={i} transform={move(i, 0)}>
            <rect width="46" height="60" fill="#f6f9fc" y="20" />
            <rect x="3" y="23" width="40" height="57" fill="#243e53" />
            {seq(i === 12 ? 10 : 4).map((j) => (
              <rect
                key={j}
                x="5"
                y={25 + j * 5}
                width="36"
                height="4.3"
                fill="#8198ab"
              />
            ))}
            <rect y="75" x="0" width="3.5" height="6" fill={amber} />
            <rect y="75" x="42" width="3.5" height="6" fill={amber} />
          </g>
        ))}
      </g>
      <g transform={left(18, -22)}>
        {seq(24).map((i) => (
          <path
            key={i}
            d={"M" + 4 * i + " 0v80"}
            stroke="#5b7c94"
            strokeWidth="1.25"
            opacity=".55"
          />
        ))}
        <rect width="98" height="10" y="70" fill={ink} />
        <rect width="98" height="8" y="6" fill={ink} />
        <rect x="22" y="25" width="62" height="55" fill="#cedde5" />
        <rect x="25" y="28" width="56" height="52" fill="#172f3e" />
      </g>
      <Box w={142} d={106} h={7} y={-80} t="#e2ecf2" l={shade} r={ink} />
      <g transform={iso(-18, -149)}>
        {seq(26).map((i) => (
          <rect key={i} x="0" y={i * 4} width="142" height="2" fill="white" />
        ))}
        {seq(3).map((i) => (
          <g key={i} transform={move(22 + i * 40, 12)}>
            <rect width="11" height="80" fill="#a1baca" />
            <path d="M3 0v80M7 0v80" stroke="#f2f8fa" strokeWidth="2" />
          </g>
        ))}
      </g>
      <Box x={27} y={-91} w={30} d={17} h={9} />
      <g transform={iso(20, -112)}>
        {seq(2).map((i) => (
          <circle key={i} cx={8 + i * 14} cy="9" r="5" fill={shade} />
        ))}
      </g>
    </g>
  );
}
function Belt({
  x,
  y,
  len,
  mirror = false,
}: {
  x: number;
  y: number;
  len: number;
  mirror?: boolean;
}) {
  return (
    <g transform={move(x, y) + (mirror ? " scale(-1 1)" : "")}>
      <rect
        transform={iso(len, -len / 2)}
        width="31"
        height={len}
        fill="#1a465f"
        opacity=".13"
      />
      {seq(Math.ceil(len / 40)).map((i) => (
        <g key={i}>
          <Box
            x={40 * i + 4}
            y={2 - 20 * i}
            w={4}
            d={4}
            h={24}
            r={ink}
            l={shade}
          />
          <Box
            x={40 * i + 23}
            y={12 - 20 * i}
            w={4}
            d={4}
            h={24}
            r={ink}
            l={shade}
          />
        </g>
      ))}
      <Box
        x={13 + len / 2}
        y={-7.5 - len / 4}
        w={26}
        d={len}
        h={7}
        t="#486579"
        l="#607b8f"
        r="#2d485b"
      />
      <g transform={iso(len, -21 - len / 2)}>
        {seq(Math.floor(len / 4)).map((i) => (
          <rect
            key={i}
            x="1"
            y={i * 4}
            width="24"
            height="2.7"
            fill="#a0b6c5"
          />
        ))}
        <path d={`M0 0v${len}M26 0v${len}`} stroke="#e3edf4" strokeWidth="3" />
      </g>
      <path
        d={`M26 -3l${len} ${-len / 2}`}
        stroke="#8ea8bb"
        strokeWidth="2.2"
      />
    </g>
  );
}
function Bottle({ x, y }: { x: number; y: number }) {
  return (
    <g transform={move(x, y)}>
      <path d="M-3 0v-12l1.5 -3v-4h3v4l1.5 3V0Z" fill={teal} />
      <rect x="-2.1" y="-19" width="4.2" height="2.6" fill="#173f4a" />
      <rect x="-3" y="-8" width="6" height="4" fill="#dcfbf9" />
    </g>
  );
}
function Filler() {
  return (
    <g transform={move(578, 371)}>
      <Shadow r={94} />
      <Box w={44} d={78} h={27} l="#d7e3eb" r="#7b96aa" />
      <Box w={44} d={78} y={-27} h={40} l="#89adbb" r="#40677a" />
      <g transform={left(-17, -36)}>
        <rect width="78" height="4" y="6" fill="#5c7c92" />
        {seq(6).map((i) => (
          <g key={i}>
            <rect x={i * 12 + 7} y="5" width="5" height="11" fill="#eaf2f6" />
            <rect x={i * 12 + 9} y="16" width="2" height="6" fill="white" />
            <Bottle x={i * 12 + 10} y={39} />
          </g>
        ))}
        <rect width="78" height="40" fill="#c5e9f4" opacity=".25" />
        {[0, 25, 50, 74].map((i) => (
          <rect key={i} x={i} width="4" height="40" fill="#d4e6f1" />
        ))}
        <rect width="78" height="7" y="40" fill="#285161" />
        {seq(3).map((i) => (
          <rect
            key={i}
            x={i * 25 + 2}
            width="23"
            height="16"
            y="48"
            fill="#a5bdce"
          />
        ))}
      </g>
      <Box w={46} d={80} y={-67} h={6} l="#068277" r="#006459" />
      <Drum x={-14} y={-67} r={9} h={11} body={shade} />
      <Box x={18} y={-80} w={21} d={18} h={8} />
      <Box x={-50} y={-27} w={18} d={8} h={29} />
      <g transform={right(-63, -58)}>
        <rect x="2" y="5" width="14" height="10" fill={ink} />
        <rect x="4" y="7" width="9" height="4" fill="#22bea8" />
        <circle cx="6" cy="20" r="2.4" fill="#c64127" />
        <circle cx="13" cy="20" r="2.4" fill={green} />
      </g>
      <path d="M-48 -49V-88" stroke={ink} strokeWidth="2.2" />
      <path d="M-48 -83v-6" stroke={green} strokeWidth="6" />
    </g>
  );
}
function Packer() {
  return (
    <g transform={move(692, 303)}>
      <Shadow r={68} />
      <Box w={37} d={46} h={21} />
      <Box x={-16} y={-31} w={4} d={46} h={35} l={shade} r={ink} />
      <Box x={16} y={-15} w={4} d={46} h={35} l="#7a8e9d" r={shade} />
      <g transform={left(-4, -50)}>
        <rect x="4" y="3" width="38" height="28" fill="#234658" />
        {seq(7).map((i) => (
          <rect
            key={i}
            x={6 + i * 5}
            y="4"
            width="1.5"
            height="26"
            fill="#ffb046"
          />
        ))}
        <rect x="5" y="15" width="38" height="2" fill="#ffb046" />
      </g>
      <Box w={42} d={51} y={-58} h={12} l="#e7f1f7" />
      <Box x={4} y={-70} w={22} d={15} h={8} r={ink} t="#5e798c" l={shade} />
      <Box x={-31} y={-19} w={11} d={7} h={20} />
      <rect
        transform={right(-39, -39)}
        x="2"
        y="2"
        width="7"
        height="8"
        fill={ink}
      />
    </g>
  );
}
function Pump({ x, y }: { x: number; y: number }) {
  return (
    <g transform={move(x, y)}>
      <Shadow r={39} />
      <Box w={15} d={39} h={6} r={ink} l={shade} />
      <Box y={-6} w={12} d={31} h={11} r="#078b83" l="#04685e" t="#40b6a6" />
      <ellipse
        cx="-10"
        cy="-8"
        rx="9"
        ry="11"
        transform="rotate(-21 -10 -8)"
        fill="#78919e"
      />
      <ellipse
        cx="-12"
        cy="-7"
        rx="7"
        ry="9"
        transform="rotate(-21 -12 -7)"
        fill={steel}
      />
      <Drum x={-9} y={-17} r={4} h={8} />
      <g transform={left(3, -10)}>
        {seq(6).map((i) => (
          <rect key={i} x={i * 3} width="1.5" height="9" fill={ink} />
        ))}
      </g>
    </g>
  );
}
function Deck() {
  const rim =
    "M10 284L84 247L20 215L185 132.5L250 165L450 65L620 150L751 84.5L960 189L900 219L954 246L560 443L259 292.5L132 345Z";
  return (
    <g>
      <path d={rim} transform="translate(7 18)" fill="#7c9aaf" opacity=".13" />
      <path d={rim} transform="translate(3 15)" fill="#809cb0" opacity=".3" />
      <path d={rim} transform="translate(0 11)" fill="#506c80" />
      <path d={rim} transform="translate(0 8)" fill="#849bac" />
      <path
        d="M10 284l122 61v9l-122 -61ZM259 292.5l301 150.5v9l-301 -150.5Z"
        fill="#b0c3d0"
      />
      <path d={rim} fill="url(#fac-pale)" stroke="#b3c7d5" strokeWidth="1.4" />
      <path d={rim} fill="url(#fac-grid)" />
      <path
        d="M20 285l130 -65 109 54 -130 65ZM791 257l75 -37 72 36 -75 37Z"
        fill="#a1b5c6"
        opacity=".67"
      />
      <path
        d="M24 287l130 -65M130 338l130 -65M855 216l80 40M794 260l62 30"
        stroke="#fff"
        strokeWidth="3"
        fill="none"
      />
      <path
        d="M306 305l255 127 363 -181M239 161l-137 69M627 161l131 -66"
        stroke="#9db5c4"
        strokeWidth="2"
        fill="none"
        strokeDasharray="11 6"
      />
    </g>
  );
}
type Station = {
  title: string;
  runs: Run[];
  description: string;
  asset?: string;
};
const initialCamera = { x: 0, y: 0, z: 1 };
export default function Factory({
  compact = false,
  c: source,
  a: current,
  go,
  select,
}: ViewProps & { compact?: boolean }) {
  const [camera, setCamera] = useState(initialCamera);
  const [labels, showLabels] = useState(true);
  const [width, resize] = useState(976);
  const [selected, inspect] = useState("");
  const [filter, setFilter] = useState("");
  const [table, setTable] = useState(false);
  const [playing, play] = useState(false);
  const [step, seek] = useState(-1);
  const map = useRef<SVGSVGElement>(null);
  const drag = useRef({
    x: 0,
    y: 0,
    panning: false,
    moved: false,
    dx: 0,
    dy: 0,
  });
  const steps = moments(source);
  const frame = steps[step];
  const c = frame ? replay(source, frame.time) : source;
  const a = frame ? analyze(c) : current;
  const zoom = (by: number) =>
    setCamera((v) => ({ ...v, z: Math.min(3.5, Math.max(0.7, v.z * by)) }));
  const item = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<Element | null>(null);
  useEffect(() => {
    if (!map.current) return;
    const ro = new ResizeObserver(([entry]) =>
      resize(
        Math.min(entry.contentRect.width, entry.contentRect.height * 2.05),
      ),
    );
    ro.observe(map.current);
    return () => ro.disconnect();
  }, [table]);
  const closeLog = () => {
    inspect("");
    if (returnTo.current instanceof SVGElement)
      returnTo.current.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (selected) item.current?.focus({ preventScroll: true });
  }, [selected]);
  useEffect(() => {
    seek(-1);
    setFilter("");
    play(false);
    inspect("");
  }, [source.id, source.revision]);
  useEffect(() => {
    if (!playing) return;
    if (step >= steps.length - 1) {
      play(false);
      return;
    }
    const timer = setTimeout(() => seek((x) => x + 1), 1700);
    return () => clearTimeout(timer);
  }, [playing, step, steps.length]);
  const runs = c.runs
    .filter((r) => !filter || r.runId === filter)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const direct = (r: Run) => a.trace.direct.includes(r.runId);
  const review = (r: Run) => a.trace.indirect.includes(r.runId);
  const linked = runs.filter((r) => direct(r) || review(r));
  const root = c.lots.find((x) => x.lotId === c.rootLotId);
  const stored = c.dispositions.filter(
    (d) => d.kind === "stock" && d.lotId === c.rootLotId,
  );
  const stockSource = stored.at(-1);
  const stocks = stored
    .map(
      (d) =>
        d.id +
        " · " +
        (d.location || "Stock") +
        " · " +
        kg(d.massG) +
        " · " +
        hm(d.asOf) +
        " CAT",
    )
    .join(" / ");
  const stations: Record<string, Station> = {
    receiving: {
      title: "Raw material receiving",
      runs: runs.filter(direct),
      description: root
        ? root.supplierId +
          " · " +
          hm(root.receivedAt) +
          " CAT · " +
          kg(root.receivedG) +
          " received"
        : "No receiving record at this time.",
    },
    storage: {
      title: "Ingredient storage",
      runs: runs.filter(direct),
      description: root
        ? c.rootLotId + " · " + (stocks || "No stock count available")
        : "No lot in view.",
    },
    storage2: {
      title: "Silo 2",
      runs: [],
      description:
        "Illustrative storage capacity. " +
        (stored
          .filter((d) => d.location === "Silo 2")
          .map((d) => d.id + " · " + kg(d.massG))
          .join(" / ") || "No stock assignment for this lot."),
    },
    pump2: {
      title: "Transfer pump 2",
      runs: linked,
      description: "Illustrated transfer route. No separate pump logs.",
    },
    pumps: {
      title: "Transfer pump 1",
      runs: linked,
      description:
        "Illustrated transfer route from the mixing tanks to the filler. No separate pump logs.",
    },
    filling: {
      title: "Bottling line",
      runs: linked,
      description:
        "Recorded production outputs. The illustrated filling line has no separate equipment log.",
    },
    conveyor: {
      title: "Conveyor",
      runs: linked,
      description: "Illustrated flow of recorded production outputs.",
    },
    packing: {
      title: "Packaging",
      runs: linked,
      description:
        "Output lots on the illustrated packaging route. No separate packaging logs.",
    },
    warehouse: {
      title: "Finished goods warehouse",
      runs: linked,
      description:
        "Plant " + c.plantId + " · Recorded finished lots and dispatches.",
    },
    dispatch: {
      title: "Dispatch",
      runs: linked.filter((r) =>
        c.shipments.some((s) => s.outputLot === r.outputLot),
      ),
      description: "Dispatch and recovery by shipment.",
    },
  };
  const assets = [
    ...new Set([
      "T1",
      "T2",
      "T3",
      ...source.runs.map((r) => r.assetId),
      ...source.cleanings.map((r) => r.assetId),
    ]),
  ];
  const visibleAssets = assets.slice(0, 3);
  const selectedAsset = source.runs.find((r) => r.runId === filter)?.assetId;
  if (selectedAsset && !visibleAssets.includes(selectedAsset))
    visibleAssets[2] = selectedAsset;
  assets.forEach((asset) => {
    stations["asset" + asset] = {
      title: tankName(asset),
      asset,
      runs: runs.filter((r) => r.assetId === asset),
      description: "Production and cleaning history · Harare time (CAT)",
    };
  });
  const tanks = visibleAssets.map((asset) => stations["asset" + asset]);
  const tone = (s: Station) =>
    s.runs.some(direct) ? green : s.runs.some(review) ? amber : gray;
  const shades = tanks.map(tone);
  const status = tone(stations.pumps);
  const verifiedRows = a.recovery.rows.filter((row) =>
    linked.some((r) => r.outputLot === row.shipment.outputLot),
  );
  const recovered =
    verifiedRows.length > 0 &&
    verifiedRows.every(
      (r) =>
        !r.missing && !r.conflicts.length && r.shipment.units === r.verified,
    );
  const active = stations[selected];
  const controls = (id: string, visual: ReactNode, repeat = false) => (
    <g
      role={repeat ? undefined : "button"}
      tabIndex={repeat ? undefined : 0}
      className="fac-machine"
      aria-label={repeat ? undefined : stations[id].title}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          returnTo.current = e.currentTarget;
          inspect(id);
        }
      }}
      onClick={(e) => {
        if (!drag.current.moved) {
          returnTo.current = e.currentTarget;
          inspect(id);
        }
      }}
    >
      <title>{stations[id].title}</title>
      {visual}
    </g>
  );
  function pin(
    id: string,
    title: string,
    x: number,
    y: number,
    anchor: number,
    color: string,
  ) {
    const scale = Math.min(1.62, Math.max(1, 705 / width));
    const label =
      width < 610 && id.startsWith("asset")
        ? stations[id].asset || title
        : title;
    const w = 40 + Math.min(label.length, 12) * 10;
    if (width < 610 && id === "storage") {
      x = 105;
      y = 0;
    }
    if (width < 610 && id === "dispatch") {
      x = 856;
      y = 70;
    }
    if (width < 610 && id === "filling") {
      x = 455;
      y = 433;
    }
    const good = color === verified;
    return controls(
      id,
      <g transform={move(x, y)}>
        <path
          d={"M0 0V" + (anchor - y)}
          stroke={color}
          strokeWidth="1.6"
          opacity=".8"
        />
        <circle
          cy={anchor - y}
          r="4"
          fill={color}
          stroke="white"
          strokeWidth="1.8"
        />
        <g transform={"scale(" + scale + ")"}>
          <rect
            x={-w / 2}
            y="-13"
            width={w}
            height="32"
            rx="7"
            fill="#305069"
            opacity=".1"
          />
          <rect
            x={-w / 2}
            y="-16"
            width={w}
            height="32"
            rx="7"
            fill="#fff"
            stroke={color === amber ? "#efb94f" : "#cfdae2"}
            strokeWidth="1.3"
          />
          <circle cx={-w / 2 + 16} r={good ? 8 : 5} fill={color} />
          {good && (
            <path
              transform={move(-w / 2 + 16, 0)}
              d="M-4 0l3 3 5 -6"
              stroke="#fff"
              strokeWidth="2"
              fill="none"
            />
          )}
          <text
            x={9}
            y={5.2}
            fontWeight="650"
            fontSize={15.2}
            textAnchor="middle"
            fill={ink}
          >
            {label.slice(0, 12)}
          </text>
        </g>
      </g>,
      true,
    );
  }
  const selectTrace = (id: string) => {
    select(id);
    go("trace");
  };
  function cleanLogs(s: Station) {
    if (!s.asset) return;
    const logs = c.cleanings.filter((k) => k.assetId === s.asset);
    return logs.length ? (
      logs.map((k) => (
        <p key={k.id}>
          {k.id} · {hm(k.start)}–{hm(k.end)} ·{" "}
          {k.approved && accepted(c, k.id, k.evidenceId)
            ? "Verified"
            : "Unverified"}{" "}
          · {k.evidenceId}
        </p>
      ))
    ) : (
      <p>No cleaning record</p>
    );
  }
  function detailContent(s: Station) {
    return (
      <>
        <p>{s.description}</p>
        {s.asset && (
          <>
            <b>Cleaning</b>
            {cleanLogs(s)}
            {a.trace.findings
              .filter(
                (f) =>
                  f.path.includes(s.asset!) || f.sources.includes(s.asset!),
              )
              .map((f) => (
                <p className="fac-gap" key={f.id}>
                  {f.explanation} {f.resolved ? "Scope resolved." : f.action}
                </p>
              ))}
          </>
        )}
        {!s.runs.length && <p>No matching production runs.</p>}
        {s.runs.map((r) => (
          <div key={r.runId} className="fac-entry">
            <b>
              Run {r.runId} · {r.product ?? r.outputLot}
            </b>
            <p>
              {calendar(r.start)} · {hm(r.start)}–{hm(r.end)} CAT
            </p>
            {c.inputs
              .filter((i) => i.runId === r.runId)
              .map((i) => (
                <p key={i.inputId}>
                  {i.inputId} · {i.lotId} · {kg(i.massG)}
                </p>
              ))}
            <p>
              {r.outputLot} · {r.outputUnits.toLocaleString("en-US")} {r.outputUnits===1?"bottle":"bottles"}
            </p>
            <strong
              style={{
                color: direct(r)
                  ? "#007565"
                  : review(r)
                    ? "#985e00"
                    : "#536c7c",
              }}
            >
              {direct(r)
                ? "Direct link"
                : review(r)
                  ? "Potential exposure"
                  : "Outside trace"}
            </strong>
            {c.shipments
              .filter((h) => h.outputLot === r.outputLot)
              .map((h) => {
                const row = a.recovery.rows.find(
                  (q) => q.shipment.shipmentId === h.shipmentId,
                );
                return (
                  <p key={h.shipmentId}>
                    {h.shipmentId} · {h.destinationId} ·{" "}
                    {h.units.toLocaleString("en-US")} units{" "}
                    {row &&
                      "· " + row.verified.toLocaleString("en-US") + " verified"}
                  </p>
                );
              })}
            <button onClick={() => selectTrace(r.runId)}>
              {frame ? "Trace in workspace" : "Trace run"}{" "}
              <ArrowRight size={13} />
            </button>
          </div>
        ))}
      </>
    );
  }
  const reviewPath = tanks.some((s) => s.runs.some(review));
  const art = (
    <div
      className={"fac-host " + (compact ? "fac-compact" : "fac-full")}
      onKeyDown={(e) => {
        if (e.key === "Escape") closeLog();
      }}
    >
      <svg
        className="fac-plant"
        ref={map}
        viewBox={width < 610 ? "0 -38 976 552" : "0 0 976 476"}
        tabIndex={0}
        onKeyDown={(e) => {
          const delta: Record<string, number[]> = {
            ArrowDown: [0, -30],
            ArrowUp: [0, 30],
            ArrowRight: [-30, 0],
            ArrowLeft: [30, 0],
          };
          if (delta[e.key]) {
            e.preventDefault();
            setCamera((v) => ({
              ...v,
              x: v.x + delta[e.key][0],
              y: v.y + delta[e.key][1],
            }));
          }
          if (e.key === "+" || e.key === "=") zoom(1.25);
          if (e.key === "-") zoom(0.8);
          if (e.key === "0") setCamera(initialCamera);
        }}
        aria-label="Interactive beverage facility"
        role="group"
        onPointerDown={(e) => {
          const d = drag.current;
          Object.assign(d, {
            x: e.clientX,
            y: e.clientY,
            panning: true,
            moved: false,
            dx: camera.x,
            dy: camera.y,
          });
          (e.target as Element).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d.panning) return;
          const scale = map.current?.getScreenCTM()?.a || 1;
          const dx = (e.clientX - d.x) / scale,
            dy = (e.clientY - d.y) / scale;
          if (Math.hypot(dx, dy) > 4) d.moved = true;
          if (d.moved) setCamera((v) => ({ ...v, x: d.dx + dx, y: d.dy + dy }));
        }}
        onPointerUp={() => (drag.current.panning = false)}
        onPointerCancel={() => (drag.current.panning = false)}
      >
        <Materials />
        <g
          transform={
            move(camera.x + 488, camera.y + 238) +
            " scale(" +
            camera.z +
            ") translate(-488 -238)"
          }
        >
          <Deck />
          <Pipe
            d="M142 209L219 171 274 198"
            color={linked.some(direct) ? green : gray}
            flow
          />
          <Pipe
            d="M272 198l113 -57 69 34"
            color={shades[1] === green || shades[2] === green ? green : gray}
            flow
          />
          <Pipe d="M448 171L566 230" color={shades[2]} flow />
          <Pipe d="M272 198l56 28" color={shades[0]} flow />
          <Pipe
            d="M180 277L229 253V198L180 170"
            color={root ? green : gray}
            flow
          />
          {controls("storage2", <Silo x={197} y={167} n={2} />)}
          {controls("storage", <Silo x={119} y={206} n={1} />)}
          {controls("receiving", <Truck x={131} y={283} />)}
          {controls("warehouse", <Warehouse />)}
          {controls("dispatch", <Truck x={838} y={254} mirror />)}
          <Pipe d="M450 184L495 207L396 257" color={shades[1]} flow />
          <Pipe d="M569 228L449 288" color={shades[2]} flow />
          <Pipe d="M330 224L457 287" color={shades[0]} flow />
          {tanks.map(
            (s, i) =>
              s.runs.some(review) && (
                <Pipe
                  key={s.asset}
                  d={
                    [
                      "M318 232L448 297",
                      "M449 191L477 205L386 251 448 282",
                      "M574 234L448 297",
                    ][i]
                  }
                  color={amber}
                  size={7}
                  flow
                />
              ),
          )}
          {reviewPath && (
            <Pipe d="M448 297L529 337" color={amber} size={7} flow />
          )}
          <Pipe d="M447 284l61 30v-33l43 22" color={status} flow />
          {[1, 0, 2].map((i) => {
            const s = tanks[i];
            return (
              <g key={s.asset}>
                {controls(
                  "asset" + s.asset,
                  <Vat
                    x={positions[i][0]}
                    y={positions[i][1]}
                    code={s.asset!}
                    status={shades[i]}
                    review={s.runs.some(review)}
                  />,
                )}
              </g>
            );
          })}
          {controls(
            "pumps",
            <>
              <Pipe
                d="M242 189v54l93 46 53 -26"
                size={7}
                color={linked.some(direct) ? green : gray}
                flow
              />
              <Pipe d="M238 227l128 65 53 -26" size={7} />
              <Pump x={342} y={281} />
              <Box x={273} y={260} w={27} d={14} h={39} />
              <g transform={right(252, 218)}>
                <rect width="18" height="12" x="4" y="5" fill={ink} />
                <rect width="10" height="5" x="6" y="7" fill="#41d9be" />
                <circle cx="7" cy="23" r="2.5" fill={amber} />
              </g>
            </>,
          )}
          {controls("pump2", <Pump x={376} y={297} />)}
          {controls(
            "conveyor",
            <>
              <Belt x={535} y={377} len={177} />
              <Belt x={526} y={380} len={97} mirror />
              {seq(10).map((i) => (
                <Bottle key={i} x={418 + 9 * i} y={322 + 4.5 * i} />
              ))}
              {seq(6).map((i) => (
                <Bottle key={i} x={621 + 9 * i} y={333 - 4.5 * i} />
              ))}
            </>,
          )}
          {controls(
            "packing",
            <>
              <Packer />
              <Pallet x={740} y={285} />
              <Pallet x={771} y={269} />
              <Pallet x={789} y={287} />
              <Pallet x={755} y={305} />
            </>,
          )}
          {controls("filling", <Filler />)}
          {labels && (
            <>
              {pin(
                "storage",
                c.rootLotId,
                92,
                31,
                74,
                stockSource && accepted(c, stockSource.id)
                  ? verified
                  : root
                    ? green
                    : gray,
              )}
              {tanks.map((t, i) => (
                <g key={t.asset}>
                  {pin(
                    "asset" + t.asset,
                    t.title,
                    positions[i][0],
                    i === 1 ? 27 : 61,
                    positions[i][1] - 122,
                    t.runs.some(review) ? amber : shades[i],
                  )}
                </g>
              ))}
              {pin(
                "dispatch",
                "Dispatch",
                892,
                90,
                195,
                recovered ? verified : tone(stations.dispatch),
              )}
              {pin("filling", "Bottling", 553, 443, 383, status)}
            </>
          )}
        </g>
      </svg>
      <div className="fac-zoom">
        <button
          title="Toggle labels"
          aria-label="Toggle labels"
          aria-pressed={labels}
          onClick={() => showLabels(!labels)}
        >
          <Tags size={16} />
        </button>
        <button
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() => zoom(0.8)}
        >
          <Minus size={16} />
        </button>
        <button title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.25)}>
          <Plus size={16} />
        </button>
        <button
          title="Reset camera"
          aria-label="Reset camera"
          onClick={() => setCamera(initialCamera)}
        >
          <Focus size={16} />
        </button>
      </div>
      {active && (
        <div className="fac-inspector" role="region" aria-label={active.title}>
          <header>
            <h3>{active.title}</h3>
            <button
              ref={item}
              onClick={closeLog}
              aria-label="Close equipment details"
            >
              <X size={16} />
            </button>
          </header>
          {detailContent(active)}
        </div>
      )}
    </div>
  );
  if (compact) return art;
  return (
    <div className="panel fac-panel">
      <div className="fac-actions">
        <label>
          Production{" "}
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              inspect("");
            }}
          >
            <option value="">All runs</option>
            {source.runs.map((r) => (
              <option key={r.runId} value={r.runId}>
                Run {r.runId} · {tankName(r.assetId)}
              </option>
            ))}
          </select>
        </label>
        <span>
          {linked
            .reduce((n, r) => n + r.outputUnits, 0)
            .toLocaleString("en-US")}{" "}
          linked or under review
        </span>
        <button
          className="btn"
          onClick={() => {
            setTable(!table);
            inspect("");
          }}
        >
          {table ? <PlantIcon size={15} /> : <TableProperties size={15} />}
          {table ? "Map view" : "Table view"}
        </button>
      </div>
      {table ? (
        <div className="fac-data">
          <table>
            <thead>
              <tr>
                <th>Station</th>
                <th>Runs</th>
                <th>Station log</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(stations).map(([id, s]) => (
                <tr key={id}>
                  <td>{s.title}</td>
                  <td>{s.runs.map((r) => r.runId).join(", ") || "—"}</td>
                  <td>
                    <details>
                      <summary>Inspect {s.title}</summary>
                      {detailContent(s)}
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        art
      )}
      <div className="fac-info">
        <span>
          <i style={{ background: green }} />
          Direct link
        </span>
        <span>
          <i style={{ background: amber }} />
          Potential exposure
        </span>
        <span>
          <i style={{ background: gray }} />
          Outside trace or unknown
        </span>
        <span>
          <Check size={15} color={verified} />
          Verified evidence
        </span>
      </div>
      <div className="fac-controls">
        <button
          className="btn"
          aria-label="Previous event"
          disabled={step === 0 || !steps.length}
          onClick={() => {
            play(false);
            seek(step === -1 ? steps.length - 1 : step - 1);
          }}
        >
          <StepBack size={16} />
        </button>
        <button
          className="btn"
          aria-label={playing ? "Pause replay" : "Replay production"}
          disabled={!steps.length}
          onClick={() => {
            if (!playing && (step === -1 || step === steps.length - 1)) seek(0);
            play(!playing);
          }}
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          className="btn"
          aria-label="Next event"
          disabled={step === steps.length - 1}
          onClick={() => {
            play(false);
            seek(step + 1);
          }}
        >
          <StepForward size={16} />
        </button>
        <input
          type="range"
          max={Math.max(0, steps.length - 1)}
          value={step === -1 ? steps.length - 1 : step}
          aria-label="Production history"
          onChange={(e) => {
            play(false);
            seek(+e.target.value);
          }}
        />
        <button
          className="btn"
          disabled={step === -1}
          onClick={() => {
            play(false);
            seek(-1);
          }}
        >
          Return to current
        </button>
      </div>
      {frame && (
        <div className="fac-status">
          {calendar(frame.time)} · {hm(frame.time)} CAT · Occurred ·{" "}
          {frame.events.map((e) => e.label).join(" · ")}
        </div>
      )}
      <div className="fac-status">
        Illustrative plant layout. Paths reflect traced inputs, tank use and
        shipments. {assets.length > 3 && "Use the table for all assets."}{" "}
        <button onClick={() => go("timeline")}>
          Investigation timeline <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

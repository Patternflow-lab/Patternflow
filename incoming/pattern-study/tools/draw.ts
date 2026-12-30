/**
 * A card to start from, for a round that is stuck (cards.json, ROUND.md). A
 * round need not use one. From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/draw.ts 729            a card for round 729
 *   npx tsx ../incoming/pattern-study/tools/draw.ts 729 --again    another, as often as it is said
 *   npx tsx ../incoming/pattern-study/tools/draw.ts --check        the deck itself, and four hundred rounds dealt from it
 *
 * On 27 December the creator asked why the new patterns were all so alike.
 * Every round had picked its own subject, and nearly all of the last ten were a
 * smooth shape on black. A card names a technique, a layout, a force, a ground
 * and the one thing that hits in the first second, and leaves the rest open.
 *
 * On 28 December the creator called the nineteen patterns after that childish.
 * They were a wine glass, a balloon, a shoe, flowers and toy blocks on flat
 * bright paper, and cards that named a ball, a cube, a sheet of paper or the sun
 * had pointed that way. A card names a phenomenon now, something light or
 * numbers do, and never a thing.
 *
 * On 29 December the creator said the knobs were damped too hard and asked for
 * more kinds of attempt. A card says how the piece uses its time and how much of
 * the panel is lit as well, and seventeen came in that are nearly empty, wait for
 * one thing to happen, or change their own rule.
 *
 * On 30 December the creator asked for no more jerks. 28 of the 68 cards had
 * asked for steps, cuts or strikes. A card's time is now one of seven ways to keep
 * moving, and the cards that broke from one picture to the next go there instead.
 *
 * A card is out while one of the ten newest patterns has its technique or its
 * layout, and a smooth curve on black is out while one of the ten is another.
 * Of the cards left, the ones used least go first, and among those the one least
 * like the last three patterns in force, ground, hit, time and light. The round's number
 * settles what is still even, so a round gets the same card on every machine.
 *
 * A pattern made from a card says so on a "// Card:" line. For the last ten
 * from before this deck, `before` says what they were. One that has neither
 * keeps no card out.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { hash, listPatterns, PATTERNS, roundOf, STUDY } from "./lab";

type Start = { tech: string; layout: string; force: string; ground: string; hit: string; /** How it uses its time. */ time?: string; /** How much of the panel is lit. */ fill?: string; /** A smooth curve on black. */ curve?: boolean };
type Card = Start & { id: string; see: string; /** What a rough sketch of it showed. */ tip?: string };
type Past = Start & { id?: string };

const BACK = 10;
const FORCES = ["세게", "보통", "고요"];
const GROUNDS = ["밝은", "색", "검은"];
const HITS = ["크기", "깊이", "속도", "터짐", "변형"];
/** It goes by at an even pace, swells and ebbs, gathers speed and spends it, swings past and comes back, spreads from one place, has every part at a pace of its own, or hardly stirs. */
const TIMES = ["흐름", "밀물", "몰림", "관성", "번짐", "어긋남", "머묾"];
const FILLS = ["빈", "반", "꽉"];

const { before, cards } = JSON.parse(fs.readFileSync(path.join(STUDY, "tools/cards.json"), "utf8")) as { before: (Start & { round: number })[]; cards: Card[] };

/** The card for `round`, given what the patterns before it were, oldest first. */
function next(left: Card[], past: Past[], round: number): Card {
  for (let back = BACK; back > 0; back--) {
    const near = past.slice(-back);
    const open = left.filter((c) => !near.some((p) => p.tech === c.tech || p.layout === c.layout || (p.curve && c.curve)));
    const used = (c: Card) => past.filter((p) => p.id === c.id).length;
    const alike = (c: Card) => past.slice(-3).reduce((sum, p) => sum + (["force", "ground", "hit", "time", "fill"] as const).filter((of) => p[of] === c[of]).length, 0);
    const [first] = open.map((c) => ({ c, by: [used(c), alike(c), hash(`${round} ${c.id}`)] })).sort((a, b) => a.by[0] - b.by[0] || a.by[1] - b.by[1] || a.by[2] - b.by[2]);
    if (first) return first.c;
  }
  return left[round % left.length];
}

/** What the patterns before this round were, as far as anything says. */
function pastOf(round: number): Past[] {
  return listPatterns()
    .map((slug) => fs.readFileSync(path.join(PATTERNS, `${slug}.js`), "utf8"))
    .map((code) => ({ made: roundOf(code), id: code.match(/^\/\/[ \t]*Card:[ \t]*([a-z][a-z0-9-]*)/m)?.[1] }))
    .filter(({ made }) => made < round && made > round - 100)
    .sort((a, b) => a.made - b.made)
    .map(({ made, id }) => cards.find((c) => c.id === id) ?? before.find((b) => b.round === made) ?? { tech: "", layout: "", force: "", ground: "", hit: "" });
}

/** What is wrong with the deck. */
export function deckProblems(): string[] {
  const problems: string[] = [];
  const twice = (of: (c: Card) => string) => {
    const seen = new Set<string>();
    for (const c of cards) {
      if (seen.has(of(c))) problems.push(`${c.id}: ${of(c)} is there twice`);
      seen.add(of(c));
    }
  };
  twice((c) => c.id);
  twice((c) => `${c.tech}, ${c.layout}`);
  for (const c of cards) if (!c.see || !FORCES.includes(c.force) || !GROUNDS.includes(c.ground) || !HITS.includes(c.hit) || !TIMES.includes(c.time ?? "") || !FILLS.includes(c.fill ?? "")) problems.push(`${c.id}: force is one of ${FORCES.join(" ")}, ground of ${GROUNDS.join(" ")}, hit of ${HITS.join(" ")}, time of ${TIMES.join(" ")}, fill of ${FILLS.join(" ")}, and see says what is seen`);
  const curves = cards.filter((c) => c.curve).length;
  if (curves * 10 > cards.length) problems.push(`${curves} of ${cards.length} cards are a smooth curve on black, one in ten at most`);
  return problems;
}

function check() {
  const problems = deckProblems();
  const past: Past[] = [...before];
  const first = Math.max(...before.map((b) => b.round)) + 1;
  for (let r = first; r < first + 400; r++) {
    const card = next(cards, past, r);
    if (past.slice(-BACK).some((p) => p.tech === card.tech || p.layout === card.layout)) problems.push(`round ${r} is dealt ${card.id}, and one of the ten before has its technique or its layout`);
    past.push(card);
  }
  const dealt = past.slice(before.length);
  const times = cards.map((c) => dealt.filter((p) => p.id === c.id).length);
  const share = (is: (s: Start) => boolean) => `${Math.round((100 * dealt.filter(is).length) / dealt.length)}%`;
  console.log(`${cards.length} cards, ${new Set(cards.map((c) => c.tech)).size} techniques, ${new Set(cards.map((c) => c.layout)).size} layouts`);
  console.log(`400 rounds: each card ${Math.min(...times)} to ${Math.max(...times)} times, bright ground ${share((s) => s.ground === "밝은")}, coloured ${share((s) => s.ground === "색")}, black ${share((s) => s.ground === "검은")}, a smooth curve on black ${share((s) => Boolean(s.curve))}`);
  console.log(`time: ${TIMES.map((t) => `${t} ${share((s) => s.time === t)}`).join(", ")}. lit: ${FILLS.map((f) => `${f} ${share((s) => s.fill === f)}`).join(", ")}`);
  for (const p of problems) console.log(`FAIL ${p}`);
  if (problems.length) process.exit(1);
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const round = Number(args.find((a) => !a.startsWith("--")));
  const again = args.filter((a) => a === "--again").length;
  if (args[0] === "--check") check();
  else if (!Number.isInteger(round) || again >= cards.length || args.some((a) => a.startsWith("--") && a !== "--again")) {
    console.log("usage: draw.ts <round> [--again …]   or   draw.ts --check");
    process.exit(1);
  } else {
    const past = pastOf(round);
    let left = cards;
    let c = next(left, past, round);
    for (let i = 0; i < again; i++) {
      left = left.filter((o) => o !== c);
      c = next(left, past, round);
    }
    console.log(`${c.id}: ${c.see}`);
    console.log(`  기법 ${c.tech} · 구도 ${c.layout} · 세기 ${c.force} · 바탕 ${c.ground} · 한 방 ${c.hit} · 시간 ${c.time} · 켜진 넓이 ${c.fill}`);
    if (c.tip) console.log(`  ${c.tip}`);
    console.log(`  이 카드로 만들면 패턴 머리에 "// Card:    ${c.id}" 를 적어요`);
  }
}

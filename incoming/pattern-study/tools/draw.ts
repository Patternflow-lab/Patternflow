/**
 * Deals a round the card it starts from (cards.json, ROUND.md). From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/draw.ts 729            the card of round 729
 *   npx tsx ../incoming/pattern-study/tools/draw.ts 729 --again    the next one, when three sketches of the first came to nothing; twice for the one after
 *   npx tsx ../incoming/pattern-study/tools/draw.ts --check        the deck itself, and four hundred rounds dealt from it
 *
 * On 27 December the creator asked why the new patterns were all so alike.
 * Every round had picked its own subject, and nine of the last ten picked a
 * smooth shape on black. So a round no longer picks. It is dealt a technique, a
 * layout, a force, a ground and the one thing that has to hit in the first
 * second, and draws what it likes with those.
 *
 * A card is out while one of the ten rounds before has its technique or its
 * layout. A smooth curve on black is out while one of the ten was another. Of
 * the cards left, the ones dealt least often go first, and among those the one
 * least like the last three rounds in force, ground and hit. The round's number
 * settles what is still even, so the same round gets the same card on every
 * machine.
 *
 * What a round before was is read from its pattern's "// Card:" line. A round
 * with no pattern in the folder, still open in a pull request or left as a
 * note, counts as the card it was dealt.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { hash, listPatterns, PATTERNS, roundOf, STUDY } from "./lab";

export type Start = { tech: string; layout: string; force: string; ground: string; hit: string; /** A smooth curve on black. */ curve?: boolean };
export type Card = Start & { id: string; see: string; /** A sketch to start from, if there is one. */ sample?: string };

const DECK = path.join(STUDY, "cards.json");
/** The first round that starts from a card. */
export const CARDS_FROM = 729;
const BACK = 10;
const FORCES = ["세게", "보통", "고요"];
const GROUNDS = ["밝은", "색", "검은"];
const HITS = ["크기", "깊이", "속도", "터짐", "변형"];

export const loadDeck = () => JSON.parse(fs.readFileSync(DECK, "utf8")) as { before: (Start & { round: number })[]; cards: Card[] };
/** The id on a pattern's "// Card:" line, or "". */
export const cardOf = (code: string) => code.match(/^\/\/[ \t]*Card:[ \t]*([a-z][a-z0-9-]*)/m)?.[1] ?? "";

/** The card for `round`, given the starts of the rounds before it, oldest first. */
function next(cards: Card[], past: (Start & { id?: string })[], round: number): Card {
  for (let back = BACK; back > 0; back--) {
    const near = past.slice(-back);
    const open = cards.filter((c) => !near.some((p) => p.tech === c.tech || p.layout === c.layout || (p.curve && c.curve)));
    if (!open.length) continue;
    const dealt = (c: Card) => past.filter((p) => p.id === c.id).length;
    const alike = (c: Card) => past.slice(-3).reduce((sum, p) => sum + Number(p.force === c.force) + Number(p.ground === c.ground) + Number(p.hit === c.hit), 0);
    return open.map((c) => ({ c, by: [dealt(c), alike(c), hash(`${round} ${c.id}`)] })).sort((a, b) => a.by[0] - b.by[0] || a.by[1] - b.by[1] || a.by[2] - b.by[2])[0].c;
  }
  return cards[round % cards.length];
}

/** The card of a round, and of each round before it back to the first. `drawn` is what a finished round started from. */
export function deal(round: number, drawn: Map<number, string>, again = 0): Card {
  const { before, cards } = loadDeck();
  const past: (Start & { id?: string })[] = [...before];
  for (let r = CARDS_FROM; r < round; r++) past.push(cards.find((c) => c.id === drawn.get(r)) ?? next(cards, past, r));
  let left = cards;
  for (let i = 0; i < again; i++) {
    const passed = next(left, past, round);
    left = left.filter((c) => c !== passed);
  }
  return next(left, past, round);
}

const drawnSoFar = () =>
  new Map(
    listPatterns()
      .map((slug) => fs.readFileSync(path.join(PATTERNS, `${slug}.js`), "utf8"))
      .map((code): [number, string] => [roundOf(code), cardOf(code)])
      .filter(([round, id]) => round >= CARDS_FROM && id),
  );

/** What is wrong with the deck. */
export function deckProblems(): string[] {
  const { cards } = loadDeck();
  const problems: string[] = [];
  const twice = (of: (c: Card) => string, what: string) => {
    const seen = new Set<string>();
    for (const c of cards) {
      if (seen.has(of(c))) problems.push(`${c.id}: ${what} ${of(c)} is there twice`);
      seen.add(of(c));
    }
  };
  twice((c) => c.id, "the id");
  twice((c) => `${c.tech}, ${c.layout}`, "the pair");
  for (const c of cards) {
    if (!FORCES.includes(c.force) || !GROUNDS.includes(c.ground) || !HITS.includes(c.hit)) problems.push(`${c.id}: force is one of ${FORCES.join(" ")}, ground of ${GROUNDS.join(" ")}, hit of ${HITS.join(" ")}`);
    if (c.sample && !fs.existsSync(path.join(STUDY, c.sample))) problems.push(`${c.id}: no ${c.sample}`);
  }
  const curves = cards.filter((c) => c.curve).length;
  if (curves * 10 > cards.length) problems.push(`${curves} of ${cards.length} cards are a smooth curve on black, one in ten at most`);
  return problems;
}

function check() {
  const { before, cards } = loadDeck();
  const problems = deckProblems();
  const past: (Start & { id?: string })[] = [...before];
  const times = new Map<string, number>();
  for (let r = CARDS_FROM; r < CARDS_FROM + 400; r++) {
    const card = next(cards, past, r);
    const near = past.slice(-BACK);
    if (near.some((p) => p.tech === card.tech || p.layout === card.layout)) problems.push(`round ${r} is dealt ${card.id}, and one of the ten before has its technique or its layout`);
    past.push(card);
    times.set(card.id, (times.get(card.id) ?? 0) + 1);
  }
  const counts = cards.map((c) => times.get(c.id) ?? 0);
  const dealt = past.slice(before.length);
  const share = (is: (s: Start) => boolean) => `${Math.round((100 * dealt.filter(is).length) / dealt.length)}%`;
  console.log(`${cards.length} cards, ${new Set(cards.map((c) => c.tech)).size} techniques, ${new Set(cards.map((c) => c.layout)).size} layouts`);
  console.log(`400 rounds: each card ${Math.min(...counts)} to ${Math.max(...counts)} times, bright ground ${share((s) => s.ground === "밝은")}, coloured ${share((s) => s.ground === "색")}, black ${share((s) => s.ground === "검은")}, a smooth curve on black ${share((s) => Boolean(s.curve))}`);
  for (const p of problems) console.log(`FAIL ${p}`);
  if (problems.length) process.exit(1);
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const round = Number(args.find((a) => !a.startsWith("--")));
  const again = args.filter((a) => a === "--again").length;
  if (args[0] === "--check") check();
  else if (!Number.isInteger(round) || round < CARDS_FROM || args.some((a) => a.startsWith("--") && a !== "--again")) {
    console.log(`usage: draw.ts <round, ${CARDS_FROM} or later> [--again …]   or   draw.ts --check`);
    process.exit(1);
  } else {
    const c = deal(round, drawnSoFar(), again);
    console.log(`${round}판 카드${again ? ` (다시 뽑기 ${again}번)` : ""}: ${c.id}`);
    console.log(`  기법 ${c.tech} · 구도 ${c.layout} · 세기 ${c.force} · 바탕 ${c.ground} · 한 방 ${c.hit}`);
    console.log(`  ${c.see}`);
    if (c.sample) console.log(`  견본 ${c.sample} 에서 이어요`);
    console.log(`  패턴 머리에 "// Card:    ${c.id}" 를 적어요`);
  }
}

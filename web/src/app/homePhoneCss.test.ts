// jsdom applies no stylesheet, so the home view's phone rules are read from
// globals.css. On 15 November 2026, at 390px, the site's nav was 11px words
// 18px tall in the corner over the wordmark, and Build, Pattern and Inside
// began 46px from the screen's edge where the hero began 24px. The shop had a
// box in the nav and a poster under the hero's buttons, and had sold next to
// nothing.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(path.resolve(__dirname, 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule {
  selectors: string[];
  body: string;
  /** Where the rule starts in the stylesheet, for "this one comes later". */
  at: number;
}

function rules(source: string, offset = 0): Rule[] {
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    body: m[2],
    at: offset + (m.index ?? 0),
  }));
}

/** The rules inside every `@media (max-width: 900px)` block, by matching braces. */
function below900(): Rule[] {
  const out: Rule[] = [];
  const open = /@media \(max-width: 900px\)\s*\{/g;
  for (let m = open.exec(css); m; m = open.exec(css)) {
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    while (depth > 0 && i < css.length) {
      if (css[i] === '{') depth++;
      if (css[i] === '}') depth--;
      i++;
    }
    out.push(...rules(css.slice(start, i - 1), start));
  }
  return out;
}

function declaration(body: string, property: string) {
  return body.match(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`))?.[1].trim();
}

const phone = below900();
const own = (selector: string) => phone.filter((r) => r.selectors.includes(selector));

describe('the home view on a phone', () => {
  it('puts the site nav in the flow, as a row over the wordmark', () => {
    const nav = own('.hero-top-links');
    expect(nav.some((r) => declaration(r.body, 'position') === 'static')).toBe(true);
    expect(nav.some((r) => declaration(r.body, 'justify-content') === 'space-between')).toBe(true);
    // No rule pins it back over the wordmark.
    expect(css).not.toMatch(/position:\s*absolute\s*!important/);
  });

  it('makes each nav entry 44px tall to a finger', () => {
    expect(own('.hero-top-links a').some((r) => declaration(r.body, 'min-height') === '44px')).toBe(true);
  });

  it('makes the Instagram mark 44px wide too, where its 22px and 6px sides made 34', () => {
    const [ig] = own('.hero-top-links .instagram-link');
    expect(declaration(ig.body, 'min-width')).toBe('44px');
  });

  it('sets the line under the wordmark over a section title, at both widths', () => {
    // 12 December: 20px under a 23px bold title on a phone, and level with
    // it at 28px on a desktop, so "Open-source hardware" outranked what
    // Patternflow is.
    const desktopTitle = rules(css).find((r) => r.selectors.includes(':root') && declaration(r.body, '--pf-home-title'))!;
    const desktopLine = rules(css).find((r) => r.selectors.includes('.hero-copy .kicker'))!;
    // clamp(23px, 5.55cqi, 40px): 32px at 1440, over the 24px title. Its
    // least, 23px, is for a panel under about 550px, where the title is 22px.
    const [least, , most] = declaration(desktopLine.body, 'font-size')!.match(/clamp\((.+)\)/)![1].split(/,\s*/);
    expect(least).toBe('23px');
    expect(most).toBe('40px');
    const at1440 = (5.55 / 100) * 577; // the column at 1440 is 577px
    expect(at1440).toBeGreaterThan(parseFloat(declaration(desktopTitle.body, '--pf-home-title')!));
    const narrow = css.slice(css.indexOf('@media (min-width: 901px) and (max-width: 1180px)'));
    const narrowTitle = rules(narrow).find((r) => r.selectors.includes(':root'))!;
    expect(parseFloat(declaration(narrowTitle.body, '--pf-home-title')!)).toBeLessThan(23);
    const phoneTitle = own(':root').find((r) => declaration(r.body, '--pf-home-title'))!;
    const [phoneLine] = own('.hero-copy .kicker');
    // min(22px, 6.4cqi): 22px wherever the column is 344px or wider.
    expect(declaration(phoneLine.body, 'font-size')).toBe('min(22px, 6.4cqi)');
    expect(parseFloat(declaration(phoneTitle.body, '--pf-home-title')!)).toBeLessThan(22);
  });

  it('keeps nothing clear over the wordmark, now the nav is a row of its own', () => {
    const hero = own('.hero').find((r) => declaration(r.body, 'padding'));
    // The hero ends on the room every home section has above and below it,
    // 48px on a phone since 12 December (it was 60px of its own).
    expect(declaration(hero!.body, 'padding')).toBe('0 0 var(--pf-home-sec)');
    const root = own(':root').find((r) => declaration(r.body, '--pf-home-sec'));
    expect(declaration(root!.body, '--pf-home-sec')).toBe('48px');
    expect(declaration(hero!.body, 'gap')).toBe('0');
  });

  it('gives a tab panel no side padding of its own, after the rules that gave it some', () => {
    const [flat] = own('.pf-section-panel');
    expect(flat, 'no .pf-section-panel rule below 900px').toBeDefined();
    expect(declaration(flat.body, 'padding-left')).toBe('0');
    expect(declaration(flat.body, 'padding-right')).toBe('0');
    const padded = rules(css).filter(
      (r) => r.selectors.includes('.pf-section-panel') && declaration(r.body, 'padding'),
    );
    expect(padded.length).toBeGreaterThan(0);
    for (const rule of padded) expect(flat.at).toBeGreaterThan(rule.at);
  });

  it('draws the section bar in ink, and its open tab reversed', () => {
    const [tab] = own('.mobile-bottom-nav .mb-tab');
    expect(declaration(tab.body, 'color')).toBe('var(--ink)');
    const [active] = own('.mobile-bottom-nav .mb-tab.active');
    expect(declaration(active.body, 'color')).toBe('var(--cream)');
    expect(declaration(active.body, 'background')).toBe('var(--ink)');
  });

  it('underlines the footer link, which a phone cannot hover over', () => {
    const [link] = own('footer .foot-row a');
    expect(declaration(link.body, 'text-decoration')).toBe('underline');
    expect(declaration(link.body, 'padding')).toBe('12px 0');
  });
});

// The globe, the device and the hero's video hold still for someone who has
// asked for less motion. The stylesheet's own moves did not: the page rose
// 10px as it loaded, a tab's panel 16px, and on a phone the 3D view dropped
// in and the section bar rode up under it.
describe('the home view with less motion', () => {
  const start = css.indexOf('@media (prefers-reduced-motion: reduce)');
  const end = css.indexOf('\n  }\n', start);
  const still = rules(css.slice(start, end));
  const body = (selector: string) => still.find((r) => r.selectors.includes(selector))?.body ?? '';

  it('has a block for it', () => {
    expect(start).toBeGreaterThan(-1);
  });

  it('puts the page and a tab panel in place at once', () => {
    expect(declaration(body('.deck-content'), 'animation')).toBe('none');
    expect(declaration(body('.panel-wrapper'), 'transition')).toBe('none');
    expect(declaration(body('.panel-wrapper'), 'transform')).toBe('none');
  });

  it('does not slide the 3D view or the section bar on a phone', () => {
    expect(declaration(body('.viewer-panel.is-open'), 'animation')).toBe('none');
    expect(declaration(body('.mobile-bottom-nav'), 'transition')).toBe('none');
  });
});

describe('the shop on the home view', () => {
  it('has no box in the nav and no poster in the hero', () => {
    expect(css).not.toContain('.shop-link');
    expect(css).not.toContain('.hero-shop');
  });
});

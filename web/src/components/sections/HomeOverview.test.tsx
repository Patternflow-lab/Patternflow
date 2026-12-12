import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { builds, countCountries } from './InsideGlobe/builds';
import HomeOverview from './HomeOverview';

// The front page under the hero: the maker's three blocks of prose, the four
// next steps, a wall of other people's builds, three of their voices, the
// questions and the press. The browser picks the wall once and never swaps it
// after a photo has shown.

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/lib/posthogEvents', () => ({ captureEvent: () => {} }));

const section = (name: string) => screen.getByRole('region', { name });
const others = builds.filter(
  (b) => b.category === 'builds' && b.maker !== 'Seunghun LEE' && b.images && b.images.length > 0,
);

describe('HomeOverview', () => {
  it('keeps the three blocks of prose as the maker wrote them, with no links', () => {
    render(<HomeOverview />);
    const about = section('About Patternflow');
    expect(within(about).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Open-source hardware',
      'Media art, made easy to make',
      'Easy and fun',
    ]);
    expect(about.textContent).toContain('together they become a living ecosystem.');
    expect(within(about).queryAllByRole('link')).toHaveLength(0);
  });

  it('puts the four next steps right under the prose, each row one link', () => {
    const { container } = render(<HomeOverview />);
    const regions = [...container.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'));
    expect(regions).toEqual([
      'About Patternflow',
      'Start where you are',
      'Community builds',
      'From builders',
      'Questions',
      'In the Press',
    ]);
    const steps = within(section('Start where you are')).getAllByRole('link');
    expect(steps.map((a) => a.getAttribute('href'))).toEqual([
      '/guide/build',
      '/pattern',
      '/pattern-lab',
      '/community',
    ]);
  });

  it('counts the countries over the wall from the pins the globe counts, so the two agree', () => {
    render(<HomeOverview />);
    const wall = section('Community builds');
    // GlobeViewer says "N Patternflows built by hand in M countries" over the
    // desktop's globe, from every pin built by hand. The wall said 11 under
    // a globe that said 14 when it counted only its own photos.
    const handBuilt = builds.filter((b) => b.category === 'builds');
    expect(wall.textContent).toContain(`Built by hand in ${countCountries(handBuilt)} countries`);
    // A phone has no globe on its left, so the note does not send anyone there.
    expect(wall.textContent).not.toMatch(/globe|on the left/i);
  });

  it('sends empty tiles from the server and lets the browser pick the photos once', () => {
    const html = renderToString(<HomeOverview />);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const wall = doc.querySelector('section[aria-label="Community builds"]')!;
    expect(wall.querySelectorAll('img')).toHaveLength(0);
    expect(wall.querySelectorAll('[aria-hidden="true"]')).toHaveLength(12);

    const first = render(<HomeOverview />);
    const srcs = () =>
      within(section('Community builds'))
        .getAllByRole('img')
        .map((img) => img.getAttribute('src'));
    const picked = srcs();
    expect(picked).toHaveLength(12);
    first.rerender(<HomeOverview />);
    expect(srcs()).toEqual(picked);
    first.unmount();

    // Coming back to the front page in the same visit shows the same wall.
    render(<HomeOverview />);
    expect(srcs()).toEqual(picked);
  });

  it('shows only other people’s builds on the wall', () => {
    render(<HomeOverview />);
    const slugs = new Set(others.map((b) => b.slug));
    const tiles = within(section('Community builds'))
      .getAllByRole('link')
      .map((a) => a.getAttribute('href')!)
      .filter((href) => href.startsWith('/inside/'));
    expect(tiles).toHaveLength(12);
    for (const href of tiles) expect(slugs.has(href.slice('/inside/'.length))).toBe(true);
  });

  it('gives each builder’s words their name and country', () => {
    render(<HomeOverview />);
    const captions = within(section('From builders'))
      .getAllByRole('figure')
      .map((f) => f.querySelector('figcaption')!.textContent);
    expect(captions).toEqual(['saladmanUnited Kingdom', 'jofUSA', 'SimonePDAUAE']);
  });

  it('tells someone about to build what it takes, as the build guide does', () => {
    const { container } = render(<HomeOverview />);
    const how = [...container.querySelectorAll('details')].find(
      (d) => d.querySelector('summary')!.textContent === 'How do I build one?',
    )!;
    // The guide's figures: ~2 weeks for the parts, ~10 h of printing on a
    // 256 mm bed, ~1 h of soldering and assembly.
    expect(how.textContent).toMatch(/\$100–\u2060200 and take about two weeks to arrive/);
    expect(how.textContent).toMatch(/about ten hours on a 256\u00a0mm bed/);
    expect(how.textContent).toMatch(/soldering and assembly take an hour or so/);
  });

  it('answers how a pattern gets made, and leaves what the steps say to the steps', () => {
    const { container } = render(<HomeOverview />);
    const answer = (q: string) =>
      [...container.querySelectorAll('details')].find((d) => d.querySelector('summary')!.textContent === q)!
        .textContent!;
    // Pattern Lab's own words for it: "paste it into any AI, then paste the
    // code it returns" (CapturePanel).
    expect(answer('Where do I make patterns?')).toMatch(/a prompt for any AI, and you paste the code that comes back/);
    // Each of these is a step's, a few lines up the page.
    const steps = section('Start where you are').textContent!;
    const answers = section('Questions').textContent!;
    for (const said of ['3D Patternflow you can turn', 'no account and no install', 'you do not need to write code']) {
      expect(steps).toContain(said);
      expect(answers).not.toContain(said);
    }
  });

  it('draws the questions’ plus as the steps’ arrow is drawn, so the column ends on one icon', () => {
    const { container } = render(<HomeOverview />);
    const icon = (svg: Element) => [
      svg.getAttribute('width'),
      svg.getAttribute('height'),
      svg.getAttribute('viewBox'),
      [...svg.querySelectorAll('path')].map((p) => p.getAttribute('stroke-width')).join(),
    ];
    const arrows = [...section('Start where you are').querySelectorAll('svg')];
    const pluses = [...container.querySelectorAll('summary svg')];
    expect(arrows).toHaveLength(4);
    expect(pluses).toHaveLength(6);
    for (const plus of pluses) {
      expect(icon(plus)).toEqual(['16', '16', '0 0 16 16', '1.5,1.5']);
      expect(plus.getAttribute('aria-hidden')).toBe('true');
    }
    for (const arrow of arrows) expect(icon(arrow).slice(0, 3)).toEqual(['16', '16', '0 0 16 16']);
    expect(arrows[0].querySelector('path')!.getAttribute('stroke-width')).toBe('1.5');
  });

  it('answers sound with the edition that has it', () => {
    const { container } = render(<HomeOverview />);
    const sound = [...container.querySelectorAll('details')].find(
      (d) => d.querySelector('summary')!.textContent === 'Does it work with sound or MIDI?',
    )!;
    expect(sound.textContent).toMatch(/^Does it work with sound or MIDI\?Yes, with the Audio edition\./);
  });

  it('asks the questions someone from Instagram asks, in their order', () => {
    const { container } = render(<HomeOverview />);
    const questions = [...container.querySelectorAll('summary')].map((s) => s.textContent);
    expect(questions).toEqual([
      'Can I buy one?',
      'Can I build one if I am a beginner?',
      'How do I build one?',
      'Where do I make patterns?',
      'Does it work with sound or MIDI?',
      'What if I get stuck?',
    ]);
    expect(container.textContent).not.toContain('Exhibitions');
  });

  it('links the answers only to places the site already links to', () => {
    render(<HomeOverview />);
    const hrefs = within(section('Questions'))
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(new Set(hrefs)).toEqual(
      new Set([
        'https://www.crowdsupply.com/engmung/patternflow',
        'https://github.com/engmung/Patternflow',
        '/guide/build',
        '/build',
        '/pattern-lab',
        '/community',
        '/pattern',
        '/editions',
        '/features',
        'https://discord.gg/Vr9QtsxeTk',
        'https://github.com/engmung/Patternflow/issues',
        'https://www.instagram.com/patternflow.work/',
        '/guide',
      ]),
    );
  });

  it('sizes the press logos by shape: a square one 36px high, the widest 18px', () => {
    render(<HomeOverview />);
    const logos = within(section('In the Press')).getAllByRole('img');
    expect(logos).toHaveLength(8);
    const size = (name: string) => {
      const img = logos.find((l) => l.getAttribute('alt') === name)!;
      return [Number(img.getAttribute('width')), Number(img.getAttribute('height'))];
    };
    expect(size('Hackster.io')).toEqual([36, 36]);
    expect(size('AMAZONA.de')).toEqual([102, 18]);
    for (const img of logos) expect(Number(img.getAttribute('width'))).toBeLessThanOrEqual(110);
  });
});

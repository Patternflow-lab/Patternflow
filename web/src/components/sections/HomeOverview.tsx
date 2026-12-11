'use client';

import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { communityHref } from '@/lib/community/apiBase';
import { CROWD_SUPPLY_URL } from '@/lib/crowdSupply';
import { captureEvent } from '@/lib/posthogEvents';
import { builds, orderedBuilds } from './InsideGlobe/builds';
import styles from './HomeOverview.module.css';

interface PosterBlock {
  title: string;
  body: string;
}

interface BuildShot {
  slug: string;
  src: string;
  alt: string;
}

interface BuilderQuote {
  slug: string;
  quote: string;
  author: string;
}

interface PressItem {
  name: string;
  href: string;
  logo: string;
  shape: 'wide' | 'square';
  invertToInk?: boolean;
}

const SHOT_COUNT = 12;

const POSTER_BLOCKS: PosterBlock[] = [
  {
    title: 'Open-source hardware',
    body:
      'The schematics and build guide are public online, so anyone in the world can build and play one. People keep sharing their own enclosures and variations of light.',
  },
  {
    title: 'Media art, made easy to make',
    body:
      'Even if you have never soldered before, you can finish the hardware. You do not need to write code either. Use AI to create your own pattern and share it with everyone.',
  },
  {
    title: 'Easy and fun',
    body:
      'Skill grows out of curiosity. Starting should be easy and fun. Each attempt adds up, and together they become a living ecosystem.',
  },
];

// Only builds made by other people — never exhibitions, sales, or Seunghun's own units.
const COMMUNITY_BUILDS_ORDERED = orderedBuilds.filter(
  (b) => b.category === 'builds' && b.maker !== 'Seunghun LEE' && b.images && b.images.length > 0,
);
const COMMUNITY_BUILDS = builds.filter(
  (b) => b.category === 'builds' && b.maker !== 'Seunghun LEE' && b.images && b.images.length > 0,
);

const INITIAL_SHOTS: BuildShot[] = COMMUNITY_BUILDS_ORDERED.slice(0, SHOT_COUNT).map((b) => ({
  slug: b.slug,
  src: b.images![0].src,
  alt: b.images![0].alt,
}));

function pickRandomShots(count: number): BuildShot[] {
  const pool = [...COMMUNITY_BUILDS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).map((b) => {
    const imgs = b.images!;
    const picked = imgs[Math.floor(Math.random() * imgs.length)];
    return { slug: b.slug, src: picked.src, alt: picked.alt };
  });
}

const BUILDER_QUOTES: BuilderQuote[] = [
  {
    slug: 'jof-patternflood-usa',
    quote:
      "in a world with so much bullshit, rent-seeking, and general misery having something so simple and pure like this to share with other people feels like an important way to connect in an honest way. it's like a nice crossover of hacker culture and arts",
    author: 'jof',
  },
  {
    slug: 'simonepda-uae',
    quote:
      'This one stands out because it is both huge and interactive. Generative Art using AI to code is another cool recent development and this design is made explicitly to include patterns designed and coded using even simple chatbots. Last but not least important is fully Open Sourced and very well documented, that is the true meaning of open sourcing a project.',
    author: 'SimonePDA',
  },
  {
    slug: 'saladman-uk',
    quote:
      'Patternflow is such a crazy, cool and unique thing I had to build one for me and my kids to jam with. This is the start of a beautiful journey',
    author: 'saladman',
  },
];

const PRESS: PressItem[] = [
  {
    name: 'CreativeApplications.Net',
    href: 'https://www.creativeapplications.net/news/patternflow-an-open-source-led-synthesizer-reinterpreting-participation-tv/',
    logo: '/press/can.png',
    shape: 'square',
  },
  {
    name: 'Mixmag Asia',
    href: 'https://mixmag.asia/read/patternflow-open-source-led-synthesizer-seunghun-lee-community-made-tech/',
    logo: '/press/mixmag.svg',
    shape: 'wide',
    invertToInk: true,
  },
  {
    name: 'Yanko Design',
    href: 'https://www.instagram.com/p/DYUYZzxMBa6/',
    logo: '/press/yanko.png',
    shape: 'wide',
  },
  {
    name: 'Synthtopia',
    href: 'https://www.synthtopia.com/content/2026/08/30/patternflow-is-an-open-source-light-synthesizer-music-controller/',
    logo: '/press/synthtopia.png',
    shape: 'square',
  },
  {
    name: 'Hackster.io',
    href: 'https://www.hackster.io/news/you-ll-want-this-led-pattern-generator-on-your-desk-007c411e74e4',
    logo: '/press/hackster.png',
    shape: 'square',
  },
  {
    name: 'DigiKey',
    href: 'https://www.youtube.com/watch?v=3Y-rTNgBq6w&t=18s',
    logo: '/press/digikey.svg',
    shape: 'wide',
  },
  {
    name: 'AMAZONA.de',
    href: 'https://www.amazona.de/engmung-patternflow-visualisierungs-synthesizer/',
    logo: '/press/amazona.svg',
    shape: 'wide',
  },
  {
    name: 'How-To Geek',
    href: 'https://www.howtogeek.com/beautiful-esp32-projects-to-make-this-weekend-jul-3-5/',
    logo: '/press/howtogeek.png',
    shape: 'square',
  },
];

function openHomeRoute(event: MouseEvent<HTMLAnchorElement>, href: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, '', href);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function TabLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a href={href} className={className} onClick={(e) => openHomeRoute(e, href)}>
      {children}
    </a>
  );
}

export default function HomeOverview() {
  const [shots, setShots] = useState<BuildShot[]>(INITIAL_SHOTS);

  useEffect(() => {
    setShots(pickRandomShots(SHOT_COUNT));
  }, []);

  return (
    <div className={styles.wrap}>
      {/* Poster text — plain prose, no inline clutter */}
      <section className={styles.poster} aria-label="About Patternflow">
        <div className={styles.blocks}>
          {POSTER_BLOCKS.map((item) => (
            <div key={item.title} className={styles.block}>
              <h2 className={styles.blockTitle}>{item.title}</h2>
              <p className={styles.blockBody}>{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Dense random photo wall from other people's builds */}
      <section className={styles.section} aria-label="Community builds">
        <div className={styles.photoWall}>
          {shots.map((shot) => (
            <TabLink key={shot.slug} href={`/inside/${shot.slug}`} className={styles.photoTile}>
              <Image
                src={shot.src}
                alt={shot.alt}
                fill
                sizes="(max-width: 900px) 33vw, 180px"
                className={styles.photoImg}
              />
            </TabLink>
          ))}
        </div>
        <p className={styles.photoNote}>
          Select any photo for the story behind it, or explore the globe on the left and the{' '}
          <TabLink href="/inside" className={styles.inlineLink}>
            Inside tab
          </TabLink>{' '}
          for every build.
        </p>
      </section>

      {/* Voices from people who built one */}
      <section className={styles.section} aria-label="From builders">
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>From people who built one</span>
        </div>

        <div className={styles.quotes}>
          {BUILDER_QUOTES.map((item) => (
            <figure key={item.slug} className={styles.quoteItem}>
              <blockquote className={styles.quoteText}>
                &ldquo;{item.quote}&rdquo;
              </blockquote>
              <figcaption className={styles.quoteMeta}>
                <TabLink href={`/inside/${item.slug}`} className={styles.quoteAuthor}>
                  {item.author}
                </TabLink>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* Practical Q&A — holds the links and routes out of the poster prose */}
      <section className={styles.section} aria-label="Questions">
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>Questions</span>
        </div>

        <div className={styles.faqList}>
          <details className={styles.faqItem}>
            <summary className={styles.faqQ}>
              <span>How do I build one?</span>
              <span className={styles.faqPlus} aria-hidden="true" />
            </summary>
            <div className={styles.faqA}>
              <p>
                The official v3.9 build is walked through step by step in 3D on the{' '}
                <Link href="/guide/build">Guide</Link>, with all source files on{' '}
                <a
                  href="https://github.com/engmung/Patternflow"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    captureEvent('github_cta_clicked', {
                      surface: 'home_faq',
                      destination: 'github_repository',
                    })
                  }
                >
                  GitHub
                </a>
                . Expect about $100–200 in parts and roughly an hour of through-hole soldering and
                assembly.
              </p>
              <p>
                Other versions built by community makers (horizontal desktop, laser-cut acrylic,
                split printed, and the four-panel Patternflood) live in the{' '}
                <TabLink href="/build">Build tab</TabLink>. Each links to the files and build guide
                its author published on GitHub.
              </p>
            </div>
          </details>

          <details className={styles.faqItem}>
            <summary className={styles.faqQ}>
              <span>Can I try it without building the hardware?</span>
              <span className={styles.faqPlus} aria-hidden="true" />
            </summary>
            <div className={styles.faqA}>
              <p>
                Yes. Open the <TabLink href="/pattern">Pattern tab</TabLink> to turn the four knobs
                on a virtual Patternflow in your browser, with no account and no install.
              </p>
              <p>
                When you want to make your own, open <Link href="/pattern-lab">Pattern Lab</Link>{' '}
                to build patterns with AI and publish them to{' '}
                <a href={communityHref()}>Community</a>, where any Patternflow in the world can
                play them.
              </p>
            </div>
          </details>

          <details className={styles.faqItem}>
            <summary className={styles.faqQ}>
              <span>Can I buy one already built?</span>
              <span className={styles.faqPlus} aria-hidden="true" />
            </summary>
            <div className={styles.faqA}>
              <p>
                Assembled units were funded on{' '}
                <a
                  href={CROWD_SUPPLY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    captureEvent('crowd_supply_clicked', {
                      surface: 'home_faq',
                      destination: 'crowd_supply',
                      via: 'faq',
                    })
                  }
                >
                  Crowd Supply
                </a>
                . Check that page for availability, or <Link href="/contact">get in touch</Link>{' '}
                for exhibitions, workshops, or custom work.
              </p>
            </div>
          </details>

          <details className={styles.faqItem}>
            <summary className={styles.faqQ}>
              <span>Does it work with sound, MIDI, or other gear?</span>
              <span className={styles.faqPlus} aria-hidden="true" />
            </summary>
            <div className={styles.faqA}>
              <p>
                The default firmware keeps the device lean so it holds as many patterns as possible.
                From <Link href="/editions">Editions</Link>, you can switch in one click to Audio
                (on-board microphone, browser audio, MIDI over Wi-Fi, OSC) or Performance (MQTT,
                cue lists, weather, clock). You can see each feature running on{' '}
                <Link href="/features">Features</Link>.
              </p>
            </div>
          </details>

          <details className={styles.faqItem}>
            <summary className={styles.faqQ}>
              <span>Exhibitions, workshops, or collaborations?</span>
              <span className={styles.faqPlus} aria-hidden="true" />
            </summary>
            <div className={styles.faqA}>
              <p>
                Write through <Link href="/contact">Contact</Link> for exhibitions, installations,
                and workshops. For day-to-day build help and sharing patterns, join the{' '}
                <a href="https://discord.gg/Vr9QtsxeTk" target="_blank" rel="noopener noreferrer">
                  Discord
                </a>
                .
              </p>
            </div>
          </details>
        </div>
      </section>

      {/* In the Press — clean logo grid */}
      <section className={styles.press} aria-label="In the Press">
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>In the Press</span>
        </div>
        <div className={styles.pressGrid}>
          {PRESS.map((item) => (
            <a
              key={item.name}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.pressCell}
              aria-label={item.name}
              title={item.name}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG/PNG press logos sized cleanly by height */}
              <img
                src={item.logo}
                alt={item.name}
                loading="lazy"
                className={`${styles.pressLogo} ${item.shape === 'square' ? styles.pressLogoSq : ''} ${item.invertToInk ? styles.pressLogoInk : ''}`}
              />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}

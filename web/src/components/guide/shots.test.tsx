import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CommunityShots from "./CommunityShots";
import FlasherShots, { type FlasherSet } from "./FlasherShots";
import LabShots from "./LabShots";
import { useGuideStore, type GuideLang } from "./store";

// The screens in the Make guide's cards and the flasher's card are pictures
// of English UI. Their captions quote it in both languages, and so did the
// pictures' alt: a reader of /guide/make/ko heard "Paste" for the Code tab
// and "Preview" for three different previews. Each shot now says what it
// shows in the reader's language.

const HANGUL = /\p{Script=Hangul}/u;

beforeEach(() => {
  // Reduced motion: nothing steps on its own, the dots alone move the set.
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    matches: query === "(prefers-reduced-motion: reduce)",
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The alt of the picture on screen, for every screen the viewer holds, in order. */
function alts(ui: ReactElement): string[] {
  const { container, unmount } = render(ui);
  const dots = Array.from(container.querySelectorAll<HTMLButtonElement>("button[data-done]"));
  const seen: string[] = [];
  for (const dot of dots.length ? dots : [null]) {
    if (dot) act(() => dot.click());
    const on = container.querySelectorAll<HTMLImageElement>('img[data-on="1"]');
    expect(on).toHaveLength(1);
    seen.push(on[0].alt);
    // The others are hidden, and say nothing.
    for (const img of container.querySelectorAll<HTMLImageElement>('img[data-on="0"]')) {
      expect(img.alt).toBe("");
      expect(img.getAttribute("aria-hidden")).toBe("true");
    }
  }
  unmount();
  return seen;
}

const VIEWERS: [string, (lang: GuideLang) => ReactElement[]][] = [
  ["LabShots", (lang) => Array.from({ length: 10 }, (_, i) => <LabShots key={i} lang={lang} step={i + 1} />)],
  ["CommunityShots", (lang) => Array.from({ length: 6 }, (_, i) => <CommunityShots key={i} lang={lang} step={i} />)],
  [
    "FlasherShots",
    (lang) => (["install", "dashboard", "wifi"] as FlasherSet[]).map((set) => <FlasherShots key={set} set={set} lang={lang} />),
  ],
];

describe.each(VIEWERS)("%s", (_, viewers) => {
  it("says what each screen shows in the reader's language", () => {
    const en = viewers("en").map(alts);
    const ko = viewers("ko").map(alts);
    expect(ko.map((set) => set.length)).toEqual(en.map((set) => set.length));
    for (const [i, set] of en.entries()) {
      for (const [j, alt] of set.entries()) {
        expect(alt.length, `${i}/${j}`).toBeGreaterThan(20);
        expect(alt, alt).not.toMatch(HANGUL);
        expect(ko[i][j], ko[i][j]).toMatch(HANGUL);
      }
      // Two shots of one image ring different controls, and say so.
      expect(new Set(set).size, set.join(" | ")).toBe(set.length);
      expect(new Set(ko[i]).size, ko[i].join(" | ")).toBe(ko[i].length);
    }
  });
});

describe("Make screen viewer", () => {
  const old = useGuideStore.getState();
  const proto = HTMLDialogElement.prototype;
  const { showModal, close } = proto;

  beforeEach(() => {
    // jsdom has no native modal lifecycle.
    proto.showModal = function () { this.open = true; };
    proto.close = function () { this.open = false; };
  });

  afterEach(() => {
    proto.showModal = showModal;
    proto.close = close;
    vi.useRealTimers();
    useGuideStore.setState(old);
  });

  it("keeps a second highlight on the same capture and closes on history navigation", () => {
    render(<LabShots lang="ko" step={2} />);
    fireEvent.click(screen.getByRole("button", { name: /화면 크게 보기/ }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("open");
    const view = within(dialog);
    const src = view.getByRole("img").getAttribute("src");
    const alt = view.getByRole("img").getAttribute("alt");
    expect(alt).toMatch(HANGUL);
    fireEvent.click(view.getByRole("button", { name: "다음 화면" }));
    expect(view.getByRole("img").getAttribute("src")).toBe(src);
    expect(view.getByRole("img").getAttribute("alt")).not.toBe(alt);
    act(() => { window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: /화면 2/ })).toHaveAttribute("aria-current", "step");
  });

  it("shows a single capture without page controls", () => {
    render(<LabShots lang="en" step={5} />);
    fireEvent.click(screen.getByRole("button", { name: /Enlarge screenshot/ }));
    const view = within(screen.getByRole("dialog"));
    expect(view.queryByRole("button", { name: "Next screen" })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["lab", "community"] as const)("holds %s on the chosen screen until the step changes", (scene) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {}
      observe() { this.callback([{ isIntersecting: true, intersectionRatio: 1 }]); }
      disconnect() {}
    });
    useGuideStore.setState({ page: "make", scene, step: 1 });
    const { unmount } = render(scene === "lab" ? <LabShots lang="en" step={1} /> : <CommunityShots lang="en" step={1} />);
    const dot = (i: number) => screen.getByRole("button", { name: new RegExp(`^Screen ${i}:`) });
    act(() => { vi.advanceTimersByTime(4500); });
    expect(dot(2)).toHaveAttribute("aria-current", "step");
    fireEvent.click(dot(3));
    act(() => { vi.advanceTimersByTime(9000); });
    expect(dot(3)).toHaveAttribute("aria-current", "step");
    act(() => useGuideStore.setState({ step: 2 }));
    expect(dot(1)).toHaveAttribute("aria-current", "step");
    unmount();
  });
});

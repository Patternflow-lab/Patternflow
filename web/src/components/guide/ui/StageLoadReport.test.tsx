import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { BUILD_MODELS, DEVICE_MODELS, DRACO_FILES } from "../stage/files";
import { useGuideStore } from "../store";
import StageLoadReport, { stageFileFailed } from "./StageLoadReport";
import { stageLoad } from "./stageLoad";

const progress = vi.hoisted(() => ({
  getState: () => ({ loaded: 0, total: 0, errors: [] }),
  subscribe: vi.fn(() => () => {}),
}));
vi.mock("@react-three/drei", () => ({ useProgress: progress }));

beforeEach(() => {
  stageLoad.set({ ready: false, benchReady: false, failed: false });
});

it("recognises a missing model or decoder even when three reports an absolute URL", () => {
  for (const url of [...BUILD_MODELS, ...DEVICE_MODELS, ...DRACO_FILES]) {
    expect(stageFileFailed([url])).toBe(true);
    expect(stageFileFailed([location.origin + url])).toBe(true);
  }
  expect(stageFileFailed(["/cases/official/model.glb", "/poster.webp"])).toBe(false);
});

it("reveals a mounted phone bench after a complete frame on a slow renderer", () => {
  const saved = useGuideStore.getState();
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  useGuideStore.setState({ page: "build", narrow: true });
  const view = render(<div data-guide-world=""><StageLoadReport /><span className="guide-knob-tag" /></div>);
  try {
    const frame = (ms: number) => act(() => frames.shift()!(ms));
    const start = performance.now();
    frame(start + 150);
    expect(stageLoad.get().ready).toBe(false);
    stageLoad.set({ benchReady: true });
    frame(start + 300);
    expect(stageLoad.get().ready).toBe(false);
    frame(start + 450);
    expect(stageLoad.get().ready).toBe(true);
  } finally {
    view.unmount();
    useGuideStore.setState(saved);
    vi.unstubAllGlobals();
  }
});

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMascotCheckReporter,
  onMascotActivity,
  reportMascotActivity,
  reportMascotAnswer,
  type MascotActivity,
} from "@/lib/mascot-activity";

afterEach(() => vi.unstubAllGlobals());

describe("study activity for the mascot", () => {
  it("starts fresh when the mascot remounts and preserves consecutive grades in order", () => {
    vi.stubGlobal("window", new EventTarget());
    const events: MascotActivity[] = [];
    const unsubscribe = onMascotActivity((event) => events.push(event));
    reportMascotActivity("working");
    reportMascotAnswer(false);
    reportMascotAnswer(true);
    reportMascotAnswer(true);
    unsubscribe();
    reportMascotAnswer(false);
    const stop = onMascotActivity((event) => events.push(event));
    reportMascotActivity("complete");
    stop();
    expect(events).toEqual(["working", "incorrect", "correct", "correct", "complete"]);
  });

  it("does not count ungraded quiz choices or invalid browser events as answers", () => {
    vi.stubGlobal("window", new EventTarget());
    const events: MascotActivity[] = [];
    const stop = onMascotActivity((event) => events.push(event));
    reportMascotAnswer(undefined);
    window.dispatchEvent(new CustomEvent("onielts:mascot-activity", { detail: "wrong" }));
    stop();
    expect(events).toEqual([]);
  });

  it("rechecking the same sentence does not create a streak, but a correction registers", () => {
    vi.stubGlobal("window", new EventTarget());
    const events: MascotActivity[] = [];
    const stop = onMascotActivity((event) => events.push(event));
    const check = createMascotCheckReporter();
    const first = { id: "first" };
    check(first, false);
    check(first, false);
    check(first, true);
    check(first, true);
    check({ id: "second" }, true);
    stop();
    expect(events).toEqual(["incorrect", "correct", "correct"]);
  });

  it("is inert without a browser", () => {
    const events: MascotActivity[] = [];
    const stop = onMascotActivity((event) => events.push(event));
    reportMascotAnswer(true);
    stop();
    expect(events).toEqual([]);
  });
});

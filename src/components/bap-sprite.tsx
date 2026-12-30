"use client";

import { useEffect, useRef } from "react";
import type { BapAction, BapPose } from "@/lib/bap-motion";

// Match the original desktop blink. The two peeks reuse the directional eyes.
type Clip = [row: number, durations: number[], still: number, columns?: number[]];
const clips: Record<BapAction, Clip> = {
  idle: [0, [280, 110, 110, 140, 140, 320], 0],
  right: [1, [120, 120, 120, 120, 120, 120, 120, 220], 0],
  left: [2, [120, 120, 120, 120, 120, 120, 120, 220], 0],
  wave: [3, [140, 140, 140, 280], 2],
  jump: [4, [140, 140, 140, 140, 280], 2],
  oops: [5, [140, 140, 140, 140, 140, 140, 140, 240], 4],
  tilt: [6, [150, 150, 320, 320, 150, 400], 3],
  sleep: [7, [800, 600, 650, 500, 1400, 400], 4],
  review: [8, [150, 150, 150, 150, 150, 280], 2],
  peekLeft: [10, [160, 260, 120, 300, 160], 4, [4, 5, 7, 4, 5]],
  peekRight: [9, [160, 260, 120, 300, 160], 4, [4, 3, 1, 4, 3]],
};

function position(row: number, column: number) {
  return (column * 100 / 7) + "% " + (row * 10) + "%";
}

export function BapSprite({ pose, still = false }: { pose: BapPose; still?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [row, durations, frame, columns] = typeof pose === "number"
    ? [9 + Math.floor(pose / 8), null, pose % 8, undefined] as const
    : clips[pose];

  useEffect(() => {
    const element = ref.current;
    if (!element?.animate || !durations || still) return;
    const duration = durations.reduce((total, value) => total + value, 0);
    let elapsed = 0;
    const frames = durations.map((ms, i) => {
      const offset = elapsed / duration;
      elapsed += ms;
      return { backgroundPosition: position(row, columns?.[i] ?? i), offset, easing: "steps(1, end)" };
    });
    frames.push({ ...frames[frames.length - 1], offset: 1 });
    const animation = element.animate(frames, { duration, iterations: Infinity });
    return () => animation.cancel();
  }, [columns, durations, row, still]);

  return (
    <span ref={ref} aria-hidden="true" data-pose={typeof pose === "number" ? "look-" + pose : pose}
      className="pointer-events-none block size-full bg-no-repeat"
      style={{
        backgroundImage: "url(/images/mascot/bap.webp)",
        backgroundSize: "800% 1100%",
        backgroundPosition: position(row, frame),
      }}
    />
  );
}

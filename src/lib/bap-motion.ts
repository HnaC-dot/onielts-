import type { MascotActivity } from "./mascot-activity";

export type Point = { x: number; y: number };
export type BapAction = "idle" | "right" | "left" | "wave" | "jump" | "oops" | "tilt" | "sleep" | "review" | "peekLeft" | "peekRight";
export type BapPose = BapAction | number;

// The two gaze rows start at 12 o'clock and proceed clockwise in 22.5° steps.
export function lookDirection(dx: number, dy: number) {
  if (Math.hypot(dx, dy) < 8) return null;
  return (Math.round(Math.atan2(dx, -dy) * 8 / Math.PI) + 16) % 16;
}

export function clampToStage(point: Point, max: Point): Point {
  return {
    x: Math.max(0, Math.min(max.x, point.x)),
    y: Math.max(0, Math.min(max.y, point.y)),
  };
}

export function restPose(idleMs: number, hour: number): BapAction {
  if (idleMs >= 60_000 && idleMs % 30_000 < 4_000) return "tilt";
  return hour >= 23 || hour < 5 ? "sleep" : "idle";
}

export function studyReaction(streak: number, activity: MascotActivity): { pose: BapAction; streak: number } {
  switch (activity) {
    case "working": return { pose: "review", streak };
    case "incorrect": return { pose: "oops", streak: 0 };
    case "complete": return { pose: "jump", streak: 0 };
    case "correct": return { pose: (streak + 1) % 3 === 0 ? "jump" : "wave", streak: streak + 1 };
  }
}

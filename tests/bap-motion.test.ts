import { describe, it, expect } from "vitest";
import { lookDirection, studyReaction, restPose, clampToStage } from "@/lib/bap-motion";

describe("Bắp", () => {
  it("maps screen coordinates to all sixteen clockwise poses, starting at noon", () => {
    const points = [
      [0, -100],
      [40, -100],
      [90, -90],
      [100, -40],
      [100, 0],
      [100, 40],
      [90, 90],
      [40, 100],
      [0, 100],
      [-40, 100],
      [-90, 90],
      [-100, 40],
      [-100, 0],
      [-100, -40],
      [-90, -90],
      [-40, -100],
    ];
    expect(points.map(([x, y]) => lookDirection(x, y))).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    ]);
    expect(lookDirection(-1, -100)).toBe(0);
    expect(lookDirection(2, -2)).toBeNull();
  });

  it("resets a streak on a mistake and celebrates consecutive answers, even after a checking cue", () => {
    let streak = 0;
    const poses = (["correct", "incorrect", "correct", "working", "correct", "correct", "complete"] as const).map(
      (event) => {
        const result = studyReaction(streak, event);
        streak = result.streak;
        return result.pose;
      },
    );
    expect(poses).toEqual(["wave", "oops", "wave", "review", "wave", "jump", "jump"]);
    expect(streak).toBe(0);
  });

  it("gets drowsy late in the learner's local time and still checks in after inactivity", () => {
    expect(restPose(0, 12)).toBe("idle");
    expect(restPose(0, 23)).toBe("sleep");
    expect(restPose(0, 1)).toBe("sleep");
    expect(restPose(60001, 12)).toBe("tilt");
    expect(restPose(60001, 1)).toBe("tilt");
    expect(restPose(71000, 1)).toBe("sleep");
  });

  it("keeps dragged positions reachable after rotation, including a very small viewport", () => {
    expect(clampToStage({ x: -12, y: 900 }, { x: 250, y: 650 })).toEqual({ x: 0, y: 650 });
    expect(clampToStage({ x: 170, y: 300 }, { x: 250, y: 650 })).toEqual({ x: 170, y: 300 });
    expect(clampToStage({ x: 123, y: 300 }, { x: -4, y: -6 })).toEqual({ x: 0, y: 0 });
  });
});

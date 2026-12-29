const ACTIVITY_EVENT = "onielts:mascot-activity";

export type MascotActivity = "correct" | "incorrect" | "working" | "complete";

/** Only the current tab's mascot receives the cue. No answer text or user data. */
export function reportMascotActivity(activity: MascotActivity) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT, { detail: activity }));
}

export function onMascotActivity(handler: (activity: MascotActivity) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const receive = (event: Event) => {
    const { detail } = event as CustomEvent<unknown>;
    if (detail === "correct" || detail === "incorrect" || detail === "working" || detail === "complete") {
      handler(detail);
    }
  };
  window.addEventListener(ACTIVITY_EVENT, receive);
  return () => window.removeEventListener(ACTIVITY_EVENT, receive);
}

export function reportMascotAnswer(correct: boolean | undefined) {
  if (typeof correct === "boolean") reportMascotActivity(correct ? "correct" : "incorrect");
}

/** A second check of an unchanged result on the same cue isn't another answer. */
export function createMascotCheckReporter() {
  let lastCue: object | undefined;
  let lastCorrect: boolean | undefined;
  return (cue: object, correct: boolean) => {
    if (cue === lastCue && correct === lastCorrect) return;
    lastCue = cue;
    lastCorrect = correct;
    reportMascotAnswer(correct);
  };
}

"use client";

import dynamic from "next/dynamic";

// Keep room-only modules out of the public test preview's initial client bundle.
export const ObjectiveTestRoom = dynamic(() =>
  import("../test-engine-client").then((module) => module.TestEngineClient)
);

export const ListeningDictationRoom = dynamic(() =>
  import("./listening-dictation-client").then((module) => module.ListeningDictationClient)
);

export const SpeakingPreviewRoom = dynamic(() =>
  import("../speaking/SpeakingTestWorkspace").then((module) => module.SpeakingTestWorkspace)
);

export const WritingPreviewPrompts = dynamic(() =>
  import("./writing-exam-prompts").then((module) => module.WritingExamPrompts)
);

export const LegacyExamAnnotationSurface = dynamic(() =>
  import("./annotation-surface").then((module) => module.AnnotationSurface)
);

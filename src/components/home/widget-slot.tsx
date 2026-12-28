"use client";

import { createContext, useContext } from "react";

type WidgetRef = (el: HTMLDivElement | null) => void;

// Only the home page reserves space for these controls. Keep the widget instances
// in the persistent layout so opening the timer and navigating won't reset audio.
export const MascotSlot = createContext<WidgetRef | null>(null);
export const TimerSlot = createContext<WidgetRef | null>(null);

export function WidgetSlot({ name, className }: { name: "mascot" | "timer"; className: string }) {
  const attach = useContext(name === "mascot" ? MascotSlot : TimerSlot);
  return <div className={className} ref={attach} />;
}

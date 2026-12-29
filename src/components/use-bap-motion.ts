"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { onMascotActivity } from "@/lib/mascot-activity";
import { clampToStage, lookDirection, restPose, studyReaction, type BapPose, type Point } from "@/lib/bap-motion";

const PIN_KEY = "onielts_bap_position";
const motionQuery = "(prefers-reduced-motion: reduce)";
const tricks = ["run", "wave", "run", "jump"] as const;

function watchMotion(notify: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

function readPin(): Point | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PIN_KEY) || "null");
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return saved;
  } catch { /* Storage may be blocked. */ }
  return null;
}

function savePin(pin: Point | null) {
  try {
    if (pin) sessionStorage.setItem(PIN_KEY, JSON.stringify(pin));
    else sessionStorage.removeItem(PIN_KEY);
  } catch { /* Dragging still works in memory. */ }
}

export function useBapMotion(active: boolean) {
  const stage = useRef<HTMLDivElement>(null);
  const actor = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [initialPin] = useState(readPin);
  const pin = useRef(initialPin);
  const [isPinned, setPinned] = useState(!!initialPin);
  const streak = useRef(0);
  const [pose, setPose] = useState<BapPose>("idle");
  const reduced = useSyncExternalStore(watchMotion, () => window.matchMedia(motionQuery).matches, () => true);

  function release() {
    pin.current = null;
    savePin(null);
    setPinned(false);
  }

  useLayoutEffect(() => {
    const area = stage.current;
    const pet = actor.current;
    const target = button.current;
    if (!area || !pet || !target || !active) return;

    const events = new AbortController();
    const { signal } = events;
    const passive = { passive: true, signal };
    let bounds = area.getBoundingClientRect();
    let max = { x: 0, y: 0 };
    let point = { x: 0, y: 0 };
    let drag: { id: number; start: Point; origin: Point } | null = null;
    let dragged = false;
    let lastInput = Date.now();
    let nextTrick = lastInput + 12000;
    let trickIndex = 0;
    let reactionUntil = 0;
    let gazeUntil = 0;
    let runFrame = 0;
    let destination: number | null = null;
    let timer = 0;
    let current: BapPose | undefined;

    function show(next: BapPose) {
      if (next !== current) setPose(next);
      current = next;
    }

    function place(next: Point) {
      point = clampToStage(next, max);
      pet!.style.transform = "translate3d(" + point.x + "px," + point.y + "px,0)";
    }

    function pauseRun() {
      if (!runFrame) return;
      cancelAnimationFrame(runFrame);
      runFrame = 0;
    }

    function resize() {
      pauseRun();
      destination = null;
      bounds = area!.getBoundingClientRect();
      max = { x: Math.max(0, bounds.width - pet!.offsetWidth), y: Math.max(0, bounds.height - pet!.offsetHeight) };
      const anchor = pin.current;
      place(anchor ? { x: anchor.x * max.x, y: anchor.y * max.y } : max);
    }

    // Only the crossing itself needs per-frame work. All other movement is in the sprite.
    function run(end: number) {
      destination = end;
      const start = point.x;
      const duration = Math.max(150, Math.abs(end - start) * 6);
      const began = performance.now();
      show(end > start ? "right" : "left");
      function advance(time: number) {
        const t = Math.min(1, Math.max(0, (time - began) / duration));
        place({ x: start + (end - start) * t, y: max.y });
        if (t < 1) runFrame = requestAnimationFrame(advance);
        else {
          runFrame = 0;
          destination = null;
          show("idle");
          // On phones the timer occupies the left edge. Don't park across the answers.
          if (bounds.width < 640 && end < max.x) {
            destination = max.x;
            reactionUntil = Date.now() + 800;
          }
        }
      }
      runFrame = requestAnimationFrame(advance);
    }

    function tick() {
      if (document.hidden) return;
      timer = window.setTimeout(tick, 250);
      const now = Date.now();
      if (drag || reactionUntil > now || gazeUntil > now) return;
      const rest = restPose(now - lastInput, new Date().getHours());
      if (rest === "tilt") pauseRun();
      if (runFrame) return;
      if (!reduced && rest !== "tilt" && (destination !== null || now >= nextTrick) &&
        !pet!.matches(":hover") && !pet!.querySelector(":focus-visible")) {
        if (destination !== null) {
          run(destination);
          return;
        }
        const trick = tricks[trickIndex++ % tricks.length];
        nextTrick = now + 14000;
        if (trick === "run" && !pin.current && max.x > 120) {
          const left = Math.min(112, max.x * 0.45);
          run(point.x > (max.x + left) / 2 ? left : max.x);
          return;
        }
        show(trick === "jump" ? "jump" : "wave");
        reactionUntil = now + (trick === "jump" ? 1680 : 1400);
        return;
      }
      show(reduced ? "idle" : rest);
    }

    function activeAgain() {
      lastInput = Date.now();
    }

    function track(event: PointerEvent) {
      activeAgain();
      if (reduced || drag || lastInput < reactionUntil) return;
      const dx = event.clientX - (bounds.left + point.x + (bounds.width - max.x) / 2);
      const dy = event.clientY - (bounds.top + point.y + (bounds.height - max.y) / 2);
      pauseRun();
      show(lookDirection(dx, dy) ?? "idle");
      gazeUntil = lastInput + 1400;
    }

    function pinHere() {
      destination = null;
      pin.current = { x: point.x / (max.x || 1), y: point.y / (max.y || 1) };
      savePin(pin.current);
      setPinned(true);
    }

    target.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      // Prevent a link underneath the moving button from starting native drag-and-drop.
      event.preventDefault();
      pauseRun();
      dragged = false;
      drag = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: point };
      target.setPointerCapture(event.pointerId);
      show("wave");
    }, { signal });
    target.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.start.x;
      const dy = event.clientY - drag.start.y;
      if (!dragged && Math.hypot(dx, dy) < 6) return;
      dragged = true;
      const x = drag.origin.x + dx;
      if (!reduced && x !== point.x) show(x > point.x ? "right" : "left");
      place({ x, y: drag.origin.y + dy });
    }, passive);
    function drop(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      if (dragged) pinHere();
      drag = null;
      activeAgain();
      show("idle");
      reactionUntil = gazeUntil = 0;
    }
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
      target.addEventListener(type, drop, { signal });
    }
    target.addEventListener("click", (event) => {
      // Captured pointerup can synthesize a click even after a long drag.
      if (dragged && event.detail !== 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      dragged = false;
    }, { signal });
    target.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 48 : 16;
      const offsets: Record<string, Point> = {
        ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step },
        ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 },
      };
      const delta = offsets[event.key];
      if (!delta) return;
      event.preventDefault();
      activeAgain();
      pauseRun();
      place({ x: point.x + delta.x, y: point.y + delta.y });
      pinHere();
    }, { signal });

    const disconnect = onMascotActivity((activity) => {
      const result = studyReaction(streak.current, activity);
      streak.current = result.streak;
      if (drag) return;
      activeAgain();
      pauseRun();
      show(result.pose);
      reactionUntil = lastInput + (result.pose === "jump" ? 1680 : result.pose === "oops" ? 1220 : 1400);
      nextTrick = lastInput + 12000;
    });
    window.addEventListener("pointermove", track, passive);
    window.addEventListener("pointerdown", track, passive);
    window.addEventListener("scroll", activeAgain, passive);
    window.addEventListener("keydown", activeAgain, passive);
    document.addEventListener("visibilitychange", () => {
      pauseRun();
      clearTimeout(timer);
      activeAgain();
      nextTrick = lastInput + 12000;
      tick();
    }, { signal });
    const observer = new ResizeObserver(resize);
    observer.observe(area);
    observer.observe(pet);
    resize();
    tick();
    return () => {
      events.abort();
      disconnect();
      observer.disconnect();
      clearTimeout(timer);
      pauseRun();
    };
  }, [active, reduced]);

  return { stage, actor, button, pose, isPinned, reduced, release };
}

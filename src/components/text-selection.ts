"use client";

import { useEffect, useEffectEvent } from "react";

export interface SelectionPosition {
  x: number;
  y: number;
  placeBelow: boolean;
}

export function getTextSelectionRange(): Range | null {
  const selection = window.getSelection();
  return selection && selection.rangeCount > 0 && !selection.isCollapsed
    ? selection.getRangeAt(0)
    : null;
}

export function useTextSelectionChange(onChange: () => void, enabled: boolean) {
  const update = useEffectEvent(onChange);

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    let mouseDown = false;
    let changedDuringDrag = false;
    const cancel = () => window.clearTimeout(timer);
    const schedule = () => {
      cancel();
      if (mouseDown) {
        changedDuringDrag = true;
        return;
      }
      const delay = window.matchMedia("(pointer: coarse)").matches ? 220 : 100;
      timer = window.setTimeout(update, delay);
    };
    const onPointerDown = (event: PointerEvent) => {
      cancel();
      mouseDown = event.pointerType === "mouse" && event.button === 0;
      changedDuringDrag = false;
    };
    const onPointerEnd = () => {
      mouseDown = false;
      if (changedDuringDrag) schedule();
      changedDuringDrag = false;
    };
    const onBlur = () => {
      mouseDown = false;
      changedDuringDrag = false;
      cancel();
    };
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        changedDuringDrag = false;
        cancel();
      }
    };
    document.addEventListener("selectionchange", schedule);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerEnd, true);
    window.addEventListener("pointercancel", onPointerEnd, true);
    window.addEventListener("blur", onBlur);
    document.addEventListener("keydown", cancelOnEscape, true);
    return () => {
      cancel();
      document.removeEventListener("selectionchange", schedule);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerEnd, true);
      window.removeEventListener("pointercancel", onPointerEnd, true);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("keydown", cancelOnEscape, true);
    };
  }, [enabled]);
}

export function useSelectionViewportChange(onChange: () => void, enabled: boolean) {
  const update = useEffectEvent(onChange);

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };
    const viewport = window.visualViewport;
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    viewport?.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      viewport?.removeEventListener("resize", schedule);
    };
  }, [enabled]);
}

export function getSelectionPosition(range: Range, toolbarWidth: number): SelectionPosition | null {
  const viewport = window.visualViewport;
  const viewLeft = viewport?.offsetLeft ?? 0;
  const viewTop = viewport?.offsetTop ?? 0;
  const viewRight = viewLeft + (viewport?.width ?? window.innerWidth);
  const viewBottom = viewTop + (viewport?.height ?? window.innerHeight);
  const bounds = range.getBoundingClientRect();
  let left = Math.max(bounds.left, viewLeft);
  let right = Math.min(bounds.right, viewRight);
  let top = Math.max(bounds.top, viewTop);
  let bottom = Math.min(bounds.bottom, viewBottom);

  // A passage may scroll inside its own pane while the browser viewport stays still.
  const ancestor = range.commonAncestorContainer;
  let element = ancestor instanceof Element ? ancestor : ancestor.parentElement;
  while (element && element !== document.body && element !== document.documentElement) {
    const style = window.getComputedStyle(element);
    const clipX = style.overflowX !== "visible" && style.display !== "inline";
    const clipY = style.overflowY !== "visible" && style.display !== "inline";
    if (clipX || clipY) {
      const rect = element.getBoundingClientRect();
      if (clipX) {
        const clientLeft = rect.left + element.clientLeft;
        left = Math.max(left, clientLeft);
        right = Math.min(right, clientLeft + element.clientWidth);
      }
      if (clipY) {
        const clientTop = rect.top + element.clientTop;
        top = Math.max(top, clientTop);
        bottom = Math.min(bottom, clientTop + element.clientHeight);
      }
    }
    if (left >= right || top >= bottom) return null;
    element = element.parentElement;
  }
  if (left >= right || top >= bottom) return null;

  const touch = window.matchMedia("(pointer: coarse)").matches;
  const gap = touch ? 32 : 10;
  const toolbarHeight = 56;
  const roomAbove = top - viewTop;
  const roomBelow = viewBottom - bottom;
  const placeBelow = touch
    ? roomBelow >= toolbarHeight + gap || roomBelow >= roomAbove
    : roomAbove < toolbarHeight + gap && roomBelow >= roomAbove;
  const inset = Math.min(toolbarWidth / 2 + 8, (viewRight - viewLeft) / 2);
  return {
    x: Math.min(viewRight - inset, Math.max(viewLeft + inset, (left + right) / 2)),
    y: placeBelow
      ? Math.min(bottom + gap, viewBottom - toolbarHeight)
      : Math.max(top - gap, viewTop + toolbarHeight),
    placeBelow,
  };
}

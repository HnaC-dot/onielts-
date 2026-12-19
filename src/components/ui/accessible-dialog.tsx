"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => {
      if (el.getAttribute("aria-hidden") === "true") return false;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      return true;
    }
  );
}

export interface UseDialogA11yOptions {
  open: boolean;
  containerRef: RefObject<HTMLElement | null>;
  onClose?: () => void;
  closeOnEscape?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Set true if caller already binds its own Escape listener (avoids double-firing). */
  handleEscape?: boolean;
}

/**
 * Shared accessible modal behavior:
 * - Moves focus into the dialog on open (honoring initialFocusRef).
 * - Traps Tab / Shift+Tab within the dialog container.
 * - Closes on Escape (when enabled).
 * - Restores focus to the triggering element on close.
 */
export function useDialogA11y({
  open,
  containerRef,
  onClose,
  closeOnEscape = true,
  initialFocusRef,
  handleEscape = true,
}: UseDialogA11yOptions) {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusInitial = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;

      const explicitTarget = initialFocusRef?.current;
      if (explicitTarget && container.contains(explicitTarget)) {
        explicitTarget.focus();
        return;
      }

      if (container.contains(document.activeElement)) return;

      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        if (!container.hasAttribute("tabindex")) {
          container.setAttribute("tabindex", "-1");
        }
        container.focus();
      }
    });

    const onKeyDown = (event: KeyboardEvent) => {
      const container = containerRef.current;
      if (!container) return;

      if (event.key === "Escape") {
        if (handleEscape && closeOnEscape && onCloseRef.current) {
          event.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (event.key !== "Tab") return;

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (!active || active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else {
        if (!active || active === last || !container.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.cancelAnimationFrame(focusInitial);
      document.removeEventListener("keydown", onKeyDown, true);
      if (previouslyFocused && previouslyFocused.isConnected) {
        window.requestAnimationFrame(() => {
          if (previouslyFocused.isConnected) {
            previouslyFocused.focus();
          }
        });
      }
    };
  }, [open, containerRef, closeOnEscape, initialFocusRef, handleEscape]);
}

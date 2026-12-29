import type { QuestionGroup, TestSection } from "./types";
import { normalizeSectionToGroups } from "./test-groups";

function normalizeBankToken(raw: string): string {
  const trimmed = raw.trim();
  const m = trimmed.match(/^([A-Za-z]{1,4}|[ivxlcdmIVXLCDM]{1,5})[.):-]\s+/);
  return (m ? m[1].trim() : trimmed).toUpperCase();
}

/**
 * Determines whether a question group allows reusing the same option across multiple questions.
 * - `matching_headings` is always single-use.
 * - Explicit boolean `group.allowReuse` is always honored for all other group types.
 * - `matching_info` / `matching_features` default to reusable unless explicitly `false`.
 * - Bank-backed completion / sentence-endings / labelling default to single-use, EXCEPT when
 *   there are strictly more questions than options (pigeonhole rule) or instruction explicitly
 *   permits reuse ("more than once").
 */
export function resolveGroupAllowReuse(
  group: Pick<QuestionGroup, "type" | "allowReuse" | "instruction" | "answerBank" | "questionIds">,
  questionCount = group.questionIds.length,
  bankSize = group.answerBank?.length ?? 0,
): boolean {
  if (group.type === "matching_headings") return false;
  if (typeof group.allowReuse === "boolean") return group.allowReuse;
  if (group.type === "matching_info" || group.type === "matching_features") {
    return true;
  }
  if (bankSize > 0 && questionCount > bankSize) {
    return true;
  }
  if (
    /\b(?:more than once|any letter more than once|use a letter more than once)\b/i.test(
      group.instruction ?? "",
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Deduplicates legacy draft answers for single-use groups (`allowReuse === false` or
 * `matching_headings`) so restored drafts can never leave two rows holding the same choice.
 * Preserves the first question's selection in group order and clears duplicates.
 */
export function sanitizeSingleUseDraftAnswers(
  sections: readonly TestSection[],
  answers: Record<string, string>,
): Record<string, string> {
  let next: Record<string, string> | null = null;

  for (const section of sections) {
    const groups = normalizeSectionToGroups(section);
    for (const group of groups) {
      const hasBank =
        group.type === "matching_headings" ||
        group.type === "matching_info" ||
        group.type === "matching_features" ||
        group.type === "matching_sentence_endings" ||
        Boolean(group.answerBank?.length);
      if (!hasBank) continue;
      if (resolveGroupAllowReuse(group)) continue;

      const seen = new Set<string>();
      for (const qId of group.questionIds) {
        const raw = (next ?? answers)[qId];
        if (!raw || !raw.trim()) continue;
        const token = normalizeBankToken(raw);
        if (seen.has(token)) {
          if (!next) next = { ...answers };
          delete next[qId];
        } else {
          seen.add(token);
        }
      }
    }
  }

  return next ?? answers;
}

function isEnabledControl(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") {
    return false;
  }
  if (el.getAttribute("tabindex") === "-1") return false;
  return true;
}

/**
 * Resolves the visible DOM container for a question ID.
 * Multi-number `mcq_multi` groups render extra numbers (e.g. Q12 of Q11–12) as
 * `sr-only` anchors pointing via `data-focus-target` to the visible group container.
 */
export function resolveQuestionContainer(
  questionId: string,
  root: Document | HTMLElement = document,
): HTMLElement | null {
  const escaped =
    typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(`question-card-${questionId}`)
      : `question-card-${questionId}`;
  const raw =
    root instanceof Document
      ? root.getElementById(`question-card-${questionId}`)
      : root.querySelector<HTMLElement>(`#${escaped}`);
  if (!raw) return null;

  const redirectId = raw.getAttribute("data-focus-target");
  if (redirectId) {
    const redirected =
      root instanceof Document
        ? root.getElementById(redirectId)
        : root.querySelector<HTMLElement>(
            `#${typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(redirectId) : redirectId}`,
          );
    if (redirected) return redirected;
  }
  return raw;
}

/**
 * Finds the best interactive control to focus inside a question container without mutating answers.
 */
export function findFocusableQuestionControl(
  container: HTMLElement,
  questionId: string,
  options?: { isReview?: boolean },
): HTMLElement | null {
  if (!options?.isReview) {
    // 1. Direct text input (inline completion or short answer)
    const textInput = container.querySelector<HTMLInputElement>(
      'input:not([type="hidden"]):not([disabled])',
    );
    if (textInput) return textInput;

    // 1b. Pen Mode Scribble-immune gap-fill display pill trigger
    const penGapTrigger = container.querySelector<HTMLButtonElement>(
      'button[data-pen-gap-trigger="true"]:not([disabled])',
    );
    if (penGapTrigger) return penGapTrigger;

    // 2. Select dropdown (matching headings or hotspot select)
    const select = container.querySelector<HTMLSelectElement>("select:not([disabled])");
    if (select) return select;

    // 3. Answer-bank drop/click slot button (explicitly tagged so we never pick the clear X button)
    const bankSlot = container.querySelector<HTMLButtonElement>(
      'button[data-bank-slot]:not([disabled])',
    );
    if (bankSlot) return bankSlot;

    // 4. Radio group (MCQ, TFNG, YNNG, choice map_labelling, matching matrix row):
    //    prefer currently selected radio, else first enabled radio.
    const checkedRadio = container.querySelector<HTMLElement>(
      '[role="radio"][aria-checked="true"]',
    );
    if (isEnabledControl(checkedRadio)) return checkedRadio;
    const radios = container.querySelectorAll<HTMLElement>('[role="radio"]');
    for (const radio of radios) {
      if (isEnabledControl(radio)) return radio;
    }

    // 5. Multi-select checkboxes (`mcq_multi`):
    //    prefer first enabled unchecked checkbox if room remains, else first checked/enabled checkbox.
    const checkboxes = Array.from(container.querySelectorAll<HTMLElement>('[role="checkbox"]'));
    if (checkboxes.length > 0) {
      const checkedBox = checkboxes.find(
        (el) => el.getAttribute("aria-checked") === "true" && isEnabledControl(el),
      );
      const firstEnabledBox = checkboxes.find((el) => isEnabledControl(el));
      if (checkedBox) return checkedBox;
      if (firstEnabledBox) return firstEnabledBox;
    }

    // 6. Diagram hotspot fallback (when a map/diagram hotspot owns the input)
    const hotspotEscaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(questionId)
        : questionId;
    const hotspotCtrl = document.querySelector<HTMLElement>(
      `[data-hotspot-question="${hotspotEscaped}"] input:not([disabled]), [data-hotspot-question="${hotspotEscaped}"] select:not([disabled]), [data-hotspot-question="${hotspotEscaped}"] button[data-pen-gap-trigger="true"]:not([disabled])`,
    );
    if (hotspotCtrl) return hotspotCtrl;
  }

  // Review mode or locked card: prefer clickable question badge button (evidence jump) or container itself.
  const reviewBtn = container.querySelector<HTMLElement>(
    'button[data-question-badge]:not([disabled]), button:not([disabled])',
  );
  if (reviewBtn) return reviewBtn;

  if (container.tabIndex < 0) {
    container.tabIndex = -1;
  }
  return container;
}

/**
 * Scrolls the target question into center view and moves keyboard focus to its interactive control
 * without altering any answer or scrolling back behind sticky headers.
 */
export function focusQuestionTarget(
  questionId: string,
  options?: { isReview?: boolean },
): { container: HTMLElement | null; focused: HTMLElement | null } {
  const container = resolveQuestionContainer(questionId);
  if (!container) return { container: null, focused: null };

  const behavior: ScrollBehavior =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth";

  container.scrollIntoView({ behavior, block: "center", inline: "nearest" });

  const control = findFocusableQuestionControl(container, questionId, options);
  if (control) {
    control.focus({ preventScroll: true });
    // Ensure a horizontally-scrolled matrix cell or inline table input is also visible horizontally.
    if (control !== container && typeof control.scrollIntoView === "function") {
      control.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" });
    }
  }
  return { container, focused: control };
}

import type { ExamTextAnnotation } from "./exam-session";

const excluded = "input, textarea, select, option, [contenteditable=true], button, [role=radio], [role=checkbox], [draggable=true], [data-annotation-ui], [data-no-annotation]";
function isExcluded(element: Element | null) {
  const excludedAncestor = element?.closest(excluded);
  if (element?.closest("[data-annotation-bank-text]") && excludedAncestor?.matches("button[draggable]")) return false;
  return Boolean(excludedAncestor && (!element?.closest("[data-annotation-choice]") ||
    !excludedAncestor.matches("button[role=radio], button[role=checkbox]")));
}
const richBlocks = "p, li, h1, h2, h3, h4, h5, h6, pre, td, th, figcaption, dt, dd";

interface AnnotationBlock {
  element: HTMLElement;
  paragraphIndex: number;
  ordinal: number;
}

export function annotationBlocks(root: HTMLElement, rich: boolean): AnnotationBlock[] {
  const selector = rich ? richBlocks : "[data-annotatable]";
  const occurrences = new Map<string, number>();
  return Array.from(root.querySelectorAll<HTMLElement>(selector))
    .filter((element) => !isExcluded(element) && !element.querySelector(selector))
    .map((element, ordinal) => {
      const question = element.closest('[id^="question-card-"]')?.id ?? "";
      const text = textNodes(element).map((node) => node.data).join("");
      const key = `${question}:\u0000${text}`;
      const occurrence = occurrences.get(key) ?? 0;
      occurrences.set(key, occurrence + 1);
      // Stable when feedback, controls, or another paragraph is shown/hidden.
      let hash = 2166136261;
      for (const ch of `${key}:\u0000${occurrence}`) hash = Math.imul(hash ^ ch.codePointAt(0)!, 16777619);
      return { element, paragraphIndex: hash & 0x7fffffff, ordinal };
    });
}

export function textNodes(element: HTMLElement): Text[] {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => isExcluded(node.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  return nodes;
}

export function captureAnnotationChunks(blocks: AnnotationBlock[], selection: Range) {
  const selected = blocks;
  const endpointAllowed = (node: Node) => selected.some(({ element }) => element.contains(node)) &&
    !isExcluded(node instanceof Element ? node : node.parentElement);
  if (!endpointAllowed(selection.startContainer) || !endpointAllowed(selection.endContainer)) return [];
  return selected.flatMap(({ element, paragraphIndex }) => {
    if (!selection.intersectsNode(element)) return [];
    let startOffset = -1, endOffset = -1, offset = 0;
    const nodes = textNodes(element);
    for (const node of nodes) {
      if (selection.intersectsNode(node)) {
        const start = node === selection.startContainer ? selection.startOffset : 0;
        const end = node === selection.endContainer ? selection.endOffset : node.length;
        if (start < end) {
          if (startOffset < 0) startOffset = offset + start;
          endOffset = offset + end;
        }
      }
      offset += node.length;
    }
    const text = nodes.map((node) => node.data).join("").slice(startOffset, endOffset);
    return startOffset >= 0 && text.trim() ? [{ paragraphIndex, startOffset, endOffset, text }] : [];
  });
}

export function paintDomAnnotations(blocks: AnnotationBlock[], annotations: ExamTextAnnotation[]) {
  if (typeof Highlight === "undefined" || !CSS.highlights) return () => {};
  const painted: [Highlight, Range][] = [];
  const elementByIndex = new Map(blocks.map(({ element, paragraphIndex }) => [paragraphIndex, element]));
  for (const annotation of annotations) {
    const element = elementByIndex.get(annotation.paragraphIndex);
    if (!element) continue;
    element.dataset.annotationBlock = String(annotation.paragraphIndex);
    const nodes = textNodes(element);
    if (nodes.map((node) => node.data).join("").slice(annotation.startOffset, annotation.endOffset) !== annotation.text) continue;
    const range = document.createRange();
    let offset = 0, started = false;
    for (const node of nodes) {
      if (!started && annotation.startOffset < offset + node.length) {
        range.setStart(node, annotation.startOffset - offset);
        started = true;
      }
      if (started && annotation.endOffset <= offset + node.length) {
        range.setEnd(node, annotation.endOffset - offset);
        break;
      }
      offset += node.length;
    }
    if (!started || range.collapsed) continue;
    const key = `onielts-${annotation.color}`;
    const highlight = CSS.highlights.get(key) ?? new Highlight();
    highlight.add(range);
    CSS.highlights.set(key, highlight);
    painted.push([highlight, range]);
  }
  return () => painted.forEach(([highlight, range]) => highlight.delete(range));
}

"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Minus, Plus, RotateCcw, X, ZoomIn } from "lucide-react";
import type { QuestionGroupDiagram } from "@/lib/types";
import { INITIAL_DIAGRAM_VIEW, panDiagram, zoomDiagram, type DiagramPoint } from "@/lib/diagram-geometry";
import { TestDiagramSvg } from "../test-diagram-svg";

export function DiagramArtwork({ diagram }: { diagram: QuestionGroupDiagram }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const alt = diagram.alt?.trim() || diagram.label?.trim() || "Diagram";
  const imageUrl = diagram.imageUrl?.trim();
  if (imageUrl && failedUrl !== imageUrl) {
    // Arbitrary CMS media URLs and SVGs are rendered at their intrinsic aspect ratio.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={alt}
        draggable={false}
        loading="lazy"
        decoding="async"
        onError={() => setFailedUrl(imageUrl)}
        className="block max-w-full select-none"
      />
    );
  }
  if (imageUrl && failedUrl === imageUrl) {
    return (
      <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
        {alt}
      </div>
    );
  }
  return diagram.svgType ? (
    <span role="img" aria-label={alt} className="block w-full min-w-0">
      <TestDiagramSvg type={diagram.svgType} />
    </span>
  ) : null;
}

function gesture(points: DiagramPoint[]) {
  const [a, b] = points;
  if (!a) return undefined;
  if (!b) return { center: a, distance: 0 };
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

interface DiagramViewerProps {
  diagram: QuestionGroupDiagram;
  isEn: boolean;
  renderHotspot?: (spot: NonNullable<QuestionGroupDiagram["hotspots"]>[number]) => ReactNode;
}

export function DiagramViewer({ diagram, isEn, renderHotspot }: DiagramViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pointers = useRef(new Map<number, DiagramPoint>());
  const [view, setView] = useState(INITIAL_DIAGRAM_VIEW);
  const [showHotspots, setShowHotspots] = useState(true);
  const hasHotspots = Boolean(renderHotspot && diagram.hotspots?.length);
  const words = isEn
    ? { open: "Enlarge diagram", plus: "Zoom in", minus: "Zoom out", reset: "Reset zoom", close: "Close diagram", hot: "Answers on the diagram" }
    : { open: "Phóng to sơ đồ", plus: "Phóng to", minus: "Thu nhỏ", reset: "Đặt lại kích thước", close: "Đóng sơ đồ", hot: "Ô trả lời trên sơ đồ" };

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest("[data-diagram-hotspot]")) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const previous = gesture([...pointers.current.values()]);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const next = gesture([...pointers.current.values()]);
    if (!previous || !next) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const delta = { x: next.center.x - previous.center.x, y: next.center.y - previous.center.y };
    setView((old) => {
      const panned = panDiagram(old, delta);
      if (!previous.distance || !next.distance) return panned;
      return zoomDiagram(panned, old.scale * next.distance / previous.distance, {
        x: next.center.x - bounds.left - bounds.width / 2,
        y: next.center.y - bounds.top - bounds.height / 2,
      });
    });
  }

  function scene(enlarge: boolean) {
    return (
      <div className={`relative mx-auto grid max-w-full ${diagram.imageUrl?.trim() ? "w-fit" : "w-full"}`}
        style={!enlarge && !diagram.imageUrl?.trim() ? {
          maxWidth: `min(100%, ${diagram.svgType === "museum_floor" ? 119 : 162}dvh)`,
        } : undefined}>
        {enlarge ? (
          <button type="button" aria-label={`${words.open}: ${diagram.alt || diagram.label || (isEn ? "Diagram" : "Sơ đồ")}`} onClick={() => dialog.current?.showModal()}
            className="block cursor-zoom-in rounded text-left focus-visible:outline-2 focus-visible:outline-emerald-500">
            <DiagramArtwork diagram={diagram} />
            <ZoomIn aria-hidden="true" className="pointer-events-none absolute right-2 top-2 h-8 w-8 rounded bg-white p-1.5 text-slate-900 shadow" />
          </button>
        ) : <DiagramArtwork diagram={diagram} />}
        {showHotspots && diagram.hotspots?.map((spot, index) => (
          <div key={`${spot.questionId ?? spot.questionNumber}-${index}`} data-diagram-hotspot
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2 focus-within:z-20"
            style={{ left: `${spot.xPercent}%`, top: `${spot.yPercent}%` }}>
            {renderHotspot?.(spot)}
          </div>
        ))}
      </div>
    );
  }

  return (
    <figure className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      {diagram.label && <p className="font-semibold">{diagram.label}</p>}
      {scene(true)}
      {diagram.caption && <figcaption className="text-sm text-slate-600 dark:text-slate-300">{diagram.caption}</figcaption>}
      {hasHotspots && (
        <button type="button" aria-pressed={showHotspots} onClick={() => setShowHotspots((old) => !old)}
          className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 cursor-pointer">
          {showHotspots ? "✓ " : ""}{words.hot}
        </button>
      )}
      <dialog ref={dialog} aria-label={diagram.label || words.open}
        onClose={() => { pointers.current.clear(); setView(INITIAL_DIAGRAM_VIEW); }}
        className="fixed inset-0 m-auto w-[min(96vw,70rem)] max-w-none rounded-xl bg-white p-3 text-slate-900 backdrop:bg-black/80 dark:bg-slate-900 dark:text-white">
        <div className="mb-3 flex items-center gap-2 [&_button]:min-h-9 [&_button]:min-w-9 [&_button]:rounded [&_button]:hover:bg-slate-200 [&_button]:dark:hover:bg-slate-700">
          <button type="button" title={words.minus} aria-label={words.minus} onClick={() => setView((old) => zoomDiagram(old, old.scale / 1.25))}><Minus /></button>
          <button type="button" title={words.plus} aria-label={words.plus} onClick={() => setView((old) => zoomDiagram(old, old.scale * 1.25))}><Plus /></button>
          <button type="button" title={words.reset} aria-label={words.reset} onClick={() => setView(INITIAL_DIAGRAM_VIEW)}><RotateCcw /></button>
          {hasHotspots && <button type="button" aria-pressed={showHotspots} onClick={() => setShowHotspots((old) => !old)} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 cursor-pointer">{words.hot}</button>}
          <button type="button" title={words.close} aria-label={words.close} onClick={() => dialog.current?.close()} className="ml-auto"><X /></button>
        </div>
        <div className="grid h-[68dvh] touch-none place-items-center overflow-hidden rounded bg-slate-100 dark:bg-slate-950"
          role="group" aria-label={diagram.alt || diagram.label || words.open} tabIndex={0}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            const delta = {
              x: event.key === "ArrowLeft" ? -30 : event.key === "ArrowRight" ? 30 : 0,
              y: event.key === "ArrowUp" ? -30 : event.key === "ArrowDown" ? 30 : 0,
            };
            if (!delta.x && !delta.y) return;
            event.preventDefault();
            setView((old) => panDiagram(old, delta));
          }}
          onPointerDown={start} onPointerMove={move}
          onLostPointerCapture={(event) => pointers.current.delete(event.pointerId)}
          onPointerCancel={(event) => pointers.current.delete(event.pointerId)}>
          <div className="grid w-full max-w-full place-items-center [&_img]:max-h-[64dvh] [&_img]:w-auto"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
            {scene(false)}
          </div>
        </div>
      </dialog>
    </figure>
  );
}

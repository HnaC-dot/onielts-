export interface DiagramPoint {
  x: number;
  y: number;
}

export interface DiagramView extends DiagramPoint {
  scale: number;
}

export const INITIAL_DIAGRAM_VIEW: DiagramView = { x: 0, y: 0, scale: 1 };

export function zoomDiagram(view: DiagramView, scale: number, anchor: DiagramPoint = { x: 0, y: 0 }): DiagramView {
  const nextScale = Math.min(5, Math.max(1, scale));
  if (nextScale === 1) return INITIAL_DIAGRAM_VIEW;
  const ratio = nextScale / view.scale;
  return {
    scale: nextScale,
    x: anchor.x + (view.x - anchor.x) * ratio,
    y: anchor.y + (view.y - anchor.y) * ratio,
  };
}

export function panDiagram(view: DiagramView, delta: DiagramPoint): DiagramView {
  return view.scale === 1 ? view : { ...view, x: view.x + delta.x, y: view.y + delta.y };
}

export function diagramHotspotPosition(
  point: DiagramPoint,
  bounds: Pick<DOMRect, "left" | "top" | "width" | "height">
) {
  const percent = (offset: number, size: number) =>
    size > 0 ? Math.round(Math.min(100, Math.max(0, (offset / size) * 100)) * 10) / 10 : 0;
  return {
    xPercent: percent(point.x - bounds.left, bounds.width),
    yPercent: percent(point.y - bounds.top, bounds.height),
  };
}

"use client";

import { useState, type PointerEvent } from "react";
import { DiagramArtwork } from "@/components/exam/diagram-viewer";
import { Button } from "@/components/ui/button";
import { diagramHotspotPosition } from "@/lib/diagram-geometry";
import { hasDiagramSource, isDiagramGroup } from "@/lib/test-groups";
import type { QuestionGroup, QuestionGroupDiagram, TestQuestion } from "@/lib/types";
import { MediaPickerModal } from "./media-picker-modal";
import { useAdminToast } from "./toast-provider";

const fieldClass = "w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1.5 dark:border-slate-700";

export function GroupDiagramEditor({ group, questions, onChange }: {
  group: QuestionGroup;
  questions: TestQuestion[];
  onChange: (diagram: QuestionGroupDiagram | undefined) => void;
}) {
  const toast = useAdminToast();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const diagram = group.diagram;
  const selected = questions.find((q) => q.id === selectedId) ?? questions[0];
  if (!diagram && !isDiagramGroup(group)) {
    return <Button type="button" variant="outline" size="sm" onClick={() => onChange({})}>Thêm sơ đồ / bản đồ</Button>;
  }
  const value = diagram ?? {};
  const spots = value.hotspots ?? [];
  const belongsTo = (spot: (typeof spots)[number], question: TestQuestion) =>
    spot.questionId ? spot.questionId === question.id : spot.questionNumber === question.number;
  const selectedSpot = selected && spots.find((spot) => belongsTo(spot, selected));

  const update = (patch: Partial<QuestionGroupDiagram>) => onChange({ ...value, ...patch });
  function place(question: TestQuestion, coordinates: { xPercent: number; yPercent: number }, markerLabel?: string) {
    const prior = spots.find((spot) => belongsTo(spot, question));
    const next = { ...prior, ...coordinates, questionNumber: question.number, questionId: question.id,
      markerLabel: markerLabel ?? prior?.markerLabel };
    update({ hotspots: [...spots.filter((spot) => !belongsTo(spot, question)), next] });
  }

  function position(event: PointerEvent<HTMLDivElement>) {
    if (!selected) return;
    place(selected, diagramHotspotPosition({ x: event.clientX, y: event.clientY },
      event.currentTarget.getBoundingClientRect()));
  }

  return <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
    <legend className="px-1 font-bold">Sơ đồ / Bản đồ</legend>
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>Chọn ảnh / SVG</Button>
      {diagram && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(undefined)}>Gỡ sơ đồ</Button>}
    </div>
    <div className="grid gap-2 md:grid-cols-2">
      <label>URL ảnh / SVG
        <input className={fieldClass} value={value.imageUrl ?? ""} maxLength={1000}
          onChange={(e) => update({ imageUrl: e.target.value, svgType: undefined })} />
      </label>
      <label>SVG mẫu
        <select className={fieldClass} value={value.svgType ?? ""} onChange={(e) => {
          const svgType = e.target.value as QuestionGroupDiagram["svgType"];
          update({ svgType: svgType || undefined, ...(svgType ? { imageUrl: undefined } : {}) });
        }}>
          <option value="">Chọn mẫu</option>
          <option value="campus_map">Campus Map</option>
          <option value="water_cycle">Water Cycle</option>
          <option value="museum_floor">Museum Floor</option>
        </select>
      </label>
      <label>Tiêu đề
        <input className={fieldClass} value={value.label ?? ""} maxLength={200} onChange={(e) => update({ label: e.target.value })} />
      </label>
      <label>Mô tả thay thế (alt)
        <input className={fieldClass} value={value.alt ?? ""} maxLength={1000} onChange={(e) => update({ alt: e.target.value })} />
      </label>
      <label className="md:col-span-2">Chú thích
        <input className={fieldClass} value={value.caption ?? ""} maxLength={2000} onChange={(e) => update({ caption: e.target.value })} />
      </label>
    </div>
    {hasDiagramSource(diagram) && <>
      <div className="space-y-2">
        {value.label && <p className="font-semibold">{value.label}</p>}
        <div className={`relative max-w-full touch-none ${value.imageUrl ? "w-fit" : "w-full"} ${selected ? "cursor-crosshair" : ""}`}
          onPointerDown={(event) => {
            if (!selected || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            position(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) position(event);
          }}>
          <DiagramArtwork diagram={value} />
          {spots.map((spot) => (
            <span key={spot.questionId ?? spot.questionNumber}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-700 px-2 py-1 font-bold text-white"
              style={{ left: `${spot.xPercent}%`, top: `${spot.yPercent}%` }}>
              {spot.markerLabel || spot.questionNumber}
            </span>
          ))}
        </div>
        {value.caption && <p>{value.caption}</p>}
      </div>
      {selected && <div className="flex flex-wrap items-end gap-2">
        <label>Đặt điểm cho câu
          <select className={fieldClass} value={selected.id} onChange={(e) => setSelectedId(e.target.value)}>
            {questions.map((q) => <option key={q.id} value={q.id}>{q.number}</option>)}
          </select>
        </label>
        {(["xPercent", "yPercent"] as const).map((axis) => (
          <label key={axis} className="w-20">{axis === "xPercent" ? "X (%)" : "Y (%)"}
            <input className={fieldClass} type="number" min={0} max={100} step={0.1}
              value={selectedSpot?.[axis] ?? ""}
              onChange={(e) => {
                if (!Number.isFinite(e.target.valueAsNumber)) return;
                place(selected, {
                  xPercent: selectedSpot?.xPercent ?? 50,
                  yPercent: selectedSpot?.yPercent ?? 50,
                  [axis]: Math.max(0, Math.min(100, e.target.valueAsNumber)),
                });
              }} />
          </label>
        ))}
        {selectedSpot && <>
          <label>Nhãn điểm
            <input className={fieldClass} value={selectedSpot.markerLabel ?? ""} maxLength={80}
              onChange={(e) => place(selected, selectedSpot, e.target.value)} />
          </label>
          <Button type="button" size="sm" variant="ghost"
            onClick={() => update({ hotspots: spots.filter((spot) => !belongsTo(spot, selected)) })}>Xóa điểm</Button>
        </>}
        <p className="w-full text-slate-600 dark:text-slate-300">Bấm hoặc kéo trên ảnh để đặt vị trí ô trả lời.</p>
      </div>}
    </>}
    <MediaPickerModal open={pickerOpen} onClose={() => setPickerOpen(false)} defaultFolder="tests"
      title="Chọn ảnh hoặc SVG cho nhóm câu hỏi" onSelect={(asset) => {
        if (!asset.mime_type.startsWith("image/")) {
          toast.error("Hãy chọn ảnh hoặc SVG.");
          return;
        }
        update({ imageUrl: asset.public_url, svgType: undefined, alt: value.alt || asset.alt_text || "" });
      }} />
  </fieldset>;
}

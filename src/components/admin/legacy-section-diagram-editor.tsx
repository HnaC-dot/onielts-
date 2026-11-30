"use client";

import { useState } from "react";
import { DiagramArtwork } from "@/components/exam/diagram-viewer";
import { Button } from "@/components/ui/button";
import { moveLegacySectionDiagram } from "@/lib/test-cms-shared";
import { getLegacySectionDiagram, hasDiagramSource, isDiagramGroup, normalizeSectionToGroups } from "@/lib/test-groups";
import type { TestSection } from "@/lib/types";
import { ConfirmDialog } from "./confirm-dialog";

export function LegacySectionDiagramEditor({ section, onUpdate }: {
  section: TestSection;
  onUpdate: (patch: Partial<TestSection>) => void;
}) {
  const [selected, setSelected] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [migration, setMigration] = useState<ReturnType<typeof moveLegacySectionDiagram>>(null);
  const diagram = getLegacySectionDiagram(section);
  const targets = normalizeSectionToGroups(section).filter((group) => !hasDiagramSource(group.diagram));
  const target = targets.find((group) => group.id === selected) ?? targets.find(isDiagramGroup) ?? targets[0];
  const canUndo = migration && section.groups === migration.moved.groups && section.questions === migration.moved.questions;
  if (!diagram && !canUndo) return null;

  return <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
    <p className="font-bold">Sơ đồ cũ (cấp Passage)</p>
    {diagram && <>
      <DiagramArtwork diagram={diagram} />
      <label className="block">Nhóm nhận sơ đồ
        <select className="block w-full rounded border p-1.5" value={target?.id ?? ""}
          onChange={(event) => setSelected(event.target.value)}>
          {!target && <option value="">Cần nhóm chưa có sơ đồ</option>}
          {targets.map((group) => <option key={group.id} value={group.id}>
            Câu {group.questionRange.start}–{group.questionRange.end}{group.title ? ` · ${group.title}` : ""}
          </option>)}
        </select>
      </label>
      <Button type="button" size="sm" variant="outline" disabled={!target} onClick={() => setConfirm(true)}>
        Chuyển vào nhóm câu hỏi
      </Button>
    </>}
    {canUndo && <Button type="button" size="sm" variant="outline" onClick={() => {
      const { groups, questions, diagramLabel, diagramSvgType, diagramImageUrl } = migration.undo;
      onUpdate({ groups, questions, diagramLabel, diagramSvgType, diagramImageUrl });
      setMigration(null);
    }}>Hoàn tác</Button>}
    <ConfirmDialog open={confirm} title="Chuyển sơ đồ vào nhóm câu hỏi"
      description="Sơ đồ sẽ được lưu trong nhóm đã chọn. Bạn có thể hoàn tác ngay sau khi chuyển."
      confirmLabel="Chuyển sơ đồ" destructive={false} onCancel={() => setConfirm(false)}
      onConfirm={() => {
        if (!target) return;
        const result = moveLegacySectionDiagram(section, target.id);
        if (result) {
          onUpdate(result.moved);
          setMigration(result);
        }
        setConfirm(false);
      }} />
  </div>;
}

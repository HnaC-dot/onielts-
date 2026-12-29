"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  Loader2,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import {
  MISTAKE_MASTERY_THRESHOLD,
  type MistakeNotebookItem,
  type MistakeNotebookPayload,
} from "@/lib/mistake-notebook";
import { getQuestionTypeLabel } from "@/lib/progress-shared";
import { reportMascotAnswer } from "@/lib/mascot-activity";
import { ExplanationMarkdown } from "./exam/explanation-markdown";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button, buttonVariants } from "./ui/button";
import {
  PublicBreadcrumb,
  PublicPageHeader,
  PublicPageShell,
} from "./public/page-shell";

interface DrillCheckFeedback {
  isCorrect: boolean;
  acceptedAnswers: string[];
  explanationVi: string;
  explanationEn: string;
  sectionRef?: string;
  consecutiveCorrect: number;
  wrongCount: number;
  isMastered: boolean;
}

function cleanPrompt(prompt: string): string {
  return prompt.replace(/\{\{\s*(\d+)\s*\}\}/g, "______").trim();
}

export function MistakeNotebookClient({
  initialData,
  isEn,
}: {
  initialData: MistakeNotebookPayload;
  isEn: boolean;
}) {
  const [items, setItems] = useState<MistakeNotebookItem[]>(initialData.items);
  const [viewMode, setViewMode] = useState<"drill" | "list">(
    initialData.activeCount > 0 ? "drill" : "list"
  );
  const [statusFilter, setStatusFilter] = useState<"active" | "mastered" | "all">("active");
  const [skillFilter, setSkillFilter] = useState<"all" | "reading" | "listening">("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  // Drill mode state
  const [drillQueueKeys, setDrillQueueKeys] = useState<string[]>(() =>
    initialData.items.filter((i) => !i.isMastered).map((i) => i.key)
  );
  const [drillIndex, setDrillIndex] = useState(0);
  const [answerInput, setAnswerInput] = useState("");
  const [checking, setChecking] = useState(false);
  const [drillError, setDrillError] = useState("");
  const [feedback, setFeedback] = useState<DrillCheckFeedback | null>(null);
  const [showContext, setShowContext] = useState(false);
  const [explainLang, setExplainLang] = useState<"vi" | "en">(isEn ? "en" : "vi");

  // List view expanded cards
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const activeItems = useMemo(() => items.filter((i) => !i.isMastered), [items]);
  const masteredItems = useMemo(() => items.filter((i) => i.isMastered), [items]);

  const itemByKey = useMemo(
    () => new Map(items.map((item) => [item.key, item])),
    [items]
  );

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) set.add(String(item.questionType));
    return [...set];
  }, [items]);

  const filteredListItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === "active" && item.isMastered) return false;
      if (statusFilter === "mastered" && !item.isMastered) return false;
      if (skillFilter !== "all" && item.skill !== skillFilter) return false;
      if (typeFilter !== "all" && String(item.questionType) !== typeFilter) return false;
      return true;
    });
  }, [items, statusFilter, skillFilter, typeFilter]);

  const currentDrillKey = drillQueueKeys[drillIndex] ?? null;
  const currentDrillItem = currentDrillKey ? itemByKey.get(currentDrillKey) ?? null : null;

  const startCustomDrill = (targetKeys: string[]) => {
    setDrillQueueKeys(targetKeys);
    setDrillIndex(0);
    setAnswerInput("");
    setFeedback(null);
    setDrillError("");
    setShowContext(false);
    setViewMode("drill");
  };

  const handleCheckAnswer = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!currentDrillItem || checking) return;
    if (!answerInput.trim()) {
      setDrillError(
        isEn
          ? "Please enter or select an answer first."
          : "Hãy chọn hoặc gõ đáp án trước khi kiểm tra."
      );
      return;
    }

    setChecking(true);
    setDrillError("");
    try {
      const res = await fetch("/api/progress/mistakes/drill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testId: currentDrillItem.testId,
          questionId: currentDrillItem.questionId,
          userAnswer: answerInput.trim(),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as Partial<DrillCheckFeedback> & {
        ok?: boolean;
        error?: string;
        masteredAt?: string | null;
      };
      if (!res.ok || !payload.ok) {
        setDrillError(
          payload.error ||
            (isEn ? "Could not grade your answer." : "Chưa chấm được đáp án. Vui lòng thử lại.")
        );
        return;
      }

      const nextFeedback: DrillCheckFeedback = {
        isCorrect: Boolean(payload.isCorrect),
        acceptedAnswers: payload.acceptedAnswers ?? currentDrillItem.acceptedAnswers,
        explanationVi: payload.explanationVi ?? currentDrillItem.explanationVi,
        explanationEn: payload.explanationEn ?? currentDrillItem.explanationEn,
        sectionRef: payload.sectionRef ?? currentDrillItem.sectionRef,
        consecutiveCorrect: Number(payload.consecutiveCorrect ?? 0),
        wrongCount: Number(payload.wrongCount ?? currentDrillItem.wrongCount),
        isMastered: Boolean(payload.isMastered),
      };
      setFeedback(nextFeedback);
      reportMascotAnswer(payload.isCorrect);

      setItems((prev) =>
        prev.map((item) =>
          item.key === currentDrillItem.key
            ? {
                ...item,
                lastUserAnswer: answerInput.trim(),
                consecutiveCorrect: nextFeedback.consecutiveCorrect,
                wrongCount: nextFeedback.wrongCount,
                isMastered: nextFeedback.isMastered,
                masteredAt: payload.masteredAt ?? (nextFeedback.isMastered ? new Date().toISOString() : null),
              }
            : item
        )
      );
    } catch {
      setDrillError(
        isEn
          ? "Network error while checking answer."
          : "Lỗi kết nối mạng khi kiểm tra đáp án."
      );
    } finally {
      setChecking(false);
    }
  };

  const handleNextDrill = () => {
    setFeedback(null);
    setAnswerInput("");
    setDrillError("");
    setShowContext(false);
    setDrillIndex((prev) => prev + 1);
  };

  const activeExplanation = feedback
    ? explainLang === "en" && feedback.explanationEn.trim()
      ? feedback.explanationEn
      : feedback.explanationVi || feedback.explanationEn
    : "";

  return (
    <PublicPageShell width="medium" pattern="workspace">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Learning Progress" : "Tiến độ học tập", href: "/progress" },
          { label: isEn ? "Mistake Notebook" : "Sổ tay lỗi sai" },
        ]}
      />

      <PublicPageHeader
        title={isEn ? "Mistake Notebook & Wrong-Question Drill" : "Sổ tay lỗi sai & Luyện lại câu sai"}
        description={
          isEn
            ? `Answer a missed question correctly ${MISTAKE_MASTERY_THRESHOLD} times in a row to mark it Mastered.`
            : `Trả lời đúng ${MISTAKE_MASTERY_THRESHOLD} lần liên tiếp để đánh dấu Đã thuộc và xóa bẫy IELTS khỏi danh sách ôn.`
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
        actions={
          <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => {
                if (drillQueueKeys.length === 0 && activeItems.length > 0) {
                  startCustomDrill(activeItems.map((i) => i.key));
                } else {
                  setViewMode("drill");
                }
              }}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer tabular-nums ${
                viewMode === "drill"
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn ? "Drill Mistakes" : "Luyện lại lỗi sai"} ({activeItems.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer tabular-nums ${
                viewMode === "list"
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn ? "All Mistakes" : "Danh sách"} ({items.length})
            </button>
          </div>
        }
      />

      {/* Compact Metric Strip */}
      <Card className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800">
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">
            {isEn ? "Needs Review" : "Cần ôn lại"}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
            {activeItems.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">
            {isEn ? "Mastered (2×)" : "Đã thuộc (2× đúng)"}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {masteredItems.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">
            {isEn ? "Total Tracked" : "Tổng lỗi ghi nhận"}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {items.length}
          </p>
        </div>
      </Card>

      {/* Empty state */}
      {items.length === 0 ? (
        <Card className="p-10 text-center space-y-4">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {isEn ? "No mistakes recorded yet!" : "Chưa có câu sai nào được ghi nhận!"}
            </h2>
            <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-slate-400">
              {isEn
                ? "Complete a Reading or Listening test first — any missed questions will automatically appear here for focused re-drilling."
                : "Hãy hoàn thành một đề Reading hoặc Listening — mọi câu làm sai sẽ tự động được gom vào đây để bạn ôn lại cho tới khi thuộc hẳn."}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/tests/reading" className={buttonVariants()}>
              {isEn ? "Practice Reading" : "Luyện IELTS Reading"}
            </Link>
            <Link
              href="/tests/listening"
              className={buttonVariants({ variant: "outline" })}
            >
              {isEn ? "Practice Listening" : "Luyện IELTS Listening"}
            </Link>
          </div>
        </Card>
      ) : viewMode === "drill" ? (
        currentDrillItem ? (
          <Card className="p-5 sm:p-7 space-y-5">
            {/* Drill Top Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="gap-1">
                  {currentDrillItem.skill === "reading" ? (
                    <BookOpen className="h-3 w-3" />
                  ) : (
                    <Headphones className="h-3 w-3" />
                  )}
                  {currentDrillItem.skill === "reading" ? "Reading" : "Listening"}
                </Badge>
                <Badge variant="secondary">
                  {getQuestionTypeLabel(String(currentDrillItem.questionType), isEn)}
                </Badge>
                <Badge variant="amber">
                  {isEn ? `Question ${currentDrillItem.questionNumber}` : `Câu ${currentDrillItem.questionNumber}`}
                </Badge>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-500">
                <span>
                  {Math.min(drillIndex + 1, drillQueueKeys.length)} / {drillQueueKeys.length}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {isEn ? "Mastery" : "Độ thuộc"}:{" "}
                  {Math.min(currentDrillItem.consecutiveCorrect, MISTAKE_MASTERY_THRESHOLD)}/
                  {MISTAKE_MASTERY_THRESHOLD}
                </span>
              </div>
            </div>

            {/* Source info */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {isEn ? currentDrillItem.testTitleEn : currentDrillItem.testTitleVi} ·{" "}
                {currentDrillItem.sectionTitle}
              </span>
              <Link
                href={`/tests/${currentDrillItem.testSlug}`}
                className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                {isEn ? "Open full test →" : "Mở lại đề đầy đủ →"}
              </Link>
            </div>

            {/* Optional Context Snippet or Audio */}
            {(currentDrillItem.passageSnippet || currentDrillItem.audioUrl) && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <button
                  type="button"
                  onClick={() => setShowContext((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <span>
                    {currentDrillItem.skill === "reading"
                      ? isEn
                        ? "View relevant passage excerpt"
                        : "Xem đoạn ngữ cảnh trong bài đọc"
                      : isEn
                      ? "Listen to section audio"
                      : "Nghe lại audio của phần này"}
                  </span>
                  {showContext ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {showContext && (
                  <div className="mt-2.5 border-t border-slate-200 pt-2.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:text-slate-300">
                    {currentDrillItem.passageSnippet && (
                      <p className="whitespace-pre-line">{currentDrillItem.passageSnippet}</p>
                    )}
                    {currentDrillItem.audioUrl && (
                      <audio
                        controls
                        preload="metadata"
                        src={currentDrillItem.audioUrl}
                        className="mt-1 w-full"
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Instruction & Question Prompt */}
            <div className="space-y-2">
              {currentDrillItem.sectionInstruction && (
                <p className="text-xs italic text-slate-500 dark:text-slate-400">
                  {currentDrillItem.sectionInstruction}
                </p>
              )}
              <p className="text-base font-bold leading-relaxed text-slate-900 dark:text-white">
                {cleanPrompt(currentDrillItem.prompt)}
              </p>
            </div>

            {/* Interactive Answer Input */}
            <form onSubmit={handleCheckAnswer} className="space-y-4">
              {currentDrillItem.options.length > 0 ? (
                <div className="grid gap-2">
                  {currentDrillItem.options.map((opt) => {
                    const selected = answerInput === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => {
                          setAnswerInput(opt);
                          setDrillError("");
                        }}
                        className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition cursor-pointer disabled:cursor-default ${
                          selected
                            ? "border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100"
                            : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                            selected
                              ? "border-emerald-600 bg-emerald-600"
                              : "border-slate-300 dark:border-slate-600"
                          }`}
                        >
                          {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  value={answerInput}
                  disabled={Boolean(feedback)}
                  onChange={(e) => {
                    setAnswerInput(e.target.value);
                    setDrillError("");
                  }}
                  placeholder={
                    isEn
                      ? "Type your answer here..."
                      : "Gõ đáp án của bạn vào đây..."
                  }
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              )}

              {drillError && (
                <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
                  {drillError}
                </p>
              )}

              {!feedback ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleNextDrill}
                  >
                    {isEn ? "Skip for now" : "Bỏ qua câu này"}
                  </Button>
                  <Button type="submit" disabled={checking}>
                    {checking ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    {isEn ? "Check answer" : "Kiểm tra đáp án"}
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div
                    className={`rounded-2xl border p-4 space-y-2 ${
                      feedback.isCorrect
                        ? "border-emerald-200 bg-emerald-50/80 dark:border-emerald-900 dark:bg-emerald-950/40"
                        : "border-red-200 bg-red-50/80 dark:border-red-900 dark:bg-red-950/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                          feedback.isCorrect
                            ? "text-emerald-800 dark:text-emerald-300"
                            : "text-red-800 dark:text-red-300"
                        }`}
                      >
                        {feedback.isCorrect ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <X className="h-4 w-4" />
                        )}
                        {feedback.isCorrect
                          ? feedback.isMastered
                            ? isEn
                              ? "Mastered! (2/2 correct in a row)"
                              : "Đã thuộc! (Đúng 2/2 lần liên tiếp)"
                            : isEn
                            ? `Correct! (${feedback.consecutiveCorrect}/${MISTAKE_MASTERY_THRESHOLD} toward mastery)`
                            : `Chính xác! (${feedback.consecutiveCorrect}/${MISTAKE_MASTERY_THRESHOLD} lần để thuộc hẳn)`
                          : isEn
                          ? "Not quite yet — streak reset to 0/2"
                          : "Chưa đúng — chuỗi đúng đặt lại 0/2 để ôn tiếp"}
                      </span>

                      {feedback.explanationVi.trim() && feedback.explanationEn.trim() && (
                        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() => setExplainLang("vi")}
                            className={`rounded-md px-2 py-0.5 cursor-pointer ${
                              explainLang === "vi"
                                ? "bg-emerald-600 text-white"
                                : "text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            VI
                          </button>
                          <button
                            type="button"
                            onClick={() => setExplainLang("en")}
                            className={`rounded-md px-2 py-0.5 cursor-pointer ${
                              explainLang === "en"
                                ? "bg-emerald-600 text-white"
                                : "text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            EN
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {isEn ? "Accepted answer: " : "Đáp án đúng: "}
                      <span className="font-extrabold text-emerald-700 dark:text-emerald-300">
                        {feedback.acceptedAnswers.join(" / ")}
                      </span>
                    </p>

                    {activeExplanation && (
                      <div className="pt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        <ExplanationMarkdown content={activeExplanation} />
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <Button type="button" onClick={handleNextDrill}>
                      {drillIndex + 1 < drillQueueKeys.length
                        ? isEn
                          ? "Next mistake"
                          : "Câu tiếp theo"
                        : isEn
                        ? "Finish drill session"
                        : "Hoàn thành phiên ôn"}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </Card>
        ) : (
          <Card className="p-8 text-center space-y-4">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {isEn
                ? "Great job! You finished this drill round."
                : "Tuyệt vời! Bạn đã hoàn thành lượt ôn tập này."}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {activeItems.length > 0
                ? isEn
                  ? `${activeItems.length} mistakes still need another correct round to reach 2/2 mastery.`
                  : `Còn ${activeItems.length} câu cần thêm 1 lần làm đúng nữa để đạt mốc Đã thuộc 2/2.`
                : isEn
                ? "Every recorded mistake has been mastered!"
                : "Bạn đã chinh phục toàn bộ các câu sai trong sổ tay!"}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {activeItems.length > 0 && (
                <Button
                  type="button"
                  onClick={() => startCustomDrill(activeItems.map((i) => i.key))}
                >
                  <RotateCcw className="h-4 w-4" />
                  {isEn ? "Drill remaining mistakes" : "Ôn tiếp các câu chưa thuộc"}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setViewMode("list")}
              >
                {isEn ? "View full list" : "Xem toàn bộ danh sách"}
              </Button>
            </div>
          </Card>
        )
      ) : (
        /* List View */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "active", vi: `Cần ôn (${activeItems.length})`, en: `Active (${activeItems.length})` },
                  { id: "mastered", vi: `Đã thuộc (${masteredItems.length})`, en: `Mastered (${masteredItems.length})` },
                  { id: "all", vi: `Tất cả (${items.length})`, en: `All (${items.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    statusFilter === tab.id
                      ? "bg-emerald-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {isEn ? tab.en : tab.vi}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={skillFilter}
                onChange={(e) =>
                  setSkillFilter(e.target.value as "all" | "reading" | "listening")
                }
                aria-label={isEn ? "Filter by skill" : "Lọc theo kỹ năng"}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="all">{isEn ? "All skills" : "Tất cả kỹ năng"}</option>
                <option value="reading">Reading</option>
                <option value="listening">Listening</option>
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label={isEn ? "Filter by question type" : "Lọc theo dạng câu hỏi"}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="all">{isEn ? "All question types" : "Tất cả dạng câu"}</option>
                {availableTypes.map((t) => (
                  <option key={t} value={t}>
                    {getQuestionTypeLabel(t, isEn)}
                  </option>
                ))}
              </select>
              {filteredListItems.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    startCustomDrill(filteredListItems.map((item) => item.key))
                  }
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isEn ? "Drill filtered" : "Ôn nhóm này"} ({filteredListItems.length})
                </Button>
              )}
            </div>
          </div>

          {filteredListItems.length === 0 ? (
            <Card className="p-8 text-center text-sm text-slate-500">
              {isEn
                ? "No mistakes match these filters."
                : "Không có câu sai nào khớp bộ lọc hiện tại."}
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredListItems.map((item) => {
                const isOpen = Boolean(expandedKeys[item.key]);
                return (
                  <Card key={item.key} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={item.isMastered ? "default" : "amber"}>
                          {item.isMastered
                            ? isEn
                              ? "Mastered"
                              : "Đã thuộc"
                            : `${item.consecutiveCorrect}/${MISTAKE_MASTERY_THRESHOLD}`}
                        </Badge>
                        <Badge variant="secondary">
                          {item.skill === "reading" ? "Reading" : "Listening"} ·{" "}
                          {isEn ? `Q${item.questionNumber}` : `Câu ${item.questionNumber}`}
                        </Badge>
                        <Badge variant="outline">
                          {getQuestionTypeLabel(String(item.questionType), isEn)}
                        </Badge>
                        <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                          {isEn ? `Missed ${item.wrongCount}×` : `Sai ${item.wrongCount} lần`}
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => startCustomDrill([item.key])}
                      >
                        {isEn ? "Drill" : "Luyện câu này"}
                      </Button>
                    </div>

                    <p className="text-xs font-medium text-slate-500">
                      {isEn ? item.testTitleEn : item.testTitleVi} · {item.sectionTitle}
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {cleanPrompt(item.prompt)}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600 dark:text-slate-400">
                        {isEn ? "Your last answer: " : "Bạn từng điền: "}
                        <strong className="text-red-600 dark:text-red-400">
                          {item.lastUserAnswer || (isEn ? "(Blank)" : "(Bỏ trống)")}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedKeys((prev) => ({
                            ...prev,
                            [item.key]: !prev[item.key],
                          }))
                        }
                        className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                      >
                        {isOpen
                          ? isEn
                            ? "Hide answer & explanation ▲"
                            : "Ẩn đáp án & giải thích ▲"
                          : isEn
                          ? "Show answer & explanation ▼"
                          : "Xem đáp án & giải thích ▼"}
                      </button>
                    </div>

                    {isOpen && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5 dark:border-slate-800 dark:bg-slate-950/70">
                        <p className="font-bold text-emerald-700 dark:text-emerald-400">
                          {isEn ? "Correct answer: " : "Đáp án đúng: "}
                          {item.acceptedAnswers.join(" / ")}
                        </p>
                        {(item.explanationVi || item.explanationEn) && (
                          <ExplanationMarkdown
                            content={
                              isEn
                                ? item.explanationEn || item.explanationVi
                                : item.explanationVi || item.explanationEn
                            }
                          />
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}
    </PublicPageShell>
  );
}

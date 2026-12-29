"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, GraduationCap, Loader2, Send, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

interface MentorPlanStep {
  phase: string;
  focus: string;
  dailyRoutine: string;
  recommendedLink: string;
}

interface MentorTurn {
  role: "mentor" | "user";
  text: string;
  steps?: MentorPlanStep[];
  followUps?: string[];
}

const STARTER_PROMPTS = [
  "Mình đang ở Band 5.5 và muốn lên 7.0 trong 3 tháng, học mỗi ngày 1.5 tiếng.",
  "Mình hay bị kẹt ở Writing 6.0, làm sao tăng lên 7.0 trong 6 tuần?",
  "Gợi ý lịch học 45 phút mỗi ngày cho người đi làm bận rộn thi General Training.",
];

export default function MentorPage() {
  const [messages, setMessages] = useState<MentorTurn[]>([
    {
      role: "mentor",
      text: "Xin chào! Mình là Mentor Ôn IELTS. Hãy cho mình biết trình độ hiện tại, mục tiêu Band và thời gian bạn có thể học mỗi ngày — mình sẽ lập lộ trình tự học chi tiết từng tuần cho bạn nhé!",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [loginRequired, setLoginRequired] = useState(false);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim().slice(0, 1500);
    if (!content || loading) return;
    if (content.length < 2) {
      setErrorMsg("Vui lòng nhập ít nhất 2 ký tự để Onie tư vấn rõ hơn.");
      return;
    }

    // Send only the last 6 completed turns (capped to 1,500 chars each) so long chats never violate API limits
    const priorHistory = messages.slice(-6).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 1500),
    }));
    const optimisticMessages = [...messages, { role: "user" as const, text: content }];
    setMessages(optimisticMessages);
    setInput("");
    setErrorMsg("");
    setLoginRequired(false);
    setLoading(true);
    try {
      const res = await fetch("/api/mentor/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          history: priorHistory,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Roll back the failed optimistic user turn and preserve the learner's draft so retries stay clean
        setMessages(messages);
        if (!textOverride) setInput(content);
        if (res.status === 401 || data.loginRequired) {
          setLoginRequired(true);
        }
        setErrorMsg(data.error || "Onie tạm thời chưa thể phản hồi. Vui lòng thử lại sau.");
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          role: "mentor",
          text: data.mentor.replyVi,
          steps: data.mentor.actionPlanSteps,
          followUps: data.mentor.followUpQuestions,
        },
      ]);
    } catch {
      setMessages(messages);
      if (!textOverride) setInput(content);
      setErrorMsg("Lỗi kết nối máy chủ. Nội dung bạn nhập vẫn được giữ lại để thử gửi lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicPageShell width="medium" pattern="workspace">
      <PublicBreadcrumb
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Mentor Onie" },
        ]}
      />
      <PublicPageHeader
        title={
          <span className="inline-flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <GraduationCap className="h-6 w-6" aria-hidden="true" />
            </span>
            <span>Onie giúp bạn lập lộ trình học</span>
          </span>
        }
        description="Tư vấn hoàn toàn bằng tiếng Việt, thiết kế thời khóa biểu ôn tập cá nhân hóa theo mục tiêu Band và ngày thi."
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
      />

      {/* Quick Starter Chips */}
      <div className="flex flex-wrap gap-2">
        {STARTER_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void sendMessage(q)}
            className="min-h-11 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:border-emerald-500 hover:text-emerald-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
          >
            <Sparkles className="mr-1.5 inline h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            {q}
          </button>
        ))}
      </div>

      {/* Chat Container */}
      <Card className="overflow-hidden">
        <div className="space-y-4 p-6 max-h-[540px] overflow-y-auto">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                }`}
              >
                <p>{m.text}</p>

                {m.steps && m.steps.length > 0 && (
                  <div className="mt-4 space-y-2.5">
                    {m.steps.map((st, sIdx) => (
                      <div
                        key={sIdx}
                        className="rounded-xl border border-emerald-200 bg-white p-3.5 text-xs dark:border-emerald-900 dark:bg-slate-950"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge>{st.phase}</Badge>
                          <Link
                            href={st.recommendedLink}
                            className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            Mở công cụ <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                        <p className="mt-1.5 font-bold text-slate-900 dark:text-white">
                          {st.focus}
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-slate-400">
                          {st.dailyRoutine}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {m.followUps && m.followUps.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.followUps.map((f, fIdx) => (
                      <button
                        key={fIdx}
                        type="button"
                        onClick={() => setInput(f)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-emerald-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 cursor-pointer"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              Mentor Ôn IELTS đang thiết kế lộ trình...
            </div>
          )}

          {errorMsg && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <span>{errorMsg}</span>
              {loginRequired && (
                <Link
                  href="/auth?next=%2Fmentor"
                  rel="nofollow"
                  prefetch={false}
                  className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Đăng nhập ngay
                </Link>
              )}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-slate-800"
        >
          <label htmlFor="mentor-input" className="sr-only">
            Nhập mục tiêu Band, điểm hiện tại và thời gian học mỗi ngày
          </label>
          <input
            id="mentor-input"
            type="text"
            maxLength={1500}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Nhập mục tiêu Band, điểm hiện tại và thời gian học mỗi ngày..."
            className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
          <Button type="submit" id="mentor-send-btn" disabled={loading || input.trim().length < 2} className="min-h-11">
            <Send className="h-4 w-4" aria-hidden="true" />
            Gửi
          </Button>
        </form>
      </Card>
    </PublicPageShell>
  );
}

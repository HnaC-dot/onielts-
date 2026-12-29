"use client";

import type { UsageCheckResult } from "@/lib/usage-limits";
import { AnnotationSurface } from "@/components/exam/annotation-surface";
import React, { useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  Loader2,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { ConversationTopic } from "@/lib/types";
import { speakEnglish } from "@/lib/audio-recorder";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { PaywallModal } from "./paywall-modal";

interface ChatTurn {
  role: "ai" | "user";
  text: string;
  tipVi?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

export function ConversationsClient({
  topics,
  initialTopicSlug,
}: {
  topics: ConversationTopic[];
  initialTopicSlug?: string;
}) {
  const locale = useLocale();
  const isEn = locale === "en";

  const validTopics = topics.filter(
    (t): t is ConversationTopic => Boolean(t && typeof t.slug === "string" && t.slug.trim())
  );
  const initialTopic =
    validTopics.find((t) => t.slug === initialTopicSlug) ?? validTopics[0] ?? null;

  const [selectedSlug, setSelectedSlug] = useState(initialTopic?.slug ?? "");
  const [messages, setMessages] = useState<ChatTurn[]>(
    initialTopic?.opener ? [{ role: "ai", text: initialTopic.opener }] : []
  );
  const [suggestions, setSuggestions] = useState<string[]>(
    initialTopic
      ? [
          `Sure! I'd be happy to talk about ${(initialTopic.title_en || "this topic").toLowerCase()}.`,
          "Actually, that's one of my favorite topics to discuss because it plays a big role in my daily life.",
          "Let me share a quick story from my own experience in Vietnam.",
        ]
      : []
  );
  const [input, setInput] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [loginRequired, setLoginRequired] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [blockedUsage, setBlockedUsage] = useState<UsageCheckResult | null>(null);

  const activeTopic =
    validTopics.find((t) => t.slug === selectedSlug) ?? validTopics[0] ?? null;

  if (!activeTopic) {
    return (
      <Card className="p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
          <MessageSquare className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {isEn
              ? "Conversation topics are being updated"
              : "Chủ đề hội thoại với Onie đang được cập nhật"}
          </h2>
          <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "No role-play topics are published right now. You can practise IELTS Speaking or explore full IELTS tests in the meantime."
              : "Hiện chưa có chủ đề hội thoại nào được xuất bản. Bạn có thể luyện nói trực tiếp ở phòng thi IELTS Speaking hoặc làm bộ đề IELTS trong lúc chờ cập nhật."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link href="/speaking">
            <Button>{isEn ? "Practise IELTS Speaking" : "Luyện IELTS Speaking"}</Button>
          </Link>
          <Link href="/tests">
            <Button variant="outline">{isEn ? "Browse IELTS Tests" : "Xem kho đề IELTS"}</Button>
          </Link>
        </div>
      </Card>
    );
  }

  const selectTopic = (topic: ConversationTopic) => {
    setSelectedSlug(topic.slug);
    setMessages([{ role: "ai", text: topic.opener }]);
    setSuggestions([
      `Sure! I'd love to share a bit about ${topic.title_en.toLowerCase()}.`,
      "To be honest, it has changed quite a lot for me over the last couple of years.",
      "One thing that stands out immediately is how much it helps me unwind.",
    ]);
    setErrorMsg("");
    if (autoSpeak) speakEnglish(topic.opener);
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim().slice(0, 1000);
    if (!content || loading) return;
    if (content.length < 2) {
      setErrorMsg(isEn ? "Please type at least 2 characters." : "Vui lòng nhập ít nhất 2 ký tự.");
      return;
    }

    const priorHistory = messages.slice(-6).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 1000),
    }));
    const nextHistory: ChatTurn[] = [...messages, { role: "user", text: content }];
    setMessages(nextHistory);
    setInput("");
    setErrorMsg("");
    setLoginRequired(false);
    setLoading(true);

    try {
      const res = await fetch("/api/conversations/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topicSlug: activeTopic.slug,
          topicTitle: activeTopic.title_en,
          history: priorHistory,
          userMessage: content,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402 || data.limitReached) {
        setMessages(messages);
        if (!textToSend) setInput(content);
        setBlockedUsage(data.usage ?? null);
        setPaywallOpen(true);
        return;
      }
      if (!res.ok) {
        setMessages(messages);
        if (!textToSend) setInput(content);
        if (res.status === 401 || data.loginRequired) {
          setLoginRequired(true);
        }
        setErrorMsg(
          data.error ||
            (isEn ? "Onie is temporarily unavailable." : "Onie chưa thể trả lời. Vui lòng thử lại sau.")
        );
        return;
      }
      if (data.reply) {
        const aiTurn: ChatTurn = {
          role: "ai",
          text: data.reply.aiReply,
          tipVi: data.reply.quickTipVi,
        };
        setMessages((prev) => [...prev, aiTurn]);
        setSuggestions(data.reply.suggestedReplies ?? []);
        if (autoSpeak) speakEnglish(data.reply.aiReply);
      }
    } catch {
      setErrorMsg(isEn ? "Network connection error." : "Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  const startVoiceInput = () => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setInput("I'd love to practice speaking about this topic in detail.");
      return;
    }
    const recognition = new SR();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript ?? "";
      if (transcript) setInput(transcript);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Topic Picker Sidebar */}
      <Card className="p-4 lg:col-span-4 space-y-2">
        <p className="px-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          {isEn ? "Role-play Topics" : "Chủ đề hội thoại đóng vai"}
        </p>
        <div className="space-y-1.5">
          {validTopics.map((topic) => (
            <button
              key={topic.slug}
              type="button"
              onClick={() => selectTopic(topic)}
              className={`w-full rounded-xl p-3 text-left transition cursor-pointer ${
                topic.slug === activeTopic.slug
                  ? "bg-emerald-600 text-white"
                  : "hover:bg-slate-50 dark:hover:bg-slate-800/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold">
                  {isEn ? topic.title_en : topic.title_vi}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    topic.slug === activeTopic.slug
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {topic.part}
                </span>
              </div>
              <p
                className={`mt-1 text-xs ${
                  topic.slug === activeTopic.slug
                    ? "text-emerald-100"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {isEn ? topic.description_en : topic.description_vi}
              </p>
            </button>
          ))}
        </div>
      </Card>

      {/* Live Chat Arena */}
      <Card className="flex flex-col lg:col-span-8 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isEn ? activeTopic.title_en : activeTopic.title_vi}
              </h2>
              <Badge>{activeTopic.level}</Badge>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {(activeTopic.suggestedVocab ?? []).map((v) => (
                <span
                  key={v}
                  className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  {v}
                </span>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAutoSpeak((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {autoSpeak ? (
              <>
                <Volume2 className="h-4 w-4 text-emerald-600" />
                {isEn ? "Voice On" : "Onie đọc tự động"}
              </>
            ) : (
              <>
                <VolumeX className="h-4 w-4 text-slate-400" />
                {isEn ? "Voice Off" : "Tắt giọng đọc"}
              </>
            )}
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6 max-h-[440px]">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                }`}
              >
                <AnnotationSurface contextId={`conversation:${activeTopic.slug}:${idx}:${m.role}:${m.text}`} source={`Conversation · ${activeTopic.slug}`}>
                  <p>{m.text}</p>
                  </AnnotationSurface>
                  {m.role === "ai" && (
                  <button
                    type="button"
                    onClick={() => speakEnglish(m.text)}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {isEn ? "Replay voice" : "Nghe lại"}
                  </button>
                  )}
                  </div>

                  {m.tipVi && (
                  <AnnotationSurface contextId={`conversation:${activeTopic.slug}:${idx}:tip:${m.tipVi}`} source={`Conversation · ${activeTopic.slug}`}>
                  <p className="mt-1.5 max-w-[85%] rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <Sparkles className="mr-1 inline h-3.5 w-3.5 text-amber-600" />
                  {m.tipVi}
                  </p>
                </AnnotationSurface>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              {isEn ? "Onie is thinking..." : "Onie đang phản hồi..."}
            </div>
          )}

          {errorMsg && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <span>{errorMsg}</span>
              {loginRequired && (
                <Link
                  href="/auth?next=%2Fconversations"
                  className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  {isEn ? "Sign in now" : "Đăng nhập ngay"}
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Smart Reply Suggestions */}
        {suggestions.length > 0 && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-3 dark:border-slate-800 dark:bg-slate-900/50">
            <p className="mb-2 text-[11px] font-bold uppercase text-slate-500">
              {isEn ? "Suggested Band 8 Replies (click to use)" : "Gợi ý câu trả lời Band 8 (nhấn để chọn)"}
            </p>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((sug, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setInput(sug)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left text-xs text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 cursor-pointer"
                >
                  {sug}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-slate-800"
        >
          <Button
            type="button"
            variant={listening ? "destructive" : "outline"}
            size="icon"
            onClick={startVoiceInput}
            title={isEn ? "Speak reply" : "Nhập bằng giọng nói"}
            aria-label={isEn ? "Speak reply" : "Nhập bằng giọng nói"}
            className="min-h-11 min-w-11 shrink-0"
          >
            <Mic className={`h-4 w-4 ${listening ? "animate-pulse" : ""}`} aria-hidden="true" />
          </Button>
          <input
            id="conversation-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isEn
                ? "Speak or type your English reply..."
                : "Nói hoặc gõ câu trả lời tiếng Anh của bạn..."
            }
            className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
          <Button type="submit" id="conversation-send-btn" disabled={loading || !input.trim()} className="min-h-11">
            <Send className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{isEn ? "Send" : "Gửi"}</span>
          </Button>
        </form>
      </Card>

      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)}
        skill="conversation" usage={blockedUsage} />
    </div>
  );
}

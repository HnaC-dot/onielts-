"use client";

import { createPortal } from "react-dom";
import {
  ArrowLeft, Bug, ChevronRight, Dices, FileQuestion, Heart, Lightbulb, MessageCircle, X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { feedbackTopics, type FeedbackTopic } from "@/lib/onie-feedback";
import { BapSprite } from "./bap-sprite";
import { useBapMotion } from "./use-bap-motion";
import { OnieFeedbackForm } from "./onie-feedback-form";
import { Button } from "./ui/button";

const HIDDEN_KEY = "onielts_mascot_hidden";
const INVITED_KEY = "onielts_mascot_invited";
const actions = [
  { id: "wave", vi: "Vẫy tay", en: "Waving" },
  { id: "jump", vi: "Nhảy ăn mừng", en: "Celebrating" },
  { id: "tilt", vi: "Nghiêng đầu", en: "Curious head tilt" },
  { id: "right", vi: "Chạy sang phải", en: "Running right" },
  { id: "left", vi: "Chạy sang trái", en: "Running left" },
  { id: "oops", vi: "Ối, nhầm rồi!", en: "Oops!" },
  { id: "review", vi: "Tập trung xem bài", en: "Checking your work" },
  { id: "sleep", vi: "Ngủ gật", en: "Nodding off" },
  { id: "peekLeft", vi: "Liếc mắt tinh nghịch", en: "Sneaking a peek" },
] as const;
type Screen = "menu" | "play" | "sent" | FeedbackTopic;

const icons = { bug: Bug, idea: Lightbulb, test: FileQuestion, experience: MessageCircle, praise: Heart };

function remember(key: string) {
  try { sessionStorage.setItem(key, "1"); } catch { /* Storage is optional. */ }
}

function remembered(key: string) {
  try { return sessionStorage.getItem(key) === "1"; } catch { return false; }
}

export default function HomeMascot({ en, slot }: { en: boolean; slot?: HTMLElement | null }) {
  const [hidden, setHidden] = useState(() => remembered(HIDDEN_KEY));
  const [invite, setInvite] = useState(false);
  const [open, setOpen] = useState(false);
  const [screen, setScreen] = useState<Screen>("menu");
  const [index, setIndex] = useState(0);
  const [sending, setSending] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const { stage, actor, button, pose, isPinned, reduced, release } = useBapMotion(!hidden && !open);

  useEffect(() => {
    if (slot || hidden || open || isPinned || remembered(INVITED_KEY)) return;
    const show = window.setTimeout(() => {
      remember(INVITED_KEY);
      setInvite(true);
    }, 5000);
    const dismiss = window.setTimeout(() => setInvite(false), 9500);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(dismiss);
    };
  }, [hidden, open, slot, isPinned]);

  useEffect(() => {
    if (!invite) return;
    const dismissOnScroll = () => setInvite(false);
    window.addEventListener("scroll", dismissOnScroll, { passive: true, once: true });
    return () => window.removeEventListener("scroll", dismissOnScroll);
  }, [invite]);

  useEffect(() => {
    if (!open) return;
    if (dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }
    heading.current?.focus();
  }, [open, screen]);

  function launch() {
    remember(INVITED_KEY);
    setInvite(false);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setScreen("menu");
    setIndex(0);
  }

  if (hidden) {
    return slot && createPortal(
      <Button variant="secondary" size="sm" onClick={() => {
        try { sessionStorage.removeItem(HIDDEN_KEY); } catch { /* Storage is optional. */ }
        setHidden(false);
      }}>
        {en ? "Show Onie" : "Gọi Onie"}
      </Button>,
      slot,
    );
  }
  const lang = en ? "en" : "vi";
  const label = en ? "Message Onie" : "Nhắn Onie";
  const hideLabel = en ? "Hide Onie for this tab" : "Ẩn Onie trong thẻ này";
  const title = screen === "menu" ? (en ? "Onie is listening" : "Onie đang lắng nghe")
    : screen === "play" ? (en ? "Play with Onie" : "Chơi cùng Onie")
    : screen === "sent" ? (en ? "Thank you!" : "Cảm ơn bạn nhé!")
    : feedbackTopics[screen][lang];
  const action = sending ? "review" : screen === "play" ? actions[index].id
    : screen === "sent" || screen === "praise" ? "jump" : screen === "menu" ? "wave" : "tilt";

  return (
    <>
      <div ref={stage} data-pinned={isPinned} data-open={open}
        className="pointer-events-none fixed right-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] left-2 top-[max(0.5rem,env(safe-area-inset-top))] z-30 data-[pinned=true]:z-[46] has-[:active]:z-[46] data-[open=true]:opacity-0 print:hidden sm:right-4 sm:bottom-3 sm:left-4">
        <div ref={actor} onKeyDown={(event) => event.stopPropagation()}
          className="group pointer-events-auto absolute top-0 left-0">
          {invite && !isPinned && !slot && (
            <div data-onie-tip className="absolute right-0 bottom-full mb-2 w-56 rounded-2xl rounded-br-sm border border-emerald-200 bg-white shadow-lg dark:border-emerald-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={launch}
                className="block w-full cursor-pointer p-3 pr-8 text-left text-sm font-semibold leading-relaxed text-emerald-900 dark:text-emerald-200"
              >
                {en ? "How’s Ôn IELTS? Share your thoughts with me!" : "Ôn IELTS có thể làm gì tốt hơn? Góp ý cho mình nhé!"}
              </button>
              <button
                type="button"
                aria-label={en ? "Dismiss tip" : "Đóng gợi ý"}
                onClick={(e) => {
                  e.stopPropagation();
                  setInvite(false);
                }}
                className="absolute top-1.5 right-1.5 grid size-6 cursor-pointer place-items-center rounded-full text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </div>
          )}
          <button ref={button} type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open}
            title={label} onClick={launch} onPointerDown={() => setInvite(false)}
            className="relative block aspect-[8/13] w-12 cursor-grab touch-none bg-transparent p-0 select-none drop-shadow-[0_4px_5px_rgba(15,23,42,0.15)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 active:cursor-grabbing sm:w-[72px]">
            {/* Keep transparent sprite padding outside the hit area so nearby answers stay tappable. */}
            <span className="pointer-events-none absolute inset-y-0 -inset-x-1/4">
              <BapSprite pose={pose} still={reduced || open} />
            </span>
          </button>
          <button type="button" aria-label={hideLabel} title={hideLabel}
            onClick={() => { remember(HIDDEN_KEY); setInvite(false); setHidden(true); }}
            className="absolute -top-1 -right-1 grid size-6 cursor-pointer place-items-center rounded-full bg-white/90 text-slate-500 shadow-sm ring-1 ring-slate-200/80 backdrop-blur-xs transition-opacity duration-150 hover:bg-white hover:text-emerald-700 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:bg-slate-900/90 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800 dark:hover:text-emerald-400 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100">
            <X aria-hidden className="size-3.5" />
          </button>
        </div>
      </div>
      {open && (
        <dialog ref={dialog} aria-labelledby="onie-heading"
          onKeyDown={(event) => event.stopPropagation()}
          onClose={close}
          onCancel={(event) => { if (sending) event.preventDefault(); }}
          onClick={(event) => {
            if (!sending && event.target === event.currentTarget) dialog.current?.close();
          }}
          className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[94dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl bg-white text-slate-900 shadow-2xl ring-1 ring-slate-900/10 backdrop:bg-slate-950/30 motion-safe:transition-transform motion-safe:duration-200 starting:translate-y-6 sm:right-5 sm:bottom-32 sm:left-auto sm:max-h-[calc(100dvh-9rem)] sm:w-[380px] sm:rounded-3xl sm:backdrop:bg-slate-950/10 [@media(max-height:540px)]:bottom-3 [@media(max-height:540px)]:max-h-[calc(100dvh-1.5rem)] dark:bg-slate-900 dark:text-white">
          <div className="pb-[env(safe-area-inset-bottom)]">
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-emerald-100 bg-emerald-50 px-4 py-3 dark:border-emerald-900 dark:bg-emerald-950">
              {screen !== "menu" && screen !== "sent" && (
                <Button type="button" variant="ghost" size="icon" disabled={sending}
                  aria-label={en ? "Back" : "Quay lại"} onClick={() => setScreen("menu")}>
                  <ArrowLeft className="size-5" />
                </Button>
              )}
              {screen !== "play" && screen !== "sent" && (
                <div className="aspect-[12/13] w-11 shrink-0">
                  <BapSprite pose={action} still={reduced} />
                </div>
              )}
              <h2 id="onie-heading" ref={heading} tabIndex={-1} className="flex-1 text-base font-bold outline-none">{title}</h2>
              <Button type="button" variant="ghost" size="icon" disabled={sending}
                aria-label={en ? "Close" : "Đóng"} onClick={() => dialog.current?.close()}>
                <X className="size-5" />
              </Button>
            </div>
            {screen === "menu" ? (
              <div className="p-4">
                <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
                  {en ? "What would you like to share?" : "Bạn muốn chia sẻ điều gì với mình?"}
                </p>
                {(Object.keys(feedbackTopics) as FeedbackTopic[]).map((topic) => {
                  const Icon = icons[topic];
                  return (
                    <button key={topic} type="button" onClick={() => setScreen(topic)}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
                      <span className="grid size-8 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"><Icon className="size-4" /></span>
                      {feedbackTopics[topic][lang]}
                      <ChevronRight className="ml-auto size-4 text-slate-400" />
                    </button>
                  );
                })}
                <Button variant="secondary" className="mt-3 w-full" onClick={() => setScreen("play")}>
                  <Dices className="size-4" />{en ? "Play with Onie" : "Chơi cùng Onie"}
                </Button>
                {isPinned ? (
                  <Button variant="ghost" className="mt-1 w-full" onClick={() => {
                    release();
                    dialog.current?.close();
                  }}>
                    {en ? "Let Onie roam" : "Cho Onie chạy lại"}
                  </Button>
                ) : (
                  <p className="mt-3 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {en ? "Drag Onie or use the arrow keys to move." : "Kéo Onie hoặc dùng phím mũi tên để di chuyển bé."}
                  </p>
                )}
              </div>
            ) : screen === "play" || screen === "sent" ? (
              <div className="space-y-4 p-5 text-center">
                <div className="mx-auto aspect-[12/13] w-36 drop-shadow-[0_6px_12px_rgba(15,23,42,0.12)]"><BapSprite pose={action} still={reduced} /></div>
                {screen === "play" ? (
                  <>
                    <p aria-live="polite" className="text-sm font-semibold">{actions[index][lang]} · {index + 1}/{actions.length}</p>
                    <Button className="w-full" onClick={() => setIndex((index + 1) % actions.length)}>
                      <Dices className="size-4" />{en ? "Next action" : "Đổi động tác"}
                    </Button>
                  </>
                ) : (
                  <>
                    <p role="status" className="text-sm leading-relaxed">
                      {en ? "Your feedback has reached the Ôn IELTS team." : "Mình đã chuyển góp ý của bạn đến đội ngũ Ôn IELTS rồi!"}
                    </p>
                    <Button className="w-full" onClick={() => dialog.current?.close()}>{en ? "Done" : "Xong"}</Button>
                  </>
                )}
              </div>
            ) : (
              <OnieFeedbackForm en={en} topic={screen} sending={sending} setSending={setSending} onSent={() => setScreen("sent")} />
            )}
          </div>
        </dialog>
      )}
    </>
  );
}

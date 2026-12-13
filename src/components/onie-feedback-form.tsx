"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Paperclip, Send, X } from "lucide-react";
import { compressImageIfNeeded } from "@/lib/image-compress";
import { imageTypes, maxImageBytes, type FeedbackTopic } from "@/lib/onie-feedback";
import { TurnstileWidget } from "./turnstile-widget";
import { Button } from "./ui/button";

const field = "mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-normal outline-emerald-600 sm:text-sm dark:border-slate-700 dark:bg-slate-950";

async function prepareImage(file: File) {
  if (!imageTypes.includes(file.type) || file.size > 10 * maxImageBytes) return null;
  const result = await compressImageIfNeeded(file, { maxWidth: 1920, quality: 0.9 });
  if (!result.width || !result.height || result.file.size > maxImageBytes) return null;
  return new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(result.file);
  });
}

interface Props {
  en: boolean;
  topic: FeedbackTopic;
  sending: boolean;
  setSending: (sending: boolean) => void;
  onSent: () => void;
}

export function OnieFeedbackForm({ en, topic, sending, setSending, onSent }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [reset, setReset] = useState(0);
  const imageError = en
    ? "Choose a smaller PNG, JPG or WebP image (up to 1 MB after compression)."
    : "Hãy chọn ảnh PNG, JPG hoặc WebP nhỏ hơn (tối đa 1 MB sau khi nén).";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const fields = new FormData(event.currentTarget);
    if (!String(fields.get("message") || "").trim()) {
      setError(en ? "Please enter a message." : "Bạn viết vài dòng cho mình nhé.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const image = file ? await prepareImage(file) : undefined;
      if (image === null) {
        setError(imageError);
        return;
      }
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          source: "onie", category: topic, message: fields.get("message"),
          email: fields.get("email"), question: fields.get("question") ?? undefined,
          honeypot: fields.get("website"), turnstileToken: token, image,
        }),
      });
      const result = await response.json();
      if (response.ok && result.ok) {
        onSent();
        return;
      }
      setReset((value) => value + 1);
      if (result.code === "image" || response.status === 413) setError(imageError);
      else if (!en && result.error) setError(result.error);
      else if (response.status === 429) setError("Please wait a minute before sending again.");
      else if (response.status === 400) setError("Check your details and complete verification if shown.");
      else setError(en ? "Could not send. Please try again." : "Chưa gửi được, bạn thử lại nhé.");
    } catch {
      setReset((value) => value + 1);
      setError(en ? "Check your connection and try again." : "Bạn kiểm tra kết nối rồi thử lại nhé.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 p-4 text-sm">
      <fieldset disabled={sending} className="min-w-0 space-y-3">
        <input type="text" name="website" autoComplete="off" tabIndex={-1} aria-hidden className="hidden" />
        {topic === "test" && (
          <label className="block font-semibold">
            {en ? "Test and question number" : "Tên đề và số câu"}
            <input name="question" maxLength={120} className={field}
              placeholder={en ? "Cambridge 20, Test 1, Q15" : "Cambridge 20, Test 1, câu 15"} />
          </label>
        )}
        <label className="block font-semibold">
          {en ? "Your message" : "Nội dung"}
          <textarea name="message" maxLength={2000} rows={4} required className={field}
            placeholder={en ? "Tell Onie about it…" : "Bạn chia sẻ với Onie nhé…"} />
        </label>
        <label className="block font-semibold">
          {en ? "Email for a reply (optional)" : "Email nhận phản hồi (tùy chọn)"}
          <input type="email" name="email" autoComplete="email" maxLength={200} className={field} placeholder="ban@example.com" />
        </label>
        {file ? (
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 pl-3 dark:bg-slate-800">
            <Paperclip className="size-4 shrink-0" />
            <span className="flex-1 truncate text-xs">{file.name}</span>
            <Button variant="ghost" size="icon" type="button" aria-label={en ? "Remove image" : "Bỏ ảnh"}
              onClick={() => { setFile(null); setError(""); }}><X className="size-4" /></Button>
          </div>
        ) : (
          <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg py-1 font-semibold text-emerald-700 focus-within:ring-2 dark:text-emerald-300">
            <Paperclip className="size-4" />{en ? "Attach an image" : "Đính kèm ảnh"}
            <input type="file" accept={imageTypes.join(",")} className="sr-only"
              onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(""); }} />
          </label>
        )}
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {en ? "Only the Ôn IELTS team sees this. Leave email blank to send anonymously. Hide personal details in screenshots."
            : "Chỉ đội ngũ Ôn IELTS nhận được góp ý. Bỏ trống email để gửi ẩn danh. Nhớ che thông tin riêng tư trong ảnh nhé."}
        </p>
      </fieldset>
      <TurnstileWidget onToken={setToken} resetSignal={reset} size="flexible" />
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <Button type="submit" disabled={sending} className="w-full">
        {sending ? <Loader2 className="size-4 motion-safe:animate-spin" /> : <Send className="size-4" />}
        {sending ? (en ? "Sending…" : "Đang gửi…") : (en ? "Send to Onie" : "Gửi cho Onie")}
      </Button>
    </form>
  );
}

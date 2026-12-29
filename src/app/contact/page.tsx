"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { CheckCircle2, Clock, Mail, Scale, Send } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { PublicBreadcrumb, PublicPageShell } from "@/components/public/page-shell";

export default function ContactPage() {
  const locale = useLocale();
  const isEn = locale === "en";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          subject,
          message,
          honeypot,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Có lỗi xảy ra");
        setTurnstileReset((n) => n + 1);
        return;
      }
      setSent(true);
      setName("");
      setEmail("");
      setSubject("");
      setMessage("");
      setTurnstileReset((n) => n + 1);
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicPageShell width="narrow" pattern="editorial">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Contact" : "Liên hệ" },
        ]}
      />
      {/* Direct Support & Legal Channels (E-E-A-T Trust Signals) */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4 space-y-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <Mail className="h-3.5 w-3.5" />
            {isEn ? "Support Email" : "Email hỗ trợ"}
          </p>
          <a
            href="mailto:support@onielts.vn"
            className="block text-sm font-bold text-slate-900 hover:text-emerald-700 hover:underline dark:text-white dark:hover:text-emerald-400"
          >
            support@onielts.vn
          </a>
          <p className="text-[11px] text-slate-500">
            {isEn ? "Account, bug reports & study help" : "Tài khoản, lỗi đề thi & hỗ trợ học tập"}
          </p>
        </Card>
        <Card className="p-4 space-y-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <Clock className="h-3.5 w-3.5" />
            {isEn ? "Response Time" : "Thời gian phản hồi"}
          </p>
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            {isEn ? "Within 24h (Mon–Sat)" : "Trong 24 giờ làm việc"}
          </p>
          <p className="text-[11px] text-slate-500">
            {isEn ? "Vietnam Time (UTC+7)" : "Giờ Việt Nam (UTC+7)"}
          </p>
        </Card>
        <Card className="p-4 space-y-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <Scale className="h-3.5 w-3.5" />
            {isEn ? "Copyright & Payments" : "Bản quyền & Thanh toán"}
          </p>
          <div className="flex flex-col gap-1 text-xs font-semibold">
            <Link href="/legal/dmca" className="text-emerald-700 hover:underline dark:text-emerald-400">
              {isEn ? "DMCA Takedown Notice →" : "Quy trình gỡ bỏ DMCA →"}
            </Link>
            <Link href="/legal/refund-policy" className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
              {isEn ? "Payment and Order Support →" : "Thanh toán và hỗ trợ đơn hàng →"}
            </Link>
          </div>
        </Card>
      </div>

      <Card className="p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {isEn ? "Contact Ôn IELTS" : "Liên hệ Ôn IELTS"}
            </h1>
            <p className="text-xs text-slate-500">
              {isEn ? "We typically respond within 24 hours." : "Đội ngũ hỗ trợ phản hồi trong vòng 24 giờ làm việc."}
            </p>
          </div>
        </div>

        {sent ? (
          <div className="mt-6 rounded-2xl bg-emerald-50 p-6 text-center dark:bg-emerald-950/50">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <p className="mt-2 font-bold text-emerald-900 dark:text-emerald-200">
              {isEn ? "Message sent successfully!" : "Đã gửi tin nhắn thành công!"}
            </p>
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
              {isEn ? "Thank you for reaching out." : "Cảm ơn bạn đã liên hệ với Ôn IELTS."}
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <input
              type="text"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              className="hidden"
              aria-hidden="true"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? "Your Name" : "Họ và tên"}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base sm:text-sm focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base sm:text-sm focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isEn ? "Subject" : "Tiêu đề"}
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base sm:text-sm focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isEn ? "Message" : "Nội dung chi tiết"}
              </label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base sm:text-sm focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <TurnstileWidget
              onToken={setTurnstileToken}
              resetSignal={turnstileReset}
            />
            {error && <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
            <Button type="submit" disabled={loading} className="min-h-11 w-full sm:w-auto">
              <Send className="h-4 w-4" aria-hidden="true" />
              {isEn ? "Send Message" : "Gửi tin nhắn"}
            </Button>
          </form>
        )}
      </Card>
    </PublicPageShell>
  );
}

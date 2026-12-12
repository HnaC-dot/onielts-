"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, ExternalLink, Loader2, X } from "lucide-react";
import { formatVnd } from "@/lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

export interface ActiveCheckout {
  orderCode: number;
  planName: string;
  amountVnd: number;
  discountVnd: number;
  promoCode?: string | null;
  checkoutUrl: string;
  qrCode: string;
  sandboxMocked: boolean;
}

export function PricingCheckoutDialog({
  checkout,
  isEn,
  onClose,
  onError,
}: {
  checkout: ActiveCheckout;
  isEn: boolean;
  onClose: () => void;
  onError: (error: string) => void;
}) {
  const router = useRouter();
  const [simulating, setSimulating] = useState(false);
  const [activatedExpiry, setActivatedExpiry] = useState<string | null>(null);

  const handleSimulatePayos = async () => {
    setSimulating(true);
    onError("");
    try {
      const res = await fetch("/api/checkout/simulate-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderCode: checkout.orderCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError(data?.message || data?.error || "Xác nhận thất bại.");
        return;
      }
      setActivatedExpiry(data.premiumExpiresAt || "activated");
      router.refresh();
    } catch {
      onError(
        isEn ? "Server connection error." : "Lỗi kết nối máy chủ."
      );
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div
      id="checkout-qr-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-qr-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between">
          <div>
            <Badge>{checkout.sandboxMocked ? "PayOS Sandbox (VietQR)" : "PayOS VietQR"}</Badge>
            <h3 id="checkout-qr-title" className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
              {checkout.planName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close payment details" : "Đóng thông tin thanh toán"}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {activatedExpiry ? (
          <div className="mt-6 rounded-2xl bg-emerald-50 p-6 text-center dark:bg-emerald-950/40">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <p className="mt-3 text-lg font-bold text-emerald-900 dark:text-emerald-200">
              {isEn ? "Premium Activated!" : "Kích hoạt Premium thành công!"}
            </p>
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
              {isEn ? "Valid until: " : "Hạn sử dụng mới: "}
              {new Date(activatedExpiry).toLocaleDateString("vi-VN")}
            </p>
            <Button className="mt-5 w-full" onClick={onClose}>
              {isEn ? "Start Learning" : "Bắt đầu ôn luyện ngay"}
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {isEn ? "Please review the " : "Vui lòng xem "}
              <Link href="/legal/refund-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 underline dark:text-emerald-400">
                {isEn ? "payment policy" : "chính sách thanh toán"}
              </Link>
              {isEn ? " before completing your transfer." : " trước khi chuyển khoản."}
            </p>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-800 dark:bg-slate-950">
              {/* Visual VietQR representation */}
              <svg
                viewBox="0 0 140 140"
                className="mx-auto h-40 w-40 rounded-xl bg-white p-2 shadow-xs"
                aria-label="VietQR code"
              >
                <rect x="8" y="8" width="32" height="32" rx="4" fill="#0f172a" />
                <rect x="14" y="14" width="20" height="20" rx="2" fill="#ffffff" />
                <rect x="19" y="19" width="10" height="10" fill="#059669" />
                <rect x="100" y="8" width="32" height="32" rx="4" fill="#0f172a" />
                <rect x="106" y="14" width="20" height="20" rx="2" fill="#ffffff" />
                <rect x="111" y="19" width="10" height="10" fill="#059669" />
                <rect x="8" y="100" width="32" height="32" rx="4" fill="#0f172a" />
                <rect x="14" y="106" width="20" height="20" rx="2" fill="#ffffff" />
                <rect x="19" y="111" width="10" height="10" fill="#059669" />
                <rect x="52" y="16" width="10" height="10" fill="#0f172a" />
                <rect x="70" y="16" width="18" height="10" fill="#0f172a" />
                <rect x="52" y="34" width="36" height="8" fill="#059669" />
                <rect x="16" y="54" width="108" height="10" fill="#0f172a" />
                <rect x="52" y="72" width="16" height="16" fill="#059669" />
                <rect x="76" y="72" width="48" height="10" fill="#0f172a" />
                <rect x="52" y="98" width="32" height="12" fill="#0f172a" />
                <rect x="94" y="98" width="30" height="30" fill="#0f172a" />
                <rect x="102" y="106" width="14" height="14" fill="#ffffff" />
                <rect x="52" y="118" width="28" height="12" fill="#059669" />
              </svg>
              <p className="mt-3 text-xs text-slate-500">
                {isEn ? "Order Code" : "Mã đơn hàng"}: <strong>#{checkout.orderCode}</strong>
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {formatVnd(checkout.amountVnd)}
              </p>
              {checkout.discountVnd > 0 && (
                <p className="text-xs text-emerald-600">
                  Đã giảm {formatVnd(checkout.discountVnd)} ({checkout.promoCode})
                </p>
              )}
            </div>

            {!checkout.sandboxMocked ? (
              <a href={checkout.checkoutUrl} target="_blank" rel="noopener noreferrer" className="block">
                <Button size="lg" className="w-full">
                  <ExternalLink className="h-4 w-4" />
                  {isEn ? "Open PayOS Payment Page" : "Mở trang thanh toán PayOS"}
                </Button>
              </a>
            ) : (
              <div className="space-y-2.5">
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  {isEn
                    ? "PayOS keys not set — click below to send a signed HMAC-SHA256 sandbox webhook:"
                    : "Chưa cấu hình khóa PayOS — nhấn nút bên dưới để chạy thử luồng webhook ký HMAC-SHA256:"}
                </p>
                <Button
                  type="button"
                  size="lg"
                  id="simulate-payos-webhook-btn"
                  disabled={simulating}
                  onClick={handleSimulatePayos}
                  className="w-full"
                >
                  {simulating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {isEn
                    ? "Confirm PayOS Sandbox Payment"
                    : "Xác nhận thanh toán PayOS (Sandbox)"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

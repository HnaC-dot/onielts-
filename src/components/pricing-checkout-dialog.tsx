"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, ExternalLink, Loader2, X } from "lucide-react";
import { formatVnd } from "@/lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { useDialogA11y } from "./ui/accessible-dialog";

export interface ActiveCheckout {
  orderCode: number;
  planName: string;
  amountVnd: number;
  expectedVnd: number;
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
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogA11y({
    open: true,
    containerRef: panelRef,
    initialFocusRef: closeBtnRef,
    onClose: () => {
      if (!simulating) onClose();
    },
  });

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
      onClick={() => {
        if (!simulating) onClose();
      }}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between">
          <div>
            <Badge>{checkout.sandboxMocked ? "PayOS Sandbox (VietQR)" : "PayOS VietQR"}</Badge>
            <h3 id="checkout-qr-title" className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
              {checkout.planName}
            </h3>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close payment details" : "Đóng thông tin thanh toán"}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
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
              {new Date(activatedExpiry).toLocaleDateString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </p>
            <Button className="mt-5 w-full" onClick={onClose}>
              {isEn ? "Start Learning" : "Bắt đầu ôn luyện ngay"}
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {isEn ? "One-time VietQR payment, no auto-renewal, and a 24-hour refund policy. See our " : "Thanh toán 1 lần qua VietQR, không tự gia hạn và hỗ trợ hoàn tiền trong 24h. Xem "}
              <Link href="/legal/refund-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 underline dark:text-emerald-400">
                {isEn ? "24h refund policy" : "chính sách thanh toán & hoàn tiền 24h"}
              </Link>
              {isEn ? " before completing your transfer." : " trước khi chuyển khoản."}
            </p>
            {checkout.expectedVnd !== checkout.amountVnd && (
              <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-950 dark:bg-amber-950/50 dark:text-amber-200">
                {isEn ? `This order differs from the displayed total of ${formatVnd(checkout.expectedVnd)}. Review the order amount before paying.`
                  : `Số tiền của đơn khác với mức ${formatVnd(checkout.expectedVnd)} vừa hiển thị. Vui lòng kiểm tra lại trước khi thanh toán.`}
              </p>
            )}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs text-slate-500">
                {isEn ? "Order Code" : "Mã đơn hàng"}: <strong>#{checkout.orderCode}</strong>
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                {formatVnd(checkout.amountVnd)}
              </p>
              {checkout.discountVnd > 0 && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400">
                  {isEn ? "Saved" : "Đã giảm"} {formatVnd(checkout.discountVnd)} ({checkout.promoCode})
                </p>
              )}
            </div>

            {!checkout.sandboxMocked ? (
              <div className="space-y-2">
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  {isEn ? "Open PayOS to scan the QR code for this order. Check the amount before confirming in your banking app."
                    : "Mở PayOS để lấy mã QR của đơn này. Kiểm tra số tiền trước khi xác nhận trên ứng dụng ngân hàng."}
                </p>
                <a href={checkout.checkoutUrl} target="_blank" rel="noopener noreferrer"
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 py-2 text-center text-sm font-bold text-white hover:bg-emerald-800">
                  <ExternalLink aria-hidden className="size-4 shrink-0" />
                  {isEn ? "Get payment QR on PayOS" : "Mở mã QR trên PayOS"}
                </a>
              </div>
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

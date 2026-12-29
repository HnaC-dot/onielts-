"use client";

import React, { useEffect, useRef, useState } from "react";
import { Lock, Unlock } from "lucide-react";
import type { OrderRecord, UserRole } from "@/lib/types";
import type { AdminUserSummary } from "@/lib/cms-system";
import { formatVnd } from "@/lib/utils";
import { useAdminToast } from "./toast-provider";
import { ConfirmDialog } from "./confirm-dialog";
import { AdminTitle } from "./admin-title";
import { EmptyList, ListSearch, ListPager, SectionSwitcher } from "./management-controls";
import styles from "./management.module.css";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface UsersCmsClientProps {
  currentAdminId: string;
  initialUsers: AdminUserSummary[];
  initialOrders: OrderRecord[];
  initialStats: {
    totalUsers: number;
    premiumUsers: number;
    staffUsers: number;
    lockedUsers: number;
    paidOrders: number;
    totalRevenueVnd: number;
  };
}

export function UsersCmsClient({
  currentAdminId,
  initialUsers,
  initialOrders,
  initialStats,
}: UsersCmsClientProps) {
  const toast = useAdminToast();
  const [users, setUsers] = useState<AdminUserSummary[]>(initialUsers);
  const [orders, setOrders] = useState<OrderRecord[]>(initialOrders);
  const [stats, setStats] = useState(initialStats);
  const [tab, setTab] = useState<"users" | "orders">("users");

  // Filters
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [premiumFilter, setPremiumFilter] = useState("");
  const [lockedFilter, setLockedFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Confirm modal for lock / revoke
  const [confirmAction, setConfirmAction] = useState<{
    user: AdminUserSummary;
    title: string;
    description: string;
    confirmLabel: string;
    payload: Record<string, unknown>;
  } | null>(null);

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(initialStats.totalUsers);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const initialPage = useRef(true);
  const pageSize = 25;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (initialPage.current && !search && !roleFilter && !premiumFilter && !lockedFilter && page === 1 && reload === 0) return;
    initialPage.current = false;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const params = new URLSearchParams({
          q: search.trim(), role: roleFilter, premium: premiumFilter, locked: lockedFilter,
          page: String(page), pageSize: String(pageSize),
        });
        const res = await fetch("/api/admin/users?" + params, { signal });
        if (!res.ok) throw new Error("Users unavailable");
        const data = await res.json();
        if (signal.aborted) return;
        const last = Math.max(1, Math.ceil(data.total / pageSize));
        if (page > last) {
          setPage(last);
          return;
        }
        setUsers(data.items);
        setOrders(data.orders);
        setTotal(data.total);
        setStats(data.stats);
      } catch {
        if (!signal.aborted) setLoadError(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [search, roleFilter, premiumFilter, lockedFilter, page, reload]);

  const patchUser = async (
    userId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyId(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Cập nhật tài khoản thất bại.");
        return;
      }
      toast.success(successMsg);
      setReload(value => value + 1);
    } catch {
      toast.error("Không thể cập nhật tài khoản. Hãy thử lại.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <AdminTitle>Người dùng &amp; Premium</AdminTitle>
      <div className={styles.metrics}>
        <div>
          <span>Tài khoản</span>
          <strong>{stats.totalUsers}</strong>
          <small>{stats.staffUsers} Admin/Editor · {stats.lockedUsers} đang khóa</small>
        </div>
        <div><span>Premium còn hạn</span><strong>{stats.premiumUsers}</strong></div>
        <div><span>Đơn đã thanh toán</span><strong>{stats.paidOrders}</strong></div>
        <div><span>Tổng doanh thu</span><strong>{formatVnd(stats.totalRevenueVnd)}</strong></div>
      </div>

      <SectionSwitcher label="Quản lý" value={tab} onChange={setTab} items={[
        { id: "users", label: "Tài khoản" },
        { id: "orders", label: `Đơn hàng (${orders.length})` },
      ]} />

      {tab === "users" ? (
        <div className="space-y-4">
          <div className={styles.toolbar}>
            <ListSearch value={search} onChange={value => { setSearch(value); setPage(1); }}
              label="Tìm email, họ tên, mã giới thiệu" />
            <select
              value={roleFilter}
              onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
              aria-label="Lọc vai trò"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
            >
              <option value="">Tất cả vai trò</option>
              <option value="learner">Learner</option>
              <option value="editor">Editor</option>
              <option value="admin">Admin</option>
            </select>
            <select
              value={premiumFilter}
              onChange={(e) => { setPremiumFilter(e.target.value); setPage(1); }}
              aria-label="Lọc Premium"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
            >
              <option value="">Tất cả gói</option>
              <option value="active">Đang Premium</option>
              <option value="free">Miễn phí (Free)</option>
            </select>
            <select
              value={lockedFilter}
              onChange={(e) => { setLockedFilter(e.target.value); setPage(1); }}
              aria-label="Lọc trạng thái khóa"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="false">Đang hoạt động</option>
              <option value="true">Đã khóa</option>
            </select>
          </div>

          {loadError ? (
            <div className={styles.empty} role="alert">
              <p>Không tải được danh sách tài khoản.</p>
              <Button variant="outline" onClick={() => setReload(v => v + 1)}>Thử lại</Button>
            </div>
          ) : !total && !loading ? (
            <EmptyList filtered={Boolean(search.trim() || roleFilter || premiumFilter || lockedFilter)}
              onReset={() => { setSearch(""); setRoleFilter(""); setPremiumFilter(""); setLockedFilter(""); setPage(1); }}>
              Chưa có tài khoản.
            </EmptyList>
          ) : (
          <Card>
            <div className="overflow-x-auto">

            <table className={styles.accounts}>
              <thead className="border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                <tr>
                  <th className="px-4 py-3">Tài khoản</th>
                  <th className="px-4 py-3">Vai trò</th>
                  <th className="px-4 py-3">Premium</th>
                  <th className="px-4 py-3">Chi tiêu &amp; Streak</th>
                  <th className="px-4 py-3 text-right">Thao tác nhanh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {!loadError && !loading && users.map((u) => {
                  const isSelf = u.id === currentAdminId;
                  const isBusy = busyId === u.id;
                  return (
                    <tr
                      key={u.id}
                      className={
                        u.is_locked
                          ? "bg-red-50/40 dark:bg-red-950/10"
                          : "hover:bg-slate-50/60 dark:hover:bg-slate-900/40"
                      }
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-slate-900 dark:text-white">
                            {u.full_name}
                          </p>
                          {isSelf && <Badge variant="secondary">Bạn</Badge>}
                          {u.is_locked && (
                            <span className="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-950 dark:text-red-300">
                              Đã khóa
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">{u.email}</p>
                        <p className="text-xs text-muted-foreground">
                          Ref: {u.referral_code} · Mục tiêu {u.target_band}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Vai trò của ${u.email}`}
                          disabled={isBusy || isSelf}
                          value={u.role}
                          onChange={(e) =>
                            patchUser(
                              u.id,
                              { role: e.target.value as UserRole },
                              `Đã đổi quyền ${u.email} thành ${e.target.value}.`
                            )
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value="learner">Learner</option>
                          <option value="editor">Editor</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="px-4 py-3.5">
                        {u.isPremiumActive ? (
                          <div className="space-y-0.5">
                            <Badge variant="amber">Premium</Badge>
                            <p className="text-xs text-muted-foreground">
                              {u.role === "admin"
                                ? "Toàn quyền Admin"
                                : u.premium_expires_at
                                ? `Hết hạn: ${new Date(u.premium_expires_at).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
                                : "Đang hoạt động"}
                            </p>
                          </div>
                        ) : (
                          <Badge variant="secondary">Free</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatVnd(u.totalSpentVnd)} ({u.paidOrderCount} đơn)
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Chuỗi học {u.streak_count} ngày
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center sm:justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() =>
                              patchUser(
                                u.id,
                                { grant_months: 1 },
                                `Đã cộng +1 tháng Premium cho ${u.email}!`
                              )
                            }
                          >
                            +1T
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() =>
                              patchUser(
                                u.id,
                                { grant_months: 3 },
                                `Đã cộng +3 tháng Premium cho ${u.email}!`
                              )
                            }
                          >
                            +3T
                          </Button>
                          {u.premium_expires_at && u.role !== "admin" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              className="text-amber-700"
                              onClick={() =>
                                setConfirmAction({
                                  user: u,
                                  title: "Thu hồi gói Premium?",
                                  description: `Tài khoản ${u.email} sẽ trở về gói Free ngay lập tức.`,
                                  confirmLabel: "Thu hồi Premium",
                                  payload: { revoke_premium: true },
                                })
                              }
                            >
                              Gỡ VIP
                            </Button>
                          )}
                          {!isSelf && (
                            <Button
                              type="button"
                              size="sm"
                              variant={u.is_locked ? "secondary" : "ghost"}
                              disabled={isBusy}
                              aria-label={`${u.is_locked ? "Mở khóa" : "Khóa"} ${u.email}`}
                              className={u.is_locked ? "" : "text-red-600"}
                              onClick={() =>
                                setConfirmAction({
                                  user: u,
                                  title: u.is_locked
                                    ? "Mở khóa tài khoản?"
                                    : "Khóa tài khoản này?",
                                  description: u.is_locked
                                    ? `Tài khoản ${u.email} sẽ được phép đăng nhập lại.`
                                    : `Tài khoản ${u.email} sẽ bị chặn truy cập hệ thống ngay lập tức.`,
                                  confirmLabel: u.is_locked ? "Mở khóa" : "Khóa tài khoản",
                                  payload: { is_locked: !u.is_locked },
                                })
                              }
                            >
                              {u.is_locked ? (
                                <Unlock className="h-3.5 w-3.5" />
                              ) : (
                                <Lock className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
            <ListPager page={page} pages={pages} total={total} loading={loading} onChange={setPage} />
          </Card>
          )}
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="px-4 py-3">Mã đơn</th>
                <th className="px-4 py-3">Gói &amp; Cổng TT</th>
                <th className="px-4 py-3">Số tiền</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Chưa có đơn hàng nào được ghi nhận.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-mono font-bold">#{o.order_code}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{o.plan_slug} ({o.duration_months} tháng)</p>
                      <p className="text-xs text-muted-foreground">
                        {o.provider.toUpperCase()}
                        {o.promo_code ? ` · Mã: ${o.promo_code}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-bold text-emerald-700 dark:text-emerald-400">
                      {formatVnd(o.amount_vnd)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={o.status === "paid" ? "default" : "secondary"}>
                        {o.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {new Date(o.paid_at || o.created_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.description ?? ""}
        confirmLabel={confirmAction?.confirmLabel ?? "Xác nhận"}
        destructive={!confirmAction?.payload.is_locked ? false : true}
        loading={Boolean(busyId)}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          await patchUser(
            confirmAction.user.id,
            confirmAction.payload,
            `Đã cập nhật tài khoản ${confirmAction.user.email}.`
          );
          setConfirmAction(null);
        }}
      />
    </div>
  );
}

import Link from "next/link";
import { getLocale } from "next-intl/server";
import {
  AlertTriangle, ArrowUpRight, BookOpen, CalendarDays, ChevronRight, FileText,
  Inbox, Lightbulb, Palette, PenLine, Plus, Video,
} from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { getAdminDashboardSummary, isStaffRole } from "@/lib/admin-auth";
import { listInboxBundle } from "@/lib/cms-system";
import { isUnread } from "@/components/admin/inbox-view";
import { AdminTitle } from "@/components/admin/admin-title";
import { SkillDrawing, skills } from "@/components/home/skills";
import { formatVnd } from "@/lib/utils";
import styles from "./dashboard.module.css";

export const metadata = {
  title: "Dashboard Quản trị",
  robots: { index: false, follow: false },
};

export default async function AdminDashboardPage() {
  const [{ user }, locale] = await Promise.all([getAuthState(), getLocale()]);
  if (!user || user.is_locked || !isStaffRole(user.role)) return null;
  const isAdmin = user.role === "admin";
  const en = locale === "en";
  // summary.unreadContacts counts all remote contacts. Mirror the inbox view,
  // including its 200-message limit, without sending messages to the client.
  const [summary, { contacts }] = await Promise.all([
    getAdminDashboardSummary({ includeAdminData: isAdmin }),
    listInboxBundle(),
  ]);
  const { counts } = summary;
  const unread = contacts.filter(isUnread).length;
  const number = new Intl.NumberFormat(en ? "en" : "vi");
  const dates = new Intl.DateTimeFormat(en ? "en-GB" : "vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });

  const tasks = [
    { label: en ? "Unread messages" : "Tin nhắn chưa đọc", href: "/admin/inbox?filter=unread", value: unread,
      icon: Inbox, note: contacts.length >= 200 ? (en ? "Latest 200 messages" : "Trong 200 tin gần nhất") : null },
    { label: en ? "Open suggestions" : "Đề xuất đang mở", href: "/admin/inbox?filter=open", value: counts.openFeatureRequests, icon: Lightbulb },
    { label: en ? "Today’s test" : "Đề thi hôm nay", href: "/admin/daily-exam", icon: CalendarDays,
      value: summary.hasDailyExamToday ? (en ? "Assigned" : "Đã chọn") : (en ? "Unassigned" : "Chưa chọn") },
  ];
  const actions = [
    { label: en ? "Write a post" : "Viết bài", icon: PenLine, href: "/admin/blog/new" },
    { label: en ? "Manage videos" : "Quản lý video", icon: Video, href: "/admin/videos" },
    isAdmin ? { label: en ? "Customize appearance" : "Tùy chỉnh giao diện", icon: Palette, href: "/admin/appearance" }
      : { label: en ? "Content calendar" : "Lịch nội dung", icon: CalendarDays, href: "/admin/calendar" },
  ];
  const publications = [
    { label: en ? "IELTS tests" : "Đề thi IELTS", href: "/admin/tests", icon: BookOpen, total: counts.tests, live: counts.publishedTests },
    { label: en ? "Blog posts" : "Bài viết Blog", href: "/admin/blog", icon: FileText, total: counts.blogPosts, live: counts.publishedBlogPosts },
  ];
  const tools = [
    ["/admin/tests/import", en ? "Import tests" : "Nhập đề"],
    ["/admin/tests/listening", "IELTS Listening"],
    ["/admin/media", en ? "Media library" : "Thư viện Media", counts.mediaAssets],
    ["/admin/calendar", en ? "Content calendar" : "Lịch nội dung"],
    ["/admin/courses", en ? "Courses" : "Khóa học", counts.courses],
    ["/admin/dictation", en ? "Dictation" : "Chép chính tả", counts.dictations],
    ["/admin/pronunciation", en ? "Pronunciation" : "Phát âm", counts.ipaSounds],
    ["/admin/writing-exercises", en ? "Writing exercises" : "Bài tập viết", counts.writingExercises],
    ["/admin/conversations", en ? "Conversations" : "Hội thoại"],
    ["/admin/videos", "Video", counts.videos],
    ["/admin/pages", en ? "Pages & FAQs" : "Trang tĩnh & FAQs"],
    ["/admin/analytics", en ? "Learning analytics" : "Thống kê học tập"],
    ...(isAdmin ? [["/admin/seo", "SEO"], ["/admin/settings", en ? "General settings" : "Cài đặt chung"],
      ["/admin/pricing", en ? "Pricing & referrals" : "Gói giá & giới thiệu"]] as const : []),
  ] as const;

  return (
    <div className={styles.dashboard}>
      <div className={styles.heading}>
        <AdminTitle>Dashboard</AdminTitle>
        <Link className={styles.create} href="/admin/tests/new"><Plus size={20} />{en ? "Create test" : "Tạo đề"}</Link>
      </div>
      {!summary.auditTableReady && (
        <div role="alert" className={styles.warning}>
          <AlertTriangle size={20} />
          <div>
            <strong>{en ? "The audit log is unavailable." : "Nhật ký hoạt động chưa sẵn sàng."}</strong>
            <p>{en ? "Check the CMS migration in Supabase." : "Kiểm tra bản cập nhật CMS trên Supabase."} <code>supabase/migrations/0005_admin_cms_schema.sql</code></p>
          </div>
        </div>
      )}
      <div className={styles.grid}>
        <section className={styles.paper}>
          <h2>{en ? "Needs attention" : "Việc cần xử lý"}</h2>
          {tasks.map(({ label, value, href, icon: Icon, note }) => (
            <Link key={href} className={styles.row} href={href}>
              <Icon size={20} /><span>{label}{note && <small>{note}</small>}</span>
              <strong>{typeof value === "number" ? number.format(value) : value}</strong>
              <ChevronRight size={17} />
            </Link>
          ))}
        </section>
        <section className={styles.paper}>
          <h2>{en ? "Quick actions" : "Thao tác nhanh"}</h2>
          {actions.map(({ label, href, icon: Icon }) => (
            <Link key={href} className={styles.row} href={href}>
              <Icon size={20} /><span>{label}</span><ArrowUpRight size={17} />
            </Link>
          ))}
        </section>

        <section className={styles.paper}>
          <h2>{en ? "Publishing status" : "Tình trạng xuất bản"}</h2>
          <div className={styles.publishing}>
            <div className={styles.columns}>
              <span>{en ? "Content" : "Nội dung"}</span>
              <span>{en ? "Published" : "Đã đăng"}</span>
              <span>{en ? "Unpublished" : "Chưa đăng"}</span>
            </div>
            {publications.map(({ label, href, live, total, icon: Icon }) => (
              <Link className={styles.columns} key={href} href={href}>
                <span><Icon size={18} />{label}</span>
                <strong>{number.format(live)}</strong><strong>{number.format(total - live)}</strong>
                <ChevronRight size={17} />
              </Link>
            ))}
          </div>
          <div className={styles.skills}>
            {(Object.keys(skills) as (keyof typeof skills)[]).map(skill => (
              <Link key={skill} href={`/admin/tests?skill=${skill}`} className={skills[skill].tone}>
                <SkillDrawing skill={skill} />
                <span>{skills[skill].label}<strong>{number.format(counts.testsBySkill[skill])} {en ? "tests" : "đề"}</strong></span>
              </Link>
            ))}
          </div>
        </section>

        {isAdmin && (
          <section className={styles.paper}>
            <div className={styles.heading}>
              <h2>{en ? "Recent activity" : "Hoạt động gần đây"}</h2>
              <Link className={styles.more} href="/admin/audit">{en ? "View all" : "Xem tất cả"}</Link>
            </div>
            {summary.recentAuditLogs.length ? (
              <ol className={styles.log}>
                {summary.recentAuditLogs.slice(0, 4).map(log => (
                  <li key={log.id}>
                    <p>{log.summary}</p>
                    <small>{log.actor_email || (en ? "System" : "Hệ thống")} · <time dateTime={log.created_at}>{dates.format(new Date(log.created_at))}</time></small>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.empty}>{summary.auditTableReady
                ? en ? "No admin activity recorded yet." : "Chưa ghi nhận hoạt động quản trị nào."
                : en ? "Could not load the log." : "Không tải được nhật ký."}</p>
            )}
          </section>
        )}

        {isAdmin && (
          <section className={styles.paper}>
            <h2>{en ? "Operations" : "Vận hành"}</h2>
            <div className={styles.operations}>
              <Link href="/admin/users">
                <span>{en ? "Users" : "Người dùng"}</span>
                <strong>{number.format(counts.users)}</strong>
                <small>{counts.premiumUsers} Premium · {counts.staffCount} Admin/Editor</small>
              </Link>
              <Link href="/admin/users">
                <span>{en ? "Revenue" : "Doanh thu"}</span>
                <strong>{formatVnd(counts.totalRevenueVnd)}</strong>
                <small>{counts.paidOrders}/{counts.totalOrders} {en ? "orders paid" : "đơn đã thanh toán"}</small>
              </Link>
              <Link href="/admin/legacy?tab=ai">
                <span>{en ? "AI cost" : "Chi phí AI"}</span>
                <strong>${counts.totalAiCostUsd.toFixed(4)}</strong>
                <small>{number.format(counts.aiCalls)} {en ? "calls" : "lượt"}</small>
              </Link>
            </div>
          </section>
        )}
        <section className={styles.paper} id="roadmap">
          <h2>{en ? "Tools" : "Danh mục tiện ích"}</h2>
          <div className={styles.tools}>
            {tools.map(([href, text, count]) => (
              <Link key={href} href={href}>{text}{count !== undefined && <span>{number.format(count)}</span>}</Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

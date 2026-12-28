import { useEffect, useRef, type RefObject } from "react";
import { X } from "lucide-react";
import { DEFAULT_PUBLIC_HEADER_MENU } from "@/lib/appearance-runtime";
import type { PublicHeaderMenuItem } from "@/lib/appearance-shared";
import { isExamRoomPath } from "@/lib/exam-auth-shared";
import styles from "./site-navigation.module.css";

// Keep the existing header in Admin, the exam workspaces (including review),
// and the standalone mock and sample assessment screens.
export function siteHeaderVariant(pathname: string) {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "admin";
  if (isExamRoomPath(pathname) || /^\/(mock-test|daily-exam|demo\/writing)(?:\/|$)/.test(pathname)) {
    return "exam";
  }
  return "public";
}

// Group only adjacent, unmodified skill destinations. Preserve CMS labels, order,
// visibility and any custom submenus. The drawer always lists the original items.
export function publicDesktopLinks(items: PublicHeaderMenuItem[]) {
  const links = [...items];
  const isSkill = (item: PublicHeaderMenuItem) =>
    !item.children?.length && DEFAULT_PUBLIC_HEADER_MENU.some(
      (skill) => skill.id.startsWith("hdr-ielts-") && skill.id === item.id && skill.href === item.href
    );
  const start = links.findIndex(isSkill);
  if (start >= 0) {
    let end = start + 1;
    while (end < links.length && isSkill(links[end])) end++;
    if (end - start > 1) {
      links.splice(start, end - start, {
        id: "public-skills", labelVi: "Luyện thi IELTS", labelEn: "IELTS practice",
        href: "/tests", icon: "GraduationCap", visible: true, children: links.slice(start, end),
      });
    }
  }
  if (!items.some((item) => item.href === "/he-ielts")) {
    links.push({
      id: "public-quiz", labelVi: "Hệ IELTS 90s", labelEn: "90s IELTS Quiz",
      href: "/he-ielts", icon: "Sparkles", visible: true,
    });
  }
  return links;
}

export function NavigationLayer({
  modal, close, isEn, children,
}: { modal: boolean; close: () => void; isEn: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [modal]);

  if (!modal) return children;
  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby="site-menu-title"
      onCancel={close}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
    >
      <div className={styles.sheetTitle}>
        <strong id="site-menu-title">{isEn ? "Explore" : "Khám phá"}</strong>
        <button type="button" onClick={close} aria-label={isEn ? "Close menu" : "Đóng menu"}>
          <X className="size-5" aria-hidden />
        </button>
      </div>
      {children}
    </dialog>
  );
}

// On mobile, the keyboard can shrink the visual viewport without changing dvh.
export function useSearchViewport(open: boolean, ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const overlay = ref.current?.parentElement;
    if (!viewport || !overlay) return;

    const resize = () => {
      overlay.style.setProperty("--visible-height", `${viewport.height}px`);
      overlay.style.setProperty("--viewport-top", `${viewport.offsetTop}px`);
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
      overlay.style.removeProperty("--visible-height");
      overlay.style.removeProperty("--viewport-top");
    };
  }, [open, ref]);
}

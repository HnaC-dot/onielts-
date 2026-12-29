import { describe, expect, it } from "vitest";
import { adminLocation, visibleAdminNavigation } from "@/components/admin/admin-navigation";
import { DEFAULT_ADMIN_SIDEBAR_MENU, type AdminMenuGroup } from "@/lib/appearance-shared";

const parent = { id: "library", labelVi: "Ngân hàng", labelEn: "Library", href: "/admin/tests", icon: "BookOpen", visible: true };
const groups: AdminMenuGroup[] = [
  { id: "hidden", labelVi: "Ẩn", labelEn: "", visible: false, items: [parent] },
  { id: "custom", labelVi: "Nội dung", labelEn: "Content", visible: true, items: [
    { ...parent, children: [
      { ...parent, id: "reading", labelVi: "Đọc", labelEn: "", href: "/admin/tests?skill=reading" },
      { ...parent, id: "edit", labelVi: "Câu hỏi", href: "/admin/tests/new", visible: false },
      { ...parent, id: "unsafe", href: "//example.test" },
      { ...parent, id: "staff", href: "/admin/users?role=admin" },
      { ...parent, id: "settings", href: "/admin/settings/extra" },
    ] },
    { ...parent, id: "adminOnly", href: "/admin/analytics", adminOnly: true },
    { ...parent, id: "link", href: "/admin/pages" },
  ] },
];

describe("CMS navigation", () => {
  it("keeps CMS ordering and drops invisible and unsafe subitems", () => {
    const visible = visibleAdminNavigation(groups, true);
    expect(visible.map(g => g.id)).toEqual(["custom"]);
    expect(visible[0].items.map(item => item.id)).toEqual(["library", "adminOnly", "link"]);
    expect(visible[0].items[0].children.map(item => item.id)).toEqual(["reading", "staff", "settings"]);
  });

  it("keeps restricted destinations out of an editor's menu, including nested links", () => {
    const visible = visibleAdminNavigation(groups, false);
    expect(visible[0].items.map(item => item.id)).toEqual(["library", "link"]);
    expect(visible[0].items[0].children.map(item => item.id)).toEqual(["reading"]);
  });

  it("selects the filtered destination and falls back to its Vietnamese label", () => {
    const active = adminLocation(visibleAdminNavigation(groups, true), "/admin/tests", "q=ielts&skill=reading", "", true);
    expect(active.item?.id).toBe("reading");
    expect(active.parent?.id).toBe("library");
    expect(active.label).toBe("Đọc");
  });

  it("keeps the parent label while editing and distinguishes Listening from a test id", () => {
    const visible = visibleAdminNavigation(groups, true);
    expect(adminLocation(visible, "/admin/tests/test-r-1", "", "", true)).toMatchObject({ label: "Library", subLabel: "Edit" });
    expect(adminLocation(visible, "/admin/tests/new", "", "", false)).toMatchObject({ label: "Ngân hàng", subLabel: "Tạo mới" });
    expect(adminLocation(visible, "/admin/tests/listening", "", "", true).subLabel).toBe("IELTS Listening");
    expect(adminLocation(visible, "/admin/tests-archive", "", "", true).item).toBeUndefined();
  });

  it("does not fall back to the dashboard on unlisted routes", () => {
    expect(adminLocation(DEFAULT_ADMIN_SIDEBAR_MENU, "/admin/courses", "", "", false).item).toBeUndefined();
  });
});

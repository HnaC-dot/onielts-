import { DEFAULT_ADMIN_SIDEBAR_MENU, isSafeNavHref, type AdminMenuGroup, type MenuSubItem } from "@/lib/appearance-shared";

const restricted = DEFAULT_ADMIN_SIDEBAR_MENU.flatMap(group =>
  group.items.filter(item => item.adminOnly).map(item => item.href)
);

export function menuLabel(item: Pick<MenuSubItem, "labelVi" | "labelEn">, en: boolean) {
  return en && item.labelEn ? item.labelEn : item.labelVi;
}

export function visibleAdminNavigation(groups: AdminMenuGroup[], isAdmin: boolean) {
  const allowed = (item: MenuSubItem & { adminOnly?: boolean }) => {
    const href = item.href.trim();
    if (!item.visible || !href || !isSafeNavHref(href)) return false;
    if (isAdmin) return true;
    const path = href.split(/[?#]/)[0].toLowerCase();
    return !item.adminOnly && !restricted.some(route => path === route || path.startsWith(route + "/"));
  };
  return groups.filter(group => group.visible).map(group => ({
    ...group,
    items: group.items.filter(allowed).map(item => ({
      ...item,
      children: (item.children ?? []).filter(allowed),
    })),
  })).filter(group => group.items.length);
}

// A single match drives current link, breadcrumb, title and document title.
// A configured child or filtered destination outranks its parent.
export function adminLocation(groups: AdminMenuGroup[], path: string, query: string, hash: string, en: boolean) {
  const current = new URLSearchParams(query);
  const candidates = groups.flatMap(group => group.items.flatMap(parent =>
    [parent, ...(parent.children ?? [])].flatMap(item => {
      if (!item.href.startsWith("/")) return [];
      const url = new URL(item.href, "https://local.invalid");
      const base = url.pathname.replace(/\/+$/, "");
      if (!base || (base !== path && (base === "/admin" || !path.startsWith(base + "/")))) return [];
      if (url.hash && url.hash !== hash) return [];
      if (![...url.searchParams].every(([key, value]) => current.getAll(key).includes(value))) return [];
      return [{ group, parent, item, base, specificity: url.searchParams.size + Number(!!url.hash) }];
    })
  ));
  const match = candidates.sort((a, b) => b.base.length - a.base.length || b.specificity - a.specificity)[0];
  const tail = match && path !== match.base ? path.slice(match.base.length + 1) : "";
  const subLabel = tail === "new" ? (en ? "Create new" : "Tạo mới")
    : tail === "import" ? (en ? "Bulk import" : "Nhập hàng loạt")
    : tail === "listening" ? "IELTS Listening"
    : tail ? (en ? "Edit" : "Chỉnh sửa") : null;
  const item = match?.item;
  return {
    item,
    parent: match && match.item !== match.parent ? match.parent : null,
    group: match?.group,
    label: item ? menuLabel(item, en) : null,
    subLabel,
  };
}

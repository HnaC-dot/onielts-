import { NextResponse } from "next/server";
import { recordAuditLog, requireStaff, verifySameOrigin } from "@/lib/admin-auth";
import { updateAdminUserSafe } from "@/lib/cms-system";
import { deleteOrAnonymizeUserAccount } from "@/lib/dsar-server";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Yêu cầu khác nguồn không hợp lệ." },
      { status: 403 }
    );
  }
  const guard = await requireStaff("admin");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON không hợp lệ." }, { status: 400 });
  }

  const res = await updateAdminUserSafe(id, body, guard.user);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Yêu cầu khác nguồn không hợp lệ." },
      { status: 403 }
    );
  }
  const guard = await requireStaff("admin");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (id === guard.user.id) {
    return NextResponse.json(
      { error: "Quản trị viên không thể tự xóa chính mình tại trang quản trị." },
      { status: 400 }
    );
  }

  const result = await deleteOrAnonymizeUserAccount({
    userId: id,
    actorId: guard.user.id,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await recordAuditLog({
    actor: guard.user,
    action: "dsar_delete_user",
    entityType: "user",
    entityId: id,
    entityLabel: id,
    summary: "Deleted and anonymized user account via DSAR admin endpoint",
  });

  return NextResponse.json({ ok: true });
}

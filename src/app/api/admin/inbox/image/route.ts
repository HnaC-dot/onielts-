import { requireStaff } from "@/lib/admin-auth";
import { readStore } from "@/lib/store";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { z } from "zod";

export async function GET(req: Request) {
  const guard = await requireStaff("editor");
  if (!guard.ok) return guard.response;
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !z.uuid().safeParse(id).success) return new Response(null, { status: 400 });

  let image: string | undefined;
  if (isSupabaseConfigured()) {
    const admin = createSupabaseAdminClient();
    if (!admin) return new Response(null, { status: 503 });
    const { data, error } = await admin.from("contact_messages")
      .select("onie_image").eq("id", id).maybeSingle();
    if (error) return new Response(null, { status: 500 });
    image = data?.onie_image;
  } else {
    image = readStore().contact_messages.find((item) => item.id === id)?.onie_image;
  }

  if (!image) return new Response(null, { status: 404 });
  return new Response(Buffer.from(image, "base64"), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": 'inline; filename="onie.webp"',
    },
  });
}

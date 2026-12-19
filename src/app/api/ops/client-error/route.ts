import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { readJsonBody } from "@/lib/request-json";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { logError } from "@/lib/logger";

export const dynamic = "force-dynamic";

const clientErrorSchema = z.object({
  source: z.enum(["route-error-boundary", "root-global-error", "unhandled-rejection"]),
  name: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(400),
  digest: z.string().trim().max(80).nullable().optional(),
  pathname: z.string().trim().min(1).max(200),
  stack: z.string().max(1000).optional(),
});

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  }

  const rate = await checkRateLimit(
    `ops-client-error:${getRequestClientKey(req)}`,
    20,
    60_000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many error reports." },
      { status: 429 }
    );
  }

  const jsonResult = await readJsonBody(req, 8_192);
  if (!jsonResult.ok) return jsonResult.response;

  const parsed = clientErrorSchema.safeParse(jsonResult.data);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid error payload." }, { status: 400 });
  }

  const cleanPathname = parsed.data.pathname.split("?")[0]?.split("#")[0] || "/";
  const syntheticError = new Error(parsed.data.message);
  syntheticError.name = parsed.data.name;
  if (parsed.data.stack) {
    syntheticError.stack = parsed.data.stack;
  }

  logError(`client.${parsed.data.source}`, syntheticError, {
    pathname: cleanPathname,
    digest: parsed.data.digest ?? null,
    userAgent: req.headers.get("user-agent")?.slice(0, 140) ?? null,
  });

  return NextResponse.json(
    { ok: true },
    { status: 202, headers: { "Cache-Control": "no-store" } }
  );
}

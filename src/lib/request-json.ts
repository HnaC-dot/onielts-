import { NextResponse } from "next/server";

export const MAX_FUNCTION_BODY = 4_000_000;

export async function readBoundedBody(req: Request, limit = MAX_FUNCTION_BODY) {
  const tooLarge = () => ({
    ok: false as const,
    response: NextResponse.json({
      error: limit === MAX_FUNCTION_BODY ? "Tổng dữ liệu gửi tối đa 4 MB. Hãy giảm kích thước tệp." : "Dữ liệu gửi vượt giới hạn cho phép.",
    }, { status: 413 }),
  });
  if (Number(req.headers.get("content-length")) > limit) return tooLarge();
  const reader = req.body?.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          void reader.cancel().catch(() => undefined);
          return tooLarge();
        }
        parts.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  return { ok: true as const, body: new Response(Buffer.concat(parts), {
    headers: { "Content-Type": req.headers.get("content-type") ?? "" },
  }) };
}

/**
 * Safely parses a JSON request body, returning a clean HTTP 400 response
 * on empty or malformed JSON instead of letting `req.json()` throw into a
 * generic 500 Internal Server Error handler.
 */
export async function readJsonBody<T = unknown>(
  req: Request, limit?: number
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  try {
    const bounded = limit ? await readBoundedBody(req, limit) : null;
    if (bounded && !bounded.ok) return bounded;
    const data = (await (bounded?.body ?? req).json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Dữ liệu JSON không hợp lệ hoặc bị trống." },
        { status: 400 }
      ),
    };
  }
}

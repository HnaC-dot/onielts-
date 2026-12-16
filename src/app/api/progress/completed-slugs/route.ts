import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getUserCompletedTestsMap } from "@/lib/progress-analytics";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { completed: {} },
      { headers: { "Cache-Control": "private, max-age=30" } }
    );
  }

  try {
    const completed = await getUserCompletedTestsMap(user.id);
    return NextResponse.json(
      { completed },
      { headers: { "Cache-Control": "private, max-age=30" } }
    );
  } catch {
    return NextResponse.json(
      { completed: {} },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }
}

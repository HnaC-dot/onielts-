import { NextResponse } from "next/server";
import { getBandConversionTables } from "@/lib/db";

export async function GET() {
  const rows = await getBandConversionTables();
  return NextResponse.json(
    { rows },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    }
  );
}

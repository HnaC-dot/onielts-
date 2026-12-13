import Link from "next/link";
import { ArrowUpRight, ChevronRight, Headphones } from "lucide-react";
import { getSpeakingSample } from "@/content/demo/speaking";
import { DemoImpression } from "./demo-events";

export function SpeakingPreview({ en, placement }: { en: boolean; placement: "home" | "pricing" }) {
  if (!getSpeakingSample()) return null;
  const pricing = placement === "pricing";
  return (
    <DemoImpression placement={placement} skill="speaking">
      <Link href={`/demo/speaking?from=${placement}`} prefetch={false}
        target={pricing ? "_blank" : undefined} rel={pricing ? "noopener noreferrer" : undefined}
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-sky-50 p-3 text-center text-sm font-semibold text-sky-900 hover:underline dark:bg-sky-950 dark:text-sky-100">
        <Headphones className="size-5 shrink-0" aria-hidden />
        {en ? "Listen to a Speaking sample and read feedback" : "Nghe bài Speaking mẫu và xem nhận xét"}
        {pricing ? <>
          <span className="sr-only">{en ? "(new tab)" : "(thẻ mới)"}</span>
          <ArrowUpRight className="size-4 shrink-0" aria-hidden />
        </> : <ChevronRight className="size-4 shrink-0" aria-hidden />}
      </Link>
    </DemoImpression>
  );
}

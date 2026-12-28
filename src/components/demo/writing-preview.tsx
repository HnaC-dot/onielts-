import Link from "next/link";
import { ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";
import { essay, getFeedback, getNotes, wordCount } from "@/content/demo/writing";
import { WidgetSlot } from "../home/widget-slot";
import home from "../home/home.module.css";
import { DemoImpression } from "./demo-events";
import styles from "./writing-preview.module.css";

export function WritingPreview({ en }: { en: boolean }) {
  const { band, criteria } = getFeedback(en);
  const example = getNotes(en)[0];
  const paragraph = essay[example.paragraph];
  const before = paragraph.slice(paragraph.lastIndexOf(". ", example.start) + 2, example.start);
  const end = example.start + example.text.length;
  const after = paragraph.slice(end, paragraph.indexOf(".", end) + 1);

  return (
    <DemoImpression placement="home">
      <article className={styles.paper} aria-label={en ? "Sample Writing feedback" : "Bài chấm Writing mẫu"}>
        <div className={styles.paperHead}>
          <div>
            <h2 className="text-lg font-bold tracking-tight">Writing Task 2</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {wordCount} {en ? "words" : "từ"} · {en ? "Sample, no credits used" : "Bài mẫu, không trừ lượt"}
            </p>
          </div>
          <div className={styles.score}>
            <svg viewBox="0 0 105 74" aria-hidden fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6">
              <path d="M80 9C49 -2 5 12 3 40C0 75 75 81 97 48C119 14 65 -6 24 16" />
            </svg>
            <span>Band <span className="sr-only">{en ? "estimate" : "tham khảo"}</span></span>
            <strong>{band.toFixed(1)}</strong>
          </div>
        </div>
        <p className={styles.sentence} lang="en">
          {before}<del>{example.text}</del>{after}
        </p>
        <div className={styles.annotation}>
          <WidgetSlot name="mascot" className={home.mascot} />
          <h3 className="text-sm font-bold">{en ? "Onie’s suggestion" : "Gợi ý của Onie"}</h3>
          <p lang="en" className="my-2">{before}<ins>{example.fix}</ins>{after}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">{example.reason}</p>
        </div>
        <div className={styles.paperFoot}>
          <details>
            <summary>
              {en ? "Band breakdown" : "Điểm từng tiêu chí"}
              <ChevronDown className="size-4 shrink-0" aria-hidden />
            </summary>
            <dl>
              {criteria.map(c => (
                <div className="flex items-baseline justify-between gap-2" key={c.label}>
                  <dt lang="en">{c.label}</dt>
                  <dd className="font-bold tabular-nums">{c.score.toFixed(1)}</dd>
                </div>
              ))}
            </dl>
          </details>
          <Link href="/demo/writing?from=home" prefetch={false}>
            {en ? "Full assessment" : "Xem bài chấm đầy đủ"}
            <ChevronRight aria-hidden className="size-4 shrink-0" />
          </Link>
        </div>
      </article>
    </DemoImpression>
  );
}

export function PricingDemoLink({ en }: { en: boolean }) {
  // Open separately so even an applied promo and a plan selected in memory stay intact.
  return (
    <DemoImpression placement="pricing">
      <Link href="/demo/writing?from=pricing" prefetch={false} target="_blank" rel="noopener noreferrer"
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-800 hover:underline dark:bg-emerald-950 dark:text-emerald-200">
        {en ? "See a Writing assessment in a new tab" : "Xem bài chấm Writing mẫu trong thẻ mới"}
        <ArrowUpRight className="size-4 shrink-0" aria-hidden />
      </Link>
    </DemoImpression>
  );
}

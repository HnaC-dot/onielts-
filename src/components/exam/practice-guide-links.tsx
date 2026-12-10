import Link from "next/link";
import { practiceGuides } from "@/lib/practice-guides";

export function PracticeGuideLinks({
  tests,
  skill,
  isEn,
}: {
  tests: readonly { slug: string; title: string }[];
  skill: "reading" | "listening" | "writing";
  isEn: boolean;
}) {
  const examples = tests.flatMap(({ slug, title }) => {
    const guide = practiceGuides[slug];
    return guide?.skill === skill ? [{ slug, title, guide }] : [];
  });
  if (!examples.length) return null;

  return (
    <section aria-labelledby="practice-guide-links" className="space-y-3">
      <h2 id="practice-guide-links" className="text-lg font-bold text-slate-900 dark:text-white">
        {isEn ? "Choose a test by practice goal" : "Chọn đề theo mục tiêu luyện tập"}
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {examples.map(({ slug, title, guide }) => (
          <li key={slug}>
            <Link
              href={`${skill === "writing" ? "/writing" : "/tests"}/${slug}`}
              prefetch={false}
              className="block rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-500 hover:border-emerald-500 dark:border-slate-800 dark:text-slate-300"
            >
              <span className="block font-semibold text-emerald-700 dark:text-emerald-400">
                {guide.focus[isEn ? "en" : "vi"]}
              </span>
              {title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

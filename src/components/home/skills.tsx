import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import type { computeTestCounts } from "@/lib/platform-stats";
import styles from "./home.module.css";

export const skills = {
  reading: {
    label: "Reading", href: READING_TESTS_HUB,
    tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  },
  listening: {
    label: "Listening", href: LISTENING_TESTS_HUB,
    tone: "bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  },
  writing: {
    label: "Writing", href: "/writing",
    tone: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  },
  speaking: {
    label: "Speaking", href: "/speaking",
    tone: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
  },
} as const;

type Skill = keyof typeof skills;

// The four subjects use the same pen weight, with a different study object in each.
export function SkillDrawing({ skill }: { skill: Skill }) {
  return (
    <svg viewBox="0 0 72 66" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      {skill === "reading" && (
        <g transform="rotate(-8 36 33)">
          <path d="M6 17Q21 14 36 24Q51 14 66 17V56Q50 53 36 60Q22 53 6 56Z" className="fill-emerald-400" />
          <path d="M10 11Q26 10 36 19Q47 10 62 11V49Q47 49 36 56Q24 49 10 49Z" className="fill-white dark:fill-emerald-900" />
          <path d="M36 19V56M16 21Q24 21 30 25M16 28Q24 28 30 32M16 35Q24 35 28 38M42 32Q49 28 56 28M42 39Q49 35 56 35" strokeWidth="1.7" />
          <path d="M46 14L46 25L51 21L55 23V11Z" className="fill-emerald-400" />
        </g>
      )}
      {skill === "listening" && (
        <g transform="rotate(9 36 33)">
          <path d="M9 41V32a27 27 0 0 1 54 0v9h-6V32a21 21 0 0 0-42 0v9Z" className="fill-sky-300" />
          <path d="M17 33C3 33 2 54 17 55M55 33C69 33 70 54 55 55" className="fill-sky-400" />
          <rect x="14" y="30" width="11" height="28" rx="5" className="fill-sky-200 dark:fill-sky-800" />
          <rect x="47" y="30" width="11" height="28" rx="5" className="fill-sky-200 dark:fill-sky-800" />
          <path d="M31 40V46M36 35V51M41 39V47" />
        </g>
      )}
      {skill === "writing" && (
        <>
          <g transform="rotate(-8 32 35)">
            <rect x="11" y="10" width="40" height="50" rx="4" className="fill-amber-300" />
            <rect x="16" y="6" width="39" height="49" rx="4" className="fill-white dark:fill-amber-950" />
            <path d="M23 18H45M23 25H39M23 32H34M23 46H28" strokeWidth="1.7" />
          </g>
          <g transform="rotate(39 50 32)">
            <path d="M44 11Q44 7 48 7H52Q56 7 56 11V44L50 54L44 44Z" className="fill-amber-300" />
            <path d="M44 16H56M44 43H56M50 21V39M49 51H51" />
          </g>
        </>
      )}
      {skill === "speaking" && (
        <g transform="rotate(12 36 33)">
          <rect x="23.5" y="5" width="25" height="37" rx="12.5" className="fill-rose-300 dark:fill-rose-900" />
          <path d="M17 28V31a19 19 0 0 0 38 0V28M36 50V60M25 60H47M24 18H31M24 24H31M24 30H31M48 18H41M48 24H41M48 30H41" />
          <path d="M14 14V23M9 16V21M58 14V23M63 16V21" />
        </g>
      )}
    </svg>
  );
}

export function SkillLinks({ counts, en }: { counts: ReturnType<typeof computeTestCounts>; en: boolean }) {
  return (
    <nav aria-labelledby="skills-title" className={styles.skills}>
      <div className={styles.heading}>
        <h2 id="skills-title" className="ht-home-h2">{en ? "Practise by skill" : "Luyện theo kỹ năng"}</h2>
        <Link href="/tests" className={styles.more} prefetch={false}>
          {en ? "All tests" : "Tất cả đề thi"} <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      <div className={styles.skillGrid}>
        {(Object.keys(skills) as Skill[]).map(skill => {
          const { href, label, tone } = skills[skill];
          const count = counts[`${skill}TestCount`];
          return (
            <Link key={skill} href={href} prefetch={false} className={`${styles.skill} ${tone}`}>
              <SkillDrawing skill={skill} />
              <span>
                <strong>{label}</strong>
                <span>{count} {en ? (count === 1 ? "test" : "tests") : "đề luyện tập"}</span>
              </span>
              <ArrowUpRight className="size-5" aria-hidden />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

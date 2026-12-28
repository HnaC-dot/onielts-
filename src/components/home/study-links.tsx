import Link from "next/link";
import { BookMarked, CalendarDays, Calculator, ChevronRight, FilePenLine, Layers3, ListChecks, Video } from "lucide-react";
import type { HomeSectionConfig } from "@/lib/appearance-shared";
import { listeningHubHref } from "@/lib/public-navigation";
import { FREE_LIMITS } from "@/lib/usage-limits";
import { cn } from "@/lib/utils";
import { WidgetSlot } from "./widget-slot";
import styles from "./home.module.css";

const studyLinks = [
  { href: "/vocabulary", Icon: BookMarked, vi: "Săn từ cùng Onie", en: "Reading vocabulary", note: "Học từ theo từng bài đọc", noteEn: "Study words by passage" },
  { href: "/flashcards", Icon: Layers3, vi: "Ôn Flashcards", en: "Review flashcards", note: "Ôn lại từ sắp quên", noteEn: "Review words due today", private: true },
  { href: "/he-ielts", Icon: ListChecks, vi: "Bạn thuộc hệ IELTS nào?", en: "What kind of learner are you?", note: "Trắc nghiệm 90 giây", noteEn: "Take a 90-second quiz" },
  { href: "/wrapped", Icon: CalendarDays, vi: "IELTS Wrapped", en: "IELTS Wrapped", note: "Xem lại tháng vừa qua", noteEn: "Your month in review", private: true },
];

const tools = [
  { href: "/band-calculator", Icon: Calculator, vi: "Tính điểm Band", en: "Band calculator", note: "Quy đổi điểm từng kỹ năng", noteEn: "Convert raw scores to Bands" },
  { href: listeningHubHref("video"), Icon: Video, vi: "Video chép chính tả", en: "Video dictation", note: "Nghe và chép từng câu", noteEn: "Type what you hear" },
  ...studyLinks.slice(0, 2),
];

const paths = [
  { href: "/writing/exercises", Icon: FilePenLine, vi: "Luyện viết từng câu", en: "Improve one sentence", note: "Viết lại câu trước khi làm cả bài Writing.", noteEn: "Practise a rewrite before taking a full Writing test." },
  { href: listeningHubHref("shadowing"), Icon: Video, vi: "Nghe và nhắc lại", en: "Listen and repeat", note: "Chọn một đoạn ngắn và nói theo bản ghi.", noteEn: "Pick a short recording and shadow the speaker." },
  ...studyLinks.slice(0, 2),
];

export function StudyLinks({ en, section, title, subtitle, limit }: {
  en: boolean; section?: HomeSectionConfig; title?: string; subtitle?: string; limit?: number;
}) {
  const entries = section?.id === "tools" ? tools : section ? paths : studyLinks;
  return (
    <section className={section ? cn(styles.section, styles.wrap) : styles.utilities}>
      {section && (
        <div className={styles.heading}>
          <div>
            <h2 className="ht-home-h2" data-title-size={section.titleSize || undefined}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {section.id === "testimonials" && (en ? section.badgeEn : section.badgeVi)}
        </div>
      )}
      <div className={styles.links}>
        {entries.slice(0, limit).map(item => (
          <Link key={item.href} href={item.href} prefetch={false} rel={"private" in item && item.private ? "nofollow" : undefined}>
            <item.Icon className="size-5 shrink-0" aria-hidden />
            <span>
              <strong>{en ? item.en : item.vi}</strong>
              <span className="mt-1 block text-sm text-muted-foreground">{en ? item.noteEn : item.note}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function OnieBenefits({ en, member, withMascot, hidePricing }: {
  en: boolean; member: boolean; withMascot?: boolean; hidePricing?: boolean;
}) {
  return (
    <section className={styles.benefits}>
      <div>
        {withMascot && <WidgetSlot name="mascot" className={styles.mascot} />}
        <h2 className="ht-home-h2">
          {member ? (en ? "Your Premium feedback" : "Chấm bài với Onie Premium")
            : (en ? "Try feedback from Onie" : "Thử chấm bài cùng Onie")}
        </h2>
        <p className="mt-2 leading-relaxed">
          {en ? "See which sentences to revise in Writing and what to work on in Speaking."
            : "Xem câu nào cần sửa trong bài Writing và điểm cần cải thiện trong bài nói Speaking."}
        </p>
        {!member && (
          <p className="mt-2 text-sm text-muted-foreground">
            {en ? "Free checks renew monthly. Premium allowances renew daily for each skill."
              : "Lượt chấm miễn phí được cấp lại mỗi tháng. Với Premium, từng kỹ năng có lượt chấm riêng mỗi ngày."}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-5">
        {(["Writing", "Speaking"] as const).map(skill => {
          const count = FREE_LIMITS[skill === "Writing" ? "writing_eval" : "speaking_eval"].limit;
          return (
            <Link key={skill} href={skill === "Writing" ? "/writing" : "/speaking"} prefetch={false} className={styles.more}>
              {skill}{!member && (en ? ` · ${count} free` : ` · ${count} lượt miễn phí`)}
              <ChevronRight className="size-4 shrink-0" aria-hidden />
            </Link>
          );
        })}
        {!member && !hidePricing && <Link href="/pricing" prefetch={false} className={styles.more}>
          {en ? "Compare Premium plans" : "Xem giá Premium"} <ChevronRight className="size-4" aria-hidden />
        </Link>}
      </div>
    </section>
  );
}

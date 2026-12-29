import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getVocabularyProgressForUser } from "@/lib/vocabulary-progress-server";
import {
  buildBreadcrumbJsonLd,
  buildCollectionItemListJsonLd,
  buildFaqPageJsonLd,
  getAppBaseUrl,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { catalog, totalEntries } from "../catalog";
import { lessons } from "../lessons";
import Vocabulary from "../vocabulary";
import "../vocabulary.css";

type Props = { params: Promise<{ lesson?: string[] }> };

const VOCAB_HUB_IMAGE = "/images/blog/giai-chi-tiet-cambridge-ielts-21-full-4-ky-nang.png";

async function resolveView({ params }: Props) {
  const { lesson = [] } = await params;
  if (lesson.length === 0) return { passage: 0, notebook: false };
  const slug = lesson.join("/");
  if (slug === "so-tay") return { passage: 0, notebook: true };
  const match = catalog.find((l) => slug === l.slug);
  if (!match) notFound();
  return { passage: match.ordinal, notebook: false };
}

export async function generateMetadata(props: Props) {
  const { passage, notebook } = await resolveView(props);
  const entry = passage > 0 ? catalog[passage - 1] : null;
  const article = passage > 0 ? lessons[passage - 1] : null;

  if (notebook) {
    return buildPublicPageMetadata({
      title: "Sổ tay từ vựng",
      pathname: "/vocabulary/so-tay",
      type: "website",
      description: "Danh sách từ vựng và bộ thẻ đã lưu cá nhân của bạn trên Ôn IELTS.",
      noindex: true,
    });
  }

  if (entry && article) {
    const title = `${entry.label} – Từ vựng Cambridge 21 Test ${entry.testNumber} Passage ${entry.p}`;
    const description = `${article.lead} Gồm 50 từ vựng cốt lõi, 150 cách paraphrase, câu gốc, Quiz 5 câu và file PDF miễn phí.`;
    return buildPublicPageMetadata({
      title,
      pathname: `/vocabulary/${entry.slug}`,
      type: "article",
      description,
      imageUrl: VOCAB_HUB_IMAGE,
      imageAlt: `Từ vựng Cambridge IELTS 21 Test ${entry.testNumber} Passage ${entry.p} – ${entry.label} trên Ôn IELTS`,
      keywords: [
        `từ vựng Cambridge IELTS 21 Test ${entry.testNumber}`,
        `Cambridge 21 Test ${entry.testNumber} Passage ${entry.p}`,
        entry.title,
        entry.label,
        `paraphrase ${entry.label}`,
        `từ vựng IELTS Reading ${entry.short}`,
        "IELTS Reading Vocabulary",
      ],
    });
  }

  return buildPublicPageMetadata({
    title: `Từ vựng Cambridge IELTS 21 (${totalEntries} từ & Paraphrase) – Săn từ cùng Onie`,
    pathname: "/vocabulary",
    type: "website",
    description: `Trọn bộ ${totalEntries} từ vựng và ${totalEntries * 3} cách paraphrase Cambridge IELTS 21 Reading (Test 1–4, 12 Passage) kèm câu gốc, phát âm UK/US, 12 file PDF miễn phí và đồng bộ Flashcard FSRS.`,
    imageUrl: VOCAB_HUB_IMAGE,
    imageAlt: "Săn từ cùng Onie — Trọn bộ 600 từ vựng Cambridge IELTS 21 Reading (Test 1–4) trên Ôn IELTS",
    keywords: [
      "từ vựng Cambridge IELTS 21",
      "từ vựng Cambridge 21 Reading",
      "paraphrase Cambridge IELTS 21",
      "từ vựng IELTS Reading theo đề",
      "từ vựng Cambridge 21 Test 1 2 3 4",
      "flashcard IELTS FSRS",
      "Săn từ cùng Onie",
    ],
  });
}

export default async function VocabularyPage(props: Props) {
  const [view, user] = await Promise.all([
    resolveView(props),
    getCurrentUser(),
  ]);
  const initialProgress = user
    ? await getVocabularyProgressForUser(user.id)
    : null;

  const entry = view.passage > 0 ? catalog[view.passage - 1] : null;
  const article = view.passage > 0 ? lessons[view.passage - 1] : null;
  const baseUrl = getAppBaseUrl();

  let jsonLdNodes: Record<string, unknown>[] = [];

  if (!view.notebook && entry && article) {
    const pathname = `/vocabulary/${entry.slug}`;
    const breadcrumb = buildBreadcrumbJsonLd([
      { name: "Trang chủ", pathname: "/" },
      { name: "Từ vựng IELTS Reading", pathname: "/vocabulary" },
      { name: `Cam 21 Test ${entry.testNumber} · Passage ${entry.p}: ${entry.label}`, pathname },
    ]);
    const learningResource = {
      "@context": "https://schema.org",
      "@type": "LearningResource",
      name: `${entry.title} – Từ vựng Cambridge 21 Test ${entry.testNumber} Passage ${entry.p}`,
      description: article.lead,
      url: `${baseUrl}${pathname}`,
      inLanguage: ["vi", "en"],
      educationalLevel: "IELTS Academic",
      learningResourceType: "Vocabulary Lesson",
      isAccessibleForFree: true,
      about: [entry.title, entry.short, `Cambridge IELTS 21 Test ${entry.testNumber}`],
      isPartOf: {
        "@type": "CollectionPage",
        name: "Săn từ cùng Onie – Từ vựng Cambridge IELTS 21 Reading",
        url: `${baseUrl}/vocabulary`,
      },
      publisher: {
        "@type": "Organization",
        name: "Ôn IELTS",
        url: baseUrl,
      },
    };
    jsonLdNodes = [breadcrumb, learningResource];
  } else if (!view.notebook) {
    const breadcrumb = buildBreadcrumbJsonLd([
      { name: "Trang chủ", pathname: "/" },
      { name: "Từ vựng Cambridge IELTS 21 Reading", pathname: "/vocabulary" },
    ]);
    const itemList = buildCollectionItemListJsonLd({
      name: `Trọn bộ ${totalEntries} từ vựng Cambridge IELTS 21 Reading (Test 1–4)`,
      description: `Danh sách 12 bài học từ vựng và paraphrase theo từng Passage của Cambridge IELTS 21 Academic Reading (Test 1 đến Test 4), kèm PDF miễn phí và Quiz 5 câu.`,
      pathname: "/vocabulary",
      items: catalog.map((item) => ({
        name: `Cam 21 Test ${item.testNumber} Passage ${item.p}: ${item.title} (${item.short})`,
        pathname: `/vocabulary/${item.slug}`,
      })),
      maxItems: catalog.length,
    });
    const faqJsonLd = buildFaqPageJsonLd([
      {
        question: "Bộ từ vựng Cambridge IELTS 21 Reading trên Ôn IELTS gồm những đề nào?",
        answer: `Bộ từ vựng hiện đã đầy đủ cả 4 đề Cambridge IELTS 21 Academic Reading (Test 1, Test 2, Test 3 và Test 4 — 12 Passage), tổng cộng ${totalEntries} từ & cụm từ cốt lõi và ${totalEntries * 3} cách diễn đạt paraphrase kèm 12 file PDF miễn phí.`,
      },
      {
        question: "Mỗi bài học từ vựng có hỗ trợ nghe phát âm và ôn Flashcard không?",
        answer:
          "Có. Mỗi bài gồm 50 từ kèm IPA, nghĩa tiếng Việt sát ngữ cảnh, 3 từ đồng nghĩa, phát âm Anh-Anh (UK) / Anh-Mỹ (US), bài Quiz 5 câu và nút đồng bộ trực tiếp sang VocabLoop Flashcards (FSRS) để ôn lặp lại ngắt quãng.",
      },
      {
        question: "Nên học từ vựng Cambridge 21 trước hay làm đề Reading trước?",
        answer:
          "Nếu mục tiêu Band 6.5+, bạn nên làm đề trước để phát hiện lỗi sai do bẫy paraphrase rồi mới học lại bộ 50 từ của Passage đó. Nếu đang ở nền Band 5.0–5.5, bạn có thể đọc lướt 3 điểm dừng ngữ cảnh trước khi vào làm bài.",
      },
    ]);
    jsonLdNodes = [breadcrumb, itemList, faqJsonLd];
  }

  return (
    <>
      {jsonLdNodes.map((node, idx) => (
        <script
          key={idx}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(node) }}
        />
      ))}
      <Vocabulary
        key={`${user?.id ?? "guest"}:${view.notebook ? "notebook" : view.passage}`}
        {...view}
        ownerId={user?.id ?? "guest"}
        authenticated={Boolean(user)}
        initialProgress={initialProgress}
      />
    </>
  );
}

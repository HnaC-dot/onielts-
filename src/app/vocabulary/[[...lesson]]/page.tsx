import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { lessons } from "../lessons";
import Vocabulary from "../vocabulary";
import "../vocabulary.css";

type Props = { params: Promise<{ lesson?: string[] }> };

async function resolveView({ params }: Props) {
  const { lesson = [] } = await params;
  if (lesson.length === 0) return { passage: 0, notebook: false };
  const slug = lesson.join("/");
  if (slug === "so-tay") return { passage: 0, notebook: true };
  const match = lessons.find(
    (l) => slug === "cambridge-21-test-1-passage-" + l.p,
  );
  if (!match) notFound();
  return { passage: match.p, notebook: false };
}

export async function generateMetadata(props: Props) {
  const { passage, notebook } = await resolveView(props);
  const article = lessons[passage - 1];
  return buildPublicPageMetadata({
    title: article
      ? article.title + " – Từ vựng Cambridge 21 Test 1 Passage " + passage
      : notebook
        ? "Sổ tay từ vựng"
        : "Săn từ cùng Onie – Từ vựng IELTS Reading",
    pathname:
      "/vocabulary" +
      (article
        ? "/cambridge-21-test-1-passage-" + passage
        : notebook
          ? "/so-tay"
          : ""),
    type: article ? "article" : "website",
    description:
      article?.lead ??
      "Học 50 từ và cụm từ trong mỗi bài IELTS Reading qua câu gốc, từ gần nghĩa, flashcard và quiz cùng Onie.",
    noindex: notebook,
  });
}

export default async function VocabularyPage(props: Props) {
  const [view, user] = await Promise.all([resolveView(props), getCurrentUser()]);
  return (
    <Vocabulary
      key={view.notebook ? "notebook" : view.passage}
      {...view}
      authenticated={Boolean(user)}
    />
  );
}

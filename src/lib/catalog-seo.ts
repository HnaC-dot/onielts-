import { buildPaginatedHref, paginateItems, parsePageParam } from "@/components/exam/catalog-pagination";

type Query = { source?: string | string[]; collection?: string | string[]; page?: string | string[] };

// Only published collection names enter metadata, links and structured data.
export function catalogSelection<T>(items: T[], label: (item: T) => string, query: Query,
  key: "source" | "collection", path: string, unpaged = false) {
  const raw = query[key];
  const requested = typeof raw === "string" ? raw.trim() : "";
  const filter = requested && requested !== "all" && items.some(item => label(item) === requested)
    ? requested : "all";
  const matching = filter === "all" ? items : items.filter(item => label(item) === filter);
  const pagination = paginateItems(matching, parsePageParam(query.page), unpaged ? Math.max(1, matching.length) : undefined);
  return {
    filter,
    pagination,
    canonical: buildPaginatedHref(path, { [key]: filter }, pagination.currentPage),
  };
}

export function catalogMetadata(skill: "Reading" | "Listening" | "Writing" | "Speaking",
  selected: ReturnType<typeof catalogSelection>, en: boolean, collectionName = selected.filter) {
  const { currentPage, totalPages, totalItems, startIndex, endIndex } = selected.pagination;
  const collection = selected.filter === "all" ? "" : " · " + collectionName;
  const page = currentPage > 1 ? (en ? " · Page " : " · Trang ") + currentPage : "";
  const range = totalPages > 1
    ? (en ? "Tests " + startIndex + "–" + endIndex + " of " + totalItems + ". "
      : "Đề " + startIndex + "–" + endIndex + " trong " + totalItems + " đề. ") : "";
  const copy = {
    Reading: ["Read IELTS passages, check your band score and review answers with bilingual explanations.",
      "Luyện IELTS Reading trên máy tính, xem điểm Band và giải thích đáp án bằng tiếng Việt và tiếng Anh."],
    Listening: ["Practise IELTS Listening with audio, transcripts, answers and explanations.",
      "Luyện IELTS Listening theo bộ đề, nghe lại audio, xem transcript và giải thích đáp án."],
    Writing: ["Practise IELTS Writing Tasks 1 and 2 and get feedback on your essays from Onie.",
      "Luyện IELTS Writing Task 1 và Task 2 trên máy tính, nhận góp ý cho bài viết từ Onie."],
    Speaking: ["Practise IELTS Speaking Parts 1–3, record your answers and review feedback from Onie.",
      "Luyện IELTS Speaking Part 1–3, nghe câu hỏi, ghi âm câu trả lời và nhận góp ý từ Onie."],
  }[skill];
  const count = totalItems ? totalItems + " " : "";
  const answers = skill === "Reading" || skill === "Listening";
  const title = en ? count + "IELTS " + skill + " practice tests" + (answers ? " with answers" : "")
    : (count ? count + "đề" : "Đề") + " luyện thi IELTS " + skill + (answers ? " có đáp án" : " trên máy tính");
  const isFiltered = selected.filter !== "all";
  return {
    title: title + collection + page,
    description: range + copy[en ? 0 : 1],
    pathname: selected.canonical,
    ...(isFiltered ? { noindex: true, robotsFollow: true } : {}),
  };
}

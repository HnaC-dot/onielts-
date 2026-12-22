// Shared by the article routes, sitemap and VocabLoop without loading the word lists.
const entries = [
  { title: "The Davies Sisters", short: "Nghệ thuật", topicEn: "Art" },
  { title: "Why we need silence", short: "Sức khỏe", topicEn: "Health" },
  { title: "The World of Sugar", short: "Kinh tế", topicEn: "Economy" },
  { title: "Do animals dream?", short: "Giấc ngủ", topicEn: "Sleep" },
  { title: "Mapungubwe", short: "Khảo cổ học", topicEn: "Archaeology" },
  {
    title: "Artificial Intelligence",
    short: "Công nghệ",
    topicEn: "Technology",
  },
  { title: "Saving the saiga", short: "Bảo tồn", topicEn: "Conservation" },
  {
    title: "The problems of getting around the city of Dar es Salaam",
    short: "Đô thị",
    label: "Getting around Dar es Salaam",
    topicEn: "Cities",
  },
  { title: "Rethinking the Past", short: "Tiến hóa", topicEn: "Evolution" },
  {
    title:
      "The problems and benefits created by the spread of the water hyacinth in Kenya",
    short: "Môi trường",
    label: "Water hyacinth in Kenya",
    topicEn: "Environment",
  },
  {
    title: "How could multilingualism benefit India's poorest schoolchildren?",
    short: "Giáo dục",
    label: "Multilingualism in Indian schools",
    topicEn: "Education",
  },
  {
    title: "The Globemakers: The Curious Story of an Ancient Craft",
    short: "Thủ công",
    label: "The Globemakers",
    topicEn: "Crafts",
  },
];

export const catalog = entries.map((entry, index) => {
  const testNumber = Math.floor(index / 3) + 1;
  const p = (index % 3) + 1;
  return {
    ...entry,
    label: entry.label ?? entry.title,
    testNumber,
    p,
    // Keep Test 1 deck IDs and recent-lesson numbers from the original notebook.
    id: testNumber === 1 ? `p${p}` : `p${testNumber}-${p}`,
    ordinal: index + 1,
    slug: `cambridge-21-test-${testNumber}-passage-${p}`,
    source: `cambridge-ielts-21-academic-reading-test-${testNumber}`,
    pdf: `Cam21-T${testNumber}-P${p}.pdf`,
  };
});

export const testNumbers = [...new Set(catalog.map((l) => l.testNumber))];
export const totalEntries = catalog.length * 50;

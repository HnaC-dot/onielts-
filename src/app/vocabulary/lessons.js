import { catalog } from "./catalog";
import first from "./data.json";
import second from "./test-2.json";
import third from "./test-3.json";
import fourth from "./test-4.json";
import articles from "./articles.json";

export const words = [first, second, third, fourth].flatMap((data, i) =>
  data.items.map((w) => ({ ...w, testNumber: i + 1 })),
);
const byId = new Map(words.map((w) => [w.id, w]));
export const get = (id) => byId.get(id);

export const labels = {
  n: "Danh từ",
  v: "Động từ",
  adj: "Tính từ",
  adv: "Trạng từ",
  prep: "Giới từ",
  phr: "Cụm từ",
};
export const labelsEn = {
  n: "Noun",
  v: "Verb",
  adj: "Adjective",
  adv: "Adverb",
  prep: "Preposition",
  phr: "Phrase",
};
const firstArticles = [
  {
    heading: "Từ gia tài đến di sản nghệ thuật",
    subtitle: "Nghệ thuật và những nhà sưu tầm",
    lead: "Hai chị em người Wales đã biến gia tài thừa kế thành một bộ sưu tập tranh quý như thế nào? Cùng đọc câu chuyện của họ qua 50 từ và cụm từ nổi bật.",
    intro:
      "Hãy hình dung hai chị em đứng trước một bức tranh mà họ hoàn toàn đủ tiền mua. Điều gì khiến họ quay đi? Chìa khóa nằm ở sự khác biệt giữa khả năng chi trả và số tiền họ sẵn lòng bỏ ra.",
    stops: [
      [
        101,
        "Gia tài đến từ đâu?",
        "Tài sản của gia đình Davies bắt nguồn từ hai ngành kinh doanh của người ông. Để tìm chi tiết này, hãy bắt đầu từ cụm chỉ quá trình tích lũy tài sản.",
        "Gwendoline (1882-1951) and Margaret (1884-1963) Davies were the granddaughters of David Davies, a Welshman who [101|amassed] a [102|fortune] in the shipping and mining industries.",
      ],
      [
        120,
        "Có đủ tiền hay sẵn lòng trả?",
        "Hai chị em thích tranh của các danh họa xưa. Nhưng người viết để ngỏ hai khả năng khi lý giải vì sao họ ít mua. Hãy để ý cặp “if not … then …”.",
        "Quite simply, high quality Old Master works were, if not beyond their [120|means], then beyond what they were [121|willing] to pay for them.",
      ],
      [
        123,
        "Ai đã tác động đến quyết định mua tranh?",
        "Năm 1912, hai chị em mua những bức tranh Ấn tượng đầu tiên. Có hai cụm từ giúp ta nhận ra thái độ và vai trò của nhà buôn tranh Hugh Blaker.",
        "We know that Hugh Blaker, as a [123|champion] of contemporary French art, [124|had a hand in] the decision, and we know also that they would have seen examples on their various trips to Paris.",
      ],
    ],
    pairs: [
      [
        "01",
        "amassed a fortune",
        "their grandfather’s wealth",
        "Động từ và tân ngữ chuyển thành một cụm danh từ. Sau khi xác định đúng chỗ, hãy tìm ngành nghề ở cuối câu.",
      ],
      [
        "03",
        "extensive notes",
        "lengthy notes",
        "Extensive nhấn mạnh độ bao quát, còn lengthy nhấn mạnh độ dài. Cả hai giúp bạn nhận ra chi tiết về việc ghi chép.",
      ],
      [
        "08",
        "religious upbringing",
        "childhood",
        "Upbringing nói rõ cách hai chị em được nuôi dạy, trong khi childhood gọi tên cả giai đoạn tuổi thơ.",
      ],
      [
        "10",
        "a champion of",
        "opposed",
        "Đây là hai thái độ trái ngược. Champion đứng sau mạo từ a và chỉ một người nhiệt thành ủng hộ.",
      ],
    ],
    test: [101, 108, 120, 123, 135],
  },
  {
    heading: "Khi nào ta cần sự tĩnh lặng?",
    subtitle: "Tiếng ồn và sức khỏe",
    lead: "Vì sao ta vẫn nghe thấy âm thanh khi ở trong một không gian gần như yên tĩnh tuyệt đối? Khám phá ngôn ngữ của những nghiên cứu về tiếng ồn.",
    intro:
      "Khi đọc một bài khoa học, hãy phân biệt kết quả quan sát với lời giải thích. Những động từ và giới từ ngắn thường cho ta biết tác giả đang khẳng định điều gì.",
    stops: [
      [
        203,
        "Một tín hiệu sinh tồn",
        "Âm thanh không chỉ gây khó chịu. Từ góc độ tiến hóa, nó còn mang đến thông tin thiết yếu.",
        "From an evolutionary [202|perspective], sounds give us [203|vital] information, helping us navigate the world and [204|avoid] danger.",
      ],
      [
        222,
        "Thành phố giảm ồn thế nào?",
        "Hãy xem cây xanh tác động đến âm thanh ở mức độ nào.",
        "Other cities have [221|introduced] noise-reducing road coatings, for instance, alongside greenery that [222|muffles] sound.",
      ],
      [
        240,
        "Một mối liên hệ trong não",
        "Động từ sau tên mạng lưới cho biết người viết cẩn trọng đến mức nào khi nói về chứng trầm cảm.",
        "Float sessions uniquely decreased activity in the default mode network (DMN), a collection of brain regions commonly [240|linked with] depression.",
      ],
    ],
    pairs: [
      [
        "14",
        "reducing noise",
        "decrease the noise",
        "Cả hai cùng đề cập tới giảm mức tiếng ồn.",
      ],
      ["18", "focus on", "concentrate on", "Hai động từ đều đi với on."],
      [
        "21",
        "linked with",
        "associated with",
        "Hai cách diễn đạt chỉ mối liên hệ, chưa đủ để kết luận nguyên nhân.",
      ],
    ],
    test: [203, 213, 222, 229, 247],
  },
  {
    heading: "Từ cánh đồng đến bàn ăn",
    subtitle: "Nông nghiệp và thương mại",
    lead: "Theo chân Ulbe Bosma từ những ruộng mía đến thị trường toàn cầu. Học cách nhận ra quan điểm của tác giả trong một bài điểm sách.",
    intro:
      "Đường từng là hàng xa xỉ. Về sau, công nghệ và các chính sách thương mại làm thay đổi cả cách sản xuất lẫn tiêu dùng. Đâu là nhận xét của người viết, đâu là một sự kiện lịch sử?",
    stops: [
      [
        307,
        "Cạnh tranh trên thị trường",
        "Sản phẩm được nhắc tới ở đầu câu là đường củ cải. Hãy lần theo hệ quả của việc trợ cấp.",
        "It has also been massively [307|subsidised] and sold at artificially low prices on world markets, [308|threatening] the [309|livelihood] of producers of cane sugar.",
      ],
      [
        313,
        "Một quan niệm cần xem lại",
        "Cụm từ mở đầu cho thấy tác giả sắp bác bỏ một ý kiến phổ biến.",
        "[313|Contrary to] popular [315|belief], cane sugar production was never just [314|restricted] to large, dedicated plantations owned by rich men.",
      ],
      [
        341,
        "Đường đã được quảng bá ra sao?",
        "Cùng một sản phẩm nhưng hai động từ chỉ hai cách nhìn ở hai thời điểm khác nhau.",
        "Once [341|regarded as] a luxury, sugar came to be [342|promoted] as a valuable source of energy.",
      ],
    ],
    pairs: [
      [
        "29",
        "contrary to popular belief",
        "addressing a misconception",
        "Quan niệm phổ biến bị tác giả phản bác.",
      ],
      [
        "36",
        "came off worse",
        "were penalised",
        "Cả hai cho thấy một bên phải chịu bất lợi.",
      ],
      [
        "38",
        "promoted as",
        "marketed as",
        "Chú ý sản phẩm được quảng bá với đặc điểm gì.",
      ],
    ],
    test: [307, 320, 325, 339, 344],
  },
];

export const lessons = catalog.map((entry) => {
  const article =
    entry.testNumber === 1 ? firstArticles[entry.p - 1] : articles[entry.id];
  return {
    ...entry,
    ...article,
    tone: ["green", "blue", "gold"][entry.p - 1],
    items: words.filter(
      (w) => w.testNumber === entry.testNumber && w.passage === entry.p,
    ),
  };
});

export const extraTrials = Object.assign(
  {},
  ...Object.values(articles).map((a) => a.trials),
);

const firstSubjects = [
  [
    "Nghệ thuật & sưu tầm",
    "Art & Collecting",
    1,
    [101, 105, 107, 108, 116, 119, 122, 123, 126, 135, 142, 145, 148, 149, 150],
  ],
  [
    "Âm thanh & sức khỏe",
    "Sound & Health",
    2,
    [201, 203, 206, 208, 210, 212, 213, 217, 222, 229, 230, 232, 236, 240, 248],
  ],
  [
    "Kinh tế & sản xuất",
    "Economy & Production",
    3,
    [305, 307, 309, 312, 318, 319, 320, 323, 327, 328, 330, 332, 336, 338, 342],
  ],
  [
    "Tiền bạc & xã hội",
    "Wealth & Society",
    1,
    [102, 103, 104, 120, 121, 127, 130, 137, 138, 143],
  ],
  [
    "Nghiên cứu khoa học",
    "Scientific Research",
    2,
    [202, 207, 211, 218, 227, 233, 234, 235, 237, 238, 239, 241],
  ],
  [
    "Lập luận & đánh giá",
    "Arguments & Claims",
    3,
    [301, 303, 310, 313, 315, 317, 325, 326, 333, 341, 344, 347],
  ],
].map(([title, titleEn, p, ids], i) => ({
  title,
  titleEn,
  p,
  id: "t" + i,
  items: ids.map(get),
  testNumber: 1,
  ordinal: p,
}));

export const subjects = [
  ...firstSubjects,
  ...lessons
    .filter((l) => l.testNumber > 1)
    .map((l) => ({
      id: "t-" + l.id,
      title: l.short,
      titleEn: l.topicEn ?? l.short,
      ordinal: l.ordinal,
      testNumber: l.testNumber,
      p: l.p,
      items: l.items
        .filter((w) => w.note.startsWith("Câu "))
        .sort((a, b) => b.frequency - a.frequency)
        .slice(0, 15),
    })),
];
export const frequent = [
  ["Động từ hay gặp", "High-frequency Verbs", "v"],
  ["Danh từ hay gặp", "High-frequency Nouns", "n"],
  ["Tính từ hay gặp", "High-frequency Adjectives", "adj"],
].map(([title, titleEn, pos], i) => ({
  id: "f" + i,
  p: i + 1,
  title,
  titleEn,
  items: words
    .filter((w) => w.pos === pos)
    .sort((a, b) => b.frequency - a.frequency)
    .slice(0, 20),
}));
export const decks = [...lessons, ...subjects, ...frequent];
export const normal = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d")
    .replace(/\s+/g, " ")
    .trim();
export const search = (w, q) =>
  normal(
    [
      w.word,
      w.phrase,
      w.meaning,
      ...w.synonyms.flatMap((a) => [a.en, a.vi]),
    ].join(" "),
  ).includes(normal(q));
export const mix = (a) => {
  let b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
export const two = (n) => ("0" + n).slice(-2);

type LocalizedText = { vi: string; en: string };

type PracticeGuide = {
  skill: "reading" | "listening" | "writing";
  focus: LocalizedText;
  instruction: LocalizedText;
};

export const practiceGuides: Readonly<Record<string, PracticeGuide | undefined>> = {
  "ielts-trainer-1-academic-reading-test-3": {
    skill: "reading",
    focus: { vi: "Đọc sơ đồ và nhận diện quan điểm", en: "Read diagrams and identify viewpoints" },
    instruction: {
      vi: "Ở bài về kho hạt giống Svalbard, xác định trước các mốc cố định trên sơ đồ rồi tìm cụm chỉ vị trí trong bài. Khi sang bài về trò chơi điện tử, gạch chân người đưa ra từng nhận định. Việc bài dẫn lời người chơi và việc tác giả đồng tình là hai căn cứ khác nhau khi làm Yes/No/Not Given.",
      en: "For the Svalbard seed vault, identify fixed landmarks on the diagram before searching the passage for location phrases. In the video games passage, mark who makes each claim. A reported opinion and the writer’s own position are different kinds of evidence for Yes/No/Not Given.",
    },
  },
  "ielts-vol-8-academic-reading-test-9": {
    skill: "reading",
    focus: { vi: "Ghép tiêu đề trong bài khoa học", en: "Match headings in a science passage" },
    instruction: {
      vi: "Khi đọc bài về việc loại bỏ tiếng ồn, tóm mỗi đoạn bằng vài từ chỉ chức năng của đoạn, chẳng hạn nêu vấn đề, giải thích cơ chế hoặc mô tả cách thử nghiệm. Dùng ghi chú đó để chọn tiêu đề. Ở bài về chương trình khởi nghiệp tại Hồng Kông, tách phát biểu về mục tiêu của chương trình khỏi kết quả quan sát được.",
      en: "In the passage about unwanted noise, note what each paragraph does: introduces a problem, explains a mechanism, or describes how something was tested. Use that function to choose the heading. In the Hong Kong enterprise programme passage, distinguish the programme’s aims from the outcomes actually reported.",
    },
  },
  "ielts-recent-actual-test-1-academic-reading-test-5": {
    skill: "reading",
    focus: { vi: "Định vị thông tin và ghép mốc thời gian", en: "Locate details and match dates" },
    instruction: {
      vi: "Với bài về cây tre, đọc các câu ghép thông tin trước và đánh dấu một từ dễ định vị cho mỗi câu. Ở bảng về văn học thiếu nhi, dò lần lượt theo mốc thời gian. Khi soát phần về bột talc, đọc lại cả câu đã điền để kiểm tra từ loại và giới hạn số từ.",
      en: "For the bamboo passage, read the matching statements first and pick one distinctive locator for each. Use dates to find rows in the children’s literature table. When reviewing the talc summary, reread each completed line to check the word form and the stated word limit.",
    },
  },
  "ielts-vol-5-academic-reading-test-10": {
    skill: "reading",
    focus: { vi: "Phân biệt giả thuyết và dẫn chứng", en: "Separate theories from supporting evidence" },
    instruction: {
      vi: "Ở bài Mammoth Kill, lập bảng hai cột gồm người được nhắc đến và giả thuyết mà họ ủng hộ. Khi làm bài về thiết kế trò chơi ở công viên, viết ý chính của từng đoạn trước khi chọn tiêu đề. Sau khi chấm, ghi lại câu nào bạn nhầm giữa một giả thuyết và kết luận được tác giả chấp nhận.",
      en: "For Mammoth Kill, make two columns for the people mentioned and the theories they support. In the funfair design passage, state the main idea of each paragraph before choosing a heading. When reviewing, note where you treated a proposed explanation as an accepted conclusion.",
    },
  },
  "ielts-vol-1-academic-reading-test-7": {
    skill: "reading",
    focus: { vi: "Điền bảng và xác định lập trường", en: "Complete tables and identify a position" },
    instruction: {
      vi: "Trong bài về hệ thống máy tính, dùng các ô đã điền để xác định mỗi cột hỏi về vấn đề, tình huống hay phản ứng. Với bài Thinking Small, đánh dấu câu nào là lập luận của Kumar Venkat và câu nào mô tả quan điểm của các nhà hoạch định chính sách. Đây là bước hữu ích trước khi làm Yes/No/Not Given.",
      en: "In the thoughtful computing passage, use the completed cells to work out which column asks for a problem, situation, or response. In Thinking Small, mark Kumar Venkat’s own argument separately from the views attributed to policy-makers before answering Yes/No/Not Given.",
    },
  },
  "collins-practice-tests-for-ielts-3-academic-reading-test-2": {
    skill: "reading",
    focus: { vi: "Ghép vế câu và nhận diện ý chính", en: "Match sentence endings and main ideas" },
    instruction: {
      vi: "Ở bài Moon base, dùng quan hệ nguyên nhân, mục đích hoặc điều kiện để đối chiếu hai vế câu với bài đọc. Với bài ngân hàng ngang hàng, đánh dấu yêu cầu chọn hai đáp án trước khi làm. Sang bài về động vật định hướng đường dài, thử tóm ý mỗi đoạn mà không lặp tên loài để chọn tiêu đề sát hơn.",
      en: "In Moon base, use cause, purpose and condition to check how a sentence ending fits the passage. In peer-to-peer banking, mark the items that require two answers before starting. For the long-distance navigators, summarise each paragraph without repeating the species name so that the heading captures its point.",
    },
  },
  "ielts-trainer-1-academic-reading-test-4": {
    skill: "reading",
    focus: { vi: "Đối chiếu thí nghiệm và tóm ý đoạn", en: "Compare experiments and summarise paragraphs" },
    instruction: {
      vi: "Khi điền bảng ở bài về khả năng đếm của động vật, đối chiếu từng loài với đúng thí nghiệm và kết quả trước khi điền. Với bài bao bì nhựa, phân biệt đoạn nêu công dụng với đoạn đánh giá hệ quả. Dùng sự khác biệt đó để tránh chọn tiêu đề chỉ vì thấy cùng một từ khóa.",
      en: "In the animal numeracy table, check that each species is paired with the correct experiment and finding. For plastic packaging, distinguish paragraphs explaining its uses from those assessing its effects. That distinction helps when several heading choices repeat the same keyword.",
    },
  },
  "forecast-ielts-academic-listening-test-3-q2-2026-may-august": {
    skill: "listening",
    focus: { vi: "Theo dõi số liệu và chuyển ý trong bài nghe", en: "Follow figures and signposts in a recording" },
    instruction: {
      vi: "Trước phần nói về dự án rạp chiếu phim, đánh dấu đơn vị % và tên nhóm cần đối chiếu trong các phương án. Khi đến bài giảng về đồ gốm, dự đoán mỗi ô cần thời gian, địa điểm hay chất liệu. Nghe lại một lần với bản chép lời để xác định chỗ chuyển sang ý tiếp theo.",
      en: "Before the cinema project, mark the percentage unit and the categories being compared. Before the ceramics lecture, predict whether each gap needs a date, place, or material. Use the transcript in review to locate where the speaker moves from one point to the next.",
    },
  },
  "ielts-recent-actual-test-5-academic-listening-test-6": {
    skill: "listening",
    focus: { vi: "Phân biệt thông tin xác nhận và phương án nhiễu", en: "Distinguish confirmed details from distractors" },
    instruction: {
      vi: "Ở Part 2, khoanh các cụm chỉ điều kiện như «đã gồm trong giá» và «mở hôm nay» trước khi nghe. Chỉ chọn tiện ích khớp với đúng điều kiện được hỏi. Khi chữa Part 3 về tiểu thuyết, ghi riêng tên nhân vật và sự kiện để xem mình đã gán nhầm thông tin cho ai.",
      en: "In Part 2, mark the conditions in each question, such as inclusion in the tour price or opening today. Choose a facility only when it meets the condition being asked about. When reviewing the novel discussion in Part 3, separate names from events to see whether you assigned a detail to the wrong person.",
    },
  },
  "ielts-vol-7-academic-listening-test-8": {
    skill: "listening",
    focus: { vi: "Điền bảng khi người nói chuyển chủ đề", en: "Keep your place in a changing table" },
    instruction: {
      vi: "Ở Part 2, dùng nhãn hàng như kiểm kê hàng hóa và công việc văn phòng để biết người nói đang ở mục nào. Xem sẵn cột kế bên để nhận ra khi họ chuyển từ ưu điểm sang bất lợi. Ở Part 3, kiểm tra ngày tháng và tên người theo từng hàng rồi mới điền chi tiết còn thiếu.",
      en: "In Part 2, use row labels such as stocktaking and office work to track which job is being discussed. Read the adjacent column beforehand so you can follow a shift from benefits to drawbacks. In Part 3, track dates and speakers row by row before filling in the missing details.",
    },
  },
  "cambridge-ielts-15-academic-listening-test-4": {
    skill: "listening",
    focus: { vi: "Định hướng trên bản đồ và theo dõi người nói", en: "Orient a map and track each speaker" },
    instruction: {
      vi: "Trước Part 2, tìm hướng vào và các địa điểm đã có tên trên bản đồ. Khi nghe chỉ đường, giữ vị trí hiện tại trên bản đồ sau mỗi chỉ dẫn. Với cuộc thảo luận về làm lạnh ở Part 3, ghi tắt tên người nói cạnh từng nhận xét để về sau soát lại câu ghép thông tin.",
      en: "Before Part 2, identify the entrance and named locations on the map. Keep track of your current position after each direction. In the refrigeration discussion in Part 3, note which speaker makes each comment so you can review the matching questions accurately.",
    },
  },
  "collins-practice-tests-for-ielts-3-academic-reading-test-1": {
    skill: "reading",
    focus: { vi: "Đọc sơ đồ hệ thống nước xám & đối chiếu số liệu", en: "Read technical diagrams and match figures" },
    instruction: {
      vi: "Ở Passage 1 (Grey water), gạch chân ngay các số liệu 120mm, 40%, 735,000 litres và 60 litres để xử lý nhanh câu 1–5; sang sơ đồ xử lý sinh học (câu 6–10), đọc theo đúng chiều dòng chảy từ bể lọc đến UV tank. Ở Passage 2 (Born to run) và Passage 3 (Life at the limit), tách rõ phát hiện sinh học với giả thuyết chưa kiểm chứng trước khi chọn TRUE/FALSE/NOT GIVEN.",
      en: "In Passage 1 (Grey water), underline key figures (120mm, 40%, 735,000 litres, 60 litres) to lock in Q1–5 quickly, then trace the biological filter flow step by step for the diagram (Q6–10). In Born to run and Life at the limit, separate observed biological evidence from unverified hypotheses before answering TRUE/FALSE/NOT GIVEN.",
    },
  },
  "ielts-vol-5-academic-reading-test-6": {
    skill: "reading",
    focus: { vi: "Phân biệt nhân quả & điền tóm tắt khoa học giấc ngủ", en: "Check causation and complete scientific summaries" },
    instruction: {
      vi: "Trong Passage 1 (Starting school later has positive effects on teens), chú ý bẫy cực đoan ở câu 2 (most overweight children) và so sánh 2 quận ở Minnesota (câu 4–5); sang phần Summary Completion (câu 6–13), xác định rõ loại từ danh từ/số lượng trước khi tìm melatonin và caffeine. Ở Born to trade và New Zealand home textile crafts, giữ nhịp tối đa 20–25 phút cho mỗi bài.",
      en: "In Passage 1 (Starting school later has positive effects on teens), watch out for extreme quantifiers in Q2 and compare the two Minnesota districts closely for Q4–5. For the Summary Completion (Q6–13), predict the exact part of speech before scanning for melatonin and caffeine references.",
    },
  },
  "forecast-ielts-academic-reading-q3-2026-test-1": {
    skill: "reading",
    focus: { vi: "Luyện đề Forecast Q3: rạn san hô, bảo tồn & nghiên cứu game", en: "Forecast Q3 drill: coral reefs, conservation & game research" },
    instruction: {
      vi: "Ăn chắc điểm ở Passage 1 (The economic importance of coral reefs) trong 15 phút bằng cách định vị số liệu kinh tế và tên khu vực. Khi sang Bring back the big cats và Video game research, phân biệt rõ quan điểm của từng nhà nghiên cứu để tránh nhầm ở Matching Features và YES/NO/NOT GIVEN.",
      en: "Aim to complete Passage 1 (The economic importance of coral reefs) in 15 minutes using economic figures as anchors. In Bring back the big cats and Video game research, track each researcher’s exact stance to avoid traps in Matching Features and YES/NO/NOT GIVEN.",
    },
  },
  "forecast-ielts-academic-reading-q3-2026-test-2": {
    skill: "reading",
    focus: { vi: "Định vị mốc lịch sử & phân tích lập luận học thuật (Forecast Q3)", en: "Track historical timelines and academic claims (Forecast Q3)" },
    instruction: {
      vi: "Dùng mốc năm ở Passage 1 (Timekeeper 2: Invention of Marine Chronometer) để khóa nhanh câu điền từ. Sang How Well Do We Concentrate? và Keep taking the tablets, đọc kỹ đoạn chuyển ý để chọn đúng tiêu đề và xác định thái độ tác giả.",
      en: "Use historical dates in Passage 1 (Timekeeper 2: Invention of Marine Chronometer) to anchor completion items. In How Well Do We Concentrate? and Keep taking the tablets, track contrast markers to identify writer attitude accurately.",
    },
  },
  "forecast-ielts-academic-listening-test-1-q3-2026-september-december": {
    skill: "listening",
    focus: { vi: "Bắt từ khóa Forecast Q3 & tránh bẫy đổi thông tin Part 1–4", en: "Catch Q3 Forecast keywords and avoid distractors" },
    instruction: {
      vi: "Trong đề Listening Forecast Q3 Test 1, chú ý các từ sửa ý (actually, sorry I meant) ở Part 1–2 và rà lại giới hạn số từ/đuôi -s ở Part 4 trong 2 phút kiểm tra cuối bài. Sau khi nộp, mở chế độ Chép chính tả (Dictation) cho các câu sai ở Part 3–4.",
      en: "Watch for self-corrections (actually, sorry I meant) in Parts 1–2 and spend the final 2-minute CBT review verifying plural -s and word limits in Part 4. After submitting, drill missed sentences in Dictation mode.",
    },
  },
  "forecast-ielts-academic-writing-test-1-q3-2026-september-december": {
    skill: "writing",
    focus: { vi: "Biểu đồ đường Melbourne 2000–2020 & bài luận Truyền thống vs Tự do", en: "Melbourne line graph & Traditions vs Freedom discussion essay" },
    instruction: {
      vi: "Task 1 (Melbourne social centre 2000–2020) cần chia 2 nhóm xu hướng rõ rệt ở Overview: hoạt động tăng mạnh (table tennis, musical performances) và nhóm giữ ổn định/giảm (film club, amateur dramatics). Task 2 (Discuss both views: follow traditions vs free to behave as themselves) nên phân tích cân bằng giá trị gắn kết cộng đồng và sáng tạo cá nhân trước khi chốt quan điểm rõ ràng.",
      en: "For Task 1 (Melbourne social centre 2000–2020), group rising activities (table tennis, musical performances) against stable or declining ones in your Overview. For Task 2 (traditions vs individual freedom), balance social cohesion against personal autonomy before stating a clear opinion.",
    },
  },
  "forecast-ielts-academic-writing-test-2-q3-2026-september-december": {
    skill: "writing",
    focus: { vi: "Vận tải hàng hóa Anh 1974–2002 & Giao thông công cộng vs Xe điện", en: "UK freight line graph & Public transport vs Electric cars" },
    instruction: {
      vi: "Task 1 (UK goods transported 1974–2002) nhấn mạnh Road luôn dẫn đầu và tăng mạnh nhất, trong khi Rail biến động hình chữ U còn Pipeline thấp nhất. Task 2 yêu cầu so sánh đầu tư giao thông công cộng vs phát triển xe điện: hãy nêu rõ vì sao giao thông công cộng giải quyết đồng thời cả tắc nghẽn lẫn khí thải ở đô thị lớn.",
      en: "In Task 1 (UK freight 1974–2002), highlight Road as the dominant and fastest-growing mode versus fluctuating Rail and low Pipeline figures. In Task 2, compare public transport investment against electric vehicles by weighing congestion relief alongside emissions reduction.",
    },
  },
  "collins-practice-tests-for-ielts-3-academic-writing-test-1": {
    skill: "writing",
    focus: { vi: "So sánh số liệu dự báo và viết bài thảo luận hai quan điểm", en: "Compare projections and write a discussion essay" },
    instruction: {
      vi: "Task 1 dùng bảng dự báo vận tải hàng hóa và phát thải CO₂ đến năm 2050. Chọn các xu hướng để so sánh, kiểm tra đơn vị và dùng ngôn ngữ dự báo khi mô tả số liệu. Với Task 2 về sách điện tử và sách giấy, lập dàn ý cho cả hai quan điểm trước khi quyết định cách trình bày lập trường của bạn.",
      en: "Task 1 uses projected freight and CO₂ emissions to 2050. Select trends worth comparing, check the units and use language that marks the figures as projections. For Task 2 on e-books and printed books, outline a reason for each position before deciding how to express your own view.",
    },
  },
};

export const speakingStudyGuideHref = "/blog/lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha";

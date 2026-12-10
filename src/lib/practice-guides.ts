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

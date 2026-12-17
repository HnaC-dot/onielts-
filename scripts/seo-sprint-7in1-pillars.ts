import type { SeoFaqItem, SeoMeta } from "../src/lib/types";

export interface SprintBlogPost {
  slug: string;
  title_vi: string;
  title_en: string;
  excerpt_vi: string;
  excerpt_en: string;
  content_vi: string;
  content_en: string;
  category: string;
  author_name: string;
  read_minutes: number;
  is_featured: boolean;
  tags: string[];
  cover_image_url: string;
  seo_meta: SeoMeta & {
    faq: SeoFaqItem[];
    faqEn: SeoFaqItem[];
  };
}

export const UPGRADED_PILLAR_POSTS: SprintBlogPost[] = [
  // =========================================================================
  // 1. PILLAR #1 (GSC #1: 509 impr, pos 9.8): WRITING FORECAST QUÝ 3 2026
  // =========================================================================
  {
    slug: "de-thi-ielts-writing-forecast-2026-va-bai-mau",
    title_vi: "IELTS Writing Forecast 2026 Quý 3: 26 đề thi, Dàn ý & Bài mẫu Band 8.0",
    title_en: "IELTS Writing Forecast 2026 Q3 & Q2: 26 Prompts, Outlines & Band 8.0 Samples",
    excerpt_vi:
      "Trọn bộ IELTS Writing Forecast 2026 Quý 3 (Tháng 9–12) và Quý 2 gồm 26 đề thi Task 1 & Task 2 mới nhất, dàn ý chi tiết 8 đề Quý 3, 2 bài mẫu Band 8.0 hoàn chỉnh và phòng chấm AI 4 tiêu chí.",
    excerpt_en:
      "Access all 26 IELTS Writing Forecast 2026 Q3 and Q2 prompts (Task 1 & Task 2) with structured PEEL outlines, Band 8.0 sample essays, and 4-criteria Onie AI grading.",
    category: "Writing",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 14,
    is_featured: true,
    tags: [
      "Forecast Writing Quý 3 2026",
      "IELTS Writing Forecast 2026",
      "IELTS Writing Task 2",
      "IELTS Writing Task 1",
      "Bài mẫu IELTS Writing",
    ],
    cover_image_url: "/images/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau.png",
    seo_meta: {
      metaTitle: "IELTS Writing Forecast 2026 Quý 3: 26 đề & Bài mẫu 8.0",
      metaDescription:
        "Trọn bộ IELTS Writing Forecast 2026 Quý 3 (Forecast Writing Quý 3 2026): đủ 26 đề Task 1 & Task 2, dàn ý 8 đề Quý 3, bài mẫu Band 8.0 và chấm AI miễn phí.",
      primaryKeyword: "IELTS Writing Forecast 2026",
      secondaryKeywords: [
        "forecast writing quý 3 2026",
        "forecast writing ielts 2026 quý 3",
        "ielts writing forecast quý 3 2026",
        "forecast ielts writing quý 3 2026",
        "bài mẫu IELTS Writing Task 2 2026",
        "bài mẫu IELTS Writing Task 1 2026",
        "chấm bài IELTS Writing AI",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/images/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau.png",
      coverImageAlt: "Trọn bộ IELTS Writing Forecast 2026 Quý 3 gồm 26 đề thi, dàn ý và bài mẫu Band 8.0 trên Ôn IELTS",
      ogImageAlt: "Trọn bộ IELTS Writing Forecast 2026 Quý 3 gồm 26 đề thi, dàn ý và bài mẫu Band 8.0 trên Ôn IELTS",
      faq: [
        {
          question: "Bộ IELTS Writing Forecast 2026 Quý 3 trên Ôn IELTS gồm bao nhiêu đề?",
          answer:
            "Hệ thống hiện có đầy đủ 26 bộ đề IELTS Writing Forecast 2026 (gồm 8 đề trọng tâm Quý 3 tháng 9–12, 8 đề Quý 2 tháng 5–8 và 10 đề Academic tổng hợp), mỗi đề đều có đủ ảnh biểu đồ gốc Task 1, đề luận Task 2 và hỗ trợ viết thử Task 1 miễn phí không cần đăng nhập.",
        },
        {
          question: "Forecast Writing Quý 3 2026 tập trung vào những dạng bài và chủ đề nào?",
          answer:
            "Ở Task 1, 8 đề Quý 3 xoay quanh 3 dạng cốt lõi: Biểu đồ đường (Line Graph: Melbourne social centre, UK goods transported, international tourist arrivals), Biểu đồ tròn & kết hợp (UK rubbish, World oil, University library, Employer support) và Bản đồ cải tạo (College café redesign). Ở Task 2, đề phủ đều 5 dạng từ Truyền thống vs Tự do cá nhân, Giao thông công cộng vs Xe điện, Điện thoại di động, Thưởng tiền nhân viên, Sách giấy vs Online đến Thời trang toàn cầu, Mất đa dạng sinh học và Nghĩa vụ công dân.",
        },
        {
          question: "Luyện đề Writing Forecast Quý 3 2026 trên Ôn IELTS có chấm điểm tự động không?",
          answer:
            "Có. Sau khi gõ bài trong giao diện máy tính chuẩn CBT (có bộ đếm từ và đồng hồ 60 phút), trợ lý AI Onie sẽ chấm điểm chi tiết cả 4 tiêu chí chính thức (Task Achievement/Response, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy), gạch chân lỗi trực tiếp và cung cấp thanh trượt nâng cấp bài viết lên Band 8.0+.",
        },
        {
          question: "Nên ôn bộ Forecast Writing Quý 3 2026 trong bao lâu trước ngày thi thật?",
          answer:
            "Lý tưởng nhất là dành 2–3 tuần cuối trước kỳ thi: chọn 8 đề Quý 3 để luyện viết bấm giờ 60 phút trọn vẹn, sau khi chấm điểm hãy sửa lỗi ngữ pháp/collocation và viết lại phiên bản hoàn chỉnh thay vì chỉ đọc lướt bài mẫu.",
        },
      ],
      faqEn: [
        {
          question: "How many IELTS Writing Forecast 2026 prompts are available on Ôn IELTS?",
          answer:
            "You can practice 26 full Task 1 and Task 2 Forecast sets (8 Q3 September–December sets, 8 Q2 May–August sets, and 10 Academic Forecast sets) with original Task 1 visuals and 4-criteria Onie AI grading.",
        },
        {
          question: "What are the main Q3 2026 IELTS Writing Task 2 topics?",
          answer:
            "The 8 Q3 2026 Task 2 prompts cover traditions vs personal freedom, public transport vs electric cars, mobile phone impacts, financial bonuses at work, printed books vs online reading, global fashion, biodiversity loss, and civic duties beyond paying taxes.",
        },
      ],
    },
    content_vi: `
<p>Bộ <strong>IELTS Writing Forecast 2026</strong> — đặc biệt là cụm đề <strong>Forecast Writing Quý 3 2026 (Tháng 9 – Tháng 12)</strong> — tổng hợp các đề thi Task 1 và Task 2 có tần suất ra cao nhất trên hệ thống thi máy tính BC &amp; IDP. Trên Ôn IELTS, toàn bộ <strong>26 bộ đề Writing Forecast</strong> (8 đề Quý 3, 8 đề Quý 2 và 10 đề Academic chọn lọc) đều đã tích hợp ảnh biểu đồ gốc, bộ đếm từ tự động và chấm bài 4 tiêu chí tại <a href="/writing">Phòng luyện IELTS Writing</a>. Bạn có thể xem thêm kho bài mẫu phân tích chuyên sâu ở <a href="/blog/tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026">Bài mẫu Writing Task 2 Forecast Quý 3 2026</a> và <a href="/blog/huong-dan-bai-mau-ielts-writing-task-1-forecast-quy-3-2026">Bài mẫu Writing Task 1 Forecast Quý 3 2026</a>.</p>

<h2>Danh sách đầy đủ 8 đề IELTS Writing Forecast 2026 Quý 3 (Tháng 9 – 12)</h2>
<p>Dưới đây là bảng tra cứu chi tiết cả <strong>Task 1</strong> và <strong>Task 2</strong> của trọn bộ 8 đề Quý 3 2026 đang mở luyện tập trực tuyến (bạn có thể bấm vào từng đề để viết thử Task 1 miễn phí ngay không cần đăng nhập):</p>
<table>
  <thead>
    <tr>
      <th>Bộ đề Quý 3</th>
      <th>Đề Task 1 (Biểu đồ / Bản đồ)</th>
      <th>Đề Task 2 (Bài luận &amp; Dạng bài)</th>
      <th>Luyện tập</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Test 1 (Q3)</strong></td>
      <td>Line Graph: Số người tham gia các hoạt động tại trung tâm xã hội Melbourne (2000–2020)</td>
      <td><em>Traditions vs Freedom:</em> Người trẻ nên theo truyền thống hay tự do sống theo ý mình? (Discuss both views)</td>
      <td><a href="/writing/forecast-ielts-academic-writing-test-1-q3-2026-september-december">Làm Test 1 →</a></td>
    </tr>
    <tr>
      <td><strong>Test 2 (Q3)</strong></td>
      <td>Line Graph: Lượng hàng hóa vận chuyển tại Anh (1974–2002) qua 4 phương tiện</td>
      <td><em>Public transport vs Electric cars:</em> Chính phủ nên đầu tư giao thông công cộng hay xe điện? (Opinion / Comparison)</td>
      <td><a href="/writing/forecast-ielts-academic-writing-test-2-q3-2026-september-december">Làm Test 2 →</a></td>
    </tr>
    <tr>
      <td><strong>Test 3 (Q3)</strong></td>
      <td>Line Graph: Lượng khách du lịch quốc tế tại các khu vực trên thế giới</td>
      <td><em>Mobile phones:</em> Tác động tích cực và tiêu cực của việc sử dụng điện thoại di động tăng mạnh (Positive/Negative)</td>
      <td><a href="/writing/forecast-ielts-academic-writing-test-3-q3-2026-september-december">Làm Test 3 →</a></td>
    </tr>
    <tr>
      <td><strong>Test 4 (Q3)</strong></td>
      <td>Pie Charts: Thành phần rác thải sinh hoạt tại Vương quốc Anh trong 2 năm</td>
      <td><em>Financial bonuses:</em> Thưởng tiền cho nhân viên xuất sắc có hiệu quả? Có cách nào tốt hơn không? (Two-part)</td>
      <td><a href="/writing/forecast-ielts-academic-writing-test-4-q3-2026-september-december">Làm Test 4 →</a></td>
    </tr>
    <tr>
      <td><strong>Test 5 (Q3)</strong></td>
      <td>Mixed (Chart + Table): Khảo sát người sử dụng thư viện tại một trường đại học</td>
      <td><em>Printed books vs Online:</em> Tương lai sẽ không ai mua sách báo giấy vì đọc online miễn phí? (Agree/Disagree)</td>
      <td><a href="/writing/forecast-ielts-academic-writing-test-5-q3-2026-september-december">Làm Test 5 →</a></td>
    </tr>
    <tr>
      <td><strong>Test 6 (Q3)</strong></td>
      <td>Charts: Tỷ lệ trữ lượng dầu mỏ thế giới và tỷ lệ tiêu thụ hàng năm theo khu vực</td>
      <td><em>Global fashion trends:</em> Thời trang toàn cầu ảnh hưởng lớn ra sao? Tích cực hay tiêu cực? (Two-part)</td>
      <td><a href="/writing/forecast-ielts-academic-writing-test-6-q3-2026-september-december">Làm Test 6 →</a></td>
    </tr>
    <tr>
      <td><strong>Test 7 (Q3)</strong></td>
      <td>Maps: Mặt bằng quán café trong trường đại học trước và sau khi cải tạo</td>
      <td><em>Species loss:</em> Mất các loài động thực vật có phải vấn đề môi trường lớn nhất hiện nay? (Discuss both views)</td>
      <td><a href="/writing/forecast-ielts-academic-writing-test-7-q3-2026-september-december">Làm Test 7 →</a></td>
    </tr>
    <tr>
      <td><strong>Test 8 (Q3)</strong></td>
      <td>Charts: Lý do đi học theo nhóm tuổi và mức hỗ trợ học phí từ doanh nghiệp</td>
      <td><em>Paying taxes vs Civic duty:</em> Nộp thuế là nghĩa vụ duy nhất hay công dân còn trách nhiệm khác? (Discuss both views)</td>
      <td><a href="/writing/forecast-ielts-academic-writing-test-8-q3-2026-september-december">Làm Test 8 →</a></td>
    </tr>
  </tbody>
</table>

<h2>Dàn ý nhanh Band 7.5+ cho 8 đề Task 2 Forecast Quý 3 2026</h2>
<p>Để tránh tình trạng bí ý tưởng trong phòng thi 40 phút, hãy nắm sẵn cặp lập luận cân bằng và từ vựng học thuật cho toàn bộ 8 đề Quý 3:</p>
<ul>
  <li><strong>Test 1 (Truyền thống vs Tự do):</strong> <em>Body 1:</em> Truyền thống giữ bản sắc văn hóa (<em>cultural heritage</em>) và gắn kết thế hệ (<em>intergenerational cohesion</em>). <em>Body 2:</em> Tự do cá nhân thúc đẩy sáng tạo, loại bỏ hủ tục lỗi thời (<em>outdated social norms</em>). <em>Quan điểm:</em> Cân bằng — giữ giá trị cốt lõi nhưng tôn trọng lựa chọn sống hiện đại.</li>
  <li><strong>Test 2 (Giao thông công cộng vs Xe điện):</strong> <em>Body 1:</em> Xe điện giảm khí thải ống xả (<em>tailpipe emissions</em>) nhưng không giải quyết tắc đường, sản xuất pin vẫn tốn tài nguyên. <em>Body 2:</em> Giao thông công cộng (metro, xe buýt điện) xử lý đồng thời cả ô nhiễm lẫn ùn tắc đô thị (<em>urban gridlock</em>) và bình đẳng tiếp cận hơn.</li>
  <li><strong>Test 3 (Điện thoại di động):</strong> <em>Tích cực:</em> Kết nối tức thời, tiếp cận giáo dục/dịch vụ số (<em>digital inclusion</em>). <em>Tiêu cực:</em> Giảm khả năng tập trung sâu (<em>attention fragmentation</em>), lệ thuộc mạng xã hội và rối loạn giấc ngủ ở giới trẻ.</li>
  <li><strong>Test 4 (Thưởng tiền nhân viên):</strong> <em>Hiệu quả có giới hạn:</em> Tạo động lực ngắn hạn cho nhóm chạy chỉ tiêu, nhưng dễ sinh cạnh tranh thiếu lành mạnh (<em>cutthroat competition</em>). <em>Giải pháp bền vững hơn:</em> Cơ hội thăng tiến rõ ràng, đào tạo kỹ năng, giờ làm linh hoạt và ghi nhận công bằng.</li>
  <li><strong>Test 5 (Sách báo giấy vs Đọc miễn phí online):</strong> <em>Phản biện (Disagree):</em> Dù báo chí số thống trị tin nhanh, sách in vẫn tồn tại lâu dài nhờ trải nghiệm đọc sâu không bị phân tâm (<em>screen fatigue</em>), giá trị sưu tầm và tính xác thực biên tập cao hơn tin miễn phí tràn lan.</li>
  <li><strong>Test 6 (Thời trang toàn cầu):</strong> <em>Nguyên nhân:</em> Mạng xã hội, thương mại điện tử xuyên biên giới và chuỗi thời trang nhanh (<em>fast fashion</em>). <em>Đánh giá:</em> Xu hướng tiêu cực nhiều hơn vì bào mòn bản sắc trang phục địa phương và tạo rác thải dệt may khổng lồ.</li>
  <li><strong>Test 7 (Mất đa dạng sinh học vs Vấn đề môi trường khác):</strong> <em>Body 1:</em> Tuyệt chủng loài phá vỡ chuỗi thức ăn và hệ sinh thái không thể đảo ngược. <em>Body 2:</em> Biến đổi khí hậu và ô nhiễm nhựa/không khí lại là nguyên nhân gốc rễ đe dọa đồng thời cả con người lẫn sinh vật.</li>
  <li><strong>Test 8 (Nộp thuế vs Trách nhiệm xã hội):</strong> <em>Body 1:</em> Nộp thuế đầy đủ tạo nguồn lực cho y tế, giáo dục, hạ tầng. <em>Body 2:</em> Xã hội văn minh còn cần ý thức tuân thủ pháp luật, bảo vệ môi trường, hỗ trợ cộng đồng và tham gia xây dựng đời sống dân sự (<em>civic engagement</em>).</li>
</ul>

<h2>Bài mẫu hoàn chỉnh Band 8.0 — Forecast Writing Quý 3 2026</h2>

<h3>Bài mẫu 1: Test 1 Task 2 — Traditions vs Individual Freedom (Band 8.0)</h3>
<p><strong>Đề bài:</strong> <em>Some people think young people should follow the traditions of their society. Others think that they should be free to behave as themselves. Discuss both views and give your opinion.</em></p>
<blockquote>
  <p>The tension between preserving long-standing cultural traditions and granting young adults the autonomy to shape their own lifestyles has become increasingly visible in modern societies. While cultural customs undeniably foster social stability, I believe that younger generations should be encouraged to exercise personal freedom, provided they respect the core ethical values of their communities.</p>
  <p>Proponents of adhering to tradition argue that shared customs act as social glue. Practices such as celebrating national festivals, respecting elders, and maintaining family rituals transmit collective memory from one generation to the next. Without these common reference points, rapid globalization can leave young people feeling culturally rootless and weaken intergenerational bonds. Furthermore, many traditional norms embody centuries of practical wisdom regarding mutual support and community responsibility, which helps maintain harmony in times of economic or social uncertainty.</p>
  <p>Conversely, advocates of individual freedom emphasize that societies cannot progress if young people are bound by rigid expectations. History shows that challenging outdated conventions—whether related to career choices, gender roles, or marriage—has driven both economic innovation and social justice. When young adults are allowed to explore their genuine interests and express distinct identities, they tend to demonstrate greater creativity, mental well-being, and entrepreneurial drive. Forcing conformity, by contrast, frequently breeds silent resentment and stifles talent.</p>
  <p>In my view, these two perspectives are not mutually exclusive. Rather than demanding blind obedience to every inherited rule, families and schools should help young people distinguish between enriching cultural heritage and restrictive dogma. By celebrating meaningful traditions while remaining free to pursue unconventional paths, young citizens can honor their roots without sacrificing personal fulfillment or societal progress.</p>
</blockquote>
<p><strong>Từ vựng ghi điểm (Lexical Resource 8.0+):</strong> <em>act as social glue</em> (chất keo gắn kết xã hội), <em>intergenerational bonds</em> (gắn kết giữa các thế hệ), <em>rigid expectations</em> (kỳ vọng cứng nhắc), <em>stifle talent</em> (kìm hãm tài năng), <em>mutually exclusive</em> (loại trừ lẫn nhau), <em>restrictive dogma</em> (giáo điều bó buộc). <a href="/writing/forecast-ielts-academic-writing-test-1-q3-2026-september-december">Luyện viết lại đề này &amp; chấm điểm với AI Onie →</a></p>

<h3>Bài mẫu 2: Test 2 Task 2 — Public Transportation vs Electric Cars (Band 8.0)</h3>
<p><strong>Đề bài:</strong> <em>The proliferation of private cars on the roads in many parts of the world has led to serious problems of pollution and may contribute to global warming. Some people think that governments should spend money for the development of public transportation systems in order to help alleviate this problem. Others think it is better to spend money for the development of electric and other types of cars that may cause less pollution. Do you think it is better for governments to spend money developing public transportation or developing new kinds of cars?</em></p>
<blockquote>
  <p>The rapid surge in private car ownership has intensified air pollution and accelerated greenhouse gas emissions across major cities worldwide. Although subsidizing electric and low-emission vehicles offers undeniable environmental gains, I contend that public funds are far better invested in expanding efficient mass transit systems.</p>
  <p>Investing in next-generation vehicles certainly addresses one major symptom of modern mobility: tailpipe emissions. Replacing petrol engines with electric drivetrains reduces urban smog and lowers carbon output per kilometer, particularly when electricity grids transition toward renewable energy. Moreover, private vehicles remain indispensable in sparsely populated rural districts where operating frequent bus or rail lines is financially unviable. For commuters in such regions, greener cars represent the most realistic pathway to decarbonization.</p>
  <p>Nevertheless, prioritizing public transportation tackles the root causes of urban transport crises far more comprehensively. Even if every private vehicle became electric tomorrow, cities would still suffer from severe traffic congestion, excessive land consumption for parking, and the environmental footprint of mining lithium and manufacturing millions of batteries. High-capacity metro networks, bus rapid transit corridors, and integrated cycling infrastructure move vastly more people per square meter at a fraction of the energy cost. In addition, affordable public transit promotes social equity by giving lower-income residents reliable access to employment and education without the heavy financial burden of car ownership.</p>
  <p>In conclusion, while private companies already have strong commercial incentives to innovate in electric vehicle technology, only governments can build large-scale public transport infrastructure. Allocating state budgets primarily to clean, punctual, and accessible mass transit therefore delivers far broader environmental and social returns.</p>
</blockquote>
<p><strong>Từ vựng ghi điểm:</strong> <em>tailpipe emissions</em> (khí thải ống xả), <em>sparsely populated</em> (dân cư thưa thớt), <em>decarbonization</em> (giảm phát thải carbon), <em>high-capacity metro networks</em> (mạng lưới tàu điện sức chứa lớn), <em>social equity</em> (công bằng xã hội). Xem thêm 4 bài mẫu hoàn chỉnh nữa cho Test 3, 4, 5, 7 tại <a href="/blog/tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026">Tổng hợp Bài mẫu Writing Task 2 Forecast Quý 3 2026</a>.</p>

<h2>8 đề Writing Forecast Quý 2 2026 &amp; 10 đề Academic bổ sung</h2>
<p>Sau khi hoàn thành 8 đề Quý 3, bạn nên luyện mở rộng thêm 8 đề Quý 2 (May–August 2026) và 10 đề Forecast Academic chọn lọc để phủ kín toàn bộ dạng biểu đồ hiếm (Map, Process, Mixed Charts):</p>
<ul>
  <li><strong>Bộ Quý 2 2026 (May–August · 8 đề):</strong>
    <a href="/writing/forecast-ielts-academic-writing-test-1-q2-2026-may-august">Q2 Test 1</a> ·
    <a href="/writing/forecast-ielts-academic-writing-test-2-q2-2026-may-august">Q2 Test 2</a> ·
    <a href="/writing/forecast-ielts-academic-writing-test-3-q2-2026-may-august">Q2 Test 3</a> ·
    <a href="/writing/forecast-ielts-academic-writing-test-4-q2-2026-may-august">Q2 Test 4</a> ·
    <a href="/writing/forecast-ielts-academic-writing-test-5-q2-2026-may-august">Q2 Test 5</a> ·
    <a href="/writing/forecast-ielts-academic-writing-test-6-q2-2026-may-august">Q2 Test 6</a> ·
    <a href="/writing/forecast-ielts-academic-writing-test-7-q2-2026-may-august">Q2 Test 7</a> ·
    <a href="/writing/forecast-ielts-academic-writing-test-8-q2-2026-may-august">Q2 Test 8</a>
  </li>
  <li><strong>Bộ Forecast Academic bổ sung (10 đề):</strong>
    <a href="/writing/ielts-forecast-academic-writing-test-1">Test 1</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-2">Test 2</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-3">Test 3</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-4">Test 4</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-5">Test 5</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-6">Test 6</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-7">Test 7</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-8">Test 8</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-9">Test 9</a> ·
    <a href="/writing/ielts-forecast-academic-writing-test-10">Test 10</a>
  </li>
</ul>

<h2>Quy trình luyện Writing Forecast tăng 1.0 Band trong 14 ngày</h2>
<ol>
  <li><strong>Ôn khung chuẩn trước khi viết:</strong> Rà lại công thức Overview Task 1 và lập luận PEEL ở <a href="/blog/cach-viet-ielts-writing-task-1-va-task-2-band-7-plus">Cách viết IELTS Writing Task 1 &amp; Task 2 Band 7.0+</a> và rèn sửa câu hàng ngày tại <a href="/writing/exercises">Bài tập nâng cấp câu Writing</a>.</li>
  <li><strong>Bấm giờ chuẩn 60 phút và viết lại lần 2:</strong> Sau khi Onie AI chấm 4 tiêu chí, dùng thanh trượt Band Evolution để xem đúng chỗ nâng cấp từ 6.0 → 7.0 → 8.0 rồi viết lại phiên bản sạch lỗi.</li>
  <li><strong>Kết hợp đủ 4 kỹ năng Forecast &amp; đo Band tổng:</strong> Luyện song song <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">IELTS Listening Forecast 2026</a>, <a href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3">IELTS Speaking Forecast 2026</a> theo <a href="/blog/lo-trinh-14-ngay-on-ielts-forecast-quy-3-2026-va-tinh-band">Lộ trình 14 ngày ôn Forecast</a> và ước lượng điểm mục tiêu bằng <a href="/band-calculator">Công cụ tính điểm Band IELTS Online</a>.</li>
</ol>
`,
    content_en: `
<p>Our <strong>IELTS Writing Forecast 2026</strong> hub brings together 26 complete Task 1 and Task 2 exam sets (8 Q3 September–December sets, 8 Q2 May–August sets, and 10 Academic Forecast sets) inside the <a href="/writing">IELTS Writing Lab</a>, complete with original Task 1 charts, PEEL outlines, Band 8.0 sample essays, and 4-criteria Onie AI scoring.</p>
<h2>All 8 IELTS Writing Forecast 2026 Q3 Sets (September – December)</h2>
<ul>
  <li><a href="/writing/forecast-ielts-academic-writing-test-1-q3-2026-september-december">Q3 Test 1</a>: Melbourne social centre (2000–2020) · Traditions vs personal freedom</li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-2-q3-2026-september-december">Q3 Test 2</a>: UK freight transport (1974–2002) · Public transport vs electric vehicles</li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-3-q3-2026-september-december">Q3 Test 3</a>: International tourist arrivals · Positive and negative effects of mobile phones</li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-4-q3-2026-september-december">Q3 Test 4</a>: UK household rubbish pie charts · Financial bonuses vs alternative motivation</li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-5-q3-2026-september-december">Q3 Test 5</a>: University library survey · Printed books and newspapers vs free online reading</li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-6-q3-2026-september-december">Q3 Test 6</a>: World oil reserves and consumption · Global fashion trends</li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-7-q3-2026-september-december">Q3 Test 7</a>: College café redesign map · Loss of species vs other environmental crises</li>
  <li><a href="/writing/forecast-ielts-academic-writing-test-8-q3-2026-september-december">Q3 Test 8</a>: Reasons for study &amp; employer support · Paying taxes vs broader civic duties</li>
</ul>
<h2>More Forecast Resources</h2>
<p>Read full Band 8.0 essays in our <a href="/blog/tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026">Q3 Task 2 Sample Guide</a> and <a href="/blog/huong-dan-bai-mau-ielts-writing-task-1-forecast-quy-3-2026">Q3 Task 1 Visual Report Guide</a>, and pair your writing practice with <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">Reading Forecast 2026</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">Listening Forecast 2026</a>, and <a href="/band-calculator">IELTS Band Calculator</a>.</p>
`,
  },

  // =========================================================================
  // 2. PILLAR #2 (GSC #2: 142 impr, pos 7.7, 11 clicks): READING FORECAST
  // =========================================================================
  {
    slug: "de-thi-ielts-reading-forecast-2026-co-dap-an",
    title_vi: "IELTS Reading Forecast 2026 Quý 3 & Q2: 16 đề & 48 bài đọc có đáp án",
    title_en: "IELTS Reading Forecast 2026 (Q3 & Q2): 16 Full Tests & 48 Passages",
    excerpt_vi:
      "Trọn bộ 16 đề IELTS Reading Forecast 2026 (8 đề Quý 3 + 8 đề Quý 2) kèm danh sách đủ 48 tên bài đọc, đáp án kiểm định, lời giải dẫn chứng Việt–Anh và chiến thuật nước rút 14 ngày.",
    excerpt_en:
      "Practice all 16 IELTS Reading Forecast 2026 tests (48 passages across Q3 & Q2) with verified reading answers, bilingual passage evidence, and a 14-day sprint roadmap.",
    category: "Reading",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 10,
    is_featured: true,
    tags: [
      "IELTS Reading Forecast 2026",
      "Forecast Reading Quý 3 2026",
      "IELTS Reading",
      "Đề thi IELTS Reading có đáp án",
    ],
    cover_image_url: "/images/blog/de-thi-ielts-reading-forecast-2026-co-dap-an.png",
    seo_meta: {
      metaTitle: "IELTS Reading Forecast 2026 Quý 3 & Q2 (16 đề có đáp án)",
      metaDescription:
        "Làm trọn bộ 16 đề IELTS Reading Forecast 2026 Quý 3 & Quý 2 (đủ 48 tên bài đọc) chuẩn máy tính miễn phí. Đáp án đã kiểm định kèm lời giải dẫn chứng Việt–Anh.",
      primaryKeyword: "IELTS Reading Forecast 2026",
      secondaryKeywords: [
        "forecast reading quý 3 2026",
        "forecast ielts reading q3 2026",
        "forecast ielts reading q2 2026",
        "đề thi IELTS Reading 2026 có đáp án",
        "The economic importance of coral reefs",
        "Animal minds Parrot Alex",
        "The Flavor of Pleasure",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/images/blog/de-thi-ielts-reading-forecast-2026-co-dap-an.png",
      coverImageAlt: "Trọn bộ 16 đề IELTS Reading Forecast 2026 Quý 3 và Quý 2 có đáp án trên Ôn IELTS",
      ogImageAlt: "Trọn bộ 16 đề IELTS Reading Forecast 2026 Quý 3 và Quý 2 có đáp án trên Ôn IELTS",
      faq: [
        {
          question: "Bộ IELTS Reading Forecast 2026 Quý 3 gồm những bài đọc nào nổi bật?",
          answer:
            "8 đề Quý 3 (24 bài đọc) bao gồm nhiều bài đọc học thuật có tần suất ra cao như The economic importance of coral reefs, Bring back the big cats, Timekeeper 2, Thomas Young The Last True Know-It-All, Animal minds: Parrot Alex, Museum Blockbuster, The Flavor of Pleasure, Does IQ Test Prove Creativity?, Henry Moore và Health in the Wild.",
        },
        {
          question: "Mỗi đề Reading Forecast trên Ôn IELTS có làm thử miễn phí và có dẫn chứng đáp án không?",
          answer:
            "Có. Bạn có thể mở và làm thử ngay Passage 1 của bất kỳ đề nào không cần đăng nhập; khi nộp bài (đăng nhập miễn phí trong 10 giây), hệ thống tự chấm Band 0.0–9.0 và đánh dấu chính xác câu dẫn chứng trong bài đọc kèm giải thích Việt–Anh.",
        },
        {
          question: "Đúng bao nhiêu câu Reading Forecast thì đạt Band 7.0 và Band 8.0?",
          answer:
            "Với IELTS Academic Reading, bạn cần đúng từ 30–32/40 câu để đạt Band 7.0, 33–34/40 câu cho Band 7.5 và 35–36/40 câu cho Band 8.0. Bạn có thể tra cứu nhanh bằng Công cụ tính điểm Band IELTS trên web.",
        },
      ],
      faqEn: [
        {
          question: "Which passages appear in IELTS Reading Forecast Q3 2026?",
          answer:
            "The 8 Q3 tests cover 24 high-frequency Academic passages including The economic importance of coral reefs, Timekeeper 2, Thomas Young, Animal minds: Parrot Alex, Museum Blockbuster, The Flavor of Pleasure, Henry Moore, and Health in the Wild.",
        },
        {
          question: "Do all 16 Forecast Reading tests include bilingual explanations?",
          answer:
            "Yes. Every question across all 16 tests (640 questions) includes verified reading answers and Vietnamese–English explanations anchored to exact passage quotes.",
        },
      ],
    },
    content_vi: `
<p>Bộ đề <strong>IELTS Reading Forecast 2026</strong> (gồm <strong>8 đề Quý 3 Tháng 9–12</strong> và <strong>8 đề Quý 2 Tháng 5–8</strong>) tập hợp <strong>48 bài đọc học thuật</strong> có tần suất xuất hiện cao trong phòng thi máy tính BC &amp; IDP. Toàn bộ 640 câu hỏi trên Ôn IELTS đều đã được kiểm định đáp án theo văn bản gốc, hỗ trợ bôi vàng (highlight), ghi chú và giải thích dẫn chứng Việt–Anh tại <a href="/tests/reading">Kho đề IELTS Reading</a>.</p>

<h2>Danh sách 8 đề IELTS Reading Forecast 2026 Quý 3 (Tháng 9 – 12 · 24 bài đọc)</h2>
<p>Bạn có thể tra cứu nhanh tên từng bài đọc (Passage 1 – 2 – 3) để luyện đúng chủ đề mình còn yếu hoặc đối chiếu đáp án:</p>
<table>
  <thead>
    <tr>
      <th>Bộ đề Quý 3</th>
      <th>Passage 1</th>
      <th>Passage 2</th>
      <th>Passage 3</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-1"><strong>Q3 Test 1</strong></a></td>
      <td>The economic importance of coral reefs</td>
      <td>Bring back the big cats</td>
      <td>Video game research</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-2"><strong>Q3 Test 2</strong></a></td>
      <td>Timekeeper 2: Invention of Marine Chronometer</td>
      <td>How Well Do We Concentrate?</td>
      <td>Keep taking the tablets</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-3"><strong>Q3 Test 3</strong></a></td>
      <td>Thomas Young The Last True Know-It-All</td>
      <td>Psychosocial Value of Space</td>
      <td>Pottery production in ancient Akrotiri</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-4"><strong>Q3 Test 4</strong></a></td>
      <td>Animal minds: Parrot Alex</td>
      <td>How deserts are formed</td>
      <td>Insight or evolution?</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-5"><strong>Q3 Test 5</strong></a></td>
      <td>Museum Blockbuster</td>
      <td>Changes in reading habits</td>
      <td>Music: Language We All Speak</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-6"><strong>Q3 Test 6</strong></a></td>
      <td>The Flavor of Pleasure</td>
      <td>Does IQ Test Prove Creativity?</td>
      <td>WANT TO BE FRIENDS? (Online social networking)</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-7"><strong>Q3 Test 7</strong></a></td>
      <td>Henry Moore (1898–1986)</td>
      <td>Fatal Attraction</td>
      <td>The Future of fish</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q3-2026-test-8"><strong>Q3 Test 8</strong></a></td>
      <td>Health in the Wild</td>
      <td>Corporate Social Responsibility</td>
      <td>Robert Louis Stevenson</td>
    </tr>
  </tbody>
</table>

<h2>Danh sách 8 đề IELTS Reading Forecast 2026 Quý 2 (Tháng 5 – 8 · 24 bài đọc)</h2>
<table>
  <thead>
    <tr>
      <th>Bộ đề Quý 2</th>
      <th>Passage 1</th>
      <th>Passage 2</th>
      <th>Passage 3</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-1"><strong>Q2 Test 1</strong></a></td>
      <td>The concept of intelligence</td>
      <td>How deserts are formed</td>
      <td>Music: Language We All Speak</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-2"><strong>Q2 Test 2</strong></a></td>
      <td>Thomas Young The Last True Know-It-All</td>
      <td>Australia's Lost Giants</td>
      <td>WANT TO BE FRIENDS?</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-3"><strong>Q2 Test 3</strong></a></td>
      <td>The kākāpō</td>
      <td>Changes in reading habits</td>
      <td>The Future of fish</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-4"><strong>Q2 Test 4</strong></a></td>
      <td>Mutual harm</td>
      <td>Does IQ Test Prove Creativity?</td>
      <td>SAVING LANGUAGE</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-5"><strong>Q2 Test 5</strong></a></td>
      <td>The Flavor of Pleasure</td>
      <td>Fatal Attraction</td>
      <td>Internal Market: Selling the Brand Inside</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-6"><strong>Q2 Test 6</strong></a></td>
      <td>Henry Moore (1898–1986)</td>
      <td>Corporate Social Responsibility</td>
      <td>Homer's Literary Legacy</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-7"><strong>Q2 Test 7</strong></a></td>
      <td>The Connection Between Culture and Thought</td>
      <td>Climate change reveals ancient artefacts in Norway's glaciers</td>
      <td>The creation of lasting memories</td>
    </tr>
    <tr>
      <td><a href="/tests/forecast-ielts-academic-reading-q2-2026-test-8"><strong>Q2 Test 8</strong></a></td>
      <td>The Industrial Revolution in Britain</td>
      <td>The Hollywood Film Industry</td>
      <td>Learning lessons from the past</td>
    </tr>
  </tbody>
</table>

<h2>Xu hướng dạng câu hỏi &amp; chiến thuật chia giờ 15 – 20 – 25 phút</h2>
<ul>
  <li><strong>Passage 1 (Tối đa 15 phút — mục tiêu 11–13/13 câu):</strong> Tập trung vào <em>Note/Table Completion</em> (ONE WORD ONLY) và <em>TRUE/FALSE/NOT GIVEN</em>. Nếu hay mất điểm ở TFNG, xem ngay hướng dẫn phân biệt tại <a href="/blog/cach-phan-biet-true-false-not-given-ielts-reading">Cách phân biệt True False Not Given chuẩn</a>.</li>
  <li><strong>Passage 2 (20 phút):</strong> Xuất hiện dày đặc <em>Matching Information</em> và <em>Matching Headings</em>. Hãy làm câu điền từ/chọn chi tiết trước để nắm sơ đồ đoạn văn rồi mới quay lại ghép tiêu đề.</li>
  <li><strong>Passage 3 (25 phút):</strong> Nặng lập luận học thuật với <em>YES/NO/NOT GIVEN</em>, <em>Summary Completion có Word Bank</em> và <em>Multiple Choice</em>. Đọc kỹ động từ thái độ của tác giả thay vì chỉ bắt từ khóa trùng mặt chữ.</li>
</ul>

<h2>Mở rộng thêm các bộ Reading đang được tìm nhiều nhất</h2>
<p>Bên cạnh 16 đề Forecast 2026, bạn nên ghép luyện cùng các bộ đề sát thi thật khác trên hệ thống:</p>
<ul>
  <li><a href="/blog/tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an">Trọn bộ Collins Practice Tests for IELTS 1, 2, 3</a> (xem giải chi tiết bài đọc hot <a href="/blog/grey-water-reading-answers-collins-3-test-1">Grey water reading answers</a>).</li>
  <li><a href="/blog/bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an">Bộ IELTS Recent Actual Test &amp; Vol 1–9</a> (xem giải chi tiết <a href="/blog/starting-school-later-has-positive-effects-on-teens-dap-an">Starting school later has positive effects on teens</a>) và <a href="/blog/tron-bo-ielts-reading-vol-10-co-dap-an-va-giai-thich">IELTS Reading Vol 10</a>.</li>
  <li>Ghép đủ bộ 4 kỹ năng Forecast với <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">IELTS Writing Forecast 2026 Quý 3</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">IELTS Listening Forecast 2026</a>, <a href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3">IELTS Speaking Forecast 2026</a> và kiểm tra ngưỡng câu đúng bằng <a href="/band-calculator">Công cụ tính điểm Band IELTS Online</a>.</li>
</ul>
`,
    content_en: `
<p>The <strong>IELTS Reading Forecast 2026</strong> collection brings together 16 high-frequency Academic Reading tests (8 Q3 + 8 Q2, totaling 48 passages and 640 audited questions) with bilingual passage evidence inside the <a href="/tests/reading">IELTS Reading Hub</a>.</p>
<h2>All 16 IELTS Reading Forecast 2026 Tests (Q3 &amp; Q2)</h2>
<p>Start with Q3 2026 (<a href="/tests/forecast-ielts-academic-reading-q3-2026-test-1">Test 1: Coral reefs</a> through <a href="/tests/forecast-ielts-academic-reading-q3-2026-test-8">Test 8: Health in the Wild</a>), continue with Q2 2026 (<a href="/tests/forecast-ielts-academic-reading-q2-2026-test-1">Test 1</a> through <a href="/tests/forecast-ielts-academic-reading-q2-2026-test-8">Test 8</a>), and cross-train with <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">Writing Forecast 2026</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">Listening Forecast 2026</a>, and our <a href="/band-calculator">IELTS Band Calculator</a>.</p>
`,
  },

  // =========================================================================
  // 3. PILLAR #3 (GSC #5: 88 impr, pos 7.1, 11 clicks, 12.5% CTR!): LISTENING
  // =========================================================================
  {
    slug: "de-thi-ielts-listening-forecast-2026-co-dap-an",
    title_vi: "IELTS Listening Forecast 2026 Quý 3 & Q2: 16 đề có Audio & Đáp án",
    title_en: "IELTS Listening Forecast 2026 (Q3 & Q2): 16 Tests with Audio & Answers",
    excerpt_vi:
      "Tổng hợp trọn bộ 16 đề IELTS Listening Forecast 2026 Quý 3 (Tháng 9–12) và Quý 2 đầy đủ audio chuẩn, transcript đồng bộ từng câu, chế độ chép chính tả Dictation và mẹo né bẫy Part 1–4.",
    excerpt_en:
      "Practice all 16 IELTS Listening Forecast 2026 Q3 and Q2 tests online with native audio, synced transcripts, sentence-level Dictation mode, and instant Band scoring.",
    category: "Listening",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 9,
    is_featured: true,
    tags: [
      "IELTS Listening Forecast 2026",
      "Forecast Listening Quý 3 2026",
      "IELTS Listening",
      "Chép chính tả IELTS",
    ],
    cover_image_url: "/images/blog/de-thi-ielts-listening-forecast-2026-co-dap-an.png",
    seo_meta: {
      metaTitle: "IELTS Listening Forecast 2026 Quý 3 & Q2: Audio & Đáp án",
      metaDescription:
        "Trọn bộ 16 đề IELTS Listening Forecast 2026 Quý 3 & Quý 2 (640 câu) có Audio chuẩn, Transcript đối chiếu, Chép chính tả Dictation và tự chấm điểm Band miễn phí.",
      primaryKeyword: "IELTS Listening Forecast 2026",
      secondaryKeywords: [
        "forecast listening quý 3 2026",
        "đề thi IELTS Listening Forecast Q3 2026",
        "đề thi IELTS Listening Forecast Q2 2026",
        "luyện nghe IELTS Forecast có đáp án",
        "IELTS Listening 2026 audio transcript",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/images/blog/de-thi-ielts-listening-forecast-2026-co-dap-an.png",
      coverImageAlt: "Trọn bộ 16 đề IELTS Listening Forecast 2026 Quý 3 và Quý 2 có Audio và Đáp án trên Ôn IELTS",
      ogImageAlt: "Trọn bộ 16 đề IELTS Listening Forecast 2026 Quý 3 và Quý 2 có Audio và Đáp án trên Ôn IELTS",
      faq: [
        {
          question: "Bộ IELTS Listening Forecast 2026 Quý 3 & Q2 trên Ôn IELTS gồm bao nhiêu đề?",
          answer:
            "Bộ đề gồm trọn vẹn 16 bài thi hoàn chỉnh (640 câu hỏi), chia đều thành 8 đề Quý 3 (tháng 9–12) và 8 đề Quý 2 (tháng 5–8), đầy đủ audio chuẩn phòng thi, transcript đồng bộ và tự động chấm điểm Band.",
        },
        {
          question: "Thi IELTS Listening trên máy tính có bao nhiêu phút kiểm tra đáp án?",
          answer:
            "Khác với thi giấy có 10 phút chuyển đáp án, thi IELTS Listening trên máy tính chỉ có đúng 2 phút cuối bài để rà soát chính tả, số ít/số nhiều (-s/-es) và giới hạn từ vì bạn gõ trực tiếp đáp án trong lúc nghe.",
        },
        {
          question: "Làm thế nào để không bị mất điểm ở Map Labelling Part 2 và Multiple Choice Part 3?",
          answer:
            "Với bản đồ Part 2, luôn xác định vị trí xuất phát (You are here) và hướng Đông–Tây–Nam–Bắc trước khi audio chạy. Với Part 3, gạch chân từ khóa phân biệt 3 đáp án và chú ý tín hiệu người nói đổi ý (actually, on second thoughts, I'm not so sure).",
        },
      ],
      faqEn: [
        {
          question: "How many IELTS Listening Forecast 2026 tests are available?",
          answer:
            "There are 16 complete tests (8 Q3 and 8 Q2 sets, totaling 640 questions) with native audio, interactive transcripts, Dictation mode, and instant Band scoring.",
        },
        {
          question: "How much review time do I get on computer-delivered IELTS Listening?",
          answer:
            "Computer-delivered IELTS Listening gives you 2 minutes at the end of the recording to verify spelling, plural endings, and word limits.",
        },
      ],
    },
    content_vi: `
<p>Bộ <strong>IELTS Listening Forecast 2026</strong> gồm trọn vẹn <strong>16 đề thi hoàn chỉnh (640 câu hỏi)</strong> chia đều cho <strong>Quý 3 (Tháng 9 – 12)</strong> và <strong>Quý 2 (Tháng 5 – 8)</strong>, mô phỏng đúng tốc độ đọc, giọng Anh–Úc–Mỹ và mật độ bẫy đổi thông tin của phòng thi máy tính năm 2026. Toàn bộ 16 đề đều hỗ trợ nghe thử Part 1 miễn phí, đối chiếu Transcript từng câu và luyện Chép chính tả (Dictation) ngay tại <a href="/tests/listening">Kho đề IELTS Listening</a>.</p>

<h2>Danh sách 8 đề IELTS Listening Forecast 2026 Quý 3 (Tháng 9 – 12)</h2>
<p>Đây là cụm đề mới nhất nên ưu tiên làm trong 2 tuần cuối trước ngày thi (xuất hiện nhiều dạng Map Labelling ở Part 2, Multiple Choice nhiều lựa chọn ở Part 3 và Lecture Note Completion tốc độ cao ở Part 4):</p>
<table>
  <thead>
    <tr>
      <th>Bộ đề Quý 3</th>
      <th>Cấu trúc &amp; Trọng tâm rèn luyện</th>
      <th>Hành động</th>
    </tr>
  </thead>
  <tbody>
    <tr><td><strong>Listening Forecast Q3 2026 – Test 1</strong></td><td>4 Parts · 40 câu · Bẫy đổi số liệu Part 1 &amp; tốc độ giảng Part 4</td><td><a href="/tests/forecast-ielts-academic-listening-test-1-q3-2026-september-december">Làm Test 1 →</a></td></tr>
    <tr><td><strong>Listening Forecast Q3 2026 – Test 2</strong></td><td>4 Parts · 40 câu · Đối chiếu thông tin nhiều người nói Part 3</td><td><a href="/tests/forecast-ielts-academic-listening-test-2-q3-2026-september-december">Làm Test 2 →</a></td></tr>
    <tr><td><strong>Listening Forecast Q3 2026 – Test 3</strong></td><td>4 Parts · 40 câu · Map/Plan Labelling Part 2 &amp; Dictation Part 4</td><td><a href="/tests/forecast-ielts-academic-listening-test-3-q3-2026-september-december">Làm Test 3 →</a></td></tr>
    <tr><td><strong>Listening Forecast Q3 2026 – Test 4</strong></td><td>4 Parts · 40 câu · Chọn đáp án phủ định &amp; phân biệt tên riêng</td><td><a href="/tests/forecast-ielts-academic-listening-test-4-q3-2026-september-december">Làm Test 4 →</a></td></tr>
    <tr><td><strong>Listening Forecast Q3 2026 – Test 5</strong></td><td>4 Parts · 40 câu · Bẫy thời gian, chi phí và từ đồng nghĩa Part 3–4</td><td><a href="/tests/forecast-ielts-academic-listening-test-5-q3-2026-september-december">Làm Test 5 →</a></td></tr>
    <tr><td><strong>Listening Forecast Q3 2026 – Test 6</strong></td><td>4 Parts · 40 câu · Matching quan điểm sinh viên – giảng viên</td><td><a href="/tests/forecast-ielts-academic-listening-test-6-q3-2026-september-december">Làm Test 6 →</a></td></tr>
    <tr><td><strong>Listening Forecast Q3 2026 – Test 7</strong></td><td>4 Parts · 40 câu · Điền bảng tổng hợp &amp; kiểm soát lỗi -s/-ed</td><td><a href="/tests/forecast-ielts-academic-listening-test-7-q3-2026-september-december">Làm Test 7 →</a></td></tr>
    <tr><td><strong>Listening Forecast Q3 2026 – Test 8</strong></td><td>4 Parts · 40 câu · Thi thử sức bền tổng hợp toàn bộ 4 kỹ năng nghe</td><td><a href="/tests/forecast-ielts-academic-listening-test-8-q3-2026-september-december">Làm Test 8 →</a></td></tr>
  </tbody>
</table>

<h2>Danh sách 8 đề IELTS Listening Forecast 2026 Quý 2 (Tháng 5 – 8)</h2>
<p>Phù hợp để rèn phản xạ nối âm, bắt từ khóa tốc độ cao và luyện không bỏ sót đuôi số nhiều:</p>
<ul>
  <li><a href="/tests/forecast-ielts-academic-listening-test-1-q2-2026-may-august">Listening Forecast Q2 2026 – Test 1</a> · <a href="/tests/forecast-ielts-academic-listening-test-2-q2-2026-may-august">Test 2</a> · <a href="/tests/forecast-ielts-academic-listening-test-3-q2-2026-may-august">Test 3</a> · <a href="/tests/forecast-ielts-academic-listening-test-4-q2-2026-may-august">Test 4</a></li>
  <li><a href="/tests/forecast-ielts-academic-listening-test-5-q2-2026-may-august">Listening Forecast Q2 2026 – Test 5</a> · <a href="/tests/forecast-ielts-academic-listening-test-6-q2-2026-may-august">Test 6</a> · <a href="/tests/forecast-ielts-academic-listening-test-7-q2-2026-may-august">Test 7</a> · <a href="/tests/forecast-ielts-academic-listening-test-8-q2-2026-may-august">Test 8</a></li>
</ul>

<h2>4 lỗi mất điểm phổ biến nhất trong đề Listening Forecast 2026</h2>
<table>
  <thead>
    <tr><th>Phần thi</th><th>Bẫy thường gặp năm 2026</th><th>Cách xử lý dứt điểm</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>Part 1</strong></td><td>Sửa lịch hẹn phút chót, đánh vần tên họ có chữ lặp (<em>double L / double S</em>), mã bưu điện</td><td>Ghi nháp mọi phương án và chờ tín hiệu sửa <em>actually / sorry, I meant</em></td></tr>
    <tr><td><strong>Part 2</strong></td><td>Bản đồ xoay theo góc nhìn người nói, bẫy địa điểm "đã đóng cửa / sắp chuyển đi"</td><td>Khoanh mốc <em>You are here</em> và chú ý thì quá khứ/hiện tại/tương lai</td></tr>
    <tr><td><strong>Part 3</strong></td><td>Hai sinh viên đưa ý tưởng rồi phản bác nhau, hoặc giảng viên phủ định đề xuất đầu</td><td>Gạch chân tên nhân vật được hỏi và nghe kỹ ngữ điệu lưỡng lự</td></tr>
    <tr><td><strong>Part 4</strong></td><td>Nghe đúng ý nhưng gõ sai hậu tố <code>-s</code>, <code>-ed</code> hoặc vượt quá <em>ONE WORD ONLY</em></td><td>Dự đoán loại từ trong 30 giây đọc đề và tận dụng trọn 2 phút soát cuối bài</td></tr>
  </tbody>
</table>

<h2>Quy trình ghép Listening Forecast + Dictation để bật lên Band 7.5–8.5</h2>
<ol>
  <li><strong>Bước 1 (Làm full 30 phút chuẩn CBT):</strong> Không tua lại audio, gõ trực tiếp trên máy tính để quen nhịp 2 phút kiểm tra cuối bài.</li>
  <li><strong>Bước 2 (Chữa sâu bằng Chép chính tả):</strong> Với các câu bị trượt ở Part 3–4, mở chế độ <strong>Dictation</strong> ngay trong phòng đề hoặc luyện thêm mỗi ngày 15 phút tại <a href="/luyen-nghe">Phòng Luyện nghe Dictation</a> và đọc <a href="/blog/luyen-nghe-ielts-listening-chep-chinh-ta-hieu-qua">Phương pháp Chép chính tả IELTS Listening</a>.</li>
  <li><strong>Bước 3 (Ghép cặp đề 4 kỹ năng Forecast):</strong> Làm liền 1 đề Listening Forecast + 1 đề <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a>, kết hợp <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">IELTS Writing Forecast 2026 Quý 3</a> và <a href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3">Speaking Forecast 2026</a>, đồng thời theo dõi ngưỡng câu đúng tại <a href="/band-calculator">Công cụ tính điểm Band IELTS Online</a>.</li>
</ol>
`,
    content_en: `
<p>The <strong>IELTS Listening Forecast 2026</strong> pack brings together 16 full computer-delivered tests (8 Q3 + 8 Q2, 640 questions) with native audio, interactive transcripts, and sentence-level Dictation inside the <a href="/tests/listening">IELTS Listening Hub</a>.</p>
<h2>Q3 &amp; Q2 2026 Listening Forecast Tests</h2>
<p>Start with Q3 2026 (<a href="/tests/forecast-ielts-academic-listening-test-1-q3-2026-september-december">Test 1</a> through <a href="/tests/forecast-ielts-academic-listening-test-8-q3-2026-september-december">Test 8</a>), reinforce with Q2 2026 (<a href="/tests/forecast-ielts-academic-listening-test-1-q2-2026-may-august">Test 1</a> through <a href="/tests/forecast-ielts-academic-listening-test-8-q2-2026-may-august">Test 8</a>), and benchmark your target raw score on our <a href="/band-calculator">IELTS Band Calculator</a>.</p>
`,
  },

  // =========================================================================
  // 4. PILLAR #4: SPEAKING FORECAST QUÝ 3 2026
  // =========================================================================
  {
    slug: "de-thi-ielts-speaking-forecast-2026-part-1-2-3",
    title_vi: "IELTS Speaking Forecast 2026 Quý 3: 18 đề Part 1, 2 Cue Card & Part 3",
    title_en: "IELTS Speaking Forecast 2026 Q3: 18 Full Parts 1, 2 Cue Cards & Part 3",
    excerpt_vi:
      "Tổng hợp 18 bộ đề IELTS Speaking Forecast 2026 Quý 3 (Tháng 9–12) đầy đủ chủ đề Part 1, danh sách Cue Card Part 2 và Part 3 kèm phòng thi ghi âm chấm phát âm AI 4 tiêu chí.",
    excerpt_en:
      "Practice all 18 IELTS Speaking Forecast 2026 Q3 sets with full Part 1 topics, Part 2 Cue Cards, Part 3 discussions, and instant AI pronunciation scoring.",
    category: "Speaking",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 9,
    is_featured: true,
    tags: [
      "IELTS Speaking Forecast 2026",
      "Forecast Speaking Quý 3 2026",
      "IELTS Speaking",
      "Speaking Part 2 Cue Card",
    ],
    cover_image_url: "/images/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3.png",
    seo_meta: {
      metaTitle: "IELTS Speaking Forecast 2026 Quý 3: Part 1, 2, 3 mới nhất",
      metaDescription:
        "Trọn bộ 18 đề IELTS Speaking Forecast 2026 Quý 3 đủ chủ đề Part 1, Cue Card Part 2 và câu hỏi Part 3 kèm phòng thi giả lập ghi âm chấm AI 4 tiêu chí miễn phí.",
      primaryKeyword: "IELTS Speaking Forecast 2026",
      secondaryKeywords: [
        "forecast speaking quý 3 2026",
        "đề thi Speaking Forecast Q3 2026",
        "Cue Card IELTS Speaking 2026",
        "luyện nói IELTS online có AI chấm",
        "IELTS Speaking Part 2 3 2026",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/images/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3.png",
      coverImageAlt: "Trọn bộ 18 đề IELTS Speaking Forecast 2026 Quý 3 Part 1 2 3 trên Ôn IELTS",
      ogImageAlt: "Trọn bộ 18 đề IELTS Speaking Forecast 2026 Quý 3 Part 1 2 3 trên Ôn IELTS",
      faq: [
        {
          question: "Bộ đề IELTS Speaking Forecast thay đổi theo chu kỳ nào trong năm?",
          answer:
            "Ngân hàng đề IELTS Speaking thay đổi 3 lần mỗi năm vào tháng 1 (Quý 1: Tháng 1–4), tháng 5 (Quý 2: Tháng 5–8) và tháng 9 (Quý 3: Tháng 9–12), mỗi đợt giữ lại khoảng 50% đề cũ và cập nhật 50% đề mới.",
        },
        {
          question: "Chiến thuật gộp đề Speaking Part 2 (Topic Grouping) áp dụng thế nào?",
          answer:
            "Thay vì học thuộc rời rạc 50 bài nói, bạn chỉ cần xây 4 câu chuyện thật chi tiết (1 nhân vật, 1 chuyến đi/thành phố ấn tượng, 1 thói quen/hành động bảo vệ môi trường, 1 món đồ quan trọng) rồi linh hoạt xoay góc nhìn cho hàng chục Cue Card khác nhau.",
        },
        {
          question: "Thi Speaking bị giám khảo ngắt lời ở Part 2 hoặc Part 3 có bị trừ điểm không?",
          answer:
            "Hoàn toàn không. Giám khảo phải tuân thủ chặt thời lượng 2 phút cho Part 2 và 11–14 phút toàn bài, nên bị ngắt lời thường là dấu hiệu bạn nói trôi chảy và đủ ý.",
        },
      ],
      faqEn: [
        {
          question: "How often do IELTS Speaking topics rotate?",
          answer:
            "IELTS Speaking banks rotate three times per year—in January (Q1), May (Q2), and September (Q3)—retaining roughly half of existing prompts and introducing new ones.",
        },
        {
          question: "Does being interrupted by the examiner lower my Speaking score?",
          answer:
            "No. Examiners strictly manage test timing (2 minutes for Part 2, 11–14 minutes total), so interruptions simply keep the exam on schedule.",
        },
      ],
    },
    content_vi: `
<p>Khác với Reading hay Listening, ngân hàng câu hỏi Speaking lặp lại theo chu kỳ 4 tháng/quý nên việc luyện kỹ bộ <strong>IELTS Speaking Forecast 2026</strong> (đặc biệt cụm <strong>Quý 3 Tháng 9–12</strong>) giúp bạn bước vào phòng thi tự tin và giữ nhịp trôi chảy ngay từ Part 1. Bạn có thể bấm nghe giọng giám khảo Anh–Anh và ghi âm chấm phát âm AI trực tiếp 18 bộ đề tại <a href="/speaking">Phòng thi IELTS Speaking</a>.</p>

<h2>Danh sách 8 bộ đề IELTS Speaking Forecast 2026 Quý 3 (Kèm chủ đề Part 1 &amp; Cue Card Part 2)</h2>
<table>
  <thead>
    <tr>
      <th>Bộ đề Quý 3</th>
      <th>Chủ đề Part 1</th>
      <th>Cue Card Part 2 (2 phút)</th>
      <th>Luyện nói</th>
    </tr>
  </thead>
  <tbody>
    <tr><td><strong>Q3 Test 1</strong></td><td>Hometown</td><td>Describe a typical day at work, school or college</td><td><a href="/speaking/forecast-ielts-academic-speaking-test-1-q3-2026-september-december">Luyện Test 1 →</a></td></tr>
    <tr><td><strong>Q3 Test 2</strong></td><td>Food and cooking</td><td>Describe something you can do to protect our environment</td><td><a href="/speaking/forecast-ielts-academic-speaking-test-2-q3-2026-september-december">Luyện Test 2 →</a></td></tr>
    <tr><td><strong>Q3 Test 3</strong></td><td>Neighbours</td><td>Describe a journey (by car, plane, boat) that you remember well</td><td><a href="/speaking/forecast-ielts-academic-speaking-test-3-q3-2026-september-december">Luyện Test 3 →</a></td></tr>
    <tr><td><strong>Q3 Test 4</strong></td><td>Keys</td><td>Describe an occasion when you had to wait a long time</td><td><a href="/speaking/forecast-ielts-academic-speaking-test-4-q3-2026-september-december">Luyện Test 4 →</a></td></tr>
    <tr><td><strong>Q3 Test 5</strong></td><td>Accommodation &amp; Studies</td><td>Describe a favourite item of clothing you own</td><td><a href="/speaking/forecast-ielts-academic-speaking-test-5-q3-2026-september-december">Luyện Test 5 →</a></td></tr>
    <tr><td><strong>Q3 Test 6</strong></td><td>Names</td><td>Describe a city you have visited which has impressed you</td><td><a href="/speaking/forecast-ielts-academic-speaking-test-6-q3-2026-september-december">Luyện Test 6 →</a></td></tr>
    <tr><td><strong>Q3 Test 7</strong></td><td>Study, fashion and hobbies</td><td>Describe a journey you remember well</td><td><a href="/speaking/forecast-ielts-academic-speaking-test-7-q3-2026-september-december">Luyện Test 7 →</a></td></tr>
    <tr><td><strong>Q3 Test 8</strong></td><td>Spending and saving</td><td>Describe a possession that is very important to you</td><td><a href="/speaking/forecast-ielts-academic-speaking-test-8-q3-2026-september-december">Luyện Test 8 →</a></td></tr>
  </tbody>
</table>

<h2>10 bộ đề IELTS Speaking Forecast tổng hợp (Test 1 – Test 10)</h2>
<ul>
  <li><a href="/speaking/ielts-forecast-academic-speaking-test-1">Forecast Speaking – Test 1</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-2">Test 2</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-3">Test 3</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-4">Test 4</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-5">Test 5</a></li>
  <li><a href="/speaking/ielts-forecast-academic-speaking-test-6">Forecast Speaking – Test 6</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-7">Test 7</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-8">Test 8</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-9">Test 9</a> · <a href="/speaking/ielts-forecast-academic-speaking-test-10">Test 10</a></li>
</ul>

<h2>Chiến thuật gộp đề Part 2 (1 câu chuyện xử lý 4–5 Cue Card)</h2>
<ol>
  <li><strong>Chuyến đi đến một thành phố ấn tượng:</strong> Dùng chung cho <em>a city that impressed you</em> (Test 6), <em>a memorable journey</em> (Test 3 &amp; 7), và <em>an occasion when you waited a long time</em> (Test 4 — chờ chuyến bay/tàu bị trễ).</li>
  <li><strong>Món đồ gắn bó hàng ngày:</strong> Dùng chung cho <em>an important possession</em> (Test 8) và <em>favourite item of clothing</em> (Test 5).</li>
  <li><strong>Lối sống xanh &amp; ngày thường năng suất:</strong> Dùng chung cho <em>a typical day</em> (Test 1) và <em>protect our environment</em> (Test 2 — đi xe công cộng, giảm rác nhựa).</li>
</ol>

<h2>Kết hợp luyện phát âm và đủ bộ 4 kỹ năng Forecast</h2>
<p>Song song với việc bấm giờ nói đủ 11–14 phút, hãy sửa lỗi âm cuối tại <a href="/pronunciation">Phòng luyện phát âm IPA</a>, đọc thêm <a href="/blog/lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha">Lộ trình tự học IELTS Speaking tại nhà</a> và ôn đồng bộ với <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">Writing Forecast Quý 3 2026</a>, <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">Reading Forecast 2026</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">Listening Forecast 2026</a>.</p>
`,
    content_en: `
<p>Because IELTS Speaking prompts rotate quarterly, practicing all 18 <strong>IELTS Speaking Forecast 2026</strong> sets inside the <a href="/speaking">IELTS Speaking Room</a> builds natural fluency across Part 1, Part 2 Cue Cards, and Part 3 discussions.</p>
<h2>Q3 2026 Speaking Forecast Sets (Tests 1–8)</h2>
<p>Practice <a href="/speaking/forecast-ielts-academic-speaking-test-1-q3-2026-september-december">Test 1 (Typical day)</a> through <a href="/speaking/forecast-ielts-academic-speaking-test-8-q3-2026-september-december">Test 8 (Important possession)</a>, polish weak sounds in our <a href="/pronunciation">IPA Pronunciation Lab</a>, and pair with <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">Writing Forecast 2026</a>.</p>
`,
  },

  // =========================================================================
  // 5. ANTI-CANNIBALIZATION UPDATE: GUIDE INTENT (DISTINCT FROM /band-calculator TOOL)
  // =========================================================================
  {
    slug: "cach-tinh-diem-band-ielts-chuan-2026",
    title_vi: "Cách tính điểm Band IELTS 2026: Quy tắc làm tròn & Bảng 40 câu",
    title_en: "How IELTS Band Scores Work (2026): Rounding Rules & 40-Question Chart",
    excerpt_vi:
      "Giải thích chi tiết cách tính điểm Band IELTS Overall chuẩn IDP & British Council, quy tắc làm tròn 0.25/0.75, bảng quy đổi 40 câu Reading – Listening và chiến thuật kéo Overall lên 7.0.",
    excerpt_en:
      "Understand official IELTS Band rounding rules (.25 and .75), the 0–40 raw-to-band conversion tables for Listening and Reading, and smart score-balancing strategies.",
    category: "Kiến thức IELTS",
    author_name: "Đội ngũ học thuật Ôn IELTS",
    read_minutes: 7,
    is_featured: true,
    tags: ["Cách tính điểm Band IELTS", "Quy tắc làm tròn IELTS", "Thang điểm IELTS", "IELTS Overall"],
    cover_image_url: "/images/blog/cach-tinh-diem-band-ielts-chuan-2026.png",
    seo_meta: {
      metaTitle: "Cách tính điểm Band IELTS 2026: Quy tắc làm tròn & 40 câu",
      metaDescription:
        "Hướng dẫn cách tính điểm Band IELTS 2026 chuẩn BC/IDP: quy tắc làm tròn 0.25/0.75, bảng quy đổi 40 câu Reading & Listening và chiến thuật kéo Overall 7.0.",
      primaryKeyword: "cách tính điểm band IELTS",
      secondaryKeywords: [
        "quy tắc làm tròn điểm IELTS 0.25 0.75",
        "bảng quy đổi điểm IELTS Reading Academic General",
        "bảng quy đổi điểm IELTS Listening 40 câu",
        "tính điểm Writing Task 1 Task 2",
        "chiến thuật kéo điểm Overall IELTS 7.0",
      ],
      robotsIndex: true,
      robotsFollow: true,
      ogImage: "/images/blog/cach-tinh-diem-band-ielts-chuan-2026.png",
      coverImageAlt: "Hướng dẫn cách tính điểm Band IELTS 2026 và bảng quy đổi 40 câu trên Ôn IELTS",
      ogImageAlt: "Hướng dẫn cách tính điểm Band IELTS 2026 và bảng quy đổi 40 câu trên Ôn IELTS",
      faq: [
        {
          question: "Điểm trung bình IELTS 6.25 và 6.75 được làm tròn thành bao nhiêu?",
          answer:
            "Theo quy chuẩn chính thức của British Council và IDP, điểm trung bình cộng kết thúc bằng .25 sẽ làm tròn lên .5 (6.25 → 6.5), kết thúc bằng .75 sẽ làm tròn lên số nguyên kế tiếp (6.75 → 7.0). Đuôi .125 và .625 làm tròn xuống.",
        },
        {
          question: "IELTS Reading Academic cần đúng bao nhiêu câu để đạt Band 7.0 và 8.0?",
          answer:
            "Với IELTS Academic Reading, bạn cần đúng tối thiểu 30/40 câu để đạt Band 7.0, 33/40 câu cho Band 7.5, 35/40 câu cho Band 8.0 và 39/40 câu cho Band 9.0.",
        },
        {
          question: "Bảng quy đổi điểm IELTS Academic và General Training khác nhau thế nào?",
          answer:
            "Listening dùng chung một bảng quy đổi cho cả hai hình thức. Riêng Reading thì IELTS General Training đòi hỏi cao hơn Academic khoảng 4–5 câu ở ngưỡng 6.0–7.5 (VD: Band 7.0 General cần 34–35/40 câu, trong khi Academic cần 30–32/40 câu).",
        },
        {
          question: "Thi lại 1 kỹ năng (One Skill Retake) có đổi công thức tính Overall không?",
          answer:
            "Không. Điểm Overall mới vẫn là trung bình cộng 4 kỹ năng (thay điểm kỹ năng thi lại bằng điểm mới) và áp dụng nguyên quy tắc làm tròn .25 / .75.",
        },
      ],
      faqEn: [
        {
          question: "How does IELTS round averages like 6.25 or 6.75?",
          answer:
            "Averages ending in .25 round up to .5 (6.25 → 6.5) and averages ending in .75 round up to the next whole band (6.75 → 7.0).",
        },
        {
          question: "How many correct answers equal Band 7.0 in Academic Reading?",
          answer:
            "You typically need 30 to 32 correct answers out of 40 for Band 7.0 in IELTS Academic Reading, and 35 to 36 for Band 8.0.",
        },
      ],
    },
    content_vi: `
<p>Hiểu rõ <strong>cách tính điểm band IELTS</strong> giúp bạn chia mục tiêu số câu đúng thông minh thay vì dàn trải cả 4 kỹ năng. Nếu bạn muốn nhập điểm để máy tự tính ngay lập tức, hãy mở <a href="/band-calculator"><strong>Công cụ Tính điểm Band IELTS Online (IELTS Band Calculator)</strong></a> — còn bài viết dưới đây sẽ giải thích chi tiết công thức làm tròn, bảng quy đổi 40 câu và chiến thuật kéo Overall.</p>

<h2>Quy tắc làm tròn trong cách tính điểm band IELTS Overall</h2>
<p>Điểm Overall là trung bình cộng 4 kỹ năng <strong>(Listening + Reading + Writing + Speaking) ÷ 4</strong>, sau đó làm tròn về bậc 0.5 gần nhất theo chuẩn IDP &amp; British Council:</p>
<ul>
  <li>Đuôi <strong>.25</strong> → làm tròn <strong>LÊN .5</strong> (VD: 6.25 → <strong>6.5</strong>, 7.25 → <strong>7.5</strong>).</li>
  <li>Đuôi <strong>.75</strong> → làm tròn <strong>LÊN 1.0</strong> (VD: 6.75 → <strong>7.0</strong>, 7.75 → <strong>8.0</strong>).</li>
  <li>Đuôi <strong>.125</strong> → làm tròn <strong>XUỐNG .0</strong> (VD: 6.125 → <strong>6.0</strong>).</li>
  <li>Đuôi <strong>.625</strong> → làm tròn <strong>XUỐNG .5</strong> (VD: 6.625 → <strong>6.5</strong>).</li>
</ul>
<blockquote><strong>Chiến thuật kéo Overall 7.0 thực chiến:</strong> Chỉ cần tổng điểm 4 kỹ năng đạt <strong>27.0</strong> (trung bình 6.75) là được làm tròn lên <strong>Overall 7.0</strong>. Vì vậy đẩy Reading 7.5 + Listening 7.5 sẽ gánh hoàn toàn Writing 6.0 + Speaking 6.0! Thử ngay các tổ hợp mục tiêu tại <a href="/band-calculator">Công cụ tính điểm Band IELTS Online</a>.</blockquote>

<h2>Bảng quy đổi 40 câu IELTS Listening &amp; Reading (Academic vs General)</h2>
<table>
  <thead>
    <tr><th>Band Score</th><th>Listening (/40)</th><th>Academic Reading (/40)</th><th>General Reading (/40)</th></tr>
  </thead>
  <tbody>
    <tr><td><strong>9.0</strong></td><td>39 – 40</td><td>39 – 40</td><td>40</td></tr>
    <tr><td><strong>8.5</strong></td><td>37 – 38</td><td>37 – 38</td><td>39</td></tr>
    <tr><td><strong>8.0</strong></td><td>35 – 36</td><td>35 – 36</td><td>37 – 38</td></tr>
    <tr><td><strong>7.5</strong></td><td>32 – 34</td><td>33 – 34</td><td>36</td></tr>
    <tr><td><strong>7.0</strong></td><td>30 – 31</td><td>30 – 32</td><td>34 – 35</td></tr>
    <tr><td><strong>6.5</strong></td><td>26 – 29</td><td>27 – 29</td><td>32 – 33</td></tr>
    <tr><td><strong>6.0</strong></td><td>23 – 25</td><td>23 – 26</td><td>30 – 31</td></tr>
    <tr><td><strong>5.5</strong></td><td>18 – 22</td><td>19 – 22</td><td>27 – 29</td></tr>
    <tr><td><strong>5.0</strong></td><td>16 – 17</td><td>15 – 18</td><td>23 – 26</td></tr>
  </tbody>
</table>

<h2>Cách chấm điểm IELTS Writing và Speaking</h2>
<h3>IELTS Writing (Task 1 chiếm 1/3 · Task 2 chiếm 2/3)</h3>
<p>Cả hai Task chấm theo 4 tiêu chí trọng số bằng nhau (25% mỗi tiêu chí): <em>Task Achievement/Response</em>, <em>Coherence &amp; Cohesion</em>, <em>Lexical Resource</em> và <em>Grammatical Range &amp; Accuracy</em>. Công thức tính điểm Writing là <code>(Task 1 + 2 × Task 2) ÷ 3</code>. Bạn có thể tự thử tính trên <a href="/band-calculator">IELTS Band Calculator</a> hoặc luyện trực tiếp bộ <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">IELTS Writing Forecast 2026 Quý 3</a> có chấm điểm AI 4 tiêu chí.</p>

<h3>IELTS Speaking (4 tiêu chí bằng nhau)</h3>
<p>Giám khảo chấm toàn bộ 3 phần thi theo 4 tiêu chí bằng nhau (<em>Fluency &amp; Coherence</em>, <em>Lexical Resource</em>, <em>Grammatical Range &amp; Accuracy</em>, <em>Pronunciation</em>). Luyện thu âm thực tế với bộ <a href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3">IELTS Speaking Forecast 2026 Quý 3</a>.</p>

<h2>Kiểm tra trình độ thật trước khi đặt mục tiêu ôn thi</h2>
<p>Hãy làm thử ngay 1 đề Reading và 1 đề Listening chuẩn 40 câu từ <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a> và <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">IELTS Listening Forecast 2026</a>, sau đó lập kế hoạch về đích theo <a href="/blog/lo-trinh-14-ngay-on-ielts-forecast-quy-3-2026-va-tinh-band">Lộ trình 14 ngày ôn IELTS Forecast Quý 3 2026</a>.</p>
`,
    content_en: `
<p>Understanding <strong>how IELTS Band scores are calculated</strong> helps you allocate study hours strategically. To calculate your exact score instantly, open our interactive <a href="/band-calculator">IELTS Band Score Calculator Online</a>.</p>
<h2>Official Rounding Rules (.25 and .75)</h2>
<p>Overall scores are the average of four skills rounded to the nearest 0.5: .25 rounds up to .5 (6.25 → 6.5) and .75 rounds up to the next whole band (6.75 → 7.0). Benchmark your level with <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">Reading Forecast 2026</a> and <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">Writing Forecast 2026</a>.</p>
`,
  },
];

export interface InboundLinkPatch {
  slug: string;
  marker: string;
  appendVi: string;
  appendEn: string;
}

export const EXISTING_POST_INBOUND_PATCHES: InboundLinkPatch[] = [
  {
    slug: "cach-viet-ielts-writing-task-1-va-task-2-band-7-plus",
    marker: "de-thi-ielts-writing-forecast-2026-va-bai-mau",
    appendVi: `\n<h2>Áp dụng ngay vào bộ đề IELTS Writing Forecast 2026 Quý 3</h2>\n<p>Sau khi nắm khung viết chuẩn, bạn nên thực hành bấm giờ ngay trên trọn bộ <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau"><strong>IELTS Writing Forecast 2026 Quý 3 (26 đề &amp; bài mẫu Band 8.0)</strong></a>, đồng thời tham khảo thêm <a href="/blog/tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026">Bài mẫu Writing Task 2 Forecast Quý 3 2026</a> và <a href="/blog/huong-dan-bai-mau-ielts-writing-task-1-forecast-quy-3-2026">Bài mẫu Writing Task 1 Forecast Quý 3 2026</a>.</p>`,
    appendEn: `\n<h2>Apply This Framework to IELTS Writing Forecast 2026 Q3</h2>\n<p>Put these structures into practice with our <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">26 IELTS Writing Forecast 2026 Q3 &amp; Q2 prompts</a> and <a href="/blog/tong-hop-bai-mau-ielts-writing-task-2-forecast-quy-3-2026">Band 8.0 Task 2 sample essays</a>.</p>`,
  },
  {
    slug: "luyen-nghe-ielts-listening-chep-chinh-ta-hieu-qua",
    marker: "de-thi-ielts-listening-forecast-2026-co-dap-an",
    appendVi: `\n<h2>Luyện tập ngay với bộ IELTS Listening Forecast 2026 Quý 3</h2>\n<p>Kết hợp phương pháp chép chính tả cùng <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an"><strong>Trọn bộ 16 đề IELTS Listening Forecast 2026 Quý 3 &amp; Q2 có Audio &amp; Transcript</strong></a> và <a href="/blog/tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an">Bộ Collins Practice Tests for IELTS 1, 2, 3</a> để nâng tốc độ bắt từ khóa rõ rệt sau 2 tuần.</p>`,
    appendEn: `\n<h2>Practice Dictation on IELTS Listening Forecast 2026</h2>\n<p>Pair sentence-by-sentence dictation with our <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">16 IELTS Listening Forecast 2026 Q3 &amp; Q2 tests</a>.</p>`,
  },
  {
    slug: "lo-trinh-tu-hoc-ielts-speaking-part-1-2-3-tai-nha",
    marker: "de-thi-ielts-speaking-forecast-2026-part-1-2-3",
    appendVi: `\n<h2>Thực hành ngay bộ đề IELTS Speaking Forecast 2026 Quý 3</h2>\n<p>Áp dụng ngay khung trả lời 3 phần vào <a href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3"><strong>Trọn bộ 18 đề IELTS Speaking Forecast 2026 Quý 3 (Part 1, Cue Card Part 2 &amp; Part 3)</strong></a> có phòng ghi âm và chấm phát âm AI 4 tiêu chí.</p>`,
    appendEn: `\n<h2>Practice with IELTS Speaking Forecast 2026 Q3</h2>\n<p>Drill all 18 real-format sets in our <a href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3">IELTS Speaking Forecast 2026 Q3 collection</a>.</p>`,
  },
  {
    slug: "lo-trinh-tu-hoc-ielts-tu-0-den-7-0-cho-nguoi-moi",
    marker: "de-thi-ielts-writing-forecast-2026-va-bai-mau",
    appendVi: `\n<h2>Kho đề Forecast Quý 3 2026 cho giai đoạn về đích</h2>\n<p>Khi bước vào giai đoạn chạy nước rút 2–4 tuần cuối, hãy luyện trọn bộ 4 kỹ năng: <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">Writing Forecast Quý 3 2026</a>, <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">Reading Forecast 2026</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">Listening Forecast 2026</a>, <a href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3">Speaking Forecast 2026</a> và theo dõi lịch ôn theo <a href="/blog/lo-trinh-14-ngay-on-ielts-forecast-quy-3-2026-va-tinh-band">Lộ trình 14 ngày ôn IELTS Forecast</a>.</p>`,
    appendEn: `\n<h2>Final Sprint with IELTS Forecast 2026 (All 4 Skills)</h2>\n<p>In your final 2–4 weeks, combine <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">Writing Forecast Q3 2026</a>, <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">Reading Forecast 2026</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">Listening Forecast 2026</a>, and <a href="/blog/de-thi-ielts-speaking-forecast-2026-part-1-2-3">Speaking Forecast 2026</a>.</p>`,
  },
  {
    slug: "tron-bo-cambridge-ielts-10-21-co-dap-an",
    marker: "de-thi-ielts-writing-forecast-2026-va-bai-mau",
    appendVi: `\n<h2>Luyện bổ sung bộ Forecast Quý 3 2026 &amp; Collins IELTS 1–3</h2>\n<p>Sau khi hoàn thành sách Cambridge, bạn nên bổ sung <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">IELTS Writing Forecast 2026 Quý 3</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">IELTS Listening Forecast 2026</a> và <a href="/blog/tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an">Trọn bộ Collins Practice Tests for IELTS 1, 2, 3</a> để cọ xát tối đa trước ngày thi.</p>`,
    appendEn: `\n<h2>Pair Cambridge IELTS with Forecast 2026 &amp; Collins 1–3</h2>\n<p>Extend your mock practice with <a href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau">IELTS Writing Forecast 2026 Q3</a>, <a href="/blog/de-thi-ielts-listening-forecast-2026-co-dap-an">Listening Forecast 2026</a>, and <a href="/blog/tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an">Collins Practice Tests 1–3</a>.</p>`,
  },
  {
    slug: "bo-de-ielts-recent-actual-test-va-vol-1-9-co-dap-an",
    marker: "starting-school-later-has-positive-effects-on-teens-dap-an",
    appendVi: `\n<h2>Bài đọc nổi bật trong IELTS Vol 1–9 &amp; Bộ Collins 1–3</h2>\n<p>Xem hướng dẫn giải chi tiết từng câu, bẫy TFNG và bảng paraphrase của bài đọc nổi bật <a href="/blog/starting-school-later-has-positive-effects-on-teens-dap-an"><strong>Starting school later has positive effects on teens (IELTS Vol 5 Test 6)</strong></a>, kết hợp cùng <a href="/blog/tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an">Trọn bộ Collins Practice Tests for IELTS 1, 2, 3</a> và <a href="/blog/de-thi-ielts-reading-forecast-2026-co-dap-an">IELTS Reading Forecast 2026</a>.</p>`,
    appendEn: `\n<h2>Featured IELTS Vol 1–9 &amp; Collins Walkthroughs</h2>\n<p>Read our line-by-line guide to <a href="/blog/starting-school-later-has-positive-effects-on-teens-dap-an">Starting school later has positive effects on teens</a> and browse <a href="/blog/tron-bo-collins-practice-tests-for-ielts-1-2-3-co-dap-an">Collins Practice Tests for IELTS 1–3</a>.</p>`,
  },
];

import { z } from "zod";
import { seoMetaSchema } from "./seo";
import type {
  FaqItem,
  ReferralConfigSettings,
  SiteGeneralSettings,
  StaticPageItem,
} from "./types";

// =============================================================================
// DEFAULTS (Preserves 100% of existing Ôn IELTS copy & URLs)
// =============================================================================
export const DEFAULT_SITE_GENERAL_SETTINGS: SiteGeneralSettings = {
  siteName: "Ôn IELTS",
  taglineVi:
    "Nền tảng tự học và luyện thi IELTS toàn diện tích hợp Onie cho người học Việt Nam.",
  taglineEn:
    "Study IELTS with Onie on a platform built for Vietnamese learners.",
  disclaimerVi:
    "Ôn IELTS (onielts.vn) là nền tảng ôn luyện độc lập, không liên kết hay đại diện cho British Council, IDP Education, Cambridge Assessment English hay Cambridge University Press. IELTS® là nhãn hiệu đã đăng ký của các tổ chức sở hữu tương ứng. Điểm do Onie chấm là điểm tham khảo phục vụ tự học.",
  disclaimerEn:
    "Ôn IELTS (onielts.vn) is an independent preparation platform not affiliated with British Council, IDP Education, Cambridge Assessment English, or Cambridge University Press. IELTS® is a registered trademark of its respective owners. Onie’s scores are reference estimates.",
  logoUrl: "",
  supportEmail: "support@onielts.vn",
  hotline: "",
  address: "TP. Hồ Chí Minh, Việt Nam",
  socialYoutube: "",
  socialFacebook: "",
  socialTiktok: "",
  socialZalo: "",
  announcementEnabled: false,
  announcementTextVi:
    "Mới: Thử sức Đề thi mỗi ngày 15 phút (UTC+7) & Kho đề chuẩn máy tính!",
  announcementTextEn:
    "New: Join today's 15-minute Daily IELTS Sprint & full mock tests!",
  announcementHref: "/daily-exam",
  footerCopyrightVi: "© {year} Ôn IELTS (onielts.vn). Bảo lưu mọi quyền.",
};

const GENERIC_SOCIAL_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "facebook.com",
  "www.facebook.com",
  "m.facebook.com",
  "fb.com",
  "www.fb.com",
  "tiktok.com",
  "www.tiktok.com",
  "zalo.me",
  "www.zalo.me",
]);

/**
 * Returns true only for valid http(s) social profile/channel URLs.
 * Rejects bare generic homepages such as `https://youtube.com` or `https://facebook.com/`.
 */
export function isValidSocialProfileUrl(rawUrl?: string | null): boolean {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (GENERIC_SOCIAL_HOSTS.has(host) && !cleanPath && !parsed.search) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isPromoBannerActiveNow(
  banner: { is_active: boolean; ends_at: string },
  nowMs = Date.now()
): boolean {
  if (!banner.is_active) return false;
  const endMs = Date.parse(banner.ends_at);
  if (!Number.isFinite(endMs)) return false;
  return endMs > nowMs;
}

export const DEFAULT_REFERRAL_CONFIG: ReferralConfigSettings = {
  isEnabled: true,
  referrerBonusDays: 14,
  referredBonusDays: 7,
  headlineVi: "Mời bạn học cùng — Nhận thêm 14 ngày Premium miễn phí",
  headlineEn: "Invite a friend — Earn 14 free Premium days",
};

export const FAQ_CATEGORIES = [
  { value: "general", label: "Chung về Ôn IELTS" },
  { value: "pricing", label: "Gói Premium & Thanh toán" },
  { value: "tests", label: "Đề thi & Đề mỗi ngày" },
  { value: "ai", label: "Chấm Writing & Speaking với Onie" },
  { value: "account", label: "Tài khoản & Bảo mật" },
] as const;

export const DEFAULT_FAQS: FaqItem[] = [
  {
    id: "faq-1",
    question_vi: "Gói Miễn phí (Free) dùng được những gì?",
    question_en: "What is included in the Free plan?",
    answer_vi:
      "Tài khoản Free được làm toàn bộ kho đề thi IELTS Reading/Listening, tham gia Đề thi mỗi ngày, dùng công cụ Tính điểm Band, học Flashcard và nhận 2 lượt chấm với Onie miễn phí mỗi kỹ năng mỗi tháng cùng giới hạn lượt dùng hàng ngày cho 8 công cụ Onie cơ bản.",
    answer_en:
      "Free accounts get full access to practice tests, Daily Exams, Band Calculators, Flashcards, 2 Onie evaluations per skill per month, and daily free allowances on general Onie tools.",
    category: "pricing",
    sort_order: 1,
    is_published: true,
  },
  {
    id: "faq-2",
    question_vi: "Thanh toán Premium có tự động gia hạn không?",
    question_en: "Do Premium plans auto-renew?",
    answer_vi:
      "KHÔNG. Mọi gói 1, 3, 6 và 12 tháng trên Ôn IELTS đều là thanh toán 1 lần qua mã VietQR (PayOS). Khi hết hạn, tài khoản tự chuyển về Free mà không tự động trừ tiền.",
    answer_en:
      "No. All 1, 3, 6, and 12-month plans are one-time VND payments via VietQR (PayOS) with zero automatic recurring charges.",
    category: "pricing",
    sort_order: 2,
    is_published: true,
  },
  {
    id: "faq-3",
    question_vi: "Điểm do Onie chấm có phải điểm IELTS chính thức không?",
    question_en: "Are Onie’s Writing, Speaking and Pronunciation scores official?",
    answer_vi:
      "Điểm do Onie chấm trên Ôn IELTS được gắn nhãn rõ là 'điểm tham khảo' dựa trên tiêu chí chấm IELTS chính thức. Kết hợp phân tích lỗi từng câu, bài viết lại Band 8+ và luyện IPA/Shadowing giúp bạn cải thiện nhanh trước kỳ thi thật.",
    answer_en:
      "Onie’s scores are clearly labeled as reference estimates based on IELTS band descriptors to help you spot weaknesses and improve faster before exam day.",
    category: "ai",
    sort_order: 3,
    is_published: true,
  },
  {
    id: "faq-4",
    question_vi: "Đề thi mỗi ngày tính theo múi giờ nào?",
    question_en: "Which timezone do Daily Exams follow?",
    answer_vi:
      "Đề thi mỗi ngày làm mới lúc 00:00 theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7), mỗi tài khoản có 1 lượt thi chính thức mỗi ngày và được bấm giờ trên máy chủ.",
    answer_en:
      "Daily Exams reset at midnight Vietnam time (Asia/Ho_Chi_Minh, UTC+7) with one server-timed attempt per user per day.",
    category: "tests",
    sort_order: 4,
    is_published: true,
  },
  {
    id: "faq-5",
    question_vi: "Bài viết Writing và bản ghi âm Speaking của tôi có bị người khác thấy không?",
    question_en: "Are my Writing essays and Speaking recordings private?",
    answer_vi:
      "Mọi bài luận và bản ghi âm của bạn đều ở chế độ RIÊNG TƯ theo mặc định (is_public = false) và được bảo vệ bởi Row Level Security. Chỉ khi bạn chủ động bật chia sẻ thì người khác mới xem được.",
    answer_en:
      "All essays and recordings are private by default and isolated with PostgreSQL Row Level Security unless you explicitly opt in to share them.",
    category: "account",
    sort_order: 5,
    is_published: true,
  },
];

export const DEFAULT_STATIC_PAGES: StaticPageItem[] = [
  {
    id: "page-about",
    slug: "about",
    title_vi: "Giới thiệu về Ôn IELTS",
    title_en: "About Ôn IELTS",
    body_vi:
      "<p><strong>Ôn IELTS (onielts.vn)</strong> là nền tảng luyện thi IELTS trực tuyến chuẩn máy tính (Computer-Delivered IELTS) dành cho học sinh, sinh viên và người đi làm Việt Nam. Chúng tôi tập trung vào trải nghiệm phòng thi chân thực cho cả 4 kỹ năng Reading, Listening, Writing và Speaking, kết hợp lời giải song ngữ Việt–Anh và công cụ phân tích của Onie tham khảo.</p><p>Đội ngũ học thuật Ôn IELTS biên soạn hệ thống giải thích đáp án, hướng dẫn chiến thuật theo từng dạng câu hỏi và lộ trình tự học phù hợp với lỗi sai phổ biến của người học Việt Nam.</p>",
    body_en:
      "<p><strong>Ôn IELTS (onielts.vn)</strong> is a computer-delivered IELTS preparation platform built for Vietnamese learners, combining structured 4-skill exam practice (Reading, Listening, Writing, Speaking), bilingual Vietnamese–English explanations, and study tools from Onie.</p>",
    sections_vi: [],
    sections_en: [],
    status: "published",
    seo_meta: {
      metaTitle: "Giới thiệu về Ôn IELTS — Nền tảng luyện thi IELTS chuẩn máy tính",
      metaDescription:
        "Tìm hiểu sứ mệnh, quy trình biên soạn học thuật, cam kết minh bạch và chính sách bảo vệ quyền riêng tư của nền tảng Ôn IELTS (onielts.vn).",
    },
    updated_at: "2026-12-07T08:00:00.000Z",
  },
  {
    id: "page-legal-privacy",
    slug: "legal/privacy",
    title_vi: "Chính sách bảo mật",
    title_en: "Privacy Policy",
    body_vi:
      "<h2>1. Phạm vi và dữ liệu chúng tôi thu thập</h2><p>Khi bạn sử dụng nền tảng <strong>onielts.vn</strong>, chúng tôi chỉ thu thập các dữ liệu tối thiểu phục vụ việc học tập và vận hành tài khoản: địa chỉ email đăng nhập, tên hiển thị, lịch sử làm bài thi thử, bài viết Writing, bản ghi âm Speaking do bạn chủ động gửi chấm, bộ Flashcard cá nhân và thông tin đơn hàng (nếu nâng cấp Premium).</p><h2>2. Quyền riêng tư mặc định đối với bài viết &amp; bản ghi âm</h2><p>Mọi bài luận Writing và bản ghi âm Speaking do bạn nộp đều ở chế độ <strong>RIÊNG TƯ theo mặc định</strong> (<code>is_public = false</code>). Không ai khác có thể xem bài làm của bạn trừ khi bạn chủ động bật tính năng chia sẻ công khai.</p><h2>3. Cookie và công cụ đo lường</h2><p>Ôn IELTS sử dụng cookie thiết yếu để duy trì phiên đăng nhập, ngôn ngữ hiển thị (Việt/Anh) và giao diện Sáng/Tối. Khi được kích hoạt, hệ thống có thể sử dụng Google Analytics 4 (GA4) để thống kê lưu lượng truy cập ẩn danh nhằm cải thiện chất lượng nội dung và tốc độ tải trang.</p><h2>4. Bên xử lý dữ liệu thứ ba</h2><p>Để vận hành hệ thống ổn định, một số dữ liệu kỹ thuật được xử lý thông qua các đối tác uy tín theo tiêu chuẩn bảo mật quốc tế: <strong>Supabase</strong> (xác thực &amp; lưu trữ cơ sở dữ liệu có Row Level Security), <strong>hệ thống Onie AI</strong> (chỉ khi bạn bấm gửi bài chấm AI hoặc phân tích giọng nói), <strong>PayOS</strong> (xử lý thanh toán chuyển khoản VietQR), <strong>Resend</strong> (gửi email đăng nhập/thông báo) và <strong>Cloudflare</strong> (bảo vệ chống bot và phân phối tài nguyên).</p><h2>5. Thời gian lưu trữ và quyền của chủ thể dữ liệu (Nghị định 13/2023/NĐ-CP)</h2><p>Bạn có toàn quyền xem lại lịch sử học tập, tự xóa lịch sử làm bài trong mục Tiến độ, yêu cầu xuất dữ liệu hoặc yêu cầu xóa vĩnh viễn tài khoản bất cứ lúc nào bằng cách gửi email tới <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a>. Chúng tôi cam kết xử lý yêu cầu bảo mật trong tối đa 72 giờ làm việc và KHÔNG bán dữ liệu người học cho bên thứ ba.</p>",
    body_en:
      "<h2>1. Data We Collect</h2><p>Ôn IELTS (onielts.vn) collects only the minimum data needed to run your study workspace: account email, display name, practice test attempts, Writing essays or Speaking recordings you submit, saved flashcards, and payment order references.</p><h2>2. Private by Default</h2><p>All Writing submissions and Speaking recordings are PRIVATE by default (<code>is_public = false</code>). Other users cannot view your work unless you explicitly opt in.</p><h2>3. Cookies &amp; Analytics</h2><p>We use essential cookies for authentication, locale, and theme preferences, and may use Google Analytics 4 (GA4) for aggregated, anonymous site analytics.</p><h2>4. Sub-Processors &amp; Security</h2><p>Core infrastructure relies on Supabase (PostgreSQL with Row Level Security), Onie AI (only when you invoke AI scoring or speech analysis), PayOS (VietQR payments), Resend (transactional email), and Cloudflare (bot protection &amp; CDN). We never sell learner data.</p><h2>5. Your Data Rights</h2><p>You may clear your learning history or request full account and data deletion at any time by emailing <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a> (processed within 72 business hours).</p>",
    status: "published",
    seo_meta: {
      metaTitle: "Chính sách bảo mật",
      metaDescription:
        "Chính sách bảo mật dữ liệu cá nhân, cookie, đối tác xử lý AI/thanh toán và quyền xóa dữ liệu theo Nghị định 13/2023/NĐ-CP tại Ôn IELTS (onielts.vn).",
    },
    updated_at: "2026-12-07T08:00:00.000Z",
  },
  {
    id: "page-legal-terms",
    slug: "legal/terms",
    title_vi: "Điều khoản sử dụng",
    title_en: "Terms of Service",
    body_vi:
      "<h2>1. Chấp nhận điều khoản &amp; Mục đích sử dụng</h2><p>Khi truy cập hoặc tạo tài khoản tại <strong>onielts.vn</strong>, bạn đồng ý sử dụng nền tảng cho mục đích tự học và ôn luyện IELTS cá nhân. Nghiêm cấm các hành vi lạm dụng API, tự động thu thập dữ liệu hàng loạt (scraping), vượt giới hạn lượt gọi AI hoặc chia sẻ/bán lại tài khoản cho mục đích thương mại.</p><h2>2. Nội dung học thuật &amp; Bản quyền</h2><p>Hệ thống giao diện phòng thi, bài viết blog, lời giải thích song ngữ do đội ngũ Ôn IELTS biên soạn thuộc quyền sở hữu của Ôn IELTS. Đối với các tài liệu luyện thi tham khảo có nhắc tới bộ đề phổ biến, vui lòng xem chi tiết cơ chế tiếp nhận và gỡ bỏ tại <a href=\"/legal/dmca\">Chính sách bản quyền / DMCA</a>.</p><h2>3. Tài khoản Free, Gói Premium &amp; Thanh toán</h2><p>Tài khoản Free được sử dụng kho đề thi và các công cụ hỗ trợ học tập trong hạn mức miễn phí. Gói Premium thanh toán một lần (one-time) theo chu kỳ 1, 3, 6 hoặc 12 tháng qua VietQR (PayOS), <strong>không tự động trừ tiền gia hạn</strong>. Xem <a href=\"/legal/refund-policy\">Chính sách thanh toán và hỗ trợ đơn hàng</a> trước khi mua.</p><h2>4. Giới hạn trách nhiệm về điểm chấm AI</h2><p>Điểm Band ước lượng và nhận xét từ AI chỉ mang tính chất tham khảo phục vụ việc luyện tập, không thay thế kết quả chấm chính thức của giám khảo trong kỳ thi IELTS thật.</p><h2>5. Đình chỉ tài khoản &amp; Luật áp dụng</h2><p>Chúng tôi có quyền tạm khóa các tài khoản vi phạm bảo mật, tấn công hệ thống hoặc gian lận bảng xếp hạng. Điều khoản này được điều chỉnh bởi pháp luật nước Cộng hòa Xã hội Chủ nghĩa Việt Nam. Mọi thắc mắc vui lòng liên hệ <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a>.</p>",
    body_en:
      "<h2>1. Acceptable Use</h2><p>By using <strong>onielts.vn</strong>, you agree to use the platform solely for personal IELTS study. Automated scraping, API/AI quota abuse, leaderboard manipulation, or commercial resale of accounts is strictly prohibited.</p><h2>2. Intellectual Property &amp; DMCA</h2><p>Platform software, bilingual editorial explanations, and study guides authored by Ôn IELTS belong to Ôn IELTS. For copyright inquiries or takedown notices regarding reference practice materials, please review our <a href=\"/legal/dmca\">Copyright &amp; DMCA Policy</a>.</p><h2>3. Free &amp; One-Time Premium Plans</h2><p>Premium plans are billed one-time in VND for 1, 3, 6, or 12 months via PayOS VietQR with no automatic renewals. Review the <a href=\"/legal/refund-policy\">Payment and Order Support Policy</a> before purchasing.</p><h2>4. AI Score Limitation &amp; Governing Law</h2><p>AI-estimated scores are reference tools only and do not guarantee official IELTS results. These terms are governed by the laws of Vietnam. Contact <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a> for support.</p>",
    status: "published",
    seo_meta: {
      metaTitle: "Điều khoản sử dụng",
      metaDescription:
        "Quy định sử dụng nền tảng, tài khoản Free/Premium, giới hạn trách nhiệm AI và bản quyền tại Ôn IELTS (onielts.vn).",
    },
    updated_at: "2026-12-07T08:00:00.000Z",
  },
  {
    id: "page-legal-dmca",
    slug: "legal/dmca",
    title_vi: "Chính sách bản quyền & DMCA",
    title_en: "Copyright & DMCA Policy",
    body_vi:
      "<h2>1. Cam kết tôn trọng quyền sở hữu trí tuệ</h2><p><strong>Ôn IELTS (onielts.vn)</strong> tôn trọng quyền sở hữu trí tuệ của các tác giả, nhà xuất bản và tổ chức khảo thí trên toàn thế giới, tuân thủ Luật Sở hữu trí tuệ Việt Nam và quy trình Thông báo &amp; Gỡ bỏ theo Đạo luật Bản quyền Thiên niên kỷ Kỹ thuật số (DMCA).</p><h2>2. Tuyên bố về nhãn hiệu IELTS® &amp; Nhà xuất bản</h2><p>Ôn IELTS là nền tảng tự học độc lập, KHÔNG liên kết, không đại diện và không được tài trợ hay chứng thực bởi British Council, IDP Education, Cambridge Assessment English, Cambridge University Press hay bất kỳ nhà xuất bản bên thứ ba nào. <strong>IELTS®</strong> là nhãn hiệu đã đăng ký thuộc quyền sở hữu của các tổ chức tương ứng; mọi tên gọi bộ đề tham khảo chỉ được dùng nhằm mục đích mô tả định hướng học thuật.</p><h2>3. Quy trình gửi yêu cầu gỡ bỏ nội dung (DMCA Takedown Notice)</h2><p>Nếu bạn là chủ sở hữu bản quyền (hoặc đại diện được ủy quyền hợp pháp) và cho rằng bất kỳ nội dung, hình ảnh, văn bản hoặc tệp âm thanh nào trên <strong>onielts.vn</strong> xâm phạm quyền bản quyền của bạn, vui lòng gửi thông báo qua email <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a> với tiêu đề <code>[DMCA Takedown]</code> kèm đầy đủ thông tin sau:</p><ul><li>Họ tên, chức danh, tên tổ chức sở hữu bản quyền và thông tin liên hệ xác thực.</li><li>Mô tả rõ tác phẩm gốc được bảo hộ bản quyền.</li><li>Đường dẫn (URL) chính xác trên <code>https://onielts.vn/...</code> chứa nội dung yêu cầu gỡ bỏ.</li><li>Tuyên bố thiện chí rằng việc sử dụng nội dung đó không được chủ sở hữu bản quyền cho phép và các thông tin trong thông báo là chính xác.</li></ul><h2>4. Thời gian tiếp nhận và xử lý</h2><p>Ngay khi nhận được thông báo hợp lệ, ban quản trị Ôn IELTS sẽ xác nhận tiếp nhận trong vòng <strong>24 giờ</strong> và tiến hành tạm ẩn hoặc gỡ bỏ vĩnh viễn nội dung vi phạm trong vòng <strong>48 giờ làm việc</strong>, đồng thời gửi email phản hồi xác nhận hoàn tất tới người yêu cầu.</p><p>Bạn cũng có thể gửi yêu cầu trực tiếp thông qua biểu mẫu tại trang <a href=\"/contact\">Liên hệ Ôn IELTS</a>.</p>",
    body_en:
      "<h2>1. Respect for Intellectual Property</h2><p><strong>Ôn IELTS (onielts.vn)</strong> respects the intellectual property rights of authors, publishers, and testing organizations worldwide and complies with applicable Vietnamese IP law and DMCA Notice-and-Takedown procedures.</p><h2>2. Trademark &amp; Publisher Non-Affiliation Notice</h2><p>Ôn IELTS is an independent self-study platform and is NOT affiliated with, endorsed by, or sponsored by the British Council, IDP Education, Cambridge Assessment English, Cambridge University Press, or any third-party publisher. <strong>IELTS®</strong> is a registered trademark of its respective owners.</p><h2>3. How to Submit a DMCA Takedown Notice</h2><p>If you are a copyright owner or authorized agent and believe any text, diagram, image, or audio hosted on <strong>onielts.vn</strong> infringes your copyright, please email <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a> with subject <code>[DMCA Takedown]</code> including:</p><ul><li>Your full name, organization, and verifiable contact details.</li><li>Identification of the copyrighted work claimed to have been infringed.</li><li>The exact URL(s) on <code>https://onielts.vn/...</code> to be removed.</li><li>A good-faith statement that the disputed use is unauthorized and that your notice is accurate.</li></ul><h2>4. Response &amp; Removal SLA</h2><p>Valid takedown requests are acknowledged within <strong>24 hours</strong> and affected content is disabled or permanently removed within <strong>48 business hours</strong>. You may also reach us via our <a href=\"/contact\">Contact Page</a>.</p>",
    status: "published",
    seo_meta: {
      metaTitle: "Chính sách bản quyền & DMCA",
      metaDescription:
        "Chính sách tôn trọng bản quyền, tuyên bố nhãn hiệu IELTS® và quy trình tiếp nhận, gỡ bỏ nội dung vi phạm DMCA trong 48 giờ tại Ôn IELTS (onielts.vn).",
    },
    updated_at: "2026-12-07T08:00:00.000Z",
  },
  {
    id: "page-legal-disclaimers",
    slug: "legal/disclaimers",
    title_vi: "Tuyên bố miễn trừ trách nhiệm",
    title_en: "Disclaimers",
    body_vi:
      "<h2>1. Không liên kết với các tổ chức IELTS chính thức</h2><p>Ôn IELTS (onielts.vn) là nền tảng giáo dục độc lập. Chúng tôi KHÔNG liên kết, không đại diện và không được chứng thực bởi British Council, IDP Education, Cambridge Assessment English hay Cambridge University Press. IELTS® là nhãn hiệu đã đăng ký của các tổ chức sở hữu tương ứng.</p><h2>2. Điểm chấm AI mang tính tham khảo</h2><p>Điểm Band Writing, Speaking và đặc biệt là điểm Phát âm (Pronunciation) do AI ước lượng là 'điểm tham khảo' nhằm giúp bạn phát hiện điểm yếu và cải thiện nhanh hơn, không thay thế kết quả chấm chính thức của giám khảo trong kỳ thi thật.</p><h2>3. Quyền sở hữu trí tuệ &amp; Phản hồi bản quyền</h2><p>Nếu có bất kỳ thắc mắc nào liên quan đến bản quyền tài liệu học tập, vui lòng xem <a href=\"/legal/dmca\">Chính sách bản quyền / DMCA</a> hoặc gửi email tới <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a>.</p>",
    body_en:
      "<h2>1. Non-Affiliation Notice</h2><p>Ôn IELTS (onielts.vn) is an independent preparation platform and is NOT affiliated with, endorsed by, or sponsored by the British Council, IDP Education, Cambridge Assessment English, or Cambridge University Press.</p><h2>2. AI Scores Are Estimates</h2><p>AI Writing, Speaking, and Pronunciation scores are reference estimates designed to guide self-study and do not guarantee an identical official exam score.</p><h2>3. Copyright Inquiries</h2><p>For intellectual property notices, please visit our <a href=\"/legal/dmca\">Copyright &amp; DMCA Policy</a> or email <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a>.</p>",
    status: "published",
    seo_meta: {
      metaTitle: "Tuyên bố miễn trừ trách nhiệm",
      metaDescription:
        "Thông báo độc lập thương hiệu IELTS® và phạm vi tham khảo của điểm chấm AI tại Ôn IELTS (onielts.vn).",
    },
    updated_at: "2026-12-07T08:00:00.000Z",
  },
  {
    id: "page-legal-refund",
    slug: "legal/refund-policy",
    title_vi: "Chính sách thanh toán và hoàn tiền trong 24h",
    title_en: "Payment & 24-Hour Refund Policy",
    body_vi:
      "<h2>1. Thanh toán Premium</h2><p>Bạn thanh toán một lần bằng VND qua VietQR (PayOS) cho gói đã chọn. Gói <strong>không tự động gia hạn</strong> — khi hết hạn, tài khoản tự chuyển về gói Free mà không phát sinh thêm chi phí.</p><h2>2. Chính sách hoàn tiền trong vòng 24 giờ</h2><p>Ôn IELTS hỗ trợ <strong>hoàn tiền 100% trong vòng 24 giờ</strong> kể từ thời điểm đơn hàng được kích hoạt thành công nếu bạn chưa hài lòng với trải nghiệm hoặc thấy gói không phù hợp nhu cầu, với điều kiện tài khoản <strong>chưa sử dụng quá 2 lượt chấm AI</strong> (Writing/Speaking) kể từ lúc kích hoạt gói. Để yêu cầu hoàn tiền, vui lòng gửi <strong>mã đơn hàng PayOS</strong>, <strong>email tài khoản</strong> và <strong>thông tin tài khoản ngân hàng nhận hoàn tiền</strong> qua <a href=\"/contact\">trang Liên hệ</a> hoặc email <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a> trong vòng 24 giờ kể từ lúc kích hoạt. Sau khi đối soát hợp lệ, gói Premium sẽ được thu hồi và tiền được hoàn lại trong vòng 1–3 ngày làm việc.</p><h2>3. Hỗ trợ khi có sự cố thanh toán</h2><p>Ngoài thời hạn 24 giờ trên, nếu bạn bị tính tiền trùng, đã thanh toán nhưng gói chưa được kích hoạt, hoặc dịch vụ gặp sự cố kỹ thuật không đúng cam kết, hãy liên hệ ngay qua <a href=\"/contact\">trang Liên hệ</a> hoặc <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a> kèm mã đơn hàng PayOS. Ôn IELTS sẽ đối soát và xử lý theo tình trạng giao dịch và quy định pháp luật.</p>",
    body_en:
      "<h2>1. One-time Premium payments</h2><p>You pay once in VND through VietQR (PayOS) for the selected plan. Plans <strong>do not renew automatically</strong> — when your term ends, your account returns to Free with no extra charges.</p><h2>2. 24-hour refund policy</h2><p>Ôn IELTS offers a <strong>100% refund within 24 hours</strong> of plan activation if you are not satisfied with the experience or find the plan does not fit your needs, provided the account has <strong>used no more than 2 AI grading turns</strong> (Writing/Speaking) since activation. To request a refund, send your <strong>PayOS order code</strong>, <strong>account email</strong>, and <strong>bank account details</strong> via our <a href=\"/contact\">Contact page</a> or <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a> within 24 hours of activation. Once verified, Premium access is revoked and the refund is transferred within 1–3 business days.</p><h2>3. Payment &amp; activation support</h2><p>Even after 24 hours, if you were charged twice, paid without receiving Premium access, or encountered a service issue, please reach out via our <a href=\"/contact\">Contact page</a> or <a href=\"mailto:support@onielts.vn\">support@onielts.vn</a> with your PayOS order code. We will reconcile the transaction and resolve it promptly in accordance with applicable law.</p>",
    status: "published",
    seo_meta: {
      metaTitle: "Chính sách thanh toán và hoàn tiền trong 24h",
      metaDescription:
        "Điều kiện thanh toán gói Premium qua VietQR (không tự gia hạn) và chính sách hoàn tiền 100% trong vòng 24 giờ (khi chưa dùng quá 2 lượt chấm AI) tại Ôn IELTS.",
    },
    updated_at: "2026-12-19T15:30:00.000Z",
  },
  {
    id: "page-legal-faqs",
    slug: "legal/faqs",
    title_vi: "Câu hỏi thường gặp (FAQs)",
    title_en: "Frequently Asked Questions",
    body_vi:
      "<p>Tổng hợp các câu hỏi phổ biến nhất về tài khoản miễn phí, gói Premium thanh toán một lần qua VietQR, Đề thi mỗi ngày và chấm bài Onie.</p>",
    body_en:
      "<p>Answers to the most common questions about Free access, one-time Premium plans, Daily Exams, and feedback from Onie.</p>",
    status: "published",
    seo_meta: {
      metaTitle: "Câu hỏi thường gặp (FAQs)",
      metaDescription:
        "Giải đáp mọi thắc mắc về gói học, thanh toán VietQR, Đề thi mỗi ngày UTC+7 và điểm chấm với Onie tại Ôn IELTS.",
    },
    updated_at: "2026-12-07T08:00:00.000Z",
  },
];

// =============================================================================
// ZOD SCHEMAS
// =============================================================================
export const adminUserPatchSchema = z.object({
  role: z.enum(["learner", "editor", "admin"]).optional(),
  is_locked: z.boolean().optional(),
  grant_months: z.number().int().min(0).max(36).optional(),
  revoke_premium: z.boolean().optional(),
});

export const pricingPlanUpsertSchema = z.object({
  id: z.string().optional(),
  slug: z.string().trim().min(2).max(80),
  name_vi: z.string().trim().min(2, "Tên gói quá ngắn").max(120),
  name_en: z.string().trim().max(120).optional().default(""),
  duration_months: z.number().int().min(1).max(36),
  price_vnd: z.number().int().min(1000, "Giá tối thiểu 1.000đ").max(100_000_000),
  original_price_vnd: z.number().int().min(0).max(100_000_000),
  is_popular: z.boolean().default(false),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(999).default(0),
  features_vi: z.array(z.string().trim().min(1).max(200)).max(15).default([]),
  features_en: z.array(z.string().trim().min(1).max(200)).max(15).default([]),
});

export const promoBannerUpdateSchema = z.object({
  title_vi: z.string().trim().min(5, "Tiêu đề banner quá ngắn").max(300),
  title_en: z.string().trim().max(300).optional().default(""),
  badge_vi: z.string().trim().max(80).optional().default("Ưu đãi"),
  badge_en: z.string().trim().max(80).optional().default("Offer"),
  cta_vi: z.string().trim().max(80).optional().default("Xem ưu đãi"),
  cta_en: z.string().trim().max(80).optional().default("Claim Offer"),
  ends_at: z
    .string()
    .trim()
    .min(10, "Chọn thời gian kết thúc")
    .refine(
      (v) => Number.isFinite(Date.parse(v)),
      "Thời gian kết thúc không hợp lệ (hãy chọn đúng ngày giờ)"
    ),
  is_active: z.boolean(),
});

export const promoCodeCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, "Mã giảm giá tối thiểu 3 ký tự")
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, "Mã giảm giá chỉ gồm chữ, số, gạch ngang hoặc gạch dưới"),
  discount_percent: z.number().int().min(1).max(90),
  max_discount_vnd: z.number().int().min(1000).max(50_000_000).nullable().optional(),
  max_uses: z.number().int().min(1).max(100_000).nullable().optional(),
  expires_at: z.string().trim().nullable().optional(),
});

export const referralConfigSchema = z.object({
  isEnabled: z.boolean(),
  // MASTER-081: Cap at 90 days to match DB & SQL 0008_referral_reward_trigger.sql
  referrerBonusDays: z.number().int().min(0).max(90),
  referredBonusDays: z.number().int().min(0).max(90),
  headlineVi: z.string().trim().min(5).max(200),
  headlineEn: z.string().trim().max(200).optional().default(""),
});

export const contactMessageUpdateSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["new", "processing", "replied"]).optional(),
  is_read: z.boolean().optional(),
  admin_note: z.string().max(2000).optional(),
});

export const featureRequestUpdateSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["open", "planned", "shipped"]).optional(),
  admin_note: z.string().max(2000).optional(),
});

export const staticPageUpsertSchema = z.object({
  id: z.string().optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9/-]+$/, "Slug chỉ gồm chữ thường, số, dấu / và -"),
  title_vi: z.string().trim().min(2, "Tiêu đề quá ngắn").max(200),
  title_en: z.string().trim().max(200).optional().default(""),
  body_vi: z.string().min(5, "Nội dung quá ngắn").max(80_000),
  body_en: z.string().max(80_000).optional().default(""),
  status: z.enum(["draft", "published", "scheduled"]).default("published"),
  seo_meta: seoMetaSchema,
});

export const faqUpsertSchema = z.object({
  id: z.string().optional(),
  question_vi: z.string().trim().min(5, "Câu hỏi quá ngắn").max(300),
  question_en: z.string().trim().max(300).optional().default(""),
  answer_vi: z.string().trim().min(5, "Câu trả lời quá ngắn").max(4000),
  answer_en: z.string().trim().max(4000).optional().default(""),
  category: z.string().trim().min(2).max(60).default("general"),
  sort_order: z.number().int().min(0).max(9999).default(0),
  is_published: z.boolean().default(true),
});

export const siteGeneralSettingsSchema = z.object({
  siteName: z.string().trim().min(2, "Tên website quá ngắn").max(80),
  taglineVi: z.string().trim().max(300).default(""),
  taglineEn: z.string().trim().max(300).default(""),
  disclaimerVi: z.string().trim().max(600).default(""),
  disclaimerEn: z.string().trim().max(600).default(""),
  logoUrl: z.string().trim().max(1000).default(""),
  supportEmail: z.string().trim().max(160).default(""),
  hotline: z.string().trim().max(40).default(""),
  address: z.string().trim().max(240).default(""),
  socialYoutube: z.string().trim().max(300).default(""),
  socialFacebook: z.string().trim().max(300).default(""),
  socialTiktok: z.string().trim().max(300).default(""),
  socialZalo: z.string().trim().max(300).default(""),
  announcementEnabled: z.boolean().default(false),
  announcementTextVi: z.string().trim().max(260).default(""),
  announcementTextEn: z.string().trim().max(260).default(""),
  announcementHref: z.string().trim().max(300).default("/daily-exam"),
  footerCopyrightVi: z.string().trim().max(240).default(""),
});

import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { checkUsageLimit, reserveUsageLimit } from "@/lib/usage-limits";
import {
  aiDeadline,
  generateStructuredAi,
  getActiveAiModel,
  sanitizeUserDataForPrompt,
} from "@/lib/ai";
import {
  buildAiErrorResponse,
  buildAuthRequiredResponse,
  buildQuotaDeniedResponse,
} from "@/lib/ai-route-helpers";
import {
  buildOffTopicRefusalResponse,
  detectOffTopicCodingAbuse,
} from "@/lib/ai-domain-guard";
import { releaseAiQuotaRecord } from "@/lib/db";
import { SPEAKING_GENERATE_SYSTEM_PROMPT } from "../../../../../prompts/speakingGenerateSystemPrompt";

export const maxDuration = 60;

const reqSchema = z.object({
  part: z.enum(["part_1", "part_2", "part_3"]),
  topic: z.string().trim().min(2).max(500),
});

const spokenPhraseSchema = z.object({
  phrase: z.string().trim().min(1).max(160),
  usage_note_vi: z.string().trim().min(2).max(320),
});

const speakingGenItemSchema = z.object({
  question: z.string().trim().min(5),
  strategy_vi: z.string().trim().min(5),
  idea_bullets_vi: z.array(z.string().trim().min(2)).min(2).max(5),
  sample_answer_en: z.string().trim().min(20),
  spoken_phrases: z.array(spokenPhraseSchema).min(2).max(8),
  avoid_trap_vi: z.string().trim().min(5),
});

const outputSchema = z.object({
  partTitle: z.string().trim().min(3),
  cueCardBullets: z.array(z.string().trim().min(2)).max(6).optional(),
  items: z.array(speakingGenItemSchema).min(1).max(4),
});

type SpeakingGenOutput = z.infer<typeof outputSchema>;

function buildMockSpeakingGen(
  part: "part_1" | "part_2" | "part_3",
  topic: string
): SpeakingGenOutput {
  if (part === "part_2") {
    return {
      partTitle: `Speaking Part 2 Cue Card — ${topic}`,
      cueCardBullets: [
        "When and where this experience took place",
        "Who was involved with you",
        "What made it memorable or challenging",
        "And explain how you felt about it afterwards",
      ],
      items: [
        {
          question: `Describe a memorable experience related to ${topic}.`,
          strategy_vi:
            "Kể theo mạch thời gian tự nhiên: Bối cảnh mở đầu → Thử thách cụ thể → Cảm nhận/bài học cuối cùng để giữ đủ 2 phút không bị bí ý.",
          idea_bullets_vi: [
            `Bối cảnh: bắt đầu tìm hiểu ${topic} cách đây khoảng một năm khi muốn thay đổi thói quen cũ.`,
            "Diễn biến chính: làm cùng 2 người bạn thân, gặp vài trục trặc nhỏ nhưng xử lý linh hoạt ngay tại chỗ.",
            "Cảm xúc sau cùng: tự tin hơn hẳn và gắn kết hơn với mọi người xung quanh.",
          ],
          sample_answer_en: `I'd like to share a really rewarding experience I had with ${topic} about a year ago. At that time, I was juggling a fairly intense schedule and wanted to step outside my comfort zone. Together with two close friends, I jumped into a weekend project that pushed us to communicate clearly and handle a few unexpected hiccups on the spot. Looking back, what stood out most wasn't just the final result, but the genuine camaraderie we built along the way. It left me feeling far more self-assured and eager to take on similar challenges.`,
          spoken_phrases: [
            {
              phrase: "step outside my comfort zone",
              usage_note_vi: "bước ra khỏi vùng an toàn — rất tự nhiên khi nói về trải nghiệm mới",
            },
            {
              phrase: "handle unexpected hiccups on the spot",
              usage_note_vi: "xử lý những trục trặc nhỏ bất ngờ ngay tại chỗ",
            },
            {
              phrase: "genuine camaraderie",
              usage_note_vi: "tình đồng đội gắn kết chân thật khi làm việc chung",
            },
          ],
          avoid_trap_vi:
            "Tránh trả lời từng gạch đầu dòng Cue Card một cách rời rạc như đọc danh sách; hãy nối các ý thành một câu chuyện liền mạch.",
        },
      ],
    };
  }

  if (part === "part_3") {
    return {
      partTitle: `Speaking Part 3 Discussion — ${topic}`,
      items: [
        {
          question: `How have attitudes toward ${topic} changed across generations in Vietnam?`,
          strategy_vi:
            "So sánh trực tiếp hai thế hệ bằng cấu trúc đối lập 'whereas' và giải thích nguyên nhân thay đổi.",
          idea_bullets_vi: [
            "Thế hệ trước ưu tiên tính thực tế và ổn định lâu dài.",
            "Người trẻ ngày nay coi trọng trải nghiệm cá nhân và sự linh hoạt nhờ công nghệ.",
            "Sự thay đổi này phản ánh mức sống tăng và tiếp xúc toàn cầu rộng hơn.",
          ],
          sample_answer_en: `There's been a pretty noticeable generational shift. Older generations usually prioritized stability and practical necessity, whereas younger Vietnamese adults tend to care much more about personal fulfillment and convenience when it comes to ${topic}. A big reason for that is higher living standards and constant exposure to global lifestyles online.`,
          spoken_phrases: [
            {
              phrase: "a pretty noticeable generational shift",
              usage_note_vi: "sự dịch chuyển rõ rệt giữa các thế hệ (văn nói tự nhiên ở Part 3)",
            },
            {
              phrase: "when it comes to ...",
              usage_note_vi: "khi nói đến khía cạnh ... — nối ý cực mượt mà không cứng",
            },
          ],
          avoid_trap_vi:
            "Đừng biến Part 3 thành câu chuyện cá nhân ('I think I like...'); hãy giữ góc nhìn khái quát về xã hội và nhóm người.",
        },
        {
          question: `Should local authorities play a larger role in supporting ${topic}?`,
          strategy_vi:
            "Trả lời cân bằng ('To a certain extent, yes') rồi phân định vai trò giữa chính quyền và cá nhân.",
          idea_bullets_vi: [
            "Đồng ý ở mức độ nhất định: cần hạ tầng và chính sách công bằng.",
            "Giúp khu vực nông thôn hoặc người thu nhập thấp tiếp cận được lợi ích.",
            "Tuy nhiên cá nhân và doanh nghiệp vẫn cần chủ động tham gia để duy trì bền vững.",
          ],
          sample_answer_en: `To a certain extent, yes. While individual initiative definitely matters, targeted local investment makes sure that smaller towns aren't left behind compared to major cities. That said, authorities shouldn't micromanage everything—setting clear standards and letting communities take the lead usually works best.`,
          spoken_phrases: [
            {
              phrase: "aren't left behind",
              usage_note_vi: "không bị bỏ lại phía sau — tự nhiên hơn nhiều so với 'disadvantaged'",
            },
            {
              phrase: "That said, ...",
              usage_note_vi: "Tuy nhiên / Nói đi cũng phải nói lại — chuyển ý đối lập rất chuẩn bản xứ",
            },
          ],
          avoid_trap_vi:
            "Tránh giải pháp sáo rỗng kiểu 'governments should raise awareness'; hãy nêu hành động cụ thể như đầu tư hạ tầng hoặc đặt chuẩn chung.",
        },
      ],
    };
  }

  return {
    partTitle: `Speaking Part 1 Q&A — ${topic}`,
    items: [
      {
        question: `Do you spend much time on ${topic} these days?`,
        strategy_vi:
          "Trả lời thẳng mức độ rồi mở rộng ngay bằng thời điểm thực tế và cảm giác mang lại (2–3 câu gọn gàng).",
        idea_bullets_vi: [
          "Khẳng định tần suất rõ ràng (khá thường xuyên vào cuối ngày/cuối tuần).",
          "Nêu khoảng thời gian cụ thể (~30 phút sau giờ làm/học).",
          "Giải thích lợi ích tinh thần: giúp đầu óc thư giãn, đỡ nhàm chán.",
        ],
        sample_answer_en: `Quite a bit, actually! Whenever my weekday schedule eases up, I try to carve out at least thirty minutes for ${topic}. It's a simple way to clear my head and break up my daily routine.`,
        spoken_phrases: [
          {
            phrase: "carve out at least thirty minutes",
            usage_note_vi: "tranh thủ dành riêng ra ít nhất 30 phút giữa lịch trình bận rộn",
          },
          {
            phrase: "break up my daily routine",
            usage_note_vi: "phá vỡ sự đơn điệu của nhịp sống hàng ngày",
          },
        ],
        avoid_trap_vi:
          "Tránh trả lời quá ngắn 1 câu ('Yes, I do') hoặc nói lan man dài như Part 2; Part 1 chỉ cần 2–3 câu tự nhiên.",
      },
      {
        question: `Was ${topic} popular in your hometown when you were growing up?`,
        strategy_vi:
          "Dùng thì quá khứ đơn tự nhiên kể lại thời đi học rồi so sánh nhẹ với hiện tại.",
        idea_bullets_vi: [
          "Khẳng định khá phổ biến hồi cấp 2/cấp 3.",
          "Mô tả cách mọi người tham gia ngày xưa (đơn giản, trực tiếp hơn).",
          "So sánh nhanh với cách làm hiện nay có thêm yếu tố công nghệ.",
        ],
        sample_answer_en: `Definitely. Back in high school, almost everyone in my neighborhood was into it, though back then people enjoyed it in a much simpler, offline way compared to today.`,
        spoken_phrases: [
          {
            phrase: "Back in high school",
            usage_note_vi: "Hồi cấp ba — cụm mở đầu thì quá khứ cực kỳ tự nhiên trong văn nói",
          },
          {
            phrase: "was into it",
            usage_note_vi: "rất thích / mê cái đó — tự nhiên hơn 'very interested in'",
          },
        ],
        avoid_trap_vi:
          "Chú ý chia đúng thì quá khứ đơn ('was', 'enjoyed') khi câu hỏi hỏi về quá khứ ('when you were growing up').",
      },
    ],
  };
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) {
    return buildAuthRequiredResponse("Vui lòng đăng nhập để tạo câu trả lời mẫu Speaking với Onie.");
  }
  const clientKey = getRequestClientKey(req, user.id);
  const rate = await checkRateLimit(`speaking-gen:${clientKey}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Thao tác quá nhanh, vui lòng chờ vài giây." }, { status: 429 });
  }

  let parsedData: z.infer<typeof reqSchema>;
  try {
    const body = await req.json();
    const parsed = reqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Chủ đề không hợp lệ" }, { status: 400 });
    }
    parsedData = parsed.data;
  } catch {
    return NextResponse.json({ error: "Chủ đề không hợp lệ" }, { status: 400 });
  }

  if (detectOffTopicCodingAbuse(parsedData.topic).blocked) {
    return buildOffTopicRefusalResponse();
  }

  const reservation = await reserveUsageLimit({
    user,
    feature: "generator",
    rawFeatureName: "speaking:generate",
    skill: "speaking",
    model: getActiveAiModel(),
    fallbackActorId: clientKey,
  });
  if (!reservation.allowed) {
    return buildQuotaDeniedResponse(reservation);
  }

  try {
    const { part, topic } = parsedData;
    const safeTopic = sanitizeUserDataForPrompt(topic, 500);

    const aiRes = await generateStructuredAi({
      feature: "speaking:generate",
      skill: "speaking",
      userId: user.id,
      reservationId: reservation.reservationId,
      deadlineMs: aiDeadline(maxDuration),
      systemPrompt: SPEAKING_GENERATE_SYSTEM_PROMPT,
      skipJsonSchemaHint: true,
      userPrompt: `Speaking Part: ${part}\nTopic:\n${safeTopic}`,
      schema: outputSchema,
      jsonSchemaHint: "",
      temperature: 0.45,
      maxOutputTokens: 2800,
      cacheTtlMs: 30 * 60 * 1000,
      mockFallback: () => buildMockSpeakingGen(part, topic),
    });

    return NextResponse.json({
      ok: true,
      result: aiRes.data,
      usage: await checkUsageLimit(user, "generator", clientKey),
      mocked: aiRes.mocked,
    });
  } catch (err) {
    await releaseAiQuotaRecord(reservation.reservationId).catch(() => {});
    return buildAiErrorResponse(err, "Không thể tạo bộ câu hỏi mẫu.");
  }
}

import "server-only";
import { calculateCriterionBand } from "@/lib/band-calculator";
import { countWords } from "@/lib/writing-diff";
import type { RevisionMode, TaskGradingResult } from "@/lib/writing.types";

export const demoEnabled = () => process.env.WRITING_DEMO_ENABLED !== "off";
export const prompt = "In many countries, young people are becoming less physically active than in the past. What problems can this cause and what solutions can be implemented to encourage young people to exercise more?";

// Supplied demonstration essay. Preserve spelling and punctuation, normalize whitespace only.
export const essay = [
  "Nowadays, physical activity among young individuals has declined significantly compared to the past. Many teenagers prefer doing activities with less movement such as using electronic devices. This essay will discuss the issues caused by this trend and suggest possible solutions.",
  "On the one hand, teenagers study throughout the day, so they do not have spare time to exercise. This will cause several problems to their physical health. Specifically, when youths maintain a sedentary lifestyle and consume calorie decifit and fatty foods, these may cause weight gain and heart-related diseases. According to a study, younger generations devote a significant portion of their time studying, playing computer games or watching television everyday. As a result, they are far more likely to become obese compared to those who exercise regularly. On the other hand, infrequent physical exercise also reduces concentration in young people. This can negatively affect their academic performance and even contribute to mental health problems.",
  "To resolve these problems, cooperation between schools and parents is essential. Firstly, academy can organise official physical activity programs. For instance, educational institutions may create sports classes like football, basketball or running. This allows students to connect with their friends and help them exercise voluntarily. Futhermore, at home, parents can reduce their children’s screen time and encourage them to participate in clubs related to sports or hobbies. This offers young children the chance to spend time with other members and take part in some artistic activities. Therefore, this brings them to be socially connected and declines the risk of mental health issues.",
  "In conclusion, young children have problems that get far less excercise than in the previous decades, which poses multiple challenges in their mental and physical health. However, with appropriate measures, including organising more excercise classes and joining sports groups, these issues can be alleviated. Schools and families should also proactively collaborate to prevent these problems from escalating.",
];

export const wordCount = countWords(essay.join("\n\n"));

export function getFeedback(en: boolean) {
  const criteria = {
    taskResponse: {
      score: 6, label: "Task Response",
      comment: en
        ? "You address both parts and suggest school and family action. The reference to artistic activities drifts away from physical exercise. Show how a weekly family bike ride would replace time on a screen."
        : "Bạn trả lời cả hai vế và nêu vai trò của trường học, gia đình. Đoạn nói về hoạt động nghệ thuật lại xa trọng tâm vận động. Hãy chỉ ra cách một buổi đạp xe cùng gia đình thay thế thời gian nhìn màn hình.",
    },
    coherenceCohesion: {
      score: 6, label: "Coherence & Cohesion",
      comment: en
        ? "The problems and solutions are easy to locate. “On the one hand” and “On the other hand” suggest opposing views, yet both points describe problems. Start with the physical effect, then add the effect on concentration."
        : "Cấu trúc vấn đề và giải pháp rõ. Cặp “On the one hand” và “On the other hand” gợi hai ý đối lập, trong khi cả hai đều là hệ quả. Hãy nêu hệ quả về thể chất trước rồi nối sang khả năng tập trung.",
    },
    lexicalResource: {
      score: 5.5, label: "Lexical Resource",
      comment: en
        ? "“Sedentary lifestyle” and “academic performance” fit the topic. “Consume calorie decifit” reverses your intended meaning. Review word combinations such as “reduce the risk” and the spelling of “exercise”."
        : "“Sedentary lifestyle” và “academic performance” dùng đúng chủ đề. Cụm “consume calorie decifit” lại khiến ý bị đảo ngược. Hãy ôn cách kết hợp từ như “reduce the risk” và chính tả của “exercise”.",
    },
    grammaticalRangeAccuracy: {
      score: 6, label: "Grammatical Range & Accuracy",
      comment: en
        ? "Several complex sentences work well, including the comparison with “those who exercise regularly”. The conclusion loses its subject. Use “young people exercise less” so the reader knows who is exercising."
        : "Bạn dùng được câu phức, chẳng hạn phép so sánh với “those who exercise regularly”. Trong kết bài, mệnh đề quan hệ lại gắn với “problems”. Dùng “young people exercise less” để chủ thể thực hiện hành động được rõ.",
    },
  } satisfies Record<keyof TaskGradingResult["criteria"], { label: string; score: number; comment: string }>;
  const { band } = calculateCriterionBand(criteria.taskResponse.score, criteria.coherenceCohesion.score,
    criteria.lexicalResource.score, criteria.grammaticalRangeAccuracy.score);
  return { band, criteria: Object.values(criteria) };
}

// Public, prewritten feedback. The selectors also give us verifiable anchors for both languages.
export function getNotes(en: boolean) {
  const notes: { paragraph: number; text: string; fix: string; reason: string; start: number }[] = [];
  function add(paragraph: number, text: string, fix: string, vi: string, english: string) {
    const start = essay[paragraph].indexOf(text);
    if (start === -1) return;
    notes.push({ paragraph, text, fix, reason: en ? english : vi, start });
  }
  add(0, "doing activities with less movement", "sedentary activities",
    "Dùng tính từ “sedentary” để diễn đạt gọn ý ít vận động. Đây là gợi ý về cách diễn đạt.",
    "“Sedentary” expresses the same idea more concisely. This is a style suggestion.");
  add(1, "On the one hand, teenagers", "Many teenagers",
    "Đoạn này trình bày những hệ quả cùng chiều. Bạn không cần mở bằng một cặp từ nối đối lập.",
    "These effects support the same point. You can start directly without signalling a contrast.");
  add(1, "problems to their physical health", "physical health problems",
    "Cụm danh từ này tự nhiên hơn. Nếu dùng giới từ, có thể viết “problems for their physical health”.",
    "Use a compact noun phrase or write “problems for their physical health”.");
  add(1, "consume calorie decifit and fatty foods", "consume more calories than they burn",
    "“Deficit” là thâm hụt. Sửa chính tả thôi vẫn ngược với lập luận về tăng cân. Cụm mới diễn đạt rõ ý năng lượng nạp vào vượt năng lượng tiêu hao.",
    "A deficit means a shortfall. Fixing the spelling alone would still contradict the point about weight gain. The revision expresses an energy surplus.");
  add(1, "According to a study, younger generations", "Many teenagers",
    "Bài chưa nêu nghiên cứu cụ thể. Có thể thay lời dẫn mơ hồ bằng một ví dụ cụ thể về thời gian ngồi sau giờ học.",
    "The source is unspecified. A concrete example of sitting after school would support your argument more clearly.");
  add(1, "everyday", "every day",
    "Ở đây bạn mô tả tần suất xem TV nên dùng hai từ. “Everyday” là tính từ, như trong “everyday activities”.",
    "Use two words for frequency. “Everyday” is an adjective, as in “everyday activities”.");
  add(1, "On the other hand,", "In addition,",
    "Giảm tập trung là một hệ quả bổ sung. Dùng từ nối chỉ sự bổ sung thay vì đối lập.",
    "Reduced concentration is an additional effect, so use an additive connector.");
  add(2, "academy can organise official physical activity programs", "schools can offer regular sports sessions",
    "Dùng “schools” ở số nhiều để nói về trường học nói chung. “Regular” làm rõ tần suất, phù hợp với mục tiêu tạo thói quen.",
    "Use the plural “schools” to generalise. “Regular” shows how pupils could develop a habit.");
  add(2, "This allows students to connect with their friends and help them exercise voluntarily.",
    "This helps students make friends and encourages them to exercise.",
    "Hai động từ cùng có chủ ngữ “This”, nên viết song song “helps” và “encourages” để tránh hiểu sai chủ thể.",
    "Give both verbs the same subject, “This”, and use parallel forms, “helps” and “encourages”.");
  add(2, "Futhermore", "Furthermore", "Từ nối này thiếu chữ “r” sau “Fu”.", "Add the missing “r” after “Fu”.");
  add(2, "some artistic activities", "active games such as badminton",
    "Đề hỏi cách tăng vận động. Một môn thể thao cụ thể khiến giải pháp thuyết phục hơn.",
    "The prompt asks about physical activity. Naming a sport makes the solution relevant.");
  add(2, "this brings them to be socially connected and declines the risk of mental health issues",
    "this strengthens social ties and may reduce the risk of mental health problems",
    "“The risk declines” diễn tả rủi ro tự giảm. Khi có tác nhân làm giảm rủi ro, dùng “reduce the risk”.",
    "The risk can decline by itself. When something lowers it, use “reduce the risk”.");
  add(3, "young children have problems that get far less excercise than in the previous decades",
    "young people get far less exercise than they did in previous decades",
    "Chủ thể vận động là người trẻ. Bỏ “problems that” để tránh nhầm chủ thể, đồng thời sửa “excercise” thành “exercise”.",
    "Young people are the ones exercising. Remove “problems that” to clarify the subject and correct the spelling of “exercise”.");
  add(3, "more excercise classes", "more exercise classes",
    "“Exercise” chỉ có một chữ “c”. Đây là lỗi lặp lại trong kết bài.",
    "There is only one “c” in “exercise”. This spelling error recurs in the conclusion.");
  return notes;
}

export type DemoFeedback = ReturnType<typeof getFeedback>;
export type DemoNote = ReturnType<typeof getNotes>[number];

export const revisions: Record<RevisionMode, string[]> = {
  polished: [
    "Nowadays, young people are significantly less physically active than in the past. Many teenagers prefer sedentary activities such as using electronic devices. This essay will discuss the problems caused by this trend and suggest possible solutions.",
    "Many teenagers study throughout the day, so they have little spare time to exercise. This can cause several physical health problems. Specifically, when young people lead a sedentary lifestyle and consume more calories than they burn, they may gain weight and face an increased risk of heart disease. Many teenagers spend a significant portion of their time studying, playing computer games or watching television every day. As a result, they may be more likely to become obese than those who exercise regularly. In addition, a lack of exercise may affect young people’s concentration. This can negatively affect their academic performance and even contribute to mental health problems.",
    "To resolve these problems, cooperation between schools and parents is essential. Firstly, schools can offer regular sports sessions. For instance, they may organise activities such as football, basketball or running. This helps students make friends and encourages them to exercise. Furthermore, at home, parents can reduce their children’s screen time and encourage them to join sports clubs. This offers young children the chance to spend time with other members and take part in active games such as badminton. This strengthens social ties and may reduce the risk of mental health problems.",
    "In conclusion, young people get far less exercise than they did in previous decades, which poses challenges to their mental and physical health. However, appropriate measures, including organising more exercise classes and encouraging children to join sports groups, can help alleviate these issues. Schools and families should work together to prevent these problems from escalating.",
  ],
  naturalness: [
    "Many teenagers now spend their free time on a phone or computer instead of playing outside. As physical activity declines, young people may face problems with both their health and their ability to concentrate. Schools and families can help by making exercise an ordinary part of the day.",
    "A teenager who spends the day in class and the evening playing video games may barely move between breakfast and bedtime. Over time, this routine can contribute to weight gain, especially if the teenager regularly consumes more energy than they use. Sitting for long periods can also make it difficult to stay focused. A student who moves straight from a full day of lessons to several hours of homework, for example, may struggle to concentrate without a break.",
    "Schools could offer short sessions of football, basketball or running during the school day. Being able to join a friend would make the first session less intimidating for students who rarely play sport. Parents could build on this by agreeing with their children on a time to put screens away. Instead of simply asking them to stop playing computer games, they could suggest a bike ride or a game of badminton together. Having someone to exercise with gives teenagers a reason to keep going even after the initial excitement of trying a new activity has faded.",
    "In short, too little exercise can affect how young people feel and how well they study. When schools make time for sport and families offer enjoyable alternatives to screen time, it becomes easier for teenagers to stay active.",
  ],
  enhanced: [
    "For many young people, the journey from a classroom desk to a computer at home involves little physical activity. The resulting decline in exercise can affect both physical health and schoolwork. Addressing it requires schools to make time for movement and families to give teenagers a reason to use that time.",
    "One consequence of prolonged inactivity is that young people expend less energy. If their food intake remains unchanged while their activity levels fall, they may gradually gain weight. A less obvious problem is the loss of opportunities to take a mental break. For example, a pupil who spends lunch scrolling through videos may return to class without having moved away from a screen. By the afternoon, that pupil may find it harder to follow a demanding lesson.",
    "Schools could protect part of the lunch break for informal activities. Offering a choice between a walk, a badminton game and a short dance session would include pupils who feel uncomfortable competing in team sports. Families could reinforce this routine by setting aside two evenings a week for an activity chosen by their children. A teenager who has arranged to cycle with a friend is more likely to put down a phone than one who has simply been told to spend less time online. These measures tackle two barriers at once, namely a lack of time and a lack of motivation.",
    "In conclusion, inactivity can contribute to weight gain and poor concentration. Giving teenagers a regular opportunity to move and a genuine choice of activity can help them build habits that last beyond a single sports lesson.",
  ],
};

import sampleTestJson from './writing-test.sample.json';
import { countWords } from './writing-diff';
import type {
  GradingResult,
  RevisionComparison,
  RevisionMode,
  TaskGradingResult,
  WritingSample,
  WritingSubmitPayload,
  WritingTest,
} from './writing.types';

const LOCAL_FALLBACK_CHART = '/images/academic-writing-practice-test-01-task1.svg';

/**
 * Resolves placeholder CDN image URLs from sample JSON to the bundled local SVG
 * so the mock workspace renders a sharp chart immediately without external network dependency.
 */
function resolveSampleImageUrl(url?: string | null): string | null {
  if (!url) return null;
  if (url.includes('cdn.example.com')) {
    return LOCAL_FALLBACK_CHART;
  }
  return url;
}

const EXTRA_MOCK_SAMPLES: Record<1 | 2, WritingSample[]> = {
  1: [
    {
      id: 'sample-t1-b75',
      band: 7.5,
      title: 'Band 7.5 Sample',
      paragraphs: [
        'The bar chart illustrates the percentage of households using solar, wind, and hydroelectric power across four countries (A, B, C, and D) in 2020 and 2025.',
        'Overall, solar power saw the biggest increase in household adoption in all four nations over the five-year period. Meanwhile, wind energy grew moderately, and hydroelectric power remained almost stable.',
        'In 2020, solar usage was highest in Country C at 24% and lowest in Country D at 9%. By 2025, every country had more than doubled its solar adoption, with Country C reaching 52% and Country A rising from 18% to 42%. Country B and Country D also climbed significantly to 34% and 28%, respectively.',
        'Wind power experienced steady growth across all four nations, increasing by between 6 and 11 percentage points. Country D led wind adoption in both years, growing from 25% to 36%. In contrast, hydroelectric usage changed by only 1% in each country, staying highest in Country B at around 29% and lowest in Country C at 11%.',
      ],
      wordCount: 168,
      keyVocabulary: [
        'household adoption',
        'more than doubled',
        'steady growth',
        'percentage points',
      ],
    },
    {
      id: 'sample-t1-b85',
      band: 8.5,
      title: 'Band 8.5 Sample',
      paragraphs: [
        'The bar chart compares the proportion of households relying on solar, wind, and hydroelectric power across four countries in 2020 and 2025.',
        'Overall, solar energy experienced the most substantial rise in adoption over the five-year period, whereas hydroelectric usage remained relatively unchanged in all four nations. Wind power also recorded consistent, albeit more modest, gains.',
        'Looking first at solar energy, Country C led throughout the period, surging from 24% in 2020 to just over half of all households (52%) by 2025. Country A followed a comparable trajectory, jumping from 18% to 42%. Although Country B and Country D started from lower baselines of 12% and 9%, both expanded dramatically to 34% and 28% respectively.',
        'Turning to wind power, Country D recorded the highest uptake in both years, climbing from 25% to 36%, while Country A rose from 22% to 30%. Conversely, hydroelectric power showed negligible variation across the board, edging up by a single percentage point in each nation, with Country B maintaining the largest share at 29%.',
      ],
      wordCount: 179,
      keyVocabulary: [
        'substantial rise',
        'proportion of households',
        'remained relatively unchanged',
        'comparable trajectory',
        'negligible variation',
      ],
    },
  ],
  2: [
    {
      id: 'sample-t2-b75',
      band: 7.5,
      title: 'Band 7.5 Sample',
      paragraphs: [
        'There is an ongoing debate about whether universities should focus mainly on practical job skills or emphasize broader academic knowledge. While vocational training helps graduates enter the workforce faster, I believe universities should combine both approaches.',
        'On the one hand, teaching practical skills directly benefits students and the economy. Many employers complain that fresh graduates lack hands-on experience with modern tools, teamwork, and project management. When universities include internships, lab simulations, and industry software in their programs, students transition smoothly into employment and reduce training costs for companies.',
        'On the other hand, broader academic knowledge builds long-term adaptability. Specific workplace tools change rapidly due to automation and artificial intelligence, whereas critical thinking, research methods, and ethical reasoning remain valuable throughout a career. Students who study theory deeply are often better equipped to solve unfamiliar problems and innovate in emerging fields.',
        'In conclusion, prioritizing only job skills risks making education outdated quickly, while focusing exclusively on theory may leave graduates unprepared for their first role. Therefore, the most effective university curriculum balances practical competencies with strong academic foundations.',
      ],
      wordCount: 185,
      keyVocabulary: [
        'hands-on experience',
        'transition smoothly',
        'long-term adaptability',
        'critical thinking',
      ],
    },
    {
      id: 'sample-t2-b85',
      band: 8.5,
      title: 'Band 8.5 Sample',
      paragraphs: [
        'There is ongoing debate over whether universities should prioritize job-ready practical skills or emphasize broader theoretical knowledge. While vocational preparation offers immediate career advantages, I believe higher education is most effective when it balances both.',
        'On the one hand, focusing on practical competencies directly addresses labor market demands. In fast-evolving sectors such as software engineering, healthcare, and finance, employers increasingly expect graduates to contribute from day one. Integrating clinical placements, capstone projects, and applied workshops bridges the gap between lecture halls and workplaces, improving employability and lowering early-career attrition.',
        'On the other hand, the enduring value of higher education lies in intellectual breadth rather than narrow technical training. Technical frameworks frequently become obsolete within a decade, yet analytical rigor, independent inquiry, and interdisciplinary perspective allow graduates to pivot across industries. Universities are uniquely positioned to cultivate these transferable habits of mind alongside civic responsibility.',
        'In my view, treating employability and academic depth as mutually exclusive is a false dichotomy. Universities should anchor degree programs in strong theoretical foundations while embedding structured experiential modules, thereby preparing graduates both for their first position and for decades of professional change.',
      ],
      wordCount: 196,
      keyVocabulary: [
        'vocational preparation',
        'practical competencies',
        'labor market demands',
        'analytical rigor',
        'false dichotomy',
      ],
    },
  ],
};

function roundToHalfBand(raw: number): number {
  return Math.round(Math.min(9, Math.max(0, raw)) * 2) / 2;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Placeholder service: fetches a WritingTest by slug.
 * Replace with real API/DB fetch when Backend is connected.
 */
export async function getWritingTestCatalog(): Promise<WritingTest[]> {
  const base = sampleTestJson as unknown as WritingTest;
  if (base.status !== 'published') return [];
  const resolvedTasks = base.tasks.map((task) => ({
    ...task,
    imageUrl: resolveSampleImageUrl(task.imageUrl),
    samples: task.samples ?? [],
  })) as [WritingTest['tasks'][0], WritingTest['tasks'][1]];

  return [
    {
      ...base,
      tasks: resolvedTasks,
    },
  ];
}

export async function getWritingTestBySlug(slug: string): Promise<WritingTest> {
  const base = sampleTestJson as unknown as WritingTest;
  const resolvedTasks = base.tasks.map((task) => ({
    ...task,
    imageUrl: resolveSampleImageUrl(task.imageUrl),
    // Strip samples before submission just like a real backend response
    samples: task.samples ?? [],
  })) as [WritingTest['tasks'][0], WritingTest['tasks'][1]];

  if (slug === base.slug) {
    return {
      ...base,
      tasks: resolvedTasks,
    };
  }

  // Fallback for previewing any custom slug during frontend development
  const readableTitle = slug
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');

  return {
    ...base,
    slug,
    title: readableTitle || base.title,
    tasks: resolvedTasks,
  };
}

function buildMockTaskResult(
  partNumber: 1 | 2,
  essay: string,
  sampleTest: WritingTest
): TaskGradingResult {
  const wc = countWords(essay);
  const minWords = partNumber === 1 ? 150 : 250;
  const taskMeta = sampleTest.tasks[partNumber - 1];

  // Adjust mock scores smoothly based on actual essay length so testing feels responsive
  const lengthRatio = Math.min(1, wc / minWords);
  const baseScore =
    wc === 0
      ? 4.0
      : lengthRatio >= 1
      ? partNumber === 1
        ? 7.0
        : 7.5
      : lengthRatio >= 0.65
      ? 6.5
      : 5.5;

  const trScore = roundToHalfBand(baseScore + (lengthRatio >= 1 ? 0.5 : -0.5));
  const ccScore = roundToHalfBand(baseScore);
  const lrScore = roundToHalfBand(baseScore + 0.5);
  const graScore = roundToHalfBand(baseScore - (wc > 0 ? 0 : 0.5));
  const overallBand = roundToHalfBand((trScore + ccScore + lrScore + graScore) / 4);

  const grammarMistakes = wc === 0 ? 0 : Math.max(2, Math.min(14, Math.round(wc / 38)));
  const vocabularyComplexity =
    overallBand >= 7.5
      ? 'C1 - Advanced'
      : overallBand >= 6.5
      ? 'B2 - Upper Intermediate'
      : 'B1 - Intermediate';
  const vocabularyRepetition =
    overallBand >= 7.5 ? 'Low' : overallBand >= 6.0 ? 'Moderate' : 'High';

  const baseSamples = taskMeta.samples ?? [];
  const unlockedSamples = [...EXTRA_MOCK_SAMPLES[partNumber], ...baseSamples].filter(
    (s, idx, arr) => arr.findIndex((item) => item.id === s.id) === idx
  );

  if (partNumber === 1) {
    return {
      partNumber: 1,
      overallBand,
      summaryMetrics: {
        vocabularyComplexity,
        grammarMistakes,
        vocabularyRepetition,
      },
      criteria: {
        taskResponse: {
          score: trScore,
          comment:
            wc >= minWords
              ? 'Bài viết đã tóm tắt được xu hướng chính của biểu đồ (năng lượng mặt trời tăng mạnh nhất, thủy điện ổn định) và có số liệu so sánh rõ ràng giữa năm 2020 và 2025.'
              : `Bài viết hiện có ${wc} từ (thấp hơn mức tối thiểu ${minWords} từ). Cần bổ sung đoạn Overview rõ nét và đối chiếu đủ số liệu của cả 4 quốc gia để không bị trừ điểm Task Achievement.`,
          strengths: [
            'Xác định đúng xu hướng nổi bật nhất là mức tăng vượt trội của Solar energy.',
            'Có ý thức nhóm dữ liệu theo loại năng lượng thay vì liệt kê rời rạc.',
          ],
          improvements: [
            'Nên nhấn mạnh thêm sự tương phản giữa mức tăng gấp 2–3 lần của Solar và sự ổn định (chỉ tăng 1%) của Hydro.',
            'Bổ sung số liệu cụ thể cho Country B và Country D để báo cáo toàn diện hơn.',
          ],
        },
        coherenceCohesion: {
          score: ccScore,
          comment:
            'Bố cục 4 đoạn mạch lạc (Introduction, Overview, Body 1, Body 2). Các từ nối so sánh như "whereas", "in contrast", "respectively" được dùng hợp lý.',
          strengths: [
            'Phân tách đoạn văn hợp lý, người đọc dễ theo dõi mạch so sánh.',
            'Sử dụng tốt các phép quy chiếu để tránh lặp lại tên quốc gia quá nhiều.',
          ],
          improvements: [
            'Tránh mở đầu nhiều câu liên tiếp bằng cùng cấu trúc "Country X...".',
            'Đa dạng hóa từ nối chuyển đoạn như "Turning to...", "By comparison...".',
          ],
        },
        lexicalResource: {
          score: lrScore,
          comment:
            'Vốn từ mô tả xu hướng khá đa dạng, có sử dụng cụm từ học thuật tự nhiên cho Task 1.',
          strengths: [
            'Biết paraphrase "percentage of households" thành "proportion of households".',
            'Dùng tốt các cụm mô tả biến động như "substantial rise", "steady growth".',
          ],
          improvements: [
            'Thay thế một số từ phổ thông ("big", "increase") bằng collocation chính xác hơn ("sharp surge", "modest uptick").',
            'Kiểm tra kỹ giới từ đi kèm số liệu ("rose by 24 percentage points" vs "rose to 42%").',
          ],
        },
        grammaticalRangeAccuracy: {
          score: graScore,
          comment:
            'Sử dụng linh hoạt thì quá khứ đơn cho mốc 2020–2025, kết hợp câu ghép và mệnh đề phân từ tương đối tự nhiên.',
          strengths: [
            'Kiểm soát tốt sự hòa hợp chủ ngữ – động từ trong hầu hết các câu phức.',
            'Biết sử dụng cấu trúc so sánh hơn và so sánh nhất khi đối chiếu dữ liệu.',
          ],
          improvements: [
            'Chú ý dấu phẩy trước mệnh đề quan hệ không xác định ("which accounted for...").',
            'Bổ sung thêm cấu trúc bị động hoặc đảo ngữ nhẹ để nâng dải ngữ pháp lên Band 7.5+.',
          ],
        },
      },
      imageDescription: taskMeta.imageDescription,
      samples: unlockedSamples,
    };
  }

  return {
    partNumber: 2,
    overallBand,
    summaryMetrics: {
      vocabularyComplexity,
      grammarMistakes,
      vocabularyRepetition,
    },
    criteria: {
      taskResponse: {
        score: trScore,
        comment:
          wc >= minWords
            ? 'Bài luận đã phân tích cân bằng cả hai quan điểm (kỹ năng thực hành phục vụ việc làm vs. kiến thức học thuật rộng) và thể hiện lập trường cá nhân nhất quán.'
            : `Bài luận hiện có ${wc} từ (thấp hơn mức tối thiểu ${minWords} từ). Cần phát triển sâu hơn luận điểm cho từng vế và bổ sung ví dụ thực tế cụ thể.`,
        strengths: [
          'Trả lời trực diện câu hỏi "Discuss both views and give your own opinion".',
          'Lập trường kết hợp cả hai yếu tố được nêu ngay từ mở bài và củng cố ở kết bài.',
        ],
        improvements: [
          'Mở rộng thêm dẫn chứng cụ thể (VD: ngành công nghệ, y khoa) để tăng tính thuyết phục.',
          'Tránh đưa ra nhận định quá khái quát ở đoạn thân bài 2 mà chưa giải thích hệ quả.',
        ],
      },
      coherenceCohesion: {
        score: ccScore,
        comment:
          'Luồng lập luận rõ ràng, mỗi đoạn thân bài tập trung vào một quan điểm chính với câu chủ đề (topic sentence) dễ nhận diện.',
        strengths: [
          'Trình tự phát triển ý logic: Luận điểm → Giải thích → Ví dụ → Hệ quả.',
          'Liên kết giữa hai đoạn thân bài mượt mà bằng cấu trúc đối lập.',
        ],
        improvements: [
          'Giảm phụ thuộc vào từ nối máy móc ở đầu câu ("Firstly", "Secondly"); thay bằng cụm liên kết theo ngữ nghĩa.',
          'Đảm bảo câu kết mỗi đoạn thân bài nối trực tiếp về câu hỏi đề bài.',
        ],
      },
      lexicalResource: {
        score: lrScore,
        comment:
          'Sử dụng nhiều từ vựng đúng chủ đề giáo dục đại học và thị trường lao động với độ tự nhiên khá cao.',
        strengths: [
          'Dùng chính xác các collocation như "labor market demands", "critical thinking", "vocational training".',
          'Ít lỗi chính tả và giữ được văn phong học thuật xuyên suốt bài.',
        ],
        improvements: [
          'Tránh lặp lại từ "students" và "universities" nhiều lần; luân phiên dùng "undergraduates", "graduates", "tertiary institutions".',
          'Nâng cấp một số động từ chung chung bằng động từ học thuật chính xác hơn ("cultivate", "bridge the gap").',
        ],
      },
      grammaticalRangeAccuracy: {
        score: graScore,
        comment:
          'Có sự kết hợp giữa câu phức nhượng bộ (While..., Although...), câu điều kiện và mệnh đề danh từ; còn vài lỗi nhỏ về mạo từ và giới từ.',
        strengths: [
          'Dùng tốt cấu trúc nhượng bộ ở mở bài để thể hiện tư duy đa chiều.',
          'Độ dài câu đa dạng, tạo nhịp đọc tự nhiên.',
        ],
        improvements: [
          'Rà soát lỗi mạo từ "a / an / the" trước danh từ đếm được số ít.',
          'Kiểm tra song song ngữ pháp (parallelism) trong các cụm liệt kê.',
        ],
      },
    },
    imageDescription: null,
    samples: unlockedSamples,
  };
}

/**
 * Placeholder service: submits both essays for IELTS 4-criterion AI grading.
 * Replace with `POST /api/writing/submit` when Backend is ready.
 */
export async function submitWritingTest(
  payload: WritingSubmitPayload
): Promise<GradingResult> {
  await sleep(1100);

  const test = await getWritingTestBySlug(payload.testSlug);
  const part1Essay =
    payload.answers.find((a) => a.partNumber === 1)?.essay ?? '';
  const part2Essay =
    payload.answers.find((a) => a.partNumber === 2)?.essay ?? '';

  const part1Result = buildMockTaskResult(1, part1Essay, test);
  const part2Result = buildMockTaskResult(2, part2Essay, test);

  // Official IELTS Writing weighting: Task 2 counts twice as much as Task 1
  const weightedOverall = roundToHalfBand(
    (part1Result.overallBand + part2Result.overallBand * 2) / 3
  );

  return {
    testSlug: payload.testSlug,
    overallBand: weightedOverall,
    gradedAt: new Date().toISOString(),
    tasks: {
      1: part1Result,
      2: part2Result,
    },
  };
}

const DEFAULT_MOCK_ESSAY: Record<1 | 2, string> = {
  1: 'The bar chart shows the percentage of households using solar, wind, and hydro energy in four countries in 2020 and 2025.\n\nOverall, solar energy increased very fast in all four countries, while hydro energy stayed almost the same. Wind power also grew a little bit in every country.\n\nIn 2020, Country C had the highest solar use at 24%, and it went up to 52% in 2025. Country A also grew from 18% to 42%. Meanwhile, hydro power only changed by 1% in each nation.',
  2: 'Some people think universities should only teach practical skills for jobs, while other people believe higher education should focus on academic knowledge. In my opinion, universities should teach both.\n\nOn the one hand, practical skills help students get good jobs quickly after they graduate. Companies want workers who already know how to use modern tools and work in teams.\n\nOn the other hand, academic knowledge is also very important because technology changes very fast. Critical thinking and research skills help graduates adapt to new careers in the future.',
};

function generateMockRevision(
  partNumber: 1 | 2,
  mode: RevisionMode,
  rawEssay: string
): RevisionComparison {
  const originalText = rawEssay.trim() || DEFAULT_MOCK_ESSAY[partNumber];

  let revisedText = originalText;

  if (mode === 'polished') {
    revisedText = originalText
      .replace(/\bshows\b/gi, 'illustrates')
      .replace(/\bvery fast\b/gi, 'rapidly')
      .replace(/\ba little bit\b/gi, 'moderately')
      .replace(/\bwent up\b/gi, 'rose')
      .replace(/\bstayed almost the same\b/gi, 'remained virtually unchanged')
      .replace(/\bother people\b/gi, 'others')
      .replace(/\bget good jobs\b/gi, 'secure rewarding employment')
      .replace(/\bvery important\b/gi, 'crucial')
      .replace(/\bIn my opinion,\b/gi, 'From my perspective,');

    if (revisedText === originalText) {
      revisedText =
        partNumber === 1
          ? originalText +
            '\n\nOverall, these figures highlight a clear transition toward solar power across all four nations, whereas hydroelectric adoption remained largely stable.'
          : originalText +
            '\n\nConsequently, integrating applied training with solid academic foundations equips graduates for both immediate employability and long-term career resilience.';
    }
  } else if (mode === 'naturalness') {
    revisedText = originalText
      .replace(/\bThe bar chart shows the percentage of households using\b/gi, 'The chart compares the share of households adopting')
      .replace(/\bincreased very fast\b/gi, 'saw the sharpest rise')
      .replace(/\bstayed almost the same\b/gi, 'barely shifted')
      .replace(/\bgrew a little bit\b/gi, 'climbed steadily')
      .replace(/\bSome people think\b/gi, 'Many argue that')
      .replace(/\bother people believe\b/gi, 'others contend that')
      .replace(/\bhelp students get good jobs quickly after they graduate\b/gi, 'enable graduates to enter the workforce smoothly')
      .replace(/\btechnology changes very fast\b/gi, 'workplace technologies evolve rapidly');

    if (revisedText === originalText) {
      revisedText =
        partNumber === 1
          ? 'The bar chart compares household adoption of solar, wind, and hydroelectric power across four countries between 2020 and 2025.\n\n' +
            originalText.replace(/\.\s+/g, '. Furthermore, ').slice(0, 600)
          : 'Whether universities should prioritize job-ready skills or broader academic inquiry remains a widely debated issue.\n\n' +
            originalText;
    }
  } else {
    // 'enhanced' — Band 8.0+ lexical & grammatical upgrade
    if (partNumber === 1) {
      revisedText =
        'The bar chart compares the proportion of households relying on solar, wind, and hydroelectric energy across four nations in 2020 and 2025.\n\n' +
        'Overall, solar power experienced the most dramatic surge in uptake across every country surveyed, whereas hydroelectric consumption remained virtually static over the five-year span. Wind energy also recorded steady, albeit more modest, expansion.\n\n' +
        'Specifically, Country C spearheaded solar adoption, more than doubling from 24% in 2020 to 52% by 2025, while Country A followed a comparable upward trajectory from 18% to 42%. By contrast, hydroelectric figures edged up by merely one percentage point in each nation, underscoring its mature market saturation.';
    } else {
      revisedText =
        'There is ongoing debate over whether tertiary institutions should prioritize vocational competencies or cultivate broader academic understanding. While career-oriented training yields immediate employability benefits, I contend that higher education is most effective when it synthesizes both.\n\n' +
        'On the one hand, embedding practical competencies directly addresses contemporary labor market demands. Employers across rapidly evolving sectors value graduates who can apply industry methodologies, collaborate effectively, and contribute from day one.\n\n' +
        'On the other hand, theoretical depth fosters enduring intellectual adaptability. Because specialized technical tools frequently become obsolete, analytical rigor and independent inquiry remain indispensable for navigating long-term career transitions.';
    }
  }

  return {
    partNumber,
    mode,
    originalText,
    revisedText,
    originalWordCount: countWords(originalText),
    revisedWordCount: countWords(revisedText),
  };
}

/**
 * Placeholder service: returns grammar & phrasing corrections (Polished Writing).
 * Replace with `POST /api/writing/revise` (mode: 'polished').
 */
export async function requestPolishedWriting(
  partNumber: 1 | 2,
  essay: string
): Promise<RevisionComparison> {
  await sleep(600);
  return generateMockRevision(partNumber, 'polished', essay);
}

/**
 * Placeholder service: rewrites essay for more natural native-like flow.
 * Replace with `POST /api/writing/revise` (mode: 'naturalness').
 */
export async function requestNaturalness(
  partNumber: 1 | 2,
  essay: string
): Promise<RevisionComparison> {
  await sleep(600);
  return generateMockRevision(partNumber, 'naturalness', essay);
}

/**
 * Placeholder service: upgrades vocabulary and grammatical structures to Band 8+.
 * Replace with `POST /api/writing/revise` (mode: 'enhanced').
 */
export async function requestEnhancedEssay(
  partNumber: 1 | 2,
  essay: string
): Promise<RevisionComparison> {
  await sleep(700);
  return generateMockRevision(partNumber, 'enhanced', essay);
}

/**
 * Placeholder service: extracts handwritten/printed essay text from an uploaded image (OCR).
 * Replace with `POST /api/writing/ocr` using multipart FormData.
 */
export async function scanEssayImageOCR(
  file: File,
  partNumber: 1 | 2
): Promise<{ text: string; confidence: number }> {
  await sleep(850);
  const sampleOcr =
    partNumber === 1
      ? `The bar chart illustrates the percentage of households using solar, wind, and hydroelectric power across four countries in 2020 and 2025.\n\nOverall, solar power saw the most substantial rise in adoption across all four nations, whereas hydroelectric usage remained relatively unchanged over the five-year period. (Imported via OCR from "${file.name}")`
      : `There is ongoing debate over whether universities should prioritize practical job skills or broader academic knowledge. While vocational training prepares graduates for immediate employment, I believe higher education works best when it balances both theoretical depth and hands-on experience. (Imported via OCR from "${file.name}")`;

  return {
    text: sampleOcr,
    confidence: 0.96,
  };
}

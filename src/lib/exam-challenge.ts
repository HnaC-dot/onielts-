export interface ExamChallengePayload {
  challengerName: string;
  bandScore: number | null;
  rawScore: number | null;
  maxScore: number | null;
  durationSeconds: number | null;
  referralCode: string | null;
}

export interface BuildChallengeUrlInput {
  origin: string;
  pathname: string;
  challengerName: string;
  bandScore?: number | null;
  rawScore?: number | null;
  maxScore?: number | null;
  durationSeconds?: number | null;
  referralCode?: string | null;
}

export interface ChallengeComparison {
  outcome: "win" | "tie" | "lose";
  headlineVi: string;
  headlineEn: string;
  detailVi: string;
  detailEn: string;
}

const REFERRAL_CODE_REGEX = /^[A-Z0-9_-]{4,24}$/i;

function sanitizeDisplayName(raw: string | null | undefined): string {
  const clean = (raw ?? "")
    .replace(/[<>"'`\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return clean || "Một người bạn";
}

function formatChallengeDuration(seconds: number | null, isEn = false): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return isEn ? `${secs}s` : `${secs} giây`;
  return isEn
    ? `${mins}m ${String(secs).padStart(2, "0")}s`
    : `${mins}p ${String(secs).padStart(2, "0")}s`;
}

export function buildExamChallengeUrl(input: BuildChallengeUrlInput): string {
  const baseOrigin = input.origin.replace(/\/+$/, "");
  const cleanPath = input.pathname.startsWith("/") ? input.pathname : `/${input.pathname}`;
  const params = new URLSearchParams();
  params.set("challenge", "1");
  params.set("by", sanitizeDisplayName(input.challengerName));

  if (typeof input.bandScore === "number" && Number.isFinite(input.bandScore) && input.bandScore >= 0) {
    params.set("band", Math.min(9, Math.max(0, input.bandScore)).toFixed(1));
  }
  if (
    typeof input.rawScore === "number" &&
    typeof input.maxScore === "number" &&
    Number.isFinite(input.rawScore) &&
    Number.isFinite(input.maxScore) &&
    input.maxScore > 0
  ) {
    params.set("raw", String(Math.max(0, Math.round(input.rawScore))));
    params.set("max", String(Math.min(100, Math.max(1, Math.round(input.maxScore)))));
  }
  if (
    typeof input.durationSeconds === "number" &&
    Number.isFinite(input.durationSeconds) &&
    input.durationSeconds > 0
  ) {
    params.set("sec", String(Math.min(7200, Math.round(input.durationSeconds))));
  }
  const ref = input.referralCode?.trim().toUpperCase();
  if (ref && REFERRAL_CODE_REGEX.test(ref)) {
    params.set("ref", ref);
  }

  return `${baseOrigin}${cleanPath}?${params.toString()}`;
}

export function buildChallengeInviteMessage(input: {
  testTitle: string;
  url: string;
  bandScore?: number | null;
  rawScore?: number | null;
  maxScore?: number | null;
  durationSeconds?: number | null;
  isEn?: boolean;
}): string {
  const scoreBits: string[] = [];
  if (typeof input.bandScore === "number" && input.bandScore >= 0) {
    scoreBits.push(`Band ${input.bandScore.toFixed(1)}`);
  }
  if (
    typeof input.rawScore === "number" &&
    typeof input.maxScore === "number" &&
    input.maxScore > 0
  ) {
    scoreBits.push(`${input.rawScore}/${input.maxScore}`);
  }
  const dur = formatChallengeDuration(input.durationSeconds ?? null, input.isEn);
  if (dur) scoreBits.push(dur);

  const summary = scoreBits.length > 0 ? ` (${scoreBits.join(" · ")})` : "";
  if (input.isEn) {
    return `🏆 I just finished "${input.testTitle}"${summary} on Ôn IELTS! Think you can beat my score? Try the exact same test here:\n${input.url}`;
  }
  return `🏆 Mình vừa hoàn thành "${input.testTitle}"${summary} trên Ôn IELTS! Bạn thử làm đúng đề này xem có vượt điểm mình không nhé:\n${input.url}`;
}

export function parseExamChallengeParams(
  search: string | URLSearchParams
): ExamChallengePayload | null {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  if (params.get("challenge") !== "1") return null;

  const challengerName = sanitizeDisplayName(params.get("by"));
  const rawBand = params.get("band");
  const parsedBand = rawBand !== null ? Number(rawBand) : NaN;
  const bandScore =
    Number.isFinite(parsedBand) && parsedBand >= 0 && parsedBand <= 9
      ? Math.round(parsedBand * 10) / 10
      : null;

  const parsedRaw = params.get("raw") !== null ? Number(params.get("raw")) : NaN;
  const parsedMax = params.get("max") !== null ? Number(params.get("max")) : NaN;
  const hasRawScore =
    Number.isFinite(parsedRaw) &&
    Number.isFinite(parsedMax) &&
    parsedRaw >= 0 &&
    parsedMax > 0 &&
    parsedRaw <= parsedMax;

  const parsedSec = params.get("sec") !== null ? Number(params.get("sec")) : NaN;
  const durationSeconds =
    Number.isFinite(parsedSec) && parsedSec > 0 && parsedSec <= 7200
      ? Math.round(parsedSec)
      : null;

  const refRaw = params.get("ref")?.trim().toUpperCase() ?? "";
  const referralCode = REFERRAL_CODE_REGEX.test(refRaw) ? refRaw : null;

  if (bandScore === null && !hasRawScore) return null;

  return {
    challengerName,
    bandScore,
    rawScore: hasRawScore ? Math.round(parsedRaw) : null,
    maxScore: hasRawScore ? Math.round(parsedMax) : null,
    durationSeconds,
    referralCode,
  };
}

export function compareAgainstChallenge(
  challenge: ExamChallengePayload,
  myResult: {
    bandScore?: number | null;
    rawScore?: number | null;
    maxScore?: number | null;
    durationSeconds?: number | null;
  }
): ChallengeComparison {
  const myScoreMetric =
    typeof myResult.rawScore === "number" &&
    typeof challenge.rawScore === "number" &&
    myResult.maxScore === challenge.maxScore
      ? { mine: myResult.rawScore, theirs: challenge.rawScore, unit: "raw" as const }
      : typeof myResult.bandScore === "number" && typeof challenge.bandScore === "number"
      ? { mine: myResult.bandScore, theirs: challenge.bandScore, unit: "band" as const }
      : null;

  let outcome: "win" | "tie" | "lose" = "tie";
  if (myScoreMetric) {
    if (myScoreMetric.mine > myScoreMetric.theirs) outcome = "win";
    else if (myScoreMetric.mine < myScoreMetric.theirs) outcome = "lose";
    else if (
      typeof myResult.durationSeconds === "number" &&
      typeof challenge.durationSeconds === "number"
    ) {
      if (myResult.durationSeconds < challenge.durationSeconds) outcome = "win";
      else if (myResult.durationSeconds > challenge.durationSeconds) outcome = "lose";
    }
  }

  const theirSummary =
    challenge.bandScore !== null && challenge.rawScore !== null && challenge.maxScore !== null
      ? `Band ${challenge.bandScore.toFixed(1)} (${challenge.rawScore}/${challenge.maxScore})`
      : challenge.bandScore !== null
      ? `Band ${challenge.bandScore.toFixed(1)}`
      : `${challenge.rawScore}/${challenge.maxScore}`;

  if (outcome === "win") {
    return {
      outcome,
      headlineVi: `🎉 Bạn đã vượt qua ${challenge.challengerName}!`,
      headlineEn: `🎉 You beat ${challenge.challengerName}!`,
      detailVi: `Điểm của ${challenge.challengerName}: ${theirSummary}. Gửi link thách đấu ngược lại ngay nhé!`,
      detailEn: `${challenge.challengerName}'s score: ${theirSummary}. Send a rematch challenge back!`,
    };
  }
  if (outcome === "lose") {
    return {
      outcome,
      headlineVi: `🔥 ${challenge.challengerName} vẫn đang dẫn trước!`,
      headlineEn: `🔥 ${challenge.challengerName} is still ahead!`,
      detailVi: `Mốc của ${challenge.challengerName}: ${theirSummary}. Xem lại lỗi sai rồi làm lại để phục thù nhé!`,
      detailEn: `${challenge.challengerName}'s benchmark: ${theirSummary}. Review your mistakes and try again!`,
    };
  }
  return {
    outcome,
    headlineVi: `🤝 Bạn hòa điểm với ${challenge.challengerName}!`,
    headlineEn: `🤝 You tied with ${challenge.challengerName}!`,
    detailVi: `Cả hai cùng đạt mốc ${theirSummary}.`,
    detailEn: `You both matched ${theirSummary}.`,
  };
}

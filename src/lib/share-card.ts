/**
 * Shared 100% client-side HTML5 Canvas PNG renderer for viral sharing cards
 * (Onie Roast 4:5, IELTS Persona 9:16, Monthly IELTS Wrapped 9:16).
 * Zero server-side Puppeteer/Satori overhead (Vercel Free Tier safe).
 */

export interface RoastCardPayload {
  skill: "writing" | "speaking";
  quote: string;
  bandTip: string;
  bandScore: number;
}

export interface PersonaCardStat {
  label: string;
  value: number; // 0-100
}

export interface PersonaCardPayload {
  title: string;
  tagline: string;
  badge: string;
  blindSpot: string;
  stats: PersonaCardStat[];
}

export interface WrappedSlidePayload {
  monthLabel: string;
  headline: string;
  bigStat: string;
  subtext: string;
  accent?: string;
}

const FONT_STACK = '"Be Vietnam Pro", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const BRAND_EMERALD = "#059669";

/**
 * Strips raw markdown asterisks and normalizes whitespace so Canvas cards stay pristine.
 */
export function cleanShareText(raw: string): string {
  return String(raw ?? "")
    .replace(/\*/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export interface TextMeasurer {
  measureText(text: string): { width: number };
}

/**
 * Wraps multi-word text cleanly to fit inside `maxWidth` with optional `maxLines` truncation (`…`).
 * Prevents text overflow on every exported PNG card.
 */
export function wrapTextLines(
  ctx: TextMeasurer,
  text: string,
  maxWidth: number,
  maxLines?: number
): string[] {
  const cleaned = cleanShareText(text);
  if (!cleaned) return [];

  const paragraphs = cleaned.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
        }
        // Handle single very long word gracefully
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = "";
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }

  if (typeof maxLines === "number" && maxLines > 0 && lines.length > maxLines) {
    const sliced = lines.slice(0, maxLines);
    let last = sliced[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    sliced[maxLines - 1] = `${last}…`;
    return sliced;
  }

  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

async function ensureFontsReady(): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    } catch {
      // Proceed with fallback system font
    }
  }
}

function createRetinaCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  if (typeof document === "undefined") {
    throw new Error("Canvas rendering requires a browser environment.");
  }
  const canvas = document.createElement("canvas");
  // Output crisp exact target dimensions at 2x backing resolution or crisp 1:1 1080px master
  // Scale 2x internally on a 540x675 / 540x960 logical coordinate system -> exact 1080x1350 & 1080x1920 PNG!
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D Canvas context.");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not export PNG image."));
      },
      "image/png",
      1
    );
  });
}

function drawOnieCloudBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Soft white cloud body
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(-18, 6, 16, 0, Math.PI * 2);
  ctx.arc(0, -2, 21, 0, Math.PI * 2);
  ctx.arc(19, 6, 15, 0, Math.PI * 2);
  ctx.fill();

  // Emerald cap on Onie
  ctx.fillStyle = BRAND_EMERALD;
  drawRoundedRect(ctx, -18, -28, 36, 14, 7);
  ctx.fill();
  drawRoundedRect(ctx, -24, -18, 48, 6, 3);
  ctx.fill();

  // Friendly eyes
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(-7, 4, 2.8, 0, Math.PI * 2);
  ctx.arc(7, 4, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Smile
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 7, 5, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  ctx.restore();
}

function drawWatermarkFooter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tagline: string
) {
  const footerY = height - 108;

  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, footerY - 26);
  ctx.lineTo(width - 72, footerY - 26);
  ctx.stroke();

  drawOnieCloudBadge(ctx, 108, footerY + 20, 1.05);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 32px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.fillText("onielts.vn", 156, footerY + 18);

  ctx.fillStyle = "rgba(236,253,245,0.82)";
  ctx.font = `500 22px ${FONT_STACK}`;
  ctx.fillText(cleanShareText(tagline), 156, footerY + 48);

  // Pill CTA on right
  const pillW = 248;
  const pillH = 52;
  const pillX = width - 72 - pillW;
  const pillY = footerY - 2;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 26);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.fillText("Ôn IELTS · Onie", pillX + pillW / 2, pillY + 34);
  ctx.textAlign = "left";
}

function drawAmbientBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  accentHex = BRAND_EMERALD
) {
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#022c22");
  bg.addColorStop(0.45, "#064e3b");
  bg.addColorStop(1, "#0f172a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Top-right emerald glow
  const glow1 = ctx.createRadialGradient(width * 0.85, height * 0.14, 20, width * 0.85, height * 0.14, width * 0.58);
  glow1.addColorStop(0, `${accentHex}55`);
  glow1.addColorStop(1, "rgba(5,150,105,0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, width, height);

  // Bottom-left soft teal glow
  const glow2 = ctx.createRadialGradient(width * 0.15, height * 0.82, 20, width * 0.15, height * 0.82, width * 0.55);
  glow2.addColorStop(0, "rgba(16,185,129,0.22)");
  glow2.addColorStop(1, "rgba(16,185,129,0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Renders an Onie Examiner Roast share card at crisp 1080×1350 (4:5).
 */
export async function renderRoastCardPng(payload: RoastCardPayload): Promise<Blob> {
  await ensureFontsReady();
  const W = 1080;
  const H = 1350;
  const { canvas, ctx } = createRetinaCanvas(W, H);

  drawAmbientBackground(ctx, W, H, "#059669");

  // Header badge row
  drawRoundedRect(ctx, 72, 72, 420, 64, 32);
  ctx.fillStyle = "rgba(16,185,129,0.22)";
  ctx.fill();
  ctx.strokeStyle = "rgba(110,231,183,0.45)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#a7f3d0";
  ctx.font = `800 26px ${FONT_STACK}`;
  ctx.fillText(
    `ONIE GIÁM KHẢO ROAST · ${payload.skill.toUpperCase()}`,
    102,
    113
  );

  // Band Score badge on top-right
  drawRoundedRect(ctx, W - 72 - 220, 62, 220, 122, 28);
  ctx.fillStyle = BRAND_EMERALD;
  ctx.fill();
  ctx.fillStyle = "rgba(236,253,245,0.85)";
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.fillText("BAND SCORE", W - 72 - 110, 102);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 56px ${FONT_STACK}`;
  ctx.fillText(payload.bandScore.toFixed(1), W - 72 - 110, 162);
  ctx.textAlign = "left";

  // Main Roast Quote Card
  const cardX = 72;
  const cardY = 230;
  const cardW = W - 144;
  const cardH = 540;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = "rgba(255,255,255,0.97)";
  ctx.fill();

  // Giant decorative quote mark
  ctx.fillStyle = "#d1fae5";
  ctx.font = `800 120px ${FONT_STACK}`;
  ctx.fillText("“", cardX + 44, cardY + 118);

  // Roast Quote text
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 44px ${FONT_STACK}`;
  const quoteLines = wrapTextLines(ctx, payload.quote, cardW - 104, 6);
  let y = cardY + 150;
  for (const line of quoteLines) {
    ctx.fillText(line, cardX + 52, y);
    y += 62;
  }

  // Band 7.5-8.0 Serious Fix Box
  const tipY = cardY + cardH + 40;
  const tipH = 370;
  drawRoundedRect(ctx, cardX, tipY, cardW, tipH, 32);
  ctx.fillStyle = "rgba(6,78,59,0.72)";
  ctx.fill();
  ctx.strokeStyle = "rgba(52,211,153,0.45)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = "#6ee7b7";
  ctx.font = `800 26px ${FONT_STACK}`;
  ctx.fillText("BẢN NÂNG CẤP BAND 7.5–8.0 TỪ ONIE", cardX + 44, tipY + 62);

  ctx.fillStyle = "#f8fafc";
  ctx.font = `600 31px ${FONT_STACK}`;
  const tipLines = wrapTextLines(ctx, payload.bandTip, cardW - 88, 6);
  let ty = tipY + 118;
  for (const line of tipLines) {
    ctx.fillText(line, cardX + 44, ty);
    ty += 44;
  }

  drawWatermarkFooter(ctx, W, H, "Chấm IELTS & Roast duyên dáng tại onielts.vn");
  return canvasToPngBlob(canvas);
}

/**
 * Renders a 90s IELTS Persona Story card at crisp 1080×1920 (9:16).
 */
export async function renderPersonaCardPng(payload: PersonaCardPayload): Promise<Blob> {
  await ensureFontsReady();
  const W = 1080;
  const H = 1920;
  const { canvas, ctx } = createRetinaCanvas(W, H);

  drawAmbientBackground(ctx, W, H, BRAND_EMERALD);

  // Top Header
  ctx.fillStyle = "#a7f3d0";
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.fillText("MINI-TEST 90 GIÂY · BẠN THUỘC HỆ ÔN IELTS NÀO?", W / 2, 118);

  // Badge pill
  const badgeText = cleanShareText(payload.badge).toUpperCase();
  ctx.font = `800 26px ${FONT_STACK}`;
  const badgeW = Math.min(W - 144, Math.max(320, ctx.measureText(badgeText).width + 80));
  drawRoundedRect(ctx, (W - badgeW) / 2, 156, badgeW, 64, 32);
  ctx.fillStyle = BRAND_EMERALD;
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(badgeText, W / 2, 198);

  // Persona Title
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 72px ${FONT_STACK}`;
  const titleLines = wrapTextLines(ctx, payload.title, W - 144, 3);
  let y = 320;
  for (const line of titleLines) {
    ctx.fillText(line, W / 2, y);
    y += 88;
  }

  // Tagline
  ctx.fillStyle = "#d1fae5";
  ctx.font = `500 34px ${FONT_STACK}`;
  const tagLines = wrapTextLines(ctx, payload.tagline, W - 160, 3);
  y += 14;
  for (const line of tagLines) {
    ctx.fillText(line, W / 2, y);
    y += 48;
  }

  ctx.textAlign = "left";

  // 3 Fun Stats Card
  const cardX = 72;
  const statsY = Math.max(y + 44, 650);
  const cardW = W - 144;
  const statsH = 490;
  drawRoundedRect(ctx, cardX, statsY, cardW, statsH, 36);
  ctx.fillStyle = "rgba(255,255,255,0.97)";
  ctx.fill();

  ctx.fillStyle = "#065f46";
  ctx.font = `800 26px ${FONT_STACK}`;
  ctx.fillText("CHỈ SỐ HỆ ÔN IELTS CỦA BẠN", cardX + 48, statsY + 66);

  const visibleStats = payload.stats.slice(0, 3);
  let sy = statsY + 132;
  for (const st of visibleStats) {
    const pct = Math.max(0, Math.min(100, Math.round(st.value)));
    ctx.fillStyle = "#0f172a";
    ctx.font = `700 30px ${FONT_STACK}`;
    ctx.fillText(cleanShareText(st.label), cardX + 48, sy);

    ctx.fillStyle = BRAND_EMERALD;
    ctx.font = `800 30px ${FONT_STACK}`;
    ctx.textAlign = "right";
    ctx.fillText(`${pct}%`, cardX + cardW - 48, sy);
    ctx.textAlign = "left";

    // Bar track
    const barW = cardW - 96;
    drawRoundedRect(ctx, cardX + 48, sy + 20, barW, 24, 12);
    ctx.fillStyle = "#e2e8f0";
    ctx.fill();

    // Bar fill
    drawRoundedRect(ctx, cardX + 48, sy + 20, Math.max(24, (barW * pct) / 100), 24, 12);
    ctx.fillStyle = BRAND_EMERALD;
    ctx.fill();

    sy += 116;
  }

  // Blind Spot Card
  const blindY = statsY + statsH + 40;
  const blindH = 380;
  drawRoundedRect(ctx, cardX, blindY, cardW, blindH, 36);
  ctx.fillStyle = "rgba(15,23,42,0.72)";
  ctx.fill();
  ctx.strokeStyle = "rgba(251,191,36,0.5)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = "#fcd34d";
  ctx.font = `800 26px ${FONT_STACK}`;
  ctx.fillText("ĐIỂM MÙ LỚN NHẤT CẦN GỠ NGAY", cardX + 48, blindY + 68);

  ctx.fillStyle = "#f8fafc";
  ctx.font = `600 34px ${FONT_STACK}`;
  const blindLines = wrapTextLines(ctx, payload.blindSpot, cardW - 96, 5);
  let by = blindY + 132;
  for (const line of blindLines) {
    ctx.fillText(line, cardX + 48, by);
    by += 48;
  }

  drawWatermarkFooter(ctx, W, H, "Test miễn phí 90s tại onielts.vn/he-ielts");
  return canvasToPngBlob(canvas);
}

/**
 * Renders a Monthly IELTS Wrapped Story Slide at crisp 1080×1920 (9:16).
 */
export async function renderWrappedSlidePng(payload: WrappedSlidePayload): Promise<Blob> {
  await ensureFontsReady();
  const W = 1080;
  const H = 1920;
  const { canvas, ctx } = createRetinaCanvas(W, H);
  const accent = payload.accent && /^#[0-9a-f]{6}$/i.test(payload.accent) ? payload.accent : BRAND_EMERALD;

  drawAmbientBackground(ctx, W, H, accent);

  // Story top progress segments
  const segCount = 4;
  const segGap = 14;
  const totalSegW = W - 144;
  const segW = (totalSegW - segGap * (segCount - 1)) / segCount;
  for (let i = 0; i < segCount; i += 1) {
    drawRoundedRect(ctx, 72 + i * (segW + segGap), 56, segW, 8, 4);
    ctx.fillStyle = i < 4 ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.25)";
    ctx.fill();
  }

  // Month Pill
  const monthText = `IELTS WRAPPED · ${cleanShareText(payload.monthLabel).toUpperCase()}`;
  ctx.font = `800 26px ${FONT_STACK}`;
  const pillW = Math.min(W - 144, Math.max(380, ctx.measureText(monthText).width + 80));
  drawRoundedRect(ctx, (W - pillW) / 2, 130, pillW, 64, 32);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#a7f3d0";
  ctx.textAlign = "center";
  ctx.fillText(monthText, W / 2, 172);

  // Headline
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 62px ${FONT_STACK}`;
  const headlineLines = wrapTextLines(ctx, payload.headline, W - 144, 3);
  let y = 320;
  for (const line of headlineLines) {
    ctx.fillText(line, W / 2, y);
    y += 78;
  }

  // Hero Big Stat Glass Card
  const boxX = 72;
  const boxY = Math.max(y + 60, 580);
  const boxW = W - 144;
  const boxH = 620;
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 44);
  ctx.fillStyle = "rgba(255,255,255,0.97)";
  ctx.fill();

  // Accent bar at top of card
  drawRoundedRect(ctx, boxX + 260, boxY + 46, boxW - 520, 12, 6);
  ctx.fillStyle = accent;
  ctx.fill();

  // Big stat text (auto-scale font slightly for long strings)
  const cleanBigStat = cleanShareText(payload.bigStat);
  const bigFontSize = cleanBigStat.length > 16 ? 78 : cleanBigStat.length > 10 ? 104 : 138;
  ctx.fillStyle = "#064e3b";
  ctx.font = `800 ${bigFontSize}px ${FONT_STACK}`;
  const bigLines = wrapTextLines(ctx, cleanBigStat, boxW - 96, 3);
  let by = boxY + 240;
  for (const line of bigLines) {
    ctx.fillText(line, W / 2, by);
    by += bigFontSize + 18;
  }

  // Subtext inside card
  ctx.fillStyle = "#334155";
  ctx.font = `600 34px ${FONT_STACK}`;
  const subLines = wrapTextLines(ctx, payload.subtext, boxW - 112, 4);
  let sy = Math.max(by + 30, boxY + 400);
  for (const line of subLines) {
    ctx.fillText(line, W / 2, sy);
    sy += 48;
  }

  ctx.textAlign = "left";
  drawWatermarkFooter(ctx, W, H, "Xem tổng kết hành trình tại onielts.vn/wrapped");
  return canvasToPngBlob(canvas);
}

/**
 * Triggers a clean browser PNG download from a rendered Blob.
 */
export function downloadPngBlob(blob: Blob, filename: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const safeName = filename.endsWith(".png") ? filename : `${filename}.png`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Uses the native Web Share API (with image File attachment) on mobile browsers that support it
 * so U25 users can share 1-tap straight to Instagram Story / Zalo / Messenger,
 * falling back cleanly to PNG download on desktop browsers.
 */
export async function shareOrDownloadPngBlob(
  blob: Blob,
  filename: string,
  meta?: { title?: string; text?: string }
): Promise<"shared" | "downloaded" | "cancelled"> {
  const safeName = filename.endsWith(".png") ? filename : `${filename}.png`;
  if (
    typeof navigator !== "undefined" &&
    typeof File !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  ) {
    try {
      const file = new File([blob], safeName, { type: "image/png" });
      const shareData: ShareData = {
        files: [file],
        title: meta?.title,
        text: meta?.text,
      };
      if (navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return "shared";
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to standard download on unsupported platforms or share rejection
    }
  }
  downloadPngBlob(blob, safeName);
  return "downloaded";
}

import { NextResponse } from "next/server";

export const OFF_TOPIC_CODING_ERROR_VI =
  "Onie chỉ hỗ trợ học tiếng Anh và luyện thi IELTS — không hỗ trợ viết/sửa code lập trình hay hỏi đáp ngoài chuyên môn.";

/**
 * Lightweight, zero-latency pre-LLM filter that blocks obvious programming/coding
 * and source-code paste abuse before consuming quota or calling DeepSeek, while
 * keeping legitimate IELTS essays & topics about technology/AI/programming allowed.
 */
const CODE_SYNTAX_PATTERNS: RegExp[] = [
  /```(?:js|ts|jsx|tsx|py|python|java|cpp|c\+\+|c#|cs|go|rust|php|rb|ruby|sql|html|css|bash|sh|json|yaml|yml)\b/i,
  /\b(?:console\.log|document\.querySelector|window\.location|process\.env|module\.exports|useState|useEffect|async\s+function)\s*\(/i,
  /\b(?:public\s+static\s+void\s+main|#include\s*<[a-z0-9_.]+>|std::(?:cout|cin|vector)|System\.out\.println)\b/i,
  /\bdef\s+[a-z_][a-z0-9_]*\s*\([^)]*\)\s*:/i,
  /\bfunction\s+[a-z_$][a-z0-9_$]*\s*\([^)]*\)\s*\{/i,
  /\b(?:const|let|var)\s+[a-z_$][a-z0-9_$]*\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/i,
  /\bimport\s+(?:\{[^}]+\}|[a-z_$][\w$]*)\s+from\s+["'][^"']+["']/i,
  /\bfrom\s+[a-z_][\w.]*\s+import\s+[a-z_*]/i,
  /\bSELECT\s+(?:\*|[\w.,\s]+)\s+FROM\s+[a-z_][\w.]*(?:\s+(?:WHERE|JOIN|GROUP\s+BY|ORDER\s+BY|LIMIT)\b)?/i,
  /\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|DATABASE|INDEX|FUNCTION)\b/i,
  /<\?php\b|<script\b[^>]*>|<!DOCTYPE\s+html>/i,
];

const CODING_REQUEST_PATTERNS: RegExp[] = [
  /\b(?:viết|tạo|làm|sinh|code|lập\s+trình)\s+(?:giúp|hộ|cho)?\s*(?:mình|tôi|em|anh|chị|bạn)?\s*(?:1|một)?\s*(?:đoạn\s+|file\s+|hàm\s+|script\s+|chương\s+trình\s+|thuật\s+toán\s+|api\s+|web\s+|app\s+)?(?:code|python|javascript|typescript|react|nextjs|next\.js|nodejs|node\.js|java|c\+\+|c#|golang|rust|php|sql|html|css|bash|regex)\b/i,
  /\b(?:viết\s+code|code\s+giúp|code\s+hộ|sửa\s+code|sửa\s+lỗi\s+code|fix\s+bug|debug\s+(?:code|giúp|hộ|lỗi)|refactor\s+code|viết\s+thuật\s+toán|viết\s+script|viết\s+truy\s+vấn\s+sql|viết\s+query\s+sql)\b/i,
  /\b(?:write|generate|create|build|implement|debug|fix|refactor)\s+(?:me\s+)?(?:a\s+|some\s+|this\s+)?(?:python|javascript|typescript|react|node\.?js|java|c\+\+|c#|golang|rust|php|sql|html|css|bash|shell|regex)\s+(?:code|script|function|class|component|program|algorithm|query|api|bug|error)\b/i,
  /\b(?:write|give\s+me|generate)\s+(?:the\s+)?(?:source\s+)?code\s+(?:for|to|in)\b/i,
  /\b(?:giải\s+(?:bài\s+tập|giúp|hộ)\s+(?:toán|vật\s+lý|hóa\s+học|giải\s+tích|xác\s+suất|lập\s+trình|cấu\s+trúc\s+dữ\s+liệu))\b/i,
];

export function detectOffTopicCodingAbuse(rawText: string): {
  blocked: boolean;
  reason?: string;
} {
  const text = rawText.trim();
  if (!text) return { blocked: false };

  for (const pattern of CODE_SYNTAX_PATTERNS) {
    if (pattern.test(text)) {
      return { blocked: true, reason: "source_code_detected" };
    }
  }
  for (const pattern of CODING_REQUEST_PATTERNS) {
    if (pattern.test(text)) {
      return { blocked: true, reason: "coding_request_detected" };
    }
  }
  return { blocked: false };
}

export function buildOffTopicRefusalResponse(): NextResponse {
  return NextResponse.json(
    {
      error: OFF_TOPIC_CODING_ERROR_VI,
      offTopicBlocked: true,
    },
    { status: 400, headers: { "Cache-Control": "private, no-store" } }
  );
}

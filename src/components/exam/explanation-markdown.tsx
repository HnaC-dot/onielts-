"use client";

import React from "react";

/**
 * Renders inline Markdown used in Reading/Listening explanations:
 * - `inline code` -> subtle highlighted chip
 * - **bold** -> <strong>
 * - *italic* -> <em>
 * - \* -> literal *
 */
export function renderExplanationInline(text: string): React.ReactNode {
  if (!text) return null;
  const nodes: React.ReactNode[] = [];
  const regex =
    /\\\*|`([^`\n]+)`|\*\*\*((?:\\\*|[^*\n])+?)\*\*\*|\*\*((?:\\\*|[^*\n]|\*(?!\*))+?)\*\*|\*(?!\*)((?:\\\*|[^*\n]|\*\*[^*\n]+?\*\*)+?)\*(?!\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[0] === "\\*") {
      nodes.push("*");
    } else if (match[1] !== undefined) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[0.92em] font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-100"
        >
          {match[1]}
        </code>
      );
    } else if (match[2] !== undefined) {
      nodes.push(
        <strong key={key++} className="font-semibold italic text-slate-900 dark:text-white">
          <em>{renderExplanationInline(match[2])}</em>
        </strong>
      );
    } else if (match[3] !== undefined) {
      nodes.push(
        <strong key={key++} className="font-semibold text-slate-900 dark:text-white">
          {renderExplanationInline(match[3])}
        </strong>
      );
    } else if (match[4] !== undefined) {
      nodes.push(
        <em key={key++} className="italic">
          {renderExplanationInline(match[4])}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

interface BulletNode {
  text: string;
  children: string[];
}

type BlockNode =
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: BulletNode[] };

function parseExplanationBlocks(content: string): BlockNode[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: BlockNode[] = [];

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;

    const bulletMatch = rawLine.match(/^(\s*)[-*•]\s+(.*)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1].replace(/\t/g, "  ").length;
      const itemText = bulletMatch[2].trim();
      const prevBlock = blocks[blocks.length - 1];

      if (indent >= 2 && prevBlock?.kind === "list" && prevBlock.items.length > 0) {
        prevBlock.items[prevBlock.items.length - 1].children.push(itemText);
      } else if (prevBlock?.kind === "list") {
        prevBlock.items.push({ text: itemText, children: [] });
      } else {
        blocks.push({ kind: "list", items: [{ text: itemText, children: [] }] });
      }
      continue;
    }

    blocks.push({ kind: "paragraph", text: rawLine.trim() });
  }

  return blocks;
}

export function ExplanationMarkdown({
  content,
  className = "",
}: {
  content: string;
  className?: string;
}) {
  const blocks = parseExplanationBlocks(content);
  if (blocks.length === 0) return null;

  return (
    <div className={`space-y-2 leading-relaxed ${className}`} data-annotatable>
      {blocks.map((block, bIdx) => {
        if (block.kind === "paragraph") {
          return (
            <p key={bIdx} className="whitespace-pre-line">
              {renderExplanationInline(block.text)}
            </p>
          );
        }

        return (
          <ul key={bIdx} className="space-y-1.5 pl-4 list-disc marker:text-slate-400">
            {block.items.map((item, iIdx) => (
              <li key={iIdx} className="space-y-1">
                <div>{renderExplanationInline(item.text)}</div>
                {item.children.length > 0 && (
                  <ul className="space-y-1 pl-4 list-[circle] marker:text-slate-400">
                    {item.children.map((child, cIdx) => (
                      <li key={cIdx}>{renderExplanationInline(child)}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}

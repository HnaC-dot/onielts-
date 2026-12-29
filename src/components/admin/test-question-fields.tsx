import { useState } from "react";
import { useLocale } from "next-intl";
import { formatAcceptedAnswersInput, parseAcceptedAnswersInput } from "@/lib/test-cms-shared";
import type { TestQuestion } from "@/lib/types";
import { ConfirmDialog } from "./confirm-dialog";

/** Preserve a trailing space or separator while an answer is being typed.
 * The editor and the learner preview always receive parsed answers. */
export function AnswerField({ question, onChange, placeholder }: {
  question: TestQuestion;
  onChange: (answers: string[]) => void;
  placeholder?: string;
}) {
  const en = useLocale() === "en";
  const [typing, setTyping] = useState<string | null>(null);
  const valid = question.correctAnswers.some(answer => answer.trim());
  const errorId = `answer-error-${question.id}`;

  return (
    <>
      <input
        type="text"
        aria-label={`${en ? "Answer to question" : "Đáp án câu"} ${question.number}`}
        aria-invalid={!valid}
        aria-describedby={!valid ? errorId : undefined}
        value={typing ?? formatAcceptedAnswersInput(question.correctAnswers)}
        onChange={event => {
          setTyping(event.target.value);
          onChange(parseAcceptedAnswersInput(event.target.value));
        }}
        onBlur={() => setTyping(null)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-emerald-300 bg-surface px-2.5 py-1.5 font-semibold text-foreground aria-invalid:border-red-500 dark:border-emerald-800"
      />
      {!valid && <p id={errorId} className="mt-1 text-sm font-medium text-red-700 dark:text-red-300">
        {en ? "Enter an accepted answer." : "Nhập ít nhất một đáp án đúng."}
      </p>}
    </>
  );
}

type Removal = { description: string; apply: () => void };

export function useTestRemoval() {
  const [pending, setPending] = useState<Removal | null>(null);
  return {
    confirmRemoval: (description: string, apply: () => void) => setPending({ description, apply }),
    confirmation: (
      <ConfirmDialog
        open={Boolean(pending)}
        title="Xóa nội dung trong đề?"
        description={pending?.description ?? ""}
        confirmLabel="Xóa khỏi đề"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          setPending(null);
          pending?.apply();
        }}
      />
    ),
  };
}

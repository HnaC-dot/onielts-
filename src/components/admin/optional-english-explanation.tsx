export function OptionalEnglishExplanation({ value, onChange }: {
  value?: string;
  onChange: (value: string) => void;
}) {
  return (
    <details className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
      <summary className="cursor-pointer font-semibold">Giải thích (EN) · Tùy chọn</summary>
      <textarea
        aria-label="Giải thích (EN), tùy chọn"
        rows={2}
        maxLength={2000}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
      />
    </details>
  );
}

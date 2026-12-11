import { Badge } from "@/components/ui/badge";

export function BestValuePlanBadge({ isEn = false }: { isEn?: boolean }) {
  return (
    <Badge className="whitespace-nowrap border-red-300 bg-red-50 text-red-700 dark:border-red-700 dark:bg-red-950 dark:text-red-300">
      {isEn ? "Best Value" : "Tiết kiệm nhất"}
    </Badge>
  );
}

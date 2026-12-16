"use client";

import React from "react";
import { TrendingUp } from "lucide-react";
import type { SkillBandPoint } from "@/lib/progress-shared";

export interface SkillBandChartSvgProps {
  points: SkillBandPoint[];
  targetBand: number;
  skillLabel: string;
  isEn: boolean;
}

export function SkillBandChartSvg({
  points,
  targetBand,
  skillLabel,
  isEn,
}: SkillBandChartSvgProps) {
  if (points.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40">
        <TrendingUp className="mb-2 h-5 w-5 opacity-40" />
        <p>
          {isEn
            ? `No graded ${skillLabel} Band scores yet. Complete a full test or evaluation by Onie to plot your trend.`
            : `Chưa có điểm Band ${skillLabel} nào. Hoàn thành 1 đề đủ 40 câu (hoặc bài do Onie chấm) để vẽ biểu đồ xu hướng.`}
        </p>
      </div>
    );
  }

  const width = 560;
  const height = 190;
  const padL = 36;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const minDataBand = Math.min(...points.map((p) => p.band));
  const minY = Math.min(3.5, Math.max(0, Math.floor(minDataBand) - 0.5));
  const maxY = 9.0;

  const toX = (idx: number) =>
    points.length === 1
      ? padL + innerW / 2
      : padL + (idx / (points.length - 1)) * innerW;
  const toY = (band: number) => {
    const clamped = Math.max(minY, Math.min(maxY, band));
    return padT + ((maxY - clamped) / (maxY - minY)) * innerH;
  };

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${toX(idx).toFixed(1)} ${toY(pt.band).toFixed(1)}`)
    .join(" ");

  const targetY = toY(targetBand);
  const yTicks = minY < 3.5 ? [2.0, 4.0, 6.0, 8.0] : [4.0, 5.5, 7.0, 8.5];
  const labelStride = points.length > 8 ? Math.ceil(points.length / 7) : 1;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-48 w-full min-w-[360px]"
        role="img"
        aria-label={`${skillLabel} band score trend`}
      >
        {/* Horizontal grid lines */}
        {yTicks.map((tick) => {
          const y = toY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.12}
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize={10}
                fill="currentColor"
                opacity={0.55}
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Target band dashed line */}
        <line
          x1={padL}
          y1={targetY}
          x2={width - padR}
          y2={targetY}
          stroke="#f59e0b"
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />
        <text
          x={width - padR}
          y={Math.max(12, targetY - 5)}
          textAnchor="end"
          fontSize={10}
          fontWeight={600}
          fill="#d97706"
        >
          {isEn ? `Target ${targetBand.toFixed(1)}` : `Mục tiêu ${targetBand.toFixed(1)}`}
        </text>

        {/* Trend line */}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#059669"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data points */}
        {points.map((pt, idx) => {
          const cx = toX(idx);
          const cy = toY(pt.band);
          return (
            <g key={`${pt.date}-${idx}`}>
              <circle
                cx={cx}
                cy={cy}
                r={4.5}
                fill="#059669"
                stroke="#ffffff"
                strokeWidth={2}
              >
                <title>{`${pt.label} · Band ${pt.band.toFixed(1)} · ${pt.title}`}</title>
              </circle>
              <text
                x={cx}
                y={cy - 9}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill="#059669"
              >
                {pt.band.toFixed(1)}
              </text>
              {(idx % labelStride === 0 || idx === points.length - 1) && (
                <text
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize={9.5}
                  fill="currentColor"
                  opacity={0.6}
                >
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

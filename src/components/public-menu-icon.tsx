"use client";

import React from "react";
import {
  BookOpen,
  Calculator,
  Compass,
  FileText,
  Flame,
  Gift,
  GraduationCap,
  Headphones,
  HelpCircle,
  Home,
  Layers,
  Link2,
  MessageSquare,
  Mic,
  PenTool,
  Sparkles,
  Star,
  Trophy,
  Video,
  Volume2,
  Wrench,
} from "lucide-react";

const PUBLIC_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  BookOpen,
  Calculator,
  Compass,
  FileText,
  Flame,
  Gift,
  GraduationCap,
  Headphones,
  HelpCircle,
  Home,
  Layers,
  Link2,
  MessageSquare,
  Mic,
  PenTool,
  Sparkles,
  Star,
  Trophy,
  Video,
  Volume2,
  Wrench,
};

export function PublicMenuIcon({
  name,
  className = "h-4 w-4",
}: {
  name?: string;
  className?: string;
}) {
  const Icon = (name && PUBLIC_ICON_MAP[name]) || BookOpen;
  return <Icon className={className} />;
}

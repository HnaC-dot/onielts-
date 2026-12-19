export type LofiTrackId = "rainy-night" | "study-session";
export type AmbientPresetId = "rainy_night" | "study_focus" | "rain_only";

export interface LofiTrack {
  id: LofiTrackId;
  title: string;
  artist: string;
  src: string;
}

export interface AmbientPreset {
  id: AmbientPresetId;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
  rainLevel: number;
  musicLevel: number;
  trackId: LofiTrackId;
}

export interface StudyAmbientState {
  preset: AmbientPresetId;
  rainLevel: number; // 0..100
  musicLevel: number; // 0..100
  trackId: LofiTrackId;
  muted: boolean;
}

export const AMBIENT_STORAGE_KEY = "onielts_study_ambient_v2";
export const RAIN_AUDIO_SRC = "/audio/ambient/v1/relaxing-rain.mp3";

export const LOFI_TRACKS: readonly LofiTrack[] = [
  {
    id: "rainy-night",
    title: "Rainy Night",
    artist: "Alex Morgan",
    src: "/audio/ambient/v1/rainy-night.mp3",
  },
  {
    id: "study-session",
    title: "Study Session",
    artist: "Alex Morgan",
    src: "/audio/ambient/v1/study-session.mp3",
  },
] as const;

export const AMBIENT_PRESETS: readonly AmbientPreset[] = [
  {
    id: "rainy_night",
    labelVi: "Đêm mưa",
    labelEn: "Rainy night",
    descVi: "Tiếng mưa rơi êm cùng giai điệu Lofi đêm muộn.",
    descEn: "Gentle rain paired with late-night Lofi beats.",
    rainLevel: 30,
    musicLevel: 65,
    trackId: "rainy-night",
  },
  {
    id: "study_focus",
    labelVi: "Tập trung",
    labelEn: "Study focus",
    descVi: "Nhịp Lofi nhẹ nhàng, không lời giúp vào luồng học.",
    descEn: "Warm instrumental Lofi for steady concentration.",
    rainLevel: 0,
    musicLevel: 65,
    trackId: "study-session",
  },
  {
    id: "rain_only",
    labelVi: "Chỉ mưa",
    labelEn: "Rain only",
    descVi: "Tiếng mưa tự nhiên đều nhịp giúp chặn tạp âm.",
    descEn: "Natural steady rain to mask background distractions.",
    rainLevel: 55,
    musicLevel: 0,
    trackId: "rainy-night",
  },
] as const;

export const DEFAULT_AMBIENT_STATE: StudyAmbientState = {
  preset: "rainy_night",
  rainLevel: 30,
  musicLevel: 65,
  trackId: "rainy-night",
  muted: false,
};

export function clampLevel(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Perceptually smooth volume curve (0..100 -> 0..maxGain).
 * Human loudness perception is nonlinear, so exponent 1.35 gives fine control
 * in the quiet background zone (15–45) while keeping 65–100 comfortable.
 */
export function levelToGain(level: number, maxGain = 0.85): number {
  const clamped = clampLevel(level);
  if (clamped <= 0) return 0;
  return Number((Math.pow(clamped / 100, 1.35) * maxGain).toFixed(4));
}

export function getAmbientPreset(presetId: AmbientPresetId): AmbientPreset {
  return AMBIENT_PRESETS.find((item) => item.id === presetId) ?? AMBIENT_PRESETS[0];
}

export function getLofiTrackById(trackId: LofiTrackId): LofiTrack {
  return LOFI_TRACKS.find((track) => track.id === trackId) ?? LOFI_TRACKS[0];
}

export function getNextLofiTrackId(currentTrackId: LofiTrackId): LofiTrackId {
  const index = LOFI_TRACKS.findIndex((track) => track.id === currentTrackId);
  const nextIndex = index < 0 ? 0 : (index + 1) % LOFI_TRACKS.length;
  return LOFI_TRACKS[nextIndex].id;
}

export function applyAmbientPreset(presetId: AmbientPresetId): StudyAmbientState {
  const preset = getAmbientPreset(presetId);
  return {
    preset: preset.id,
    rainLevel: preset.rainLevel,
    musicLevel: preset.musicLevel,
    trackId: preset.trackId,
    muted: false,
  };
}

export function hasActiveAudioChannel(state: StudyAmbientState): boolean {
  return !state.muted && (state.rainLevel > 0 || state.musicLevel > 0);
}

export function getCollapsedAmbientBadge(
  state: StudyAmbientState,
  isPlaying: boolean,
  en: boolean
): string | null {
  if (!isPlaying || state.muted) return null;
  const rainOn = state.rainLevel > 0;
  const musicOn = state.musicLevel > 0;
  if (rainOn && musicOn) return en ? "Rain + Lofi" : "Mưa + Lofi";
  if (musicOn) return "Lofi";
  if (rainOn) return en ? "Rain" : "Mưa";
  return null;
}

export const DEFAULT_FOCUS_MINUTES = 25;
export const DEFAULT_BREAK_MINUTES = 5;
export const FOCUS_PRESET_MINUTES = [15, 25, 45, 60] as const;
export const BREAK_PRESET_MINUTES = [5, 10, 15] as const;

export function clampDurationMinutes(
  phase: "focus" | "break",
  value: number
): number {
  const fallback = phase === "break" ? DEFAULT_BREAK_MINUTES : DEFAULT_FOCUS_MINUTES;
  if (!Number.isFinite(value)) return fallback;
  const max = phase === "break" ? 60 : 180;
  return Math.max(1, Math.min(max, Math.round(value)));
}

/**
 * Honest, time-of-day companion greeting from Onie (no fake viewer counts).
 */
export function getOnieStudyGreeting(
  hour: number,
  phase: "focus" | "break",
  en: boolean,
  breakMinutes = DEFAULT_BREAK_MINUTES
): string {
  if (phase === "break") {
    const mins = clampDurationMinutes("break", breakMinutes);
    return en ? `Take ${mins}m to recharge` : `Nghỉ ${mins}p uống nước chút nhé`;
  }
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 23 || h < 5) {
    return en ? "Onie is up late with you" : "Onie thức cày cùng bạn";
  }
  if (h < 9) {
    return en ? "Fresh morning with Onie" : "Sáng sớm vào bài cùng Onie";
  }
  if (h < 12) {
    return en ? "Morning focus with Onie" : "Sáng nay cày cùng Onie nhé";
  }
  if (h < 14) {
    return en ? "Quiet midday with Onie" : "Ôn nhẹ buổi trưa cùng Onie";
  }
  if (h < 18) {
    return en ? "Afternoon focus with Onie" : "Vào guồng chiều cùng Onie";
  }
  return en ? "Evening focus with Onie" : "Tối nay cày cùng Onie nhé";
}

export function isAmbientPresetId(value: unknown): value is AmbientPresetId {
  return value === "rainy_night" || value === "study_focus" || value === "rain_only";
}

export function isLofiTrackId(value: unknown): value is LofiTrackId {
  return value === "rainy-night" || value === "study-session";
}

export function loadStoredAmbientState(): StudyAmbientState {
  if (typeof window === "undefined") return DEFAULT_AMBIENT_STATE;
  try {
    const raw = window.localStorage.getItem(AMBIENT_STORAGE_KEY);
    if (!raw) return DEFAULT_AMBIENT_STATE;
    const parsed = JSON.parse(raw) as Partial<StudyAmbientState>;
    const preset: AmbientPresetId = isAmbientPresetId(parsed.preset)
      ? parsed.preset
      : DEFAULT_AMBIENT_STATE.preset;
    const trackId: LofiTrackId = isLofiTrackId(parsed.trackId)
      ? parsed.trackId
      : getAmbientPreset(preset).trackId;
    return {
      preset,
      rainLevel:
        typeof parsed.rainLevel === "number"
          ? clampLevel(parsed.rainLevel)
          : getAmbientPreset(preset).rainLevel,
      musicLevel:
        typeof parsed.musicLevel === "number"
          ? clampLevel(parsed.musicLevel)
          : getAmbientPreset(preset).musicLevel,
      trackId,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return DEFAULT_AMBIENT_STATE;
  }
}

export function saveStoredAmbientState(state: StudyAmbientState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AMBIENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage failures
  }
}

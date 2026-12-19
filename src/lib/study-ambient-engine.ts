import {
  RAIN_AUDIO_SRC,
  getLofiTrackById,
  levelToGain,
  type LofiTrackId,
} from "./study-ambient";

export interface AmbientEngineSyncParams {
  active: boolean;
  muted: boolean;
  rainLevel: number;
  musicLevel: number;
  trackId: LofiTrackId;
}

interface AudioGraph {
  ctx: AudioContext;
  masterGain: GainNode;
  rainBusGain: GainNode;
  rainAGain: GainNode;
  rainBGain: GainNode;
  musicBusGain: GainNode;
  musicTrackGain: GainNode;
  rainConnected: boolean;
  musicConnected: boolean;
}

const RAIN_MAX_GAIN = 0.85;
const MUSIC_MAX_GAIN = 0.72;
const CROSSFADE_SECONDS = 3.0;
const CROSSFADE_TRIGGER_BUFFER_SECONDS = 3.4;

/**
 * Dual-channel streaming ambient mixer:
 * - Lazy-creates <audio> elements per active channel so zero audio bytes download
 *   until the user activates that specific channel.
 * - Rain channel uses two alternating <audio> decks with 3s crossfade near EOF so
 *   playback loops indefinitely with zero MP3 padding gap.
 * - Lofi channel streams the selected track and fires `onMusicTrackEnded` to rotate playlist.
 * - Web Audio GainNodes provide smooth fade-in/out and iOS Safari volume control,
 *   with automatic fallback to HTMLAudioElement.volume if Web Audio is unavailable.
 */
export class StudyAmbientEngine {
  private rainA: HTMLAudioElement | null = null;
  private rainB: HTMLAudioElement | null = null;
  private activeRainDeck: "A" | "B" = "A";
  private isRainCrossfading = false;
  private rainCrossfadeTimer: number | null = null;
  private rainWatchTimer: number | null = null;

  private musicAudio: HTMLAudioElement | null = null;
  private currentTrackId: LofiTrackId | null = null;
  private musicSwitchTimer: number | null = null;
  private pauseCleanupTimer: number | null = null;

  private graph: AudioGraph | null = null;
  private graphUnavailable = false;
  private disposed = false;

  private onMusicTrackEnded?: () => void;
  private onPlaybackBlocked?: () => void;

  constructor(options?: {
    onMusicTrackEnded?: () => void;
    onPlaybackBlocked?: () => void;
  }) {
    this.onMusicTrackEnded = options?.onMusicTrackEnded;
    this.onPlaybackBlocked = options?.onPlaybackBlocked;
  }

  private createAudioElement(src: string, preload: "auto" | "none" = "auto"): HTMLAudioElement {
    const el = new Audio();
    el.preload = preload;
    el.crossOrigin = "anonymous";
    el.src = src;
    return el;
  }

  private ensureAudioGraph(): AudioGraph | null {
    if (this.graph) return this.graph;
    if (this.graphUnavailable || typeof window === "undefined") return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      this.graphUnavailable = true;
      return null;
    }

    try {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      const rainBusGain = ctx.createGain();
      const rainAGain = ctx.createGain();
      const rainBGain = ctx.createGain();
      const musicBusGain = ctx.createGain();
      const musicTrackGain = ctx.createGain();

      masterGain.gain.value = 0;
      rainBusGain.gain.value = 0;
      rainAGain.gain.value = 1;
      rainBGain.gain.value = 0;
      musicBusGain.gain.value = 0;
      musicTrackGain.gain.value = 1;

      rainAGain.connect(rainBusGain);
      rainBGain.connect(rainBusGain);
      rainBusGain.connect(masterGain);

      musicTrackGain.connect(musicBusGain);
      musicBusGain.connect(masterGain);

      masterGain.connect(ctx.destination);

      this.graph = {
        ctx,
        masterGain,
        rainBusGain,
        rainAGain,
        rainBGain,
        musicBusGain,
        musicTrackGain,
        rainConnected: false,
        musicConnected: false,
      };
      return this.graph;
    } catch {
      this.graphUnavailable = true;
      return null;
    }
  }

  private ensureRainChannel(graph: AudioGraph | null): void {
    if (!this.rainA) {
      this.rainA = this.createAudioElement(RAIN_AUDIO_SRC, "auto");
      this.rainA.loop = false;
    }
    if (!this.rainB) {
      // Standby deck stays preload=none until rainA approaches loop seam (hits HTTP cache).
      this.rainB = this.createAudioElement(RAIN_AUDIO_SRC, "none");
      this.rainB.loop = false;
    }
    if (graph && !graph.rainConnected && this.rainA && this.rainB) {
      try {
        const rainASrc = graph.ctx.createMediaElementSource(this.rainA);
        const rainBSrc = graph.ctx.createMediaElementSource(this.rainB);
        rainASrc.connect(graph.rainAGain);
        rainBSrc.connect(graph.rainBGain);
        graph.rainConnected = true;
      } catch {
        this.graphUnavailable = true;
      }
    }
  }

  private ensureMusicChannel(trackId: LofiTrackId, graph: AudioGraph | null): void {
    if (!this.musicAudio) {
      const track = getLofiTrackById(trackId);
      this.musicAudio = this.createAudioElement(track.src, "auto");
      this.musicAudio.loop = false;
      this.currentTrackId = track.id;
      this.musicAudio.addEventListener("ended", this.handleMusicEnded);
    }
    if (graph && !graph.musicConnected && this.musicAudio) {
      try {
        const musicSrc = graph.ctx.createMediaElementSource(this.musicAudio);
        musicSrc.connect(graph.musicTrackGain);
        graph.musicConnected = true;
      } catch {
        this.graphUnavailable = true;
      }
    }
  }

  private handleMusicEnded = () => {
    if (this.disposed) return;
    this.onMusicTrackEnded?.();
  };

  private safePlay(audio: HTMLAudioElement): void {
    try {
      const promise = audio.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {
          if (!this.disposed) {
            this.onPlaybackBlocked?.();
          }
        });
      }
    } catch {
      this.onPlaybackBlocked?.();
    }
  }

  private clearRainTimers(): void {
    if (this.rainWatchTimer !== null) {
      window.clearInterval(this.rainWatchTimer);
      this.rainWatchTimer = null;
    }
    if (this.rainCrossfadeTimer !== null) {
      window.clearTimeout(this.rainCrossfadeTimer);
      this.rainCrossfadeTimer = null;
    }
    this.isRainCrossfading = false;
  }

  private startRainWatch(rainGainValue: number): void {
    if (this.rainWatchTimer !== null) return;
    this.rainWatchTimer = window.setInterval(() => {
      if (this.disposed || this.isRainCrossfading || !this.rainA || !this.rainB) return;
      const current = this.activeRainDeck === "A" ? this.rainA : this.rainB;
      const next = this.activeRainDeck === "A" ? this.rainB : this.rainA;
      if (current.paused) return;
      if (!Number.isFinite(current.duration) || current.duration < 10) return;

      if (current.currentTime >= current.duration - CROSSFADE_TRIGGER_BUFFER_SECONDS) {
        this.isRainCrossfading = true;
        if (next.preload === "none") {
          next.preload = "auto";
        }
        try {
          next.currentTime = 0;
        } catch {
          // ignore seek error before metadata
        }

        const graph = this.graph;
        if (graph && graph.rainConnected) {
          const now = graph.ctx.currentTime;
          const outgoingGain = this.activeRainDeck === "A" ? graph.rainAGain : graph.rainBGain;
          const incomingGain = this.activeRainDeck === "A" ? graph.rainBGain : graph.rainAGain;
          outgoingGain.gain.cancelScheduledValues(now);
          incomingGain.gain.cancelScheduledValues(now);
          outgoingGain.gain.setValueAtTime(outgoingGain.gain.value, now);
          incomingGain.gain.setValueAtTime(0, now);
          outgoingGain.gain.linearRampToValueAtTime(0, now + CROSSFADE_SECONDS);
          incomingGain.gain.linearRampToValueAtTime(1, now + CROSSFADE_SECONDS);
        } else {
          next.volume = Math.max(0, Math.min(1, rainGainValue));
        }

        this.safePlay(next);

        this.rainCrossfadeTimer = window.setTimeout(() => {
          this.rainCrossfadeTimer = null;
          if (this.disposed) return;
          current.pause();
          try {
            current.currentTime = 0;
          } catch {
            // ignore
          }
          this.activeRainDeck = this.activeRainDeck === "A" ? "B" : "A";
          this.isRainCrossfading = false;
        }, Math.round((CROSSFADE_SECONDS + 0.15) * 1000));
      }
    }, 250);
  }

  private pauseAllElements(): void {
    this.clearRainTimers();
    this.rainA?.pause();
    this.rainB?.pause();
    this.musicAudio?.pause();
  }

  public sync(params: AmbientEngineSyncParams): void {
    if (this.disposed || typeof window === "undefined") return;

    if (this.pauseCleanupTimer !== null) {
      window.clearTimeout(this.pauseCleanupTimer);
      this.pauseCleanupTimer = null;
    }

    const shouldPlayRain = params.active && !params.muted && params.rainLevel > 0;
    const shouldPlayMusic = params.active && !params.muted && params.musicLevel > 0;
    const shouldPlayAny = shouldPlayRain || shouldPlayMusic;

    // Never touch network/audio elements until playback is actually requested.
    if (!shouldPlayAny) {
      if (this.graph) {
        const now = this.graph.ctx.currentTime;
        this.graph.masterGain.gain.cancelScheduledValues(now);
        this.graph.masterGain.gain.setTargetAtTime(0, now, 0.05);
        this.pauseCleanupTimer = window.setTimeout(() => {
          this.pauseCleanupTimer = null;
          if (!this.disposed) {
            this.pauseAllElements();
          }
        }, 200);
      } else {
        this.pauseAllElements();
      }
      return;
    }

    const graph = this.ensureAudioGraph();
    if (shouldPlayRain) this.ensureRainChannel(graph);
    if (shouldPlayMusic) this.ensureMusicChannel(params.trackId, graph);

    if (graph && graph.ctx.state === "suspended") {
      void graph.ctx.resume().catch(() => {});
    }

    const targetRainGain = shouldPlayRain
      ? levelToGain(params.rainLevel, RAIN_MAX_GAIN)
      : 0;
    const targetMusicGain = shouldPlayMusic
      ? levelToGain(params.musicLevel, MUSIC_MAX_GAIN)
      : 0;

    if (graph) {
      const now = graph.ctx.currentTime;
      graph.masterGain.gain.cancelScheduledValues(now);
      graph.masterGain.gain.setTargetAtTime(1, now, 0.06);

      graph.rainBusGain.gain.cancelScheduledValues(now);
      graph.rainBusGain.gain.setTargetAtTime(targetRainGain, now, 0.045);

      graph.musicBusGain.gain.cancelScheduledValues(now);
      graph.musicBusGain.gain.setTargetAtTime(targetMusicGain, now, 0.045);
    }

    // Rain channel lifecycle
    if (shouldPlayRain && this.rainA && this.rainB) {
      const activeDeck = this.activeRainDeck === "A" ? this.rainA : this.rainB;
      if (!graph || !graph.rainConnected) {
        activeDeck.volume = Math.max(0, Math.min(1, targetRainGain));
      } else if (!this.isRainCrossfading) {
        const now = graph.ctx.currentTime;
        const activeGain = this.activeRainDeck === "A" ? graph.rainAGain : graph.rainBGain;
        const standbyGain = this.activeRainDeck === "A" ? graph.rainBGain : graph.rainAGain;
        activeGain.gain.setTargetAtTime(1, now, 0.04);
        standbyGain.gain.setTargetAtTime(0, now, 0.04);
      }
      if (activeDeck.paused) {
        this.safePlay(activeDeck);
      }
      this.startRainWatch(targetRainGain);
    } else {
      this.clearRainTimers();
      this.rainA?.pause();
      this.rainB?.pause();
    }

    // Music channel lifecycle + smooth track switching
    if (shouldPlayMusic && this.musicAudio) {
      const targetTrack = getLofiTrackById(params.trackId);
      if (!graph || !graph.musicConnected) {
        this.musicAudio.volume = Math.max(0, Math.min(1, targetMusicGain));
      }

      if (this.currentTrackId !== targetTrack.id) {
        this.currentTrackId = targetTrack.id;
        if (this.musicSwitchTimer !== null) {
          window.clearTimeout(this.musicSwitchTimer);
          this.musicSwitchTimer = null;
        }

        const audioEl = this.musicAudio;
        const switchToNewTrack = () => {
          if (this.disposed || this.currentTrackId !== targetTrack.id) return;
          audioEl.pause();
          audioEl.src = targetTrack.src;
          audioEl.load();
          this.safePlay(audioEl);
          if (this.graph && this.graph.musicConnected) {
            const t = this.graph.ctx.currentTime;
            this.graph.musicTrackGain.gain.cancelScheduledValues(t);
            this.graph.musicTrackGain.gain.setValueAtTime(0, t);
            this.graph.musicTrackGain.gain.linearRampToValueAtTime(1, t + 0.28);
          }
        };

        if (graph && graph.musicConnected && !audioEl.paused) {
          const now = graph.ctx.currentTime;
          graph.musicTrackGain.gain.cancelScheduledValues(now);
          graph.musicTrackGain.gain.setValueAtTime(graph.musicTrackGain.gain.value, now);
          graph.musicTrackGain.gain.linearRampToValueAtTime(0, now + 0.14);
          this.musicSwitchTimer = window.setTimeout(() => {
            this.musicSwitchTimer = null;
            switchToNewTrack();
          }, 150);
        } else {
          switchToNewTrack();
        }
      } else if (this.musicAudio.paused) {
        this.safePlay(this.musicAudio);
      }
    } else {
      this.musicAudio?.pause();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.clearRainTimers();
    if (this.musicSwitchTimer !== null) {
      window.clearTimeout(this.musicSwitchTimer);
      this.musicSwitchTimer = null;
    }
    if (this.pauseCleanupTimer !== null) {
      window.clearTimeout(this.pauseCleanupTimer);
      this.pauseCleanupTimer = null;
    }

    if (this.musicAudio) {
      this.musicAudio.removeEventListener("ended", this.handleMusicEnded);
      this.musicAudio.pause();
      this.musicAudio.removeAttribute("src");
      this.musicAudio.load();
      this.musicAudio = null;
    }

    for (const deck of [this.rainA, this.rainB]) {
      if (deck) {
        deck.pause();
        deck.removeAttribute("src");
        deck.load();
      }
    }
    this.rainA = null;
    this.rainB = null;

    if (this.graph) {
      void this.graph.ctx.close().catch(() => {});
      this.graph = null;
    }
  }
}

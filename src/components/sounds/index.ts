'use client';

/**
 * 宿題ノート 引き算サウンド設計（React Bits Sound Lab ベース）
 *
 * 初回ロードを軽量に保つため、シンセエンジン本体および base64 サンプル（erase）は
 * 効果音を実際に再生する瞬間まで動的 import で遅延ロードする。
 */
export type Tune = {
  volume?: number;
  pitch?: number;
  speed?: number;
  brightness?: number;
  decay?: number;
  width?: number;
  variation?: number;
};

export type AppSoundName =
  | 'cardFlip'
  | 'clasp'
  | 'unclasp'
  | 'daylight'
  | 'nightfall'
  | 'erase'
  | 'petal'
  | 'heart'
  | 'uplink'
  | 'streak'
  | 'treasure';

// 静かな学習環境でも耳障りにならない控えめバランス（マスター 0.22 基準）
const DEFAULT_TUNES: Record<AppSoundName, Tune> = {
  cardFlip: { volume: -5.5, variation: 0.08 },
  clasp: { volume: -5.5, variation: 0.05 },
  unclasp: { volume: -6, variation: 0.05 },
  daylight: { volume: -5, variation: 0.04 },
  nightfall: { volume: -5, variation: 0.04 },
  erase: { volume: -4.5, variation: 0.06 },
  petal: { volume: -6, variation: 0.08 },
  heart: { volume: -3.5 },
  uplink: { volume: -3.5 },
  streak: { volume: -2.5 },
  treasure: { volume: -2 },
};

const DEFAULT_MASTER_VOLUME = 0.22;
const SOUND_MUTED_KEY = 'homework_sound_muted';
const TEACHER_SOUND_MUTED_KEY = 'homework_sound_muted_teacher';

export type SoundRole = 'student' | 'teacher';
let activeSoundRole: SoundRole = 'student';

type SoundRuntimeModule = typeof import('./sound-runtime');
let runtimePromise: Promise<SoundRuntimeModule> | null = null;
let loadedRuntime: SoundRuntimeModule | null = null;

function loadRuntime(): Promise<SoundRuntimeModule> {
  if (!runtimePromise) {
    runtimePromise = import('./sound-runtime').then((mod) => {
      loadedRuntime = mod;
      return mod;
    });
  }
  return runtimePromise;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function setAppSoundRole(role: SoundRole) {
  activeSoundRole = role;
  const muted = getSoundMuted(role);
  loadedRuntime?.setRuntimeSoundMuted(muted);
}

export function getSoundMuted(role: SoundRole = activeSoundRole): boolean {
  if (typeof window === 'undefined') return role === 'teacher';
  try {
    if (role === 'teacher') {
      const saved = localStorage.getItem(TEACHER_SOUND_MUTED_KEY);
      // 先生はデフォルトで効果音オフ
      return saved === null ? true : saved === 'true';
    }
    return localStorage.getItem(SOUND_MUTED_KEY) === 'true';
  } catch {
    return role === 'teacher';
  }
}

export function setAppSoundMuted(muted: boolean, role: SoundRole = activeSoundRole) {
  activeSoundRole = role;
  loadedRuntime?.setRuntimeSoundMuted(muted);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(
        role === 'teacher' ? TEACHER_SOUND_MUTED_KEY : SOUND_MUTED_KEY,
        String(muted)
      );
    } catch {
      // ignore
    }
  }
}

export function syncAppSoundMuted(role: SoundRole = activeSoundRole) {
  loadedRuntime?.setRuntimeSoundMuted(getSoundMuted(role));
}

export function preloadAppSounds() {
  // モバイルの初回ロード・CPU負荷を抑えるため起動時の OfflineAudioContext 一括生成は行わない
  if (typeof window === 'undefined') return;
  syncAppSoundMuted();
}

export function playAppSound(name: AppSoundName, tune?: Tune) {
  if (typeof window === 'undefined' || prefersReducedMotion()) return;
  const muted = getSoundMuted();
  if (muted) return;
  const mergedTune: Tune = tune ? { ...DEFAULT_TUNES[name], ...tune } : DEFAULT_TUNES[name];
  void loadRuntime()
    .then((mod) =>
      mod.playAppSoundRuntime(name, mergedTune, DEFAULT_MASTER_VOLUME, getSoundMuted())
    )
    .catch(() => undefined);
}

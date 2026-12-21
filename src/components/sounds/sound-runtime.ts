'use client';

import {
  playSound,
  setSoundMuted,
  setSoundVolume,
  type Recipe,
  type Tune,
} from './react-bits-sound';
import cardFlip from './cardFlip';
import clasp from './clasp';
import unclasp from './unclasp';
import daylight from './daylight';
import nightfall from './nightfall';
import heart from './heart';
import petal from './petal';
import uplink from './uplink';
import streak from './streak';
import treasure from './treasure';
import type { AppSoundName } from './index';

const SYNTH_RECIPES: Partial<Record<AppSoundName, Recipe>> = {
  cardFlip,
  clasp,
  unclasp,
  daylight,
  nightfall,
  heart,
  petal,
  uplink,
  streak,
  treasure,
};

let erasePromise: Promise<Recipe> | null = null;

function loadEraseRecipe(): Promise<Recipe> {
  if (!erasePromise) {
    erasePromise = import('./erase').then((m) => m.default);
  }
  return erasePromise;
}

export function setRuntimeSoundMuted(muted: boolean) {
  setSoundMuted(muted);
}

export async function playAppSoundRuntime(
  name: AppSoundName,
  tune: Tune,
  masterVolume: number,
  muted: boolean
) {
  setSoundVolume(masterVolume);
  setSoundMuted(muted);
  if (muted) return;

  const recipe =
    name === 'erase' ? await loadEraseRecipe() : SYNTH_RECIPES[name];
  if (!recipe) return;

  await playSound(recipe, tune);
}

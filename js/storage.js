/**
 * Safe versioned localStorage persistence for Orbita.
 */

import { restoreWorld, serializeWorld } from './physics.js';

const STORAGE_KEY = 'orbita_save_v1';

export const BADGES = [
  { id: 'first_merge', name: 'First Fusion', desc: 'Fuse two planets', icon: '✦' },
  { id: 'tier_terra', name: 'Blue Marble', desc: 'Forge planet Earth', icon: '🌍' },
  { id: 'tier_saturn', name: 'Ring Command', desc: 'Forge planet Saturn', icon: '♄' },
  { id: 'tier_helios', name: 'Solar Flare', desc: 'Ignite Sol star', icon: '☀' },
  { id: 'supernova', name: 'Supernova', desc: 'Fuse two Sol stars', icon: '✧' },
  { id: 'combo_4', name: 'Chain Ignition', desc: 'Reach a x4 chain', icon: '⚡' },
  { id: 'score_2000', name: 'Flight Officer', desc: 'Score 2,000+ pts', icon: '★' },
  { id: 'score_7500', name: 'Mission Chief', desc: 'Score 7,500+ pts', icon: '♛' },
];

export function createDefaultData() {
  return {
    version: 1,
    settings: {
      sound: true,
      haptics: true,
    },
    stats: {
      gamesPlayed: 0,
      bestClassic: 0,
      bestComet: 0,
      totalMerges: 0,
      highestTier: 0,
      bestCombo: 0,
      supernovas: 0,
    },
    badges: {},
    activeSaves: {
      classic: null,
      comet: null,
    },
  };
}

export function loadData() {
  const defaults = createDefaultData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return defaults;
    return {
      version: 1,
      settings: {
        sound: typeof p.settings?.sound === 'boolean' ? p.settings.sound : true,
        haptics: typeof p.settings?.haptics === 'boolean' ? p.settings.haptics : true,
      },
      stats: {
        ...defaults.stats,
        ...(p.stats && typeof p.stats === 'object' ? p.stats : {}),
      },
      badges: p.badges && typeof p.badges === 'object' ? { ...p.badges } : {},
      activeSaves: {
        classic: p.activeSaves?.classic || null,
        comet: p.activeSaves?.comet || null,
      },
    };
  } catch {
    return defaults;
  }
}

export function saveData(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function saveActiveWorld(data, world) {
  if (!world) return;
  data.activeSaves[world.mode] = world.gameOver ? null : serializeWorld(world);
  saveData(data);
}

export function loadActiveWorld(data, mode) {
  return restoreWorld(data.activeSaves?.[mode]);
}

export function getBest(data, mode) {
  return mode === 'comet' ? (data.stats.bestComet || 0) : (data.stats.bestClassic || 0);
}

export function setBest(data, mode, score) {
  if (mode === 'comet') {
    if (score > (data.stats.bestComet || 0)) {
      data.stats.bestComet = score;
      return true;
    }
    return false;
  }
  if (score > (data.stats.bestClassic || 0)) {
    data.stats.bestClassic = score;
    return true;
  }
  return false;
}

export function checkBadgeUnlocks(data, info) {
  const unlocked = [];
  const grant = (id) => {
    if (!data.badges[id]) {
      data.badges[id] = Date.now();
      const b = BADGES.find((x) => x.id === id);
      if (b) unlocked.push(b);
    }
  };
  if (info.merges >= 1) grant('first_merge');
  if (info.highestTier >= 4) grant('tier_terra');
  if (info.highestTier >= 7) grant('tier_saturn');
  if (info.highestTier >= 10) grant('tier_helios');
  if (info.supernovas >= 1) grant('supernova');
  if (info.maxCombo >= 4) grant('combo_4');
  if (info.score >= 2000) grant('score_2000');
  if (info.score >= 7500) grant('score_7500');
  return unlocked;
}

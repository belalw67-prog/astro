/**
 * Orbita — Main app controller, pointer/touch/keyboard aiming,
 * fixed-timestep game loop, auto-save, sharing, and PWA install flow.
 */

import { SoundEngine } from './audio.js';
import { ORB_TIERS, getOrbDef } from './orbs.js';
import {
  DANGER_LIMIT_SEC,
  consumeEvents,
  createWorld,
  dropCurrentOrb,
  nudgeJar,
  setAimX,
  stepWorld,
  swapCurrentOrb,
} from './physics.js';
import { OrbitaRenderer, drawMiniOrb } from './renderer.js';
import {
  BADGES,
  checkBadgeUnlocks,
  createDefaultData,
  getBest,
  loadActiveWorld,
  loadData,
  saveActiveWorld,
  saveData,
  setBest,
} from './storage.js';

const $ = (id) => document.getElementById(id);

const els = {
  canvas: $('game-canvas'),
  nextCanvas: $('next-orb-canvas'),
  hudScore: $('hud-score'),
  hudBest: $('hud-best'),
  comboBadge: $('combo-badge'),
  cometBadge: $('comet-badge'),
  cometCount: $('comet-count'),
  dangerBar: $('danger-bar'),
  dangerFill: $('danger-fill'),
  evoStrip: $('evo-strip'),
  btnSwap: $('btn-swap'),
  swapCount: $('swap-count'),
  btnNudge: $('btn-nudge'),
  nudgeCount: $('nudge-count'),
  modePills: Array.from(document.querySelectorAll('.mode-pill')),
  homeModeBtns: Array.from(document.querySelectorAll('.home-mode-btn')),
  homeBest: $('home-best'),
  homeSupernovas: $('home-supernovas'),
  btnHome: $('btn-home'),
  btnPlay: $('btn-play'),
  btnRestart: $('btn-restart'),
  btnSound: $('btn-sound'),
  iconSoundOn: $('icon-sound-on'),
  iconSoundOff: $('icon-sound-off'),
  btnStats: $('btn-stats'),
  btnHomeStats: $('btn-home-stats'),
  btnGuide: $('btn-guide'),
  btnHomeGuide: $('btn-home-guide'),
  btnGetApp: $('btn-get-app'),
  btnHomeInstall: $('btn-home-install'),
  btnInstallNav: $('btn-install-nav'),
  btnInstallNow: $('btn-install-now'),
  installAlready: $('install-already'),
  installPlatforms: $('install-platforms'),
  modalHome: $('modal-home'),
  modalGameOver: $('modal-gameover'),
  modalGuide: $('modal-guide'),
  modalStats: $('modal-stats'),
  modalInstall: $('modal-install'),
  goTitle: $('go-title'),
  goNewBest: $('go-newbest'),
  goScore: $('go-score'),
  goBest: $('go-best'),
  goMerges: $('go-merges'),
  goTier: $('go-tier'),
  btnShare: $('btn-share'),
  btnPlayAgain: $('btn-play-again'),
  btnGoMenu: $('btn-go-menu'),
  stClassic: $('st-classic'),
  stComet: $('st-comet'),
  stMerges: $('st-merges'),
  stTopOrb: $('st-top-orb'),
  stCombo: $('st-combo'),
  stNovas: $('st-novas'),
  badgesGrid: $('badges-grid'),
  toggleHaptics: $('toggle-haptics'),
  btnResetStats: $('btn-reset-stats'),
  toastContainer: $('toast-container'),
  offlineStatus: $('offline-status'),
};

const sound = new SoundEngine();
const renderer = new OrbitaRenderer(els.canvas);

let data = loadData();
let selectedMode = 'classic';
let world = null;
let rafId = null;
let lastTs = 0;
let displayScore = 0;
let saveTimer = 0;
let pointerActive = false;
let passedBestThisRun = false;
let gameOverHandled = false;
let deferredInstallPrompt = null;
let heldKeyDir = 0;

function isAnyModalOpen() {
  return (
    !els.modalHome.classList.contains('hidden') ||
    !els.modalGameOver.classList.contains('hidden') ||
    !els.modalGuide.classList.contains('hidden') ||
    !els.modalStats.classList.contains('hidden') ||
    !els.modalInstall.classList.contains('hidden')
  );
}

function showToast(text, variant = '') {
  while (els.toastContainer.children.length >= 2) {
    els.toastContainer.firstChild.remove();
  }
  const el = document.createElement('div');
  el.className = `toast ${variant}`.trim();
  el.textContent = text;
  els.toastContainer.appendChild(el);
  window.setTimeout(() => el.remove(), 2650);
}

function showModal(el) {
  el.classList.remove('hidden');
}

function hideModal(el) {
  el.classList.add('hidden');
}

function closeAllModals() {
  els.modalHome.classList.add('hidden');
  els.modalGameOver.classList.add('hidden');
  els.modalGuide.classList.add('hidden');
  els.modalStats.classList.add('hidden');
  els.modalInstall.classList.add('hidden');
}

function applyAudioSettings() {
  sound.setEnabled(data.settings.sound);
  sound.setHaptics(data.settings.haptics);
  els.iconSoundOn.classList.toggle('hidden', !data.settings.sound);
  els.iconSoundOff.classList.toggle('hidden', data.settings.sound);
  els.toggleHaptics.checked = Boolean(data.settings.haptics);
}

function buildEvolutionStrip() {
  els.evoStrip.innerHTML = '';
  ORB_TIERS.forEach((tier, i) => {
    const dot = document.createElement('span');
    dot.className = 'evo-dot';
    dot.title = tier.name;
    const sz = Math.round(4.5 + i * 0.85);
    dot.style.width = `${sz}px`;
    dot.style.height = `${sz}px`;
    dot.style.background = `radial-gradient(circle at 30% 30%, ${tier.core}, ${tier.mid})`;
    dot.style.color = tier.mid;
    dot.dataset.tier = String(i);
    els.evoStrip.appendChild(dot);
  });
}

function updateEvolutionHighlight() {
  const dots = els.evoStrip.querySelectorAll('.evo-dot');
  dots.forEach((dot) => {
    const t = Number(dot.dataset.tier);
    dot.classList.toggle('current', t === world.highestTier);
  });
}

function updateHud(bump = false) {
  const best = Math.max(world.score, getBest(data, world.mode));
  els.hudBest.textContent = best.toLocaleString();
  els.hudScore.textContent = Math.round(displayScore).toLocaleString();

  if (bump) {
    els.hudScore.classList.remove('bump');
    void els.hudScore.offsetWidth;
    els.hudScore.classList.add('bump');
  }

  drawMiniOrb(els.nextCanvas, world.nextTier);

  els.swapCount.textContent = String(world.swapsLeft);
  els.btnSwap.disabled = world.swapsLeft <= 0 || world.gameOver;
  els.nudgeCount.textContent = String(world.nudgesLeft);
  els.btnNudge.disabled = world.nudgesLeft <= 0 || world.gameOver || world.orbs.length === 0;

  if (world.combo >= 2 && world.comboTimer > 0) {
    els.comboBadge.textContent = `x${world.combo} CHAIN`;
    els.comboBadge.classList.remove('hidden');
  } else {
    els.comboBadge.classList.add('hidden');
  }

  if (world.mode === 'comet') {
    els.cometBadge.classList.remove('hidden');
    els.cometCount.textContent = world.nextTier === -1 ? 'GO' : String(Math.max(0, world.dropsUntilComet));
  } else {
    els.cometBadge.classList.add('hidden');
  }

  els.modePills.forEach((pill) => {
    const active = pill.dataset.mode === world.mode;
    pill.classList.toggle('active', active);
    pill.setAttribute('aria-selected', String(active));
  });

  const dangerRatio = Math.min(1, world.dangerTimer / DANGER_LIMIT_SEC);
  els.dangerBar.classList.toggle('active', dangerRatio > 0.02);
  els.dangerFill.style.width = `${Math.round(dangerRatio * 100)}%`;

  updateEvolutionHighlight();
}

function updateHomeUi() {
  els.homeBest.textContent = getBest(data, selectedMode).toLocaleString();
  els.homeSupernovas.textContent = String(data.stats.supernovas || 0);
  els.homeModeBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.homeMode === selectedMode);
  });
}

function handleBadges(unlocked) {
  unlocked.forEach((b, i) => {
    window.setTimeout(() => {
      showToast(`Badge: ${b.icon} ${b.name}`, 'gold');
    }, i * 500);
  });
}

function handleGameOver() {
  if (gameOverHandled) return;
  gameOverHandled = true;
  sound.playGameOver();

  const prevBest = getBest(data, world.mode);
  const isNewBest = setBest(data, world.mode, world.score);
  data.stats.gamesPlayed += 1;
  data.stats.totalMerges += world.merges;
  data.stats.supernovas += world.supernovas;
  if (world.highestTier > data.stats.highestTier) data.stats.highestTier = world.highestTier;
  if (world.maxCombo > data.stats.bestCombo) data.stats.bestCombo = world.maxCombo;

  const unlocked = checkBadgeUnlocks(data, {
    merges: world.merges,
    highestTier: world.highestTier,
    supernovas: world.supernovas,
    maxCombo: world.maxCombo,
    score: world.score,
  });
  saveActiveWorld(data, world);
  saveData(data);
  handleBadges(unlocked);

  const finalBest = Math.max(prevBest, getBest(data, world.mode));
  els.goTitle.textContent = isNewBest ? 'New Record!' : world.score >= 1500 ? 'Stellar Mission!' : 'Mission Complete';
  els.goNewBest.classList.toggle('hidden', !isNewBest);
  els.goScore.textContent = world.score.toLocaleString();
  els.goBest.textContent = finalBest.toLocaleString();
  els.goMerges.textContent = String(world.merges);
  els.goTier.textContent = getOrbDef(world.highestTier).name;

  updateHomeUi();
  window.setTimeout(() => showModal(els.modalGameOver), 380);
}

function processWorldEvents() {
  const events = consumeEvents(world);
  if (events.length === 0) return;

  let bump = false;
  const prevBest = getBest(data, world.mode);

  for (const ev of events) {
    if (ev.type === 'drop') {
      sound.playDrop();
    } else if (ev.type === 'swap') {
      sound.playSwap();
    } else if (ev.type === 'nudge') {
      sound.playNudge();
    } else if (ev.type === 'collide') {
      sound.playCollide(ev.speed, ev.tier);
    } else if (ev.type === 'merge') {
      sound.playMerge(ev.tier, ev.combo);
      renderer.spawnMergeFx(ev.x, ev.y, ev.radius, ev.color, ev.points, ev.combo, ev.isWild);
      bump = true;
    } else if (ev.type === 'supernova') {
      sound.playSupernova();
      renderer.spawnSupernovaFx(ev.x, ev.y, ev.points);
      showToast('SUPERNOVA! +5,000', 'gold');
      bump = true;
    } else if (ev.type === 'discovery') {
      sound.playDiscovery();
      showToast(`Discovered: ${ev.name}`);
    } else if (ev.type === 'gameover') {
      handleGameOver();
    }
  }

  if (prevBest > 0 && world.score > prevBest && !passedBestThisRun) {
    passedBestThisRun = true;
    showToast('New Personal Best!', 'gold');
  }

  const unlocked = checkBadgeUnlocks(data, {
    merges: world.merges,
    highestTier: world.highestTier,
    supernovas: world.supernovas,
    maxCombo: world.maxCombo,
    score: world.score,
  });
  if (unlocked.length > 0) {
    saveData(data);
    handleBadges(unlocked);
  }

  if (bump) updateHud(true);
}

function startGame(mode = selectedMode, { forceNew = false, closeMenu = true } = {}) {
  selectedMode = mode === 'comet' ? 'comet' : 'classic';
  gameOverHandled = false;
  passedBestThisRun = false;
  saveTimer = 0;

  const saved = forceNew ? null : loadActiveWorld(data, selectedMode);
  world = saved || createWorld(selectedMode);
  displayScore = world.score;

  renderer.particles = [];
  renderer.rings = [];
  renderer.popups = [];
  renderer.resize();

  updateHud(false);
  updateHomeUi();
  if (closeMenu) closeAllModals();
  saveActiveWorld(data, world);
}

function loop(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000 || 0.016));
  lastTs = ts;

  const paused = isAnyModalOpen() || document.hidden;

  if (!paused && world) {
    if (heldKeyDir !== 0 && !world.gameOver) {
      setAimX(world, world.aimX + heldKeyDir * 300 * dt);
    }
    stepWorld(world, dt);
    processWorldEvents();

    // Smooth ticking score display
    if (displayScore < world.score) {
      displayScore += Math.max(1, (world.score - displayScore) * Math.min(1, dt * 14));
      if (world.score - displayScore < 1) displayScore = world.score;
    }

    // Periodic safe auto-save every 2.5s
    saveTimer += dt;
    if (saveTimer >= 2.5 && !world.gameOver) {
      saveTimer = 0;
      saveActiveWorld(data, world);
    }

    updateHud(false);
  }

  renderer.updateFx(dt);
  if (world) {
    renderer.render(world, !isAnyModalOpen());
  }
  rafId = requestAnimationFrame(loop);
}

// Pointer / Touch Aim & Drop
function onCanvasPointerDown(e) {
  if (!world || world.gameOver || isAnyModalOpen()) return;
  sound.unlock();
  pointerActive = true;
  setAimX(world, renderer.clientToJarX(e.clientX));
  els.canvas.setPointerCapture?.(e.pointerId);
}

function onCanvasPointerMove(e) {
  if (!world || world.gameOver || isAnyModalOpen()) return;
  if (e.pointerType === 'mouse' || pointerActive) {
    setAimX(world, renderer.clientToJarX(e.clientX));
  }
}

function onCanvasPointerUp(e) {
  if (!pointerActive) return;
  pointerActive = false;
  if (!world || world.gameOver || isAnyModalOpen()) return;
  setAimX(world, renderer.clientToJarX(e.clientX));
  dropCurrentOrb(world);
  processWorldEvents();
  updateHud(false);
  saveActiveWorld(data, world);
}

function onCanvasPointerCancel() {
  pointerActive = false;
}

// Keyboard controls
function onKeyDown(e) {
  if (e.key === 'Escape') {
    if (isAnyModalOpen() && els.modalHome.classList.contains('hidden') && els.modalGameOver.classList.contains('hidden')) {
      closeAllModals();
    }
    return;
  }
  if (isAnyModalOpen() || !world) {
    if (e.key === 'Enter' && !els.modalHome.classList.contains('hidden')) {
      startGame(selectedMode);
    }
    return;
  }

  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') heldKeyDir = -1;
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') heldKeyDir = 1;
  else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') {
    e.preventDefault();
    sound.unlock();
    dropCurrentOrb(world);
    processWorldEvents();
    updateHud(false);
  } else if (e.key === 's' || e.key === 'S') {
    swapCurrentOrb(world);
    processWorldEvents();
    updateHud(false);
  } else if (e.key === 'q' || e.key === 'Q') {
    nudgeJar(world);
    processWorldEvents();
    updateHud(false);
  } else if (e.key === 'r' || e.key === 'R') {
    startGame(world.mode, { forceNew: true });
  }
}

function onKeyUp(e) {
  if ((e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') && heldKeyDir === -1) heldKeyDir = 0;
  if ((e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') && heldKeyDir === 1) heldKeyDir = 0;
}

// Stats & Share
function renderStats() {
  els.stClassic.textContent = (data.stats.bestClassic || 0).toLocaleString();
  els.stComet.textContent = (data.stats.bestComet || 0).toLocaleString();
  els.stMerges.textContent = (data.stats.totalMerges || 0).toLocaleString();
  els.stTopOrb.textContent = getOrbDef(data.stats.highestTier || 0).name;
  els.stCombo.textContent = `x${data.stats.bestCombo || 0}`;
  els.stNovas.textContent = String(data.stats.supernovas || 0);

  els.badgesGrid.innerHTML = '';
  for (const b of BADGES) {
    const unlocked = Boolean(data.badges[b.id]);
    const el = document.createElement('div');
    el.className = `badge-item${unlocked ? ' unlocked' : ''}`;
    el.innerHTML = `
      <span class="b-ico" aria-hidden="true">${b.icon}</span>
      <div>
        <div class="b-name">${b.name}</div>
        <div class="b-desc">${b.desc}</div>
      </div>
    `;
    els.badgesGrid.appendChild(el);
  }
}

async function shareScore() {
  const topName = getOrbDef(world.highestTier).name;
  const label = world.mode === 'comet' ? 'ASTRO Comet' : 'ASTRO Orbit';
  const text = `${label}\nScore: ${world.score.toLocaleString()}  |  Fusions: ${world.merges}  |  Top World: ${topName}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: 'ASTRO', text });
      return;
    }
  } catch {
    // fallback
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Score copied to clipboard!');
  } catch {
    showToast('Screenshot your score to share!');
  }
}

// PWA Install & Service Worker
function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function updateInstallUi() {
  const standalone = isStandalone();
  els.installAlready.classList.toggle('hidden', !standalone);
  els.installPlatforms.classList.toggle('hidden', standalone);
  els.btnInstallNow.classList.toggle('hidden', !deferredInstallPrompt || standalone);
  els.btnInstallNav.classList.toggle('hidden', !deferredInstallPrompt || standalone);
  if (standalone) {
    els.btnHomeInstall.querySelector('.mp-val').textContent = 'Installed';
  }
}

async function triggerInstall() {
  if (!deferredInstallPrompt) {
    showModal(els.modalInstall);
    return;
  }
  deferredInstallPrompt.prompt();
  const res = await deferredInstallPrompt.userChoice.catch(() => null);
  deferredInstallPrompt = null;
  updateInstallUi();
  if (res && res.outcome === 'accepted') {
    hideModal(els.modalInstall);
    showToast('ASTRO installed!');
  }
}

function registerSw() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker
      .register('./sw.js')
      .then(() => { els.offlineStatus.textContent = 'Offline Ready'; })
      .catch(() => { els.offlineStatus.textContent = 'Web Ready'; });
  }
}

function bindEvents() {
  els.canvas.addEventListener('pointerdown', onCanvasPointerDown);
  window.addEventListener('pointermove', onCanvasPointerMove, { passive: true });
  window.addEventListener('pointerup', onCanvasPointerUp);
  window.addEventListener('pointercancel', onCanvasPointerCancel);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', () => renderer.resize(), { passive: true });

  els.btnHome.addEventListener('click', () => {
    sound.playClick();
    selectedMode = world.mode;
    updateHomeUi();
    showModal(els.modalHome);
  });

  els.modePills.forEach((pill) => {
    pill.addEventListener('click', () => {
      sound.playClick();
      const m = pill.dataset.mode;
      if (world && world.mode === m && !world.gameOver) return;
      startGame(m);
    });
  });

  els.homeModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playClick();
      selectedMode = btn.dataset.homeMode;
      updateHomeUi();
    });
  });

  els.btnPlay.addEventListener('click', () => {
    sound.playClick();
    startGame(selectedMode);
  });

  els.btnRestart.addEventListener('click', () => {
    sound.playClick();
    startGame(world.mode, { forceNew: true });
  });

  els.btnSwap.addEventListener('click', () => {
    sound.unlock();
    if (swapCurrentOrb(world)) {
      processWorldEvents();
      updateHud(false);
    }
  });

  els.btnNudge.addEventListener('click', () => {
    sound.unlock();
    if (nudgeJar(world)) {
      processWorldEvents();
      updateHud(false);
    }
  });

  els.btnSound.addEventListener('click', () => {
    data.settings.sound = !data.settings.sound;
    applyAudioSettings();
    saveData(data);
    if (data.settings.sound) sound.playClick();
  });

  els.toggleHaptics.addEventListener('change', () => {
    data.settings.haptics = els.toggleHaptics.checked;
    applyAudioSettings();
    saveData(data);
  });

  const openStats = () => {
    sound.playClick();
    renderStats();
    showModal(els.modalStats);
  };
  els.btnStats.addEventListener('click', openStats);
  els.btnHomeStats.addEventListener('click', openStats);

  const openGuide = () => { sound.playClick(); showModal(els.modalGuide); };
  els.btnGuide.addEventListener('click', openGuide);
  els.btnHomeGuide.addEventListener('click', openGuide);

  const openInstall = () => {
    sound.playClick();
    updateInstallUi();
    showModal(els.modalInstall);
  };
  els.btnGetApp.addEventListener('click', openInstall);
  els.btnHomeInstall.addEventListener('click', openInstall);
  els.btnInstallNav.addEventListener('click', triggerInstall);
  els.btnInstallNow.addEventListener('click', triggerInstall);

  els.btnShare.addEventListener('click', shareScore);
  els.btnPlayAgain.addEventListener('click', () => {
    sound.playClick();
    startGame(world.mode, { forceNew: true });
  });
  els.btnGoMenu.addEventListener('click', () => {
    sound.playClick();
    hideModal(els.modalGameOver);
    updateHomeUi();
    showModal(els.modalHome);
  });

  els.btnResetStats.addEventListener('click', () => {
    const keep = { ...data.settings };
    data = createDefaultData();
    data.settings = keep;
    saveData(data);
    renderStats();
    updateHomeUi();
    updateHud(false);
    showToast('Stats cleared');
  });

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playClick();
      hideModal($(btn.dataset.close));
    });
  });

  [els.modalGuide, els.modalStats, els.modalInstall].forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) hideModal(m); });
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    updateInstallUi();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    updateInstallUi();
  });
}

function init() {
  buildEvolutionStrip();
  applyAudioSettings();
  bindEvents();
  startGame('classic', { forceNew: false, closeMenu: false });
  showModal(els.modalHome);
  updateInstallUi();
  registerSw();
  lastTs = performance.now();
  rafId = requestAnimationFrame(loop);
}

init();

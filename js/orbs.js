/**
 * Retro-NASA / Kurzgesagt illustrated planet tier definitions for Astro.
 * Preserves exact physics radii, points, and exports so all physics tests stay green.
 */

export const JAR_WIDTH = 420;
export const JAR_HEIGHT = 560;
export const DANGER_Y = 104;
export const DROP_Y = 48;
export const WILD_TIER = -1; // Golden Comet wild merge

export const ORB_TIERS = [
  {
    tier: 0,
    name: 'Pluto',
    radius: 16,
    points: 2,
    core: '#f3ece4',
    mid: '#c4b6ab',
    edge: '#7c6e69',
    glow: 'rgba(243, 236, 228, 0.25)',
    style: 'pluto',
  },
  {
    tier: 1,
    name: 'Mercury',
    radius: 21,
    points: 6,
    core: '#e2e6f0',
    mid: '#9aa4ba',
    edge: '#56617a',
    glow: 'rgba(154, 164, 186, 0.25)',
    style: 'mercury',
  },
  {
    tier: 2,
    name: 'Mars',
    radius: 27,
    points: 14,
    core: '#ffa178',
    mid: '#e05836',
    edge: '#9c2d17',
    glow: 'rgba(224, 88, 54, 0.32)',
    style: 'mars',
  },
  {
    tier: 3,
    name: 'Venus',
    radius: 34,
    points: 28,
    core: '#fff0bd',
    mid: '#e6b85c',
    edge: '#ad7821',
    glow: 'rgba(230, 184, 92, 0.28)',
    style: 'venus',
  },
  {
    tier: 4,
    name: 'Earth',
    radius: 42,
    points: 52,
    core: '#78d8ff',
    mid: '#2889e6',
    edge: '#164b99',
    glow: 'rgba(40, 137, 230, 0.32)',
    style: 'earth',
  },
  {
    tier: 5,
    name: 'Neptune',
    radius: 50,
    points: 92,
    core: '#6bf0e8',
    mid: '#1c9eb8',
    edge: '#0d4e78',
    glow: 'rgba(28, 158, 184, 0.32)',
    style: 'neptune',
  },
  {
    tier: 6,
    name: 'Uranus',
    radius: 59,
    points: 150,
    core: '#d1fff7',
    mid: '#6fd4ca',
    edge: '#2e888a',
    glow: 'rgba(111, 212, 202, 0.32)',
    style: 'uranus',
  },
  {
    tier: 7,
    name: 'Saturn',
    radius: 68,
    points: 240,
    core: '#fff2cc',
    mid: '#e8b366',
    edge: '#a86c25',
    glow: 'rgba(232, 179, 102, 0.36)',
    style: 'saturn',
  },
  {
    tier: 8,
    name: 'Jupiter',
    radius: 78,
    points: 380,
    core: '#ffe4c4',
    mid: '#d97648',
    edge: '#8f3a1c',
    glow: 'rgba(217, 118, 72, 0.36)',
    style: 'jupiter',
  },
  {
    tier: 9,
    name: 'Pulsar',
    radius: 88,
    points: 600,
    core: '#ffd1f3',
    mid: '#c94be0',
    edge: '#651e96',
    glow: 'rgba(201, 75, 224, 0.42)',
    style: 'pulsar',
  },
  {
    tier: 10,
    name: 'Sol',
    radius: 98,
    points: 1000,
    core: '#fffce0',
    mid: '#ffbe2e',
    edge: '#e85a1c',
    glow: 'rgba(255, 190, 46, 0.55)',
    style: 'sun',
  },
];

export const MAX_TIER = ORB_TIERS.length - 1;
export const DROP_POOL_MAX_TIER = 4;

export function getOrbDef(tier) {
  if (tier === WILD_TIER) {
    return {
      tier: WILD_TIER,
      name: 'Comet',
      radius: 22,
      points: 80,
      core: '#fffce8',
      mid: '#52f0ff',
      edge: '#ff6242',
      glow: 'rgba(82, 240, 255, 0.5)',
      style: 'comet',
    };
  }
  const safe = Math.max(0, Math.min(MAX_TIER, tier));
  return ORB_TIERS[safe];
}

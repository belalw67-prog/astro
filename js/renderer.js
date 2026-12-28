/**
 * HiDPI Canvas 2D renderer for Astro — Retro-NASA / Kurzgesagt Space Bay.
 * Bold flat-shaded poster planets, crisp blueprint grid, Apollo containment ticks,
 * chunky tilted rings, Earth continents, Mars polar cap, Jupiter Great Red Spot,
 * and radiant Solar corona.
 */

import { DROP_Y, JAR_HEIGHT, JAR_WIDTH, ORB_TIERS, WILD_TIER, getOrbDef } from './orbs.js';
import { DANGER_LIMIT_SEC, computeDropGuideY } from './physics.js';

export class OrbitaRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.stars = Array.from({ length: 34 }, (_, i) => ({
      x: ((i * 79 + 19) % 100) / 100,
      y: ((i * 53 + 13) % 100) / 100,
      r: i % 6 === 0 ? 2.1 : 1.0 + (i % 3) * 0.35,
      cross: i % 7 === 0,
      phase: i * 1.4,
      speed: 0.7 + (i % 4) * 0.25,
    }));
    this.scale = 1;
    this.time = 0;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(100, rect.width || JAR_WIDTH);
    const h = Math.max(100, rect.height || JAR_HEIGHT);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.scale = w / JAR_WIDTH;
    this.ctx.setTransform(dpr * this.scale, 0, 0, dpr * (h / JAR_HEIGHT), 0, 0);
  }

  clientToJarX(clientX) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0) return JAR_WIDTH / 2;
    return ((clientX - rect.left) / rect.width) * JAR_WIDTH;
  }

  spawnMergeFx(x, y, radius, color, points, combo, isWild = false) {
    const count = isWild ? 22 : Math.min(20, 8 + Math.round(radius * 0.16));
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 80 + Math.random() * (160 + radius * 1.5);
      this.particles.push({
        x: x + Math.cos(angle) * radius * 0.2,
        y: y + Math.sin(angle) * radius * 0.2,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        r: 2.8 + Math.random() * 4,
        rot: Math.random() * Math.PI,
        shape: i % 3 === 0 ? 'diamond' : 'dot',
        color: i % 3 === 0 ? '#fff6e0' : isWild ? (i % 2 === 0 ? '#52f0ff' : '#ff6242') : color,
        life: 0,
        maxLife: 0.46 + Math.random() * 0.28,
      });
    }
    this.rings.push({
      x,
      y,
      r: radius * 0.5,
      maxR: radius * 1.9,
      color: isWild ? '#52f0ff' : '#fff0cc',
      life: 0,
      maxLife: 0.38,
      width: 3,
      dashed: true,
    });
    this.popups.push({
      x: Math.max(60, Math.min(JAR_WIDTH - 60, x)),
      y: Math.max(64, y - radius * 0.5),
      text: combo >= 2 ? `+${points}  x${combo}` : `+${points}`,
      color: combo >= 2 ? '#ffbe2e' : '#fff7e8',
      size: combo >= 2 ? 19 : 16,
      life: 0,
      maxLife: 0.88,
    });
  }

  spawnSupernovaFx(x, y, points) {
    for (let i = 0; i < 56; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 120 + Math.random() * 320;
      const def = ORB_TIERS[i % ORB_TIERS.length];
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        r: 3.5 + Math.random() * 4.5,
        rot: Math.random() * Math.PI,
        shape: i % 2 === 0 ? 'diamond' : 'dot',
        color: i % 4 === 0 ? '#fffce0' : def.mid,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.45,
      });
    }
    this.rings.push({ x, y, r: 24, maxR: 265, color: '#ffbe2e', life: 0, maxLife: 0.7, width: 5, dashed: false });
    this.rings.push({ x, y, r: 14, maxR: 205, color: '#ff6242', life: 0, maxLife: 0.55, width: 3.5, dashed: true });
    this.popups.push({
      x: Math.max(94, Math.min(JAR_WIDTH - 94, x)),
      y: Math.max(120, y),
      text: `SUPERNOVA! +${points.toLocaleString()}`,
      color: '#ffbe2e',
      size: 21,
      life: 0,
      maxLife: 1.4,
    });
  }

  updateFx(dt) {
    this.time += dt;
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vx *= 0.965;
      p.vy *= 0.965;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) this.rings.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.life += dt;
      if (pop.life >= pop.maxLife) this.popups.splice(i, 1);
    }
  }

  drawPlanetArt(ctx, def, r, angle, time) {
    ctx.save();
    ctx.rotate(angle);

    switch (def.style) {
      case 'pluto': {
        // Iconic pale cream heart patch
        ctx.fillStyle = '#fff5e6';
        ctx.beginPath();
        ctx.ellipse(-r * 0.16, r * 0.16, r * 0.34, r * 0.42, -0.3, 0, Math.PI * 2);
        ctx.ellipse(r * 0.14, r * 0.18, r * 0.28, r * 0.36, 0.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'mercury': {
        ctx.fillStyle = 'rgba(62, 72, 96, 0.36)';
        [[-0.36, -0.22, 0.22], [0.28, 0.26, 0.25], [0.35, -0.32, 0.15], [-0.15, 0.46, 0.16]].forEach(([cx, cy, cr]) => {
          ctx.beginPath(); ctx.arc(cx * r, cy * r, cr * r, 0, Math.PI * 2); ctx.fill();
        });
        break;
      }
      case 'mars': {
        // White polar ice cap
        ctx.fillStyle = '#fff6ea';
        ctx.beginPath(); ctx.ellipse(0, -r * 0.86, r * 0.56, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
        // Bold terracotta surface bands
        ctx.fillStyle = 'rgba(130, 32, 16, 0.34)';
        ctx.beginPath(); ctx.ellipse(-r * 0.28, r * 0.15, r * 0.55, r * 0.18, -0.18, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(r * 0.32, -r * 0.16, r * 0.36, r * 0.14, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.22, r * 0.45, r * 0.17, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'venus': {
        ctx.fillStyle = 'rgba(255, 248, 214, 0.52)';
        ctx.fillRect(-r, -r * 0.46, r * 2, r * 0.22);
        ctx.fillRect(-r, r * 0.08, r * 2, r * 0.24);
        ctx.fillStyle = 'rgba(168, 108, 22, 0.26)';
        ctx.fillRect(-r, -r * 0.16, r * 2, r * 0.16);
        ctx.fillRect(-r, r * 0.42, r * 2, r * 0.2);
        break;
      }
      case 'earth': {
        // Bold stylized Kurzgesagt continents
        ctx.fillStyle = '#4ad182';
        ctx.beginPath(); ctx.ellipse(-r * 0.32, -r * 0.18, r * 0.42, r * 0.26, -0.35, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(-r * 0.1, r * 0.36, r * 0.24, r * 0.32, 0.22, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(r * 0.45, r * 0.06, r * 0.32, r * 0.22, 0.4, 0, Math.PI * 2); ctx.fill();
        // Crisp cloud stripes
        ctx.fillStyle = 'rgba(255, 252, 242, 0.72)';
        ctx.beginPath(); ctx.roundRect(-r * 0.68, -r * 0.52, r * 0.85, r * 0.14, r * 0.07); ctx.fill();
        ctx.beginPath(); ctx.roundRect(r * 0.02, r * 0.4, r * 0.72, r * 0.13, r * 0.07); ctx.fill();
        break;
      }
      case 'neptune': {
        ctx.fillStyle = 'rgba(130, 255, 248, 0.28)';
        ctx.fillRect(-r, -r * 0.5, r * 2, r * 0.18);
        ctx.fillRect(-r, r * 0.22, r * 2, r * 0.16);
        ctx.fillStyle = '#0c3b61';
        ctx.beginPath(); ctx.ellipse(-r * 0.22, -r * 0.06, r * 0.28, r * 0.15, 0, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'uranus': {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.fillRect(-r, -r * 0.22, r * 2, r * 0.16);
        ctx.fillRect(-r, r * 0.26, r * 2, r * 0.12);
        break;
      }
      case 'saturn': {
        // Bold warm vintage poster stripes
        ctx.fillStyle = '#fff0cc';
        ctx.fillRect(-r, -r * 0.52, r * 2, r * 0.2);
        ctx.fillStyle = '#c47b35';
        ctx.fillRect(-r, -r * 0.18, r * 2, r * 0.18);
        ctx.fillStyle = '#ffdf9e';
        ctx.fillRect(-r, r * 0.14, r * 2, r * 0.16);
        ctx.fillStyle = '#9e5c21';
        ctx.fillRect(-r, r * 0.44, r * 2, r * 0.2);
        break;
      }
      case 'jupiter': {
        // Crisp mid-century stripes + Great Red Spot
        ctx.fillStyle = '#fff0d6';
        ctx.fillRect(-r, -r * 0.62, r * 2, r * 0.22);
        ctx.fillStyle = '#9e3a1f';
        ctx.fillRect(-r, -r * 0.28, r * 2, r * 0.16);
        ctx.fillStyle = '#ffd7ad';
        ctx.fillRect(-r, 0, r * 2, r * 0.2);
        ctx.fillStyle = '#852f1b';
        ctx.fillRect(-r, r * 0.34, r * 2, r * 0.18);
        ctx.fillStyle = '#ff5436';
        ctx.strokeStyle = '#ffd6b0';
        ctx.lineWidth = Math.max(2, r * 0.045);
        ctx.beginPath(); ctx.ellipse(r * 0.28, r * 0.12, r * 0.24, r * 0.14, -0.05, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        break;
      }
      case 'pulsar': {
        ctx.rotate(time * 0.55);
        ctx.strokeStyle = 'rgba(255, 224, 250, 0.55)';
        ctx.lineWidth = r * 0.08;
        ctx.setLineDash([r * 0.24, r * 0.18]);
        ctx.beginPath(); ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fff2fc';
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const rad = i % 2 === 0 ? r * 0.44 : r * 0.18;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'sun': {
        // Bold geometric solar corona bands
        ctx.rotate(time * 0.28);
        ctx.fillStyle = 'rgba(255, 252, 210, 0.45)';
        for (let i = 0; i < 12; i += 1) {
          ctx.rotate(Math.PI / 6);
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.12);
          ctx.lineTo(r * 0.86, 0);
          ctx.lineTo(0, r * 0.12);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#fffce0';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2); ctx.fill();
        break;
      }
      default:
        break;
    }

    ctx.restore();
  }

  drawOrb(ctx, tier, x, y, r, angle = 0, options = {}) {
    const def = getOrbDef(tier);
    const { isDanger = false, flash = 0, previewAlpha = 1, time = this.time } = options;

    ctx.save();
    ctx.globalAlpha = previewAlpha;
    ctx.translate(x, y);

    if (tier === WILD_TIER) {
      // Crisp Retro-NASA Halley Comet star
      ctx.save();
      ctx.rotate(time * 1.1);
      const outer = r * 1.06;
      const inner = r * 0.46;
      ctx.fillStyle = '#52f0ff';
      ctx.strokeStyle = '#fff7e6';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const rad = i % 2 === 0 ? outer : inner;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ff6242';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffce8';
      ctx.beginPath();
      ctx.arc(-r * 0.08, -r * 0.08, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
      return;
    }

    // Warm subtle ring aura behind Uranus / Saturn / Sol
    if (def.style === 'saturn') {
      ctx.save();
      ctx.rotate(angle * 0.18 - 0.3);
      ctx.strokeStyle = '#9c5a20';
      ctx.lineWidth = Math.max(8, r * 0.19);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.96, r * 0.25, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fff0c4';
      ctx.lineWidth = Math.max(4, r * 0.09);
      ctx.stroke();
      ctx.restore();
    }

    // Planet sphere base (bold poster shading, sharp crescent shadow)
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.32, r * 0.1, 0, 0, r);
    grad.addColorStop(0, def.core);
    grad.addColorStop(0.6, def.mid);
    grad.addColorStop(1, def.edge);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Clipped illustration details
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r - 1, 0, Math.PI * 2);
    ctx.clip();

    this.drawPlanetArt(ctx, def, r, angle, time);

    // Stylized bottom-right retro terminator shadow crescent
    ctx.fillStyle = 'rgba(18, 16, 42, 0.24)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.02, 0, Math.PI * 2);
    ctx.arc(-r * 0.28, -r * 0.26, r * 0.96, 0, Math.PI * 2, true);
    ctx.fill();

    // Crisp flat highlight pill
    ctx.fillStyle = 'rgba(255, 252, 240, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.38, -r * 0.42, r * 0.28, r * 0.12, -0.68, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Front half of chunky Saturn / Uranus rings
    if (def.style === 'saturn') {
      ctx.save();
      ctx.rotate(angle * 0.18 - 0.3);
      ctx.strokeStyle = '#ff6242';
      ctx.lineWidth = Math.max(7, r * 0.16);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.96, r * 0.25, 0, 0, Math.PI);
      ctx.stroke();
      ctx.strokeStyle = '#fff3cf';
      ctx.lineWidth = Math.max(3, r * 0.075);
      ctx.stroke();
      ctx.restore();
    } else if (def.style === 'uranus') {
      ctx.save();
      ctx.rotate(angle * 0.2 + 0.55);
      ctx.strokeStyle = 'rgba(245, 255, 252, 0.72)';
      ctx.lineWidth = Math.max(3, r * 0.06);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.94, r * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (def.style === 'sun') {
      ctx.save();
      ctx.rotate(time * 0.3);
      ctx.strokeStyle = '#fff7c4';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp poster rim outline
    ctx.strokeStyle = isDanger ? '#ff3d3d' : 'rgba(255, 246, 228, 0.42)';
    ctx.lineWidth = isDanger ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.7, 0, Math.PI * 2);
    ctx.stroke();

    if (flash > 0.01) {
      ctx.fillStyle = `rgba(255, 250, 232, ${flash * 0.6})`;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  render(world, showAim = true) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, JAR_WIDTH, JAR_HEIGHT);

    let sx = 0;
    let sy = 0;
    if (world.shakeTime > 0) {
      const mag = world.shakeTime * 11;
      sx = (Math.random() - 0.5) * mag;
      sy = (Math.random() - 0.5) * mag;
    }

    ctx.save();
    ctx.translate(sx, sy);

    // Subtle vintage blueprint orbital grid lines
    ctx.strokeStyle = 'rgba(255, 236, 204, 0.055)';
    ctx.lineWidth = 1;
    for (let x = 70; x < JAR_WIDTH; x += 70) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, JAR_HEIGHT); ctx.stroke();
    }
    for (let y = 70; y < JAR_HEIGHT; y += 70) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(JAR_WIDTH, y); ctx.stroke();
    }

    // Subtle engraved Apollo containment scale ticks along both side walls
    ctx.strokeStyle = 'rgba(255, 220, 168, 0.22)';
    ctx.lineWidth = 1.25;
    for (let y = 130; y < JAR_HEIGHT - 20; y += 28) {
      const len = (y - 130) % 84 === 0 ? 10 : 5;
      ctx.beginPath();
      ctx.moveTo(0, y); ctx.lineTo(len, y);
      ctx.moveTo(JAR_WIDTH, y); ctx.lineTo(JAR_WIDTH - len, y);
      ctx.stroke();
    }

    // Crisp retro poster stars (dots & 4-point diamond stars)
    for (const st of this.stars) {
      const tw = 0.28 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * st.speed + st.phase));
      const px = st.x * JAR_WIDTH;
      const py = st.y * JAR_HEIGHT;
      ctx.fillStyle = `rgba(255, 240, 214, ${tw})`;
      if (st.cross) {
        const s = st.r * 2.1;
        ctx.beginPath();
        ctx.moveTo(px, py - s);
        ctx.lineTo(px + s * 0.35, py - s * 0.35);
        ctx.lineTo(px + s, py);
        ctx.lineTo(px + s * 0.35, py + s * 0.35);
        ctx.lineTo(px, py + s);
        ctx.lineTo(px - s * 0.35, py + s * 0.35);
        ctx.lineTo(px - s, py);
        ctx.lineTo(px - s * 0.35, py - s * 0.35);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle stencil label at bottom corners of chamber
    ctx.fillStyle = 'rgba(255, 224, 178, 0.22)';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('BAY-01 // ORBITAL', 16, JAR_HEIGHT - 14);

    // Danger line (crisp amber/vermilion hatch marker)
    const dangerRatio = Math.min(1, world.dangerTimer / DANGER_LIMIT_SEC);
    ctx.save();
    if (dangerRatio > 0.02) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 12);
      ctx.strokeStyle = `rgba(255, 98, 66, ${0.55 + pulse * 0.4})`;
      ctx.lineWidth = 2.4;
      const wash = ctx.createLinearGradient(0, 0, 0, world.dangerY);
      wash.addColorStop(0, `rgba(255, 98, 66, ${0.24 * dangerRatio})`);
      wash.addColorStop(1, 'rgba(255, 98, 66, 0)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, JAR_WIDTH, world.dangerY);
    } else {
      ctx.strokeStyle = 'rgba(255, 198, 128, 0.28)';
      ctx.lineWidth = 1.4;
    }
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(14, world.dangerY);
    ctx.lineTo(JAR_WIDTH - 14, world.dangerY);
    ctx.stroke();
    ctx.restore();

    // Aim trajectory guide + drop reticle
    if (showAim && !world.gameOver && world.dropCooldown <= 0.14) {
      const guideY = computeDropGuideY(world, world.aimX, world.currentTier);
      const curDef = getOrbDef(world.currentTier);
      const readyAlpha = world.dropCooldown > 0 ? 0.52 : 1;

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 190, 92, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(world.aimX, DROP_Y + curDef.radius * 0.8);
      ctx.lineTo(world.aimX, guideY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Reticle target ring
      ctx.strokeStyle = 'rgba(255, 240, 204, 0.26)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(world.aimX, guideY, curDef.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      this.drawOrb(ctx, world.currentTier, world.aimX, DROP_Y, curDef.radius, 0, {
        previewAlpha: readyAlpha,
      });
    }

    const dangerSet = new Set(world.dangerOrbIds);
    for (const orb of world.orbs) {
      this.drawOrb(ctx, orb.tier, orb.x, orb.y, orb.r * orb.scale, orb.angle, {
        isDanger: dangerSet.has(orb.id),
        flash: orb.mergeFlash,
      });
    }

    // Shockwave rings
    for (const ring of this.rings) {
      const p = ring.life / ring.maxLife;
      const eased = 1 - (1 - p) * (1 - p);
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.78;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(0.8, ring.width * (1 - p));
      if (ring.dashed) ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r + (ring.maxR - ring.r) * eased, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp poster diamond & dot particles
    for (const pt of this.particles) {
      const p = pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = 1 - p * p;
      ctx.translate(pt.x, pt.y);
      ctx.fillStyle = pt.color;
      if (pt.shape === 'diamond') {
        ctx.rotate(pt.rot);
        const s = pt.r * (1 - p * 0.4);
        ctx.beginPath();
        ctx.moveTo(0, -s); ctx.lineTo(s * 0.65, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.65, 0);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, pt.r * (1 - p * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Telemetry score callouts
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of this.popups) {
      const p = pop.life / pop.maxLife;
      const alpha = p < 0.14 ? p / 0.14 : 1 - Math.pow((p - 0.14) / 0.86, 2);
      const y = pop.y - p * 40;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${pop.size}px "Space Grotesk", sans-serif`;
      ctx.fillStyle = '#121024';
      ctx.fillText(pop.text, pop.x + 1.5, y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, y);
      ctx.restore();
    }

    ctx.restore();
  }
}

export function drawMiniOrb(canvas, tier) {
  if (!canvas) return;
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const def = getOrbDef(tier);
  const r = size * 0.34;
  const cx = size / 2;
  const cy = size / 2;

  ctx.save();
  ctx.translate(cx, cy);

  if (tier === WILD_TIER) {
    ctx.fillStyle = '#52f0ff';
    ctx.strokeStyle = '#fff7e6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const rad = i % 2 === 0 ? r * 1.1 : r * 0.48;
      const a = (i * Math.PI) / 4;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  const g = ctx.createRadialGradient(-r * 0.28, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, def.core);
  g.addColorStop(0.6, def.mid);
  g.addColorStop(1, def.edge);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();

  if (def.style === 'earth') {
    ctx.fillStyle = '#4ad182';
    ctx.beginPath(); ctx.arc(-r * 0.22, -r * 0.12, r * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.3, r * 0.22, r * 0.26, 0, Math.PI * 2); ctx.fill();
  } else if (def.style === 'mars') {
    ctx.fillStyle = '#fff6ea';
    ctx.beginPath(); ctx.ellipse(0, -r * 0.8, r * 0.5, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  } else if (def.style === 'saturn') {
    ctx.strokeStyle = '#ff6242';
    ctx.lineWidth = Math.max(3, size * 0.08);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.15, r * 0.28, -0.3, 0, Math.PI * 2); ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 245, 224, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, r - 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

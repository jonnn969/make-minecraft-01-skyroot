// The DOM HUD: crystals, gravity state, hotbar, toasts, the portal banner and the title
// and win overlays. update() receives one plain state object each frame and only rewrites
// the parts that changed, so the page is not re-laid-out 60 times a second.

import { blockName, BLOCKS } from './blocks.js';

const hex = (rgb) => `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;

export class Hud {
  constructor(document) {
    this.doc = document;
    this.root = document.getElementById('hud-root');
    this.flashEl = document.getElementById('hud-flash');
    this.crosshair = document.getElementById('hud-crosshair');
    this.targetEl = document.getElementById('hud-target');
    this.countEl = document.getElementById('hud-crystal-count');
    this.pipsEl = document.getElementById('hud-crystal-pips');
    this.gravityEl = document.getElementById('hud-gravity');
    this.gravityArrow = document.getElementById('hud-gravity-arrow');
    this.gravityLabel = document.getElementById('hud-gravity-label');
    this.gravitySub = document.getElementById('hud-gravity-sub');
    this.hotbarEl = document.getElementById('hud-hotbar');
    this.toastEl = document.getElementById('hud-toast');
    this.portalEl = document.getElementById('hud-portal');
    this.winEl = document.getElementById('hud-win');
    this.winStats = document.getElementById('hud-win-stats');
    this.helpEl = document.getElementById('hud-help');

    this.slots = [];
    this.pips = [];
    this.flashTimer = 0;
    this.last = {};

    this.buildHotbar(9);
    this.buildPips(5);
  }

  buildHotbar(count) {
    if (!this.hotbarEl) return;
    this.hotbarEl.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const slot = this.doc.createElement('div');
      slot.className = 'slot';

      const key = this.doc.createElement('span');
      key.className = 'slot-key';
      key.textContent = String(i + 1);

      const swatch = this.doc.createElement('span');
      swatch.className = 'slot-swatch';

      const name = this.doc.createElement('span');
      name.className = 'slot-name';

      const countEl = this.doc.createElement('span');
      countEl.className = 'slot-count';

      slot.append(key, swatch, name, countEl);
      this.hotbarEl.appendChild(slot);
      this.slots.push({ slot, swatch, name, count: countEl });
    }
  }

  buildPips(count) {
    if (!this.pipsEl) return;
    this.pipsEl.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const pip = this.doc.createElement('span');
      pip.className = 'pip';
      this.pipsEl.appendChild(pip);
      this.pips.push(pip);
    }
  }

  update(state) {
    const mode = state.mode ?? 'title';
    if (this.root) {
      this.root.classList.toggle('is-title', mode === 'title');
      this.root.classList.toggle('is-won', mode === 'won');
    }

    const total = state.crystalTotal ?? 5;
    const crystals = state.crystals ?? 0;
    if (this.countEl) this.countEl.textContent = `${crystals} / ${total}`;
    for (let i = 0; i < this.pips.length; i++) {
      this.pips[i].classList.toggle('is-filled', i < crystals);
    }

    const flipped = state.gravity === 'FLIPPED';
    if (this.gravityEl) this.gravityEl.classList.toggle('is-flipped', flipped);
    if (this.gravityLabel) this.gravityLabel.textContent = flipped ? 'FLIPPED SKY' : 'NORMAL SKY';
    if (this.gravitySub) this.gravitySub.textContent = flipped ? 'gravity pulls you up' : 'gravity pulls down';
    if (this.gravityArrow) this.gravityArrow.textContent = '↓';
    if (this.last.gravity !== undefined && this.last.gravity !== state.gravity && this.gravityEl) {
      this.gravityEl.classList.remove('is-flipping');
      void this.gravityEl.offsetWidth;
      this.gravityEl.classList.add('is-flipping');
      clearTimeout(this.flashTimer);
      this.flashTimer = setTimeout(() => this.gravityEl.classList.remove('is-flipping'), 700);
    }
    this.last.gravity = state.gravity;

    const hotbar = state.hotbar ?? [];
    const signature = `${state.slot ?? -1}|${hotbar.map((h) => `${h.id}:${h.count}`).join(',')}`;
    if (signature !== this.last.hotbar) {
      this.last.hotbar = signature;
      for (let i = 0; i < this.slots.length; i++) {
        const entry = hotbar[i];
        const parts = this.slots[i];
        if (!entry) continue;
        const block = BLOCKS[entry.id] ?? BLOCKS[0];
        parts.swatch.style.background = hex(entry.color ?? block.color);
        parts.swatch.style.boxShadow = block.emissive > 0.5 ? `0 0 10px ${hex(block.color)}` : 'none';
        parts.name.textContent = entry.name ?? blockName(entry.id);
        parts.count.textContent = entry.count > 0 ? String(entry.count) : '—';
        parts.slot.classList.toggle('is-selected', i === state.slot);
        parts.slot.classList.toggle('is-empty', !(entry.count > 0));
      }
    }

    if (this.toastEl) {
      if (state.message) {
        this.toastEl.textContent = state.message;
        this.toastEl.classList.add('is-visible');
      } else {
        this.toastEl.classList.remove('is-visible');
      }
    }

    if (this.targetEl) {
      if (state.targetName) {
        this.targetEl.textContent = state.targetName;
        this.targetEl.classList.add('is-visible');
      } else {
        this.targetEl.classList.remove('is-visible');
      }
    }

    if (this.portalEl) {
      this.portalEl.classList.toggle('is-visible', Boolean(state.portalOpen) && mode === 'play');
    }

    if (this.winEl) {
      this.winEl.classList.toggle('is-visible', mode === 'won');
      if (this.winStats && state.winStats) this.winStats.textContent = state.winStats;
    }

    if (this.helpEl) this.helpEl.classList.toggle('is-visible', Boolean(state.help));

    if (this.crosshair) this.crosshair.classList.toggle('is-hidden', mode !== 'play');
  }

  flashCrystal() {
    const el = this.flashEl;
    if (!el) return;
    el.classList.remove('is-flashing');
    void el.offsetWidth;
    el.classList.add('is-flashing');
  }

  static nameOf(id) {
    return blockName(id);
  }
}

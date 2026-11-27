// The screen furniture of SKYROOT. It owns no game rules: every frame the game hands it a plain
// state object and the HUD writes only the parts that changed into the page.
//
// Expected markup (see index.html): #hud-root with #hud-flash, #hud-crosshair, #hud-target,
// #hud-crystal-count, #hud-crystal-pips, #hud-gravity (with -arrow, -label and -sub), #hud-hotbar,
// #hud-toast, #hud-portal, #hud-win (with -stats) and #hud-help. Slots are created here.
//
// Two moments get a little theatre rather than a plain text swap: crossing the gravity line flips the
// compass arrow over and bumps the panel, and taking a crystal flashes the screen edge gold and pops
// one more gem lit in the counter.
//
// state = {
//   mode: 'title' | 'play' | 'won',
//   crystals, crystalTotal,
//   gravity: 'NORMAL' | 'FLIPPED',
//   hotbar: [{ id, name, color: [r,g,b], count }],
//   slot, message, targetName, portalOpen, help,
//   winStats: string,
// }

import { BLOCKS } from './blocks.js';

const SLOT_COUNT = 9;

export class Hud {
  constructor(doc = document) {
    this.doc = doc;
    const byId = (id) => doc.getElementById(id);
    this.root = byId('hud-root');
    this.crosshair = byId('hud-crosshair');
    this.target = byId('hud-target');
    this.crystalCount = byId('hud-crystal-count');
    this.crystalPips = byId('hud-crystal-pips');
    this.flash = byId('hud-flash');
    this.gravity = byId('hud-gravity');
    this.gravityArrow = byId('hud-gravity-arrow');
    this.gravityLabel = byId('hud-gravity-label');
    this.gravitySub = byId('hud-gravity-sub');
    this.hotbar = byId('hud-hotbar');
    this.toast = byId('hud-toast');
    this.portal = byId('hud-portal');
    this.win = byId('hud-win');
    this.winStats = byId('hud-win-stats');
    this.help = byId('hud-help');

    this.slots = [];
    this.counts = [];
    this.pips = [];
    this.last = {
      crystals: -1,
      gravity: '',
      slot: -1,
      message: null,
      target: null,
      portal: null,
      mode: '',
      help: null,
      hotbar: '',
    };
    this.buildSlots();
    this.buildPips();
  }

  /** Create the nine hotbar slots once; update() only rewrites their contents. */
  buildSlots() {
    if (!this.hotbar) return;
    this.hotbar.textContent = '';
    for (let i = 0; i < SLOT_COUNT; i += 1) {
      const slot = this.doc.createElement('div');
      slot.className = 'hud-slot';
      const key = this.doc.createElement('span');
      key.className = 'hud-slot-key';
      key.textContent = String(i + 1);
      const swatch = this.doc.createElement('span');
      swatch.className = 'hud-slot-swatch';
      const name = this.doc.createElement('span');
      name.className = 'hud-slot-name';
      const count = this.doc.createElement('span');
      count.className = 'hud-slot-count';
      slot.append(key, swatch, name, count);
      this.hotbar.appendChild(slot);
      this.slots.push({ slot, swatch, name, count });
      this.counts.push(-1);
    }
  }

  /** Create the five crystal pips once. */
  buildPips() {
    if (!this.crystalPips) return;
    this.crystalPips.textContent = '';
    for (let i = 0; i < 5; i += 1) {
      const pip = this.doc.createElement('span');
      pip.className = 'hud-pip';
      this.crystalPips.appendChild(pip);
      this.pips.push(pip);
    }
  }

  /** Refresh every HUD element from the game's state. */
  update(state) {
    if (!state) return;
    const last = this.last;

    if (this.root) {
      this.root.classList.toggle('is-title', state.mode === 'title');
      this.root.classList.toggle('is-won', state.mode === 'won');
    }

    if (this.crystalCount && state.crystals !== last.crystals) {
      this.crystalCount.textContent = `${state.crystals ?? 0} / ${state.crystalTotal ?? 5}`;
      for (let i = 0; i < this.pips.length; i += 1) {
        this.pips[i].classList.toggle('is-filled', i < (state.crystals ?? 0));
      }
      last.crystals = state.crystals;
    }

    if (this.gravity && state.gravity !== last.gravity) {
      const flipped = state.gravity === 'FLIPPED';
      this.gravity.classList.toggle('is-flipped', flipped);
      // The arrow is drawn pointing down and rotated by CSS when the sky turns over; the short bump
      // on the panel makes the crossing unmistakable, but the first label set is not a crossing.
      if (last.gravity === 'NORMAL' || last.gravity === 'FLIPPED') {
        this.gravity.classList.remove('is-flipping');
        void this.gravity.offsetWidth;
        this.gravity.classList.add('is-flipping');
      }
      if (this.gravityLabel) this.gravityLabel.textContent = flipped ? 'FLIPPED SKY' : 'NORMAL SKY';
      if (this.gravitySub) this.gravitySub.textContent = flipped ? 'gravity pulls you up' : 'gravity pulls down';
      last.gravity = state.gravity;
    }

    if (this.hotbar && state.hotbar) {
      const signature = `${state.slot}|${state.hotbar.map((item) => `${item.id}:${item.count}`).join(',')}`;
      if (signature !== last.hotbar) {
        state.hotbar.forEach((item, i) => {
          const slot = this.slots[i];
          if (!slot) return;
          slot.slot.classList.toggle('is-selected', i === state.slot);
          slot.swatch.style.background = item.color ? `rgb(${item.color[0]}, ${item.color[1]}, ${item.color[2]})` : '#333';
          slot.name.textContent = item.name ?? '';
          slot.count.textContent = item.count > 0 ? String(item.count) : '—';
          slot.slot.classList.toggle('is-empty', !(item.count > 0));
        });
        last.hotbar = signature;
        last.slot = state.slot;
      }
    }

    if (this.toast && state.message !== last.message) {
      this.toast.textContent = state.message ?? '';
      this.toast.classList.toggle('is-visible', Boolean(state.message));
      last.message = state.message;
    }

    if (this.target && (state.targetName ?? '') !== last.target) {
      this.target.textContent = state.targetName ?? '';
      this.target.classList.toggle('is-visible', Boolean(state.targetName));
      last.target = state.targetName ?? '';
    }

    if (this.portal && Boolean(state.portalOpen) !== last.portal) {
      this.portal.classList.toggle('is-visible', Boolean(state.portalOpen) && state.mode === 'play');
      last.portal = Boolean(state.portalOpen);
    }

    const won = state.mode === 'won';
    if (this.win && won !== (last.mode === 'won')) {
      this.win.classList.toggle('is-visible', won);
      if (won && this.winStats) this.winStats.textContent = state.winStats ?? '';
      last.mode = state.mode;
    } else if (state.mode !== last.mode) {
      last.mode = state.mode;
    }

    if (this.help && Boolean(state.help) !== last.help) {
      this.help.classList.toggle('is-visible', Boolean(state.help));
      last.help = Boolean(state.help);
    }

    if (this.crosshair) this.crosshair.classList.toggle('is-hidden', state.mode !== 'play');
  }

  /**
   * Flash the screen edge gold, once per crystal. The class is cleared and re-added in the same frame
   * so two crystals found in quick succession each get their own flash.
   */
  flashCrystal() {
    if (!this.flash) return;
    this.flash.classList.remove('is-gold');
    void this.flash.offsetWidth;
    this.flash.classList.add('is-gold');
  }

  /** The display name of a block id, for callers filling state.targetName. */
  static nameOf(id) {
    return BLOCKS[id]?.name ?? '';
  }
}

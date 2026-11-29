// The overlay HUD: shard tally with gem pips, crumble warning bar, hotbar, toast, target label,
// gate banner, win card and help sheet. It only touches the DOM when a value actually changes.
import { blockName } from './blocks.js';

const CRUMBLE_COPY = {
  CALM: ['ISLANDS CALM', 'the edges hold — for now'],
  WARNING: ['CRUMBLE SOON', 'blocks are about to fall'],
  CRUMBLING: ['CRUMBLING!', 'hold on tight'],
};

export class Hud {
  constructor(documentRef = document) {
    const $ = (id) => documentRef.getElementById(id);
    this.root = $('hud-root');
    this.flash = $('hud-flash');
    this.crosshair = $('hud-crosshair');
    this.target = $('hud-target');
    this.shardCount = $('hud-shard-count');
    this.shardPips = $('hud-shard-pips');
    this.crumble = $('hud-crumble');
    this.crumbleBar = $('hud-crumble-bar');
    this.crumbleLabel = $('hud-crumble-label');
    this.crumbleSub = $('hud-crumble-sub');
    this.hotbar = $('hud-hotbar');
    this.toast = $('hud-toast');
    this.gate = $('hud-gate');
    this.win = $('hud-win');
    this.winStats = $('hud-win-stats');
    this.help = $('hud-help');

    this.slots = [];
    this.pips = [];
    this.buildHotbar();
    this.buildPips();

    this.last = {
      mode: null,
      shards: null,
      crumble: null,
      signature: null,
      slot: null,
      message: null,
      targetName: null,
      gateOpen: null,
      help: null,
      winStats: null,
      crumbleFill: null,
    };
  }

  buildHotbar() {
    this.hotbar.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      slot.className = 'hotbar-slot';
      const key = document.createElement('span');
      key.className = 'slot-key';
      key.textContent = String(i + 1);
      const swatch = document.createElement('span');
      swatch.className = 'slot-swatch';
      const name = document.createElement('span');
      name.className = 'slot-name';
      const count = document.createElement('span');
      count.className = 'slot-count';
      slot.append(key, swatch, name, count);
      this.hotbar.appendChild(slot);
      this.slots.push({ slot, swatch, name, count });
    }
  }

  buildPips() {
    this.shardPips.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const pip = document.createElement('span');
      pip.className = 'shard-pip';
      this.shardPips.appendChild(pip);
      this.pips.push(pip);
    }
  }

  update(state) {
    const { mode } = state;
    if (mode !== this.last.mode) {
      this.root.classList.toggle('is-title', mode === 'title');
      this.root.classList.toggle('is-won', mode === 'won');
      this.crosshair.style.display = mode === 'play' ? '' : 'none';
      this.last.mode = mode;
    }

    if (state.shards !== this.last.shards) {
      this.shardCount.textContent = `${state.shards} / ${state.shardTotal}`;
      this.pips.forEach((pip, i) => pip.classList.toggle('is-filled', i < state.shards));
      this.last.shards = state.shards;
    }

    const crumbleState = state.crumble ?? 'CALM';
    if (crumbleState !== this.last.crumble) {
      const [label, sub] = CRUMBLE_COPY[crumbleState] ?? CRUMBLE_COPY.CALM;
      this.crumbleLabel.textContent = label;
      this.crumbleSub.textContent = sub;
      this.crumble.classList.toggle('is-warning', crumbleState === 'WARNING');
      this.crumble.classList.toggle('is-crumbling', crumbleState === 'CRUMBLING');
      this.last.crumble = crumbleState;
    }
    if (typeof state.crumbleFill === 'number' && state.crumbleFill !== this.last.crumbleFill) {
      this.crumbleBar.style.width = `${Math.max(0, Math.min(1, state.crumbleFill)) * 100}%`;
      this.last.crumbleFill = state.crumbleFill;
    }

    const hotbar = state.hotbar ?? [];
    const signature = hotbar.map((entry) => `${entry.id}:${entry.count}`).join(',');
    if (signature !== this.last.signature) {
      hotbar.forEach((entry, i) => {
        const ui = this.slots[i];
        if (!ui) return;
        ui.swatch.style.background = `rgb(${entry.color.join(',')})`;
        ui.name.textContent = entry.name;
        ui.count.textContent = entry.count > 0 ? String(entry.count) : '—';
        ui.slot.classList.toggle('is-empty', entry.count === 0);
      });
      this.last.signature = signature;
    }
    if (state.slot !== this.last.slot) {
      this.slots.forEach((ui, i) => ui.slot.classList.toggle('is-selected', i === state.slot));
      this.last.slot = state.slot;
    }

    const message = state.message ?? '';
    if (message !== this.last.message) {
      this.toast.textContent = message;
      this.toast.classList.toggle('is-visible', message.length > 0);
      this.last.message = message;
    }

    const targetName = state.targetName ?? '';
    if (targetName !== this.last.targetName) {
      this.target.textContent = targetName;
      this.target.classList.toggle('is-visible', targetName.length > 0);
      this.last.targetName = targetName;
    }

    const gateOpen = Boolean(state.gateOpen);
    const gateVisible = gateOpen && mode === 'play';
    if (gateVisible !== this.last.gateOpen) {
      this.gate.classList.toggle('is-visible', gateVisible);
      this.last.gateOpen = gateVisible;
    }

    const help = Boolean(state.help);
    if (help !== this.last.help) {
      this.help.classList.toggle('is-visible', help);
      this.last.help = help;
    }

    if (mode === 'won') {
      this.win.classList.add('is-visible');
      if (state.winStats && state.winStats !== this.last.winStats) {
        this.winStats.textContent = state.winStats;
        this.last.winStats = state.winStats;
      }
    } else {
      this.win.classList.remove('is-visible');
    }
  }

  flashShard() {
    this.flash.classList.remove('shard-flash');
    // Force a reflow so the animation can restart on a second shard in the same second.
    void this.flash.offsetWidth;
    this.flash.classList.add('shard-flash');
  }

  static nameOf(id) {
    return blockName(id);
  }
}

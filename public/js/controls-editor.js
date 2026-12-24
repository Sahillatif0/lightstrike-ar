// Interactive PUBG-Style HUD Controls Customizer (Drag, Resize, Opacity, Visibility, Presets)

import {
  CONTROL_IDS,
  CONTROL_META,
  clonePreset,
  clampControlConfig,
  sanitizeControlsLayout,
} from '/shared/controls-layout.js';

const STORAGE_KEY = 'lightstrike_controls_v1';

export class ControlsEditor {
  constructor() {
    this.layout = this._loadLayout();
    this.editing = false;
    this.selectedId = 'fireRight';
    this.onClose = null;
    this._drag = null;

    this.nodes = {};
    for (const id of CONTROL_IDS) {
      const el = document.querySelector(`[data-control="${id}"]`);
      if (el) this.nodes[id] = el;
    }

    this.bar = document.getElementById('controlsEditorBar');
    this.selectedLabel = document.getElementById('editorSelectedLabel');
    this.sizeSlider = document.getElementById('editorSizeSlider');
    this.sizeVal = document.getElementById('editorSizeVal');
    this.opacitySlider = document.getElementById('editorOpacitySlider');
    this.opacityVal = document.getElementById('editorOpacityVal');
    this.toggleVisBtn = document.getElementById('editorToggleVisBtn');
    this.resetBtn = document.getElementById('editorResetBtn');
    this.saveBtn = document.getElementById('editorSaveBtn');
    this.presetBtns = Array.from(document.querySelectorAll('.preset-chip'));

    this._bindEvents();
    this.applyAll();
  }

  _loadLayout() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return sanitizeControlsLayout(JSON.parse(raw));
    } catch {}
    return clonePreset('classic');
  }

  _saveLayout() {
    this.layout = sanitizeControlsLayout(this.layout);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.layout));
    } catch {}
  }

  isEditing() {
    return this.editing;
  }

  applyControl(id) {
    const el = this.nodes[id];
    const cfg = this.layout[id];
    if (!el || !cfg) return;
    el.style.left = `${cfg.xPct}%`;
    el.style.top = `${cfg.yPct}%`;
    el.style.transform = `translate(-50%, -50%) scale(${cfg.scale})`;
    el.style.opacity = String(cfg.opacity);
    el.classList.toggle('ctrl-hidden', !cfg.visible);
    el.classList.toggle('selected', this.editing && this.selectedId === id);
  }

  applyAll() {
    for (const id of CONTROL_IDS) {
      this.applyControl(id);
    }
  }

  select(id) {
    if (!this.layout[id]) return;
    this.selectedId = id;
    const cfg = this.layout[id];
    const meta = CONTROL_META[id];
    this.selectedLabel.textContent = meta ? meta.label : id.toUpperCase();
    this.sizeSlider.value = String(Math.round(cfg.scale * 100));
    this.sizeVal.textContent = `${Math.round(cfg.scale * 100)}%`;
    this.opacitySlider.value = String(Math.round(cfg.opacity * 100));
    this.opacityVal.textContent = `${Math.round(cfg.opacity * 100)}%`;
    this.toggleVisBtn.textContent = cfg.visible ? 'HIDE BUTTON' : 'SHOW BUTTON';
    this.applyAll();
  }

  open({ onClose = null } = {}) {
    this.editing = true;
    this.onClose = onClose;
    document.body.classList.add('editing-controls');
    this.bar?.classList.remove('hidden');
    this.select(this.selectedId || 'fireRight');
  }

  close(save = true) {
    if (save) this._saveLayout();
    this.editing = false;
    this._drag = null;
    document.body.classList.remove('editing-controls');
    this.bar?.classList.add('hidden');
    this.applyAll();
    const cb = this.onClose;
    this.onClose = null;
    if (cb) cb();
  }

  _bindEvents() {
    // Drag & select any HUD control while editing
    for (const id of CONTROL_IDS) {
      const el = this.nodes[id];
      if (!el) continue;
      el.addEventListener('pointerdown', (e) => {
        if (!this.editing) return;
        e.preventDefault();
        e.stopPropagation();
        this.select(id);
        this._drag = {
          id,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origXPct: this.layout[id].xPct,
          origYPct: this.layout[id].yPct,
        };
        try { el.setPointerCapture(e.pointerId); } catch {}
      }, true);
    }

    window.addEventListener('pointermove', (e) => {
      if (!this.editing || !this._drag) return;
      const d = this._drag;
      const dxPct = ((e.clientX - d.startX) / Math.max(1, window.innerWidth)) * 100;
      const dyPct = ((e.clientY - d.startY) / Math.max(1, window.innerHeight)) * 100;
      this.layout[d.id] = clampControlConfig(
        { ...this.layout[d.id], xPct: d.origXPct + dxPct, yPct: d.origYPct + dyPct },
        this.layout[d.id]
      );
      this.applyControl(d.id);
    });

    const endDrag = () => { this._drag = null; };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // Live Size Slider
    this.sizeSlider?.addEventListener('input', () => {
      if (!this.editing) return;
      const pct = Number(this.sizeSlider.value);
      this.sizeVal.textContent = `${pct}%`;
      this.layout[this.selectedId] = clampControlConfig(
        { ...this.layout[this.selectedId], scale: pct / 100 },
        this.layout[this.selectedId]
      );
      this.applyControl(this.selectedId);
    });

    // Live Opacity Slider
    this.opacitySlider?.addEventListener('input', () => {
      if (!this.editing) return;
      const pct = Number(this.opacitySlider.value);
      this.opacityVal.textContent = `${pct}%`;
      this.layout[this.selectedId] = clampControlConfig(
        { ...this.layout[this.selectedId], opacity: pct / 100 },
        this.layout[this.selectedId]
      );
      this.applyControl(this.selectedId);
    });

    // Show / Hide selected control (always keep at least 1 fire button visible)
    this.toggleVisBtn?.addEventListener('click', () => {
      if (!this.editing) return;
      const id = this.selectedId;
      const nextVis = !this.layout[id].visible;
      if (!nextVis && (id === 'fireRight' || id === 'fireLeft')) {
        const other = id === 'fireRight' ? 'fireLeft' : 'fireRight';
        if (!this.layout[other].visible) {
          this.layout[other].visible = true;
        }
      }
      this.layout[id].visible = nextVis;
      this.select(id);
    });

    // Layout Presets (2-Thumb / 3-Finger Claw / Left-Hand)
    for (const btn of this.presetBtns) {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        this.layout = clonePreset(key);
        for (const b of this.presetBtns) b.classList.toggle('active', b === btn);
        this.select(this.selectedId);
      });
    }

    this.resetBtn?.addEventListener('click', () => {
      this.layout = clonePreset('classic');
      this.select('fireRight');
    });

    this.saveBtn?.addEventListener('click', () => {
      this.close(true);
    });
  }
}

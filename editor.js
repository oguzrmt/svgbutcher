(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const IDENTITY = [1, 0, 0, 1, 0, 0];

  const multiply = (p, q) => [
    p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
    p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
    p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5],
  ];
  const around = (m, [x, y]) => multiply([1, 0, 0, 1, x, y], multiply(m, [1, 0, 0, 1, -x, -y]));
  const apply = (piece, m) => ({ ...piece, m: multiply(m, piece.m || IDENTITY) });

  function element(name, attributes, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attributes) e.setAttribute(k, attributes[k]);
    if (parent) parent.append(e);
    return e;
  }

  function create(board, { onChange, onSelect }) {
    let size = [1, 1], pieces = [], selected = new Set(), undone = [], done = [];
    let gesture = null;
    const sheet = element('rect', { class: 'sheet' }, board);
    const layer = element('g', {}, board);
    const overlay = element('g', {}, board);
    const nodes = new Map();

    function draw() {
      const live = new Set(pieces.map(p => p.id));
      for (const [id, n] of nodes) if (!live.has(id)) { n.path.remove(); nodes.delete(id); }
      pieces.forEach((p, i) => {
        let n = nodes.get(p.id);
        if (!n) { n = { path: element('path', { 'data-id': p.id, 'fill-rule': 'evenodd' }) }; nodes.set(p.id, n); }
        if (layer.children[i] !== n.path) layer.insertBefore(n.path, layer.children[i] || null);
        if (n.piece === p) return;
        n.piece = p;
        n.path.setAttribute('d', p.d);
        n.path.setAttribute('fill', p.color);
        n.path.setAttribute('transform', `matrix(${(p.m || IDENTITY).join(' ')})`);
      });
      drawOverlay();
    }

    const chosen = () => pieces.filter(p => selected.has(p.id));

    function union(list) {
      return list.map(Tracer.placedBox).reduce((a, b) =>
        [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    }

    function drawOverlay() {
      overlay.textContent = '';
      const matrix = board.getScreenCTM(), list = chosen();
      if (!matrix || !matrix.a) return;
      const px = 1 / matrix.a;
      const frame = (b, dashed) => {
        const box = { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1] };
        if (!dashed) element('rect', { ...box, class: 'frame-under' }, overlay);
        element('rect', { ...box, class: dashed ? 'frame dashed' : 'frame' }, overlay);
      };
      if (gesture && gesture.area) frame(gesture.area, true);
      if (!list.length) return;
      if (list.length > 1 && list.length <= 60) for (const p of list) frame(Tracer.placedBox(p), true);
      const b = union(list), g = 6 * px;
      const box = [b[0] - g, b[1] - g, b[2] + g, b[3] + g];
      frame(box);
      const handle = (name, x, y, hint) => {
        const h = element('g', { 'data-handle': name, class: 'handle ' + name }, overlay);
        element('title', {}, h).textContent = hint;
        element('circle', { cx: x, cy: y, r: 14 * px, class: 'grab' }, h);
        element('circle', { cx: x, cy: y, r: 6 * px, class: 'knob' }, h);
      };
      const middle = (box[0] + box[2]) / 2;
      element('line', { x1: middle, x2: middle, y1: box[1], y2: box[1] - 26 * px, class: 'frame' }, overlay);
      handle('rotate', middle, box[1] - 26 * px, 'Döndür');
      handle('nw', box[0], box[1], 'Boyutlandır');
      handle('ne', box[2], box[1], 'Boyutlandır');
      handle('se', box[2], box[3], 'Boyutlandır');
      handle('sw', box[0], box[3], 'Boyutlandır');
    }

    function commit(next, before = pieces) {
      done.push(before);
      if (done.length > 200) done.shift();
      undone = [];
      pieces = next;
      settle();
    }

    function fitView() {
      const b = union([{ box: [0, 0, ...size] }, ...pieces]), pad = Math.max(...size) * 0.08;
      board.setAttribute('viewBox', [b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad].join(' '));
    }

    function settle() {
      fitView();
      const live = new Set(pieces.map(p => p.id));
      selected = new Set([...selected].filter(id => live.has(id)));
      draw();
      onChange();
      onSelect();
    }

    function select(ids) {
      selected = new Set(ids);
      drawOverlay();
      onSelect();
    }

    const change = fn => { if (selected.size) commit(pieces.map(p => selected.has(p.id) ? fn(p) : p)); };

    function locate(e) {
      const m = board.getScreenCTM().inverse();
      return [e.clientX * m.a + m.e, e.clientY * m.d + m.f];
    }

    function begin(e, data) {
      board.setPointerCapture(e.pointerId);
      gesture = { from: locate(e), base: pieces, pointer: e.pointerId, moved: false, x: e.clientX, y: e.clientY, ...data };
    }

    board.addEventListener('pointerdown', e => {
      if (e.button || gesture) return;
      const add = e.shiftKey || e.ctrlKey || e.metaKey;
      const handle = e.target.closest('[data-handle]'), hit = e.target.closest('[data-id]');
      if (handle) {
        begin(e, { kind: handle.dataset.handle, box: union(chosen()) });
      } else if (hit) {
        const id = hit.dataset.id;
        if (add && selected.has(id)) { select([...selected].filter(v => v !== id)); return; }
        if (!selected.has(id)) select(add ? [...selected, id] : [id]);
        begin(e, { kind: 'move' });
      } else {
        const keep = add ? [...selected] : [];
        select(keep);
        if (e.pointerType !== 'touch') begin(e, { kind: 'area', keep });
      }
    });

    board.addEventListener('pointermove', e => {
      if (!gesture || e.pointerId !== gesture.pointer) return;
      if (!gesture.moved && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 3) return;
      gesture.moved = true;
      const [x, y] = locate(e), [fx, fy] = gesture.from, b = gesture.box;
      let m;
      if (gesture.kind === 'area') {
        const a = gesture.area = [Math.min(x, fx), Math.min(y, fy), Math.max(x, fx), Math.max(y, fy)];
        const inside = pieces.filter(p => {
          const q = Tracer.placedBox(p);
          return q[0] < a[2] && q[2] > a[0] && q[1] < a[3] && q[3] > a[1];
        });
        select([...gesture.keep, ...inside.map(p => p.id)]);
        return;
      }
      if (gesture.kind === 'move') {
        let dx = x - fx, dy = y - fy;
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        m = [1, 0, 0, 1, dx, dy];
      } else if (gesture.kind === 'rotate') {
        const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        let angle = Math.atan2(y - c[1], x - c[0]) - Math.atan2(fy - c[1], fx - c[0]);
        if (e.shiftKey) angle = Math.round(angle / (Math.PI / 12)) * Math.PI / 12;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        m = around([cos, sin, -sin, cos, 0, 0], c);
      } else {
        const west = gesture.kind.includes('w'), north = gesture.kind.includes('n');
        const fixed = [west ? b[2] : b[0], north ? b[3] : b[1]];
        const vx = fx - fixed[0], vy = fy - fixed[1];
        const s = Math.max(0.05, ((x - fixed[0]) * vx + (y - fixed[1]) * vy) / (vx * vx + vy * vy));
        m = around([s, 0, 0, s, 0, 0], fixed);
      }
      pieces = gesture.base.map(p => selected.has(p.id) ? apply(p, m) : p);
      draw();
    });

    function finish(e, cancelled) {
      if (!gesture || e.pointerId !== gesture.pointer) return;
      const g = gesture;
      gesture = null;
      if (cancelled) { pieces = g.base; draw(); }
      else if (pieces !== g.base) commit(pieces, g.base);
      else drawOverlay();
    }
    board.addEventListener('pointerup', e => finish(e, false));
    board.addEventListener('pointercancel', e => finish(e, true));
    new ResizeObserver(drawOverlay).observe(board);

    let colorBase = null;

    return {
      load(width, height, list) {
        size = [width, height];
        sheet.setAttribute('width', width);
        sheet.setAttribute('height', height);
        pieces = list; done = []; undone = []; selected.clear(); colorBase = null;
        settle();
      },
      replace(list) { selected.clear(); colorBase = null; commit(list); },
      pieces: () => pieces,
      chosen,
      isSelected: id => selected.has(id),
      select,
      toggle: id => select(selected.has(id) ? [...selected].filter(v => v !== id) : [...selected, id]),
      selectAll: () => select(pieces.map(p => p.id)),
      selectSameColor() {
        const colors = new Set(chosen().map(p => p.color));
        select(pieces.filter(p => colors.has(p.color)).map(p => p.id));
      },
      previewColor(color) {
        if (!selected.size) return;
        colorBase = colorBase || pieces;
        pieces = pieces.map(p => selected.has(p.id) ? { ...p, color } : p);
        draw();
      },
      setColor(color) {
        const before = colorBase || pieces;
        colorBase = null;
        if (!selected.size) return;
        commit(pieces.map(p => selected.has(p.id) ? { ...p, color } : p), before);
      },
      move: (dx, dy) => change(p => apply(p, [1, 0, 0, 1, dx, dy])),
      remove() { if (selected.size) commit(pieces.filter(p => !selected.has(p.id))); },
      duplicate() {
        if (!selected.size) return;
        let n = Math.max(...pieces.map(p => +p.id.split('-')[1]));
        const shift = Math.max(...size) * 0.02;
        const copies = chosen().map(p => ({ ...apply(p, [1, 0, 0, 1, shift, shift]), id: 'parca-' + String(++n).padStart(2, '0') }));
        selected = new Set(copies.map(p => p.id));
        commit([...pieces, ...copies]);
      },
      toFront() { if (selected.size) commit([...pieces.filter(p => !selected.has(p.id)), ...chosen()]); },
      toBack() { if (selected.size) commit([...chosen(), ...pieces.filter(p => !selected.has(p.id))]); },
      undo() { if (done.length && !gesture) { undone.push(pieces); pieces = done.pop(); settle(); } },
      redo() { if (undone.length && !gesture) { done.push(pieces); pieces = undone.pop(); settle(); } },
      canUndo: () => done.length > 0,
      canRedo: () => undone.length > 0,
    };
  }

  window.Editor = { create };
})();

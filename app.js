(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const MAX_SIDE = 2000;
  let image = null, result = null, baseName = 'tasarim', runId = 0, pickGround = true, fresh = true, editing = false, zoomNow = 1;
  const editor = Editor.create($('board'), { onChange: refresh, onSelect: showSelection });
  const output = () => ({ ...result, pieces: editor.pieces() });

  function setStatus(text, isError) {
    $('status').textContent = text;
    $('status').classList.toggle('error', !!isError);
  }

  async function loadFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      loadDrawable(img, img.naturalWidth, img.naturalHeight, file.name.replace(/\.[^.]+$/, '') || 'tasarim');
    } catch (e) {
      setStatus('Bu dosya açılamadı. JPEG, PNG veya WebP bir görsel dene.', true);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function loadDrawable(source, w, h, name) {
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const canvas = $('original');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    baseName = name;
    pickGround = true;
    fresh = true;
    $('fileName').textContent = name;
    document.body.classList.add('loaded');
    $('zoom').value = 1;
    applyZoom();
    run();
  }

  function loadSample() {
    const c = document.createElement('canvas');
    c.width = 720; c.height = 320;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 720, 320);
    x.textAlign = 'center';
    x.font = '900 130px Arial, sans-serif'; x.fillStyle = '#d7263d';
    x.fillText('GÜNEŞ', 360, 150);
    x.font = 'bold 72px Georgia, serif'; x.fillStyle = '#1b3a5c';
    x.fillText('kahve & çay işi', 360, 265);
    c.toBlob(b => loadFile(new File([b], 'ornek.jpg')), 'image/jpeg', 0.5);
  }

  function run() {
    if (!image) return;
    const id = ++runId;
    setStatus('Çevriliyor…');
    document.body.classList.add('busy');
    setTimeout(() => {
      if (id !== runId) return;
      try {
        const traced = Tracer.trace(image, {
          colors: +$('colors').value,
          smoothness: +$('smoothness').value,
          minArea: Number($('minArea').value) ** 2,
          removeBackground: $('background').checked,
          joinDots: $('dots').checked,
        });
        const lost = !fresh && editor.canUndo();
        result = traced;
        if (fresh) editor.load(traced.width, traced.height, traced.pieces);
        else editor.replace(traced.pieces);
        fresh = false;
        report(lost);
      } catch (e) {
        console.error(e);
        result = null;
        refresh();
        setStatus('Çevirme sırasında bir hata oldu. Başka bir görselle dene.', true);
      }
      document.body.classList.remove('busy');
    }, 30);
  }

  function chooseGround() {
    pickGround = false;
    const light = result.pieces.map(p => {
      const v = parseInt(p.color.slice(1), 16);
      return (0.3 * (v >> 16) + 0.59 * (v >> 8 & 255) + 0.11 * (v & 255)) / 255;
    });
    const average = light.reduce((s, v) => s + v, 0) / (light.length || 1);
    document.querySelector(`input[name="ground"][value="${average > 0.6 ? 'dark' : 'light'}"]`).checked = true;
  }

  function report(lost) {
    const n = result.pieces.length;
    if (!n) setStatus('Ayrılacak parça bulunamadı. "Arka planı kaldır" seçeneğini kapatmayı ya da renk sayısını artırmayı dene.', true);
    else if (result.looksLikePhoto) setStatus(`${n} parça çıktı, ama bu görsel fotoğrafa veya renk geçişli bir tasarıma benziyor. En temiz sonuç düz renkli logo ve yazılarda alınır.`, true);
    else setStatus(`${n} ayrı parça bulundu.` + (n > 300 ? ' Listede ilk 300 tanesi var, indirilen dosyada hepsi olur.' : '')
      + (lost ? ' Tasarım yeniden çevrildiği için düzenlemelerin kalktı; Düzenle ekranında "Geri al" ile dönebilirsin.' : ''));
  }

  function download(p) {
    save(new Blob([Tracer.pieceToSvg(p)], { type: 'image/svg+xml' }), `${baseName}-${p.id}.svg`);
  }

  function refresh() {
    const pieces = result ? editor.pieces() : [];
    if (result && pickGround) chooseGround();
    $('vector').innerHTML = result ? Tracer.toSvg(output()) : '';
    applyZoom();
    const list = $('pieces'), focused = document.activeElement?.dataset?.piece;
    list.textContent = '';
    const number = p => +p.id.split('-')[1];
    for (const p of [...pieces].sort((a, b) => number(a) - number(b)).slice(0, 300)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'piece';
      b.dataset.piece = p.id;
      b.innerHTML = Tracer.pieceToSvg(p);
      const label = document.createElement('span');
      label.textContent = p.id.replace('parca-', '');
      b.append(label);
      b.onclick = e => {
        if (!editing) download(p);
        else if (e.shiftKey || e.ctrlKey || e.metaKey) editor.toggle(p.id);
        else editor.select([p.id]);
      };
      const mark = on => () => {
        $('vector').classList.toggle('focus', on);
        $('vector').querySelector('#' + p.id)?.classList.toggle('on', on);
      };
      b.onmouseenter = b.onfocus = mark(true);
      b.onmouseleave = b.onblur = mark(false);
      list.append(b);
      if (p.id === focused) b.focus({ preventScroll: true });
    }
    $('saveSvg').disabled = $('saveZip').disabled = !pieces.length;
    $('undo').disabled = !editor.canUndo();
    $('redo').disabled = !editor.canRedo();
    showSwatches(pieces);
    showSelection();
  }

  function showSwatches(pieces) {
    const box = $('swatches');
    box.textContent = '';
    for (const color of [...new Set([...pieces.map(p => p.color), '#000000', '#ffffff'])].slice(0, 18)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch';
      b.style.background = color;
      b.title = color;
      b.setAttribute('aria-label', color + ' rengini uygula');
      b.onclick = () => editor.setColor(color);
      box.append(b);
    }
  }

  function showSelection() {
    const list = editor.chosen(), colors = new Set(list.map(p => p.color));
    document.body.classList.toggle('has-selection', list.length > 0);
    $('selectionInfo').textContent = !list.length ? 'Hiçbir harf seçili değil'
      : list.length === 1 ? 'Parça ' + list[0].id.replace('parca-', '') : list.length + ' parça seçili';
    if (list.length) {
      $('color').value = list[0].color;
      $('hex').value = colors.size === 1 ? list[0].color : '';
      $('hex').placeholder = colors.size === 1 ? '' : 'Karışık';
      $('hex').removeAttribute('aria-invalid');
    }
    for (const b of $('pieces').children) {
      const on = editing && editor.isSelected(b.dataset.piece), name = 'Parça ' + b.dataset.piece.replace('parca-', '');
      b.classList.toggle('selected', on);
      if (editing) b.setAttribute('aria-pressed', on); else b.removeAttribute('aria-pressed');
      b.title = editing ? name + ', seç' : name + ', SVG olarak indir';
      b.setAttribute('aria-label', b.title);
    }
  }

  function setMode() {
    editing = document.querySelector('input[name="mode"]:checked').value === 'edit';
    document.body.classList.toggle('editing', editing);
    $('partsHint').textContent = editing
      ? 'Seçmek için tıkla. Birden fazla seçmek için Shift ile tıkla.'
      : 'Bir harfe tıklarsan yalnızca o harf iner. Üstüne gelince tasarımdaki yeri görünür.';
    $('zoom').value = 1;
    applyZoom();
    editor.select(editor.chosen().map(p => p.id));
  }

  function applyZoom() {
    const z = +$('zoom').value, k = z / zoomNow;
    const target = [...views, $('viewC')].map(v =>
      [v, (v.scrollLeft + v.clientWidth / 2) * k - v.clientWidth / 2, (v.scrollTop + v.clientHeight / 2) * k - v.clientHeight / 2]);
    zoomNow = z;
    $('original').style.width = z * 100 + '%';
    const svg = $('vector').querySelector('svg');
    if (svg) { svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.width = z * 100 + '%'; }
    $('board').style.width = $('board').style.height = z * 100 + '%';
    $('zoomValue').textContent = z + '×';
    $('zoomOut').disabled = z <= 1;
    $('zoomIn').disabled = z >= 12;
    if (k !== 1) for (const [v, x, y] of target) v.scrollTo(x, y);
  }

  const views = [$('viewA'), $('viewB')];
  views.forEach((v, i) => v.addEventListener('scroll', () => {
    const o = views[1 - i];
    if (Math.abs(o.scrollLeft - v.scrollLeft) > 1) o.scrollLeft = v.scrollLeft;
    if (Math.abs(o.scrollTop - v.scrollTop) > 1) o.scrollTop = v.scrollTop;
  }));

  function stepZoom(delta) {
    $('zoom').value = +$('zoom').value + delta;
    applyZoom();
  }

  for (const v of [...views, $('viewC')]) v.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    stepZoom(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  for (const v of views) v.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button || e.offsetX > v.clientWidth && e.target === v) return;
    const x = e.clientX + v.scrollLeft, y = e.clientY + v.scrollTop;
    const move = m => v.scrollTo(x - m.clientX, y - m.clientY);
    v.classList.add('panning');
    addEventListener('pointermove', move);
    addEventListener('pointerup', () => {
      v.classList.remove('panning');
      removeEventListener('pointermove', move);
    }, { once: true });
  });

  function applyHex() {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec($('hex').value.trim());
    if (!m) { $('hex').setAttribute('aria-invalid', 'true'); return; }
    const v = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
    editor.setColor('#' + v.toLowerCase());
  }

  function travel(step) {
    step();
    if (image) setStatus(`${editor.pieces().length} ayrı parça var.`);
  }
  const undo = () => travel(editor.undo), redo = () => travel(editor.redo);

  function onKey(e) {
    if (!editing || !image || e.target.closest('input:not([type="radio"]), select')) return;
    const key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, step = e.shiftKey ? 10 : 1;
    const arrows = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] };
    const radio = e.target.matches('input');
    let action = null;
    if (ctrl && key === 'z') action = e.shiftKey ? redo : undo;
    else if (ctrl && key === 'y') action = redo;
    else if (ctrl && key === 'a') action = editor.selectAll;
    else if (ctrl && key === 'd') action = editor.duplicate;
    else if (key === 'delete' || key === 'backspace') action = editor.remove;
    else if (key === 'escape') action = () => editor.select([]);
    else if (arrows[key] && !ctrl && !radio && editor.chosen().length) action = () => editor.move(...arrows[key]);
    if (action) { e.preventDefault(); action(); }
  }
  function showValues() {
    for (const id of ['smoothness', 'minArea']) $(id + 'Value').textContent = $(id).value;
  }

  function drawDemo() {
    const c = $('demoPixels');
    c.width = 64; c.height = 84;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#1c211f'; x.fillRect(0, 0, 64, 84);
    x.fillStyle = '#f2cf4a'; x.textAlign = 'center'; x.font = 'bold 74px Georgia, serif';
    x.fillText('Ş', 32, 62);
    $('demoVector').innerHTML = Tracer.toSvg(Tracer.trace(x.getImageData(0, 0, 64, 84)));
  }

  function save(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  function crc32(bytes) {
    let c = ~0;
    for (const b of bytes) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0);
    }
    return ~c >>> 0;
  }

  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    const record = (sig, fields) => {
      const size = fields.reduce((s, f) => s + f[0], 4), v = new DataView(new ArrayBuffer(size));
      v.setUint32(0, sig, true);
      let o = 4;
      for (const [len, val] of fields) { len === 2 ? v.setUint16(o, val, true) : v.setUint32(o, val, true); o += len; }
      return new Uint8Array(v.buffer);
    };
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(f.text);
      const common = [[2, 0x800], [2, 0], [2, 0], [2, 33], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
      const head = record(0x04034b50, [[2, 20], ...common]);
      parts.push(head, name, data);
      central.push(record(0x02014b50, [[2, 20], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
      offset += head.length + name.length + data.length;
    }
    const size = central.reduce((s, c) => s + c.length, 0);
    const end = record(0x06054b50, [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
    return new Blob([...parts, ...central, end], { type: 'application/zip' });
  }

  const zipFiles = () => [
    { name: 'hepsi.svg', text: Tracer.toSvg(output()) },
    ...editor.pieces().map(p => ({ name: p.id + '.svg', text: Tracer.pieceToSvg(p) })),
  ];

  $('saveSvg').onclick = () => save(new Blob([Tracer.toSvg(output())], { type: 'image/svg+xml' }), baseName + '.svg');
  $('saveZip').onclick = () => save(makeZip(zipFiles()), baseName + '-parcalar.zip');
  $('file').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
  $('sample').onclick = loadSample;
  $('zoom').oninput = applyZoom;
  for (const r of document.querySelectorAll('input[name="mode"]')) r.onchange = setMode;
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('color').oninput = e => editor.previewColor(e.target.value);
  $('color').onchange = e => editor.setColor(e.target.value);
  $('hex').onchange = applyHex;
  $('sameColor').onclick = editor.selectSameColor;
  $('selectAll').onclick = editor.selectAll;
  $('duplicate').onclick = editor.duplicate;
  $('toFront').onclick = editor.toFront;
  $('toBack').onclick = editor.toBack;
  $('remove').onclick = editor.remove;
  $('saveSelected').onclick = () => {
    const list = editor.chosen();
    if (list.length === 1) download(list[0]);
    else save(new Blob([Tracer.cropToSvg(list)], { type: 'image/svg+xml' }), baseName + '-secim.svg');
  };
  addEventListener('keydown', onKey);
  $('zoomIn').onclick = () => stepZoom(1);
  $('zoomOut').onclick = () => stepZoom(-1);
  $('settings').oninput = showValues;
  $('settings').onsubmit = e => e.preventDefault();
  $('settings').onreset = () => setTimeout(() => { showValues(); run(); });
  for (const id of ['colors', 'smoothness', 'minArea', 'background', 'dots']) $(id).onchange = run;
  addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
  addEventListener('drop', e => {
    e.preventDefault();
    document.body.classList.remove('drag');
    loadFile(e.dataTransfer.files[0]);
  });
  addEventListener('paste', e => {
    const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
    if (f) loadFile(f);
  });
  drawDemo();
})();

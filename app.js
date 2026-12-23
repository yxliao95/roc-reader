'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const names = ['左下角', '右上角'];
  const colors = ['#bc763a', '#6283b2'];
  const state = { image: null, filename: '', width: 0, height: 0, anchors: [null, null], active: -1, calibration: null, points: [], nextId: 1, scale: 1, fit: true, hover: null, selected: null, loading: false, pinPlacing: false, pinnedLenses: [], nextLensId: 1, snapEnabled: true };
  let imageURL = null, imageBlob = null, toastTimer, frame;
  const overlay = $('overlay'), ctx = overlay.getContext('2d'), viewport = $('viewport'), viewerStage = $('viewerStage');
  const sampleCanvas = document.createElement('canvas');
  const sampleContext = sampleCanvas.getContext('2d', { willReadFrequently: true });
  let snapReadable = true, rawPointer = null, altHeld = false;
  const anchorButtons = [];
  const lensNodes = new Map();
  let lensDrag = null;
  for (let i = 0; i < 2; i++) {
    const row = document.createElement('div');
    row.className = 'anchor-row'; row.id = `anchorRow${i}`;
    const label = document.createElement('span'); label.className = 'anchor-name'; label.textContent = names[i];
    const value = document.createElement('span'); value.className = 'anchor-value'; value.textContent = i === 0 ? '(0, 0)' : '(1, 1)';
    const button = document.createElement('button'); button.textContent = '定位'; button.disabled = true; button.setAttribute('aria-label', `定位${names[i]}`);
    button.addEventListener('click', () => { state.active = state.active === i ? -1 : i; updateUI(); showReadout(selectedPoint()); });
    row.append(label, value, button); $('anchorRows').append(row); anchorButtons.push(button);
  }
  const readPoint = p => ROCMath.read(state.calibration, p, $('xMeaning').value);
  const pct = n => `${(n * 100).toFixed(2)}%`;
  const usable = () => state.calibration && !state.calibration.error;
  function toast(message, error = false) {
    clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.toggle('error', error); $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, error ? 7500 : 4000);
  }
  function refreshCalibration() {
    state.calibration = ROCMath.calibrate(state.anchors);
    updateUI(); renderRecords(); draw(); showReadout(state.hover || selectedPoint());
  }
  function selectedPoint() { return state.points.find(p => p.id === state.selected) || null; }
  function updateUI() {
    const ready = usable(), hasImage = !!state.image;
    $('calibrateButton').disabled = !hasImage || state.loading;
    $('calibrateButton').textContent = state.active >= 0 ? '退出校准（Esc）' : ready ? '重新校准 · 点击左下角和右上角' : '开始校准 · 点击左下角和右上角';
    ['zoomIn', 'zoomOut', 'fitButton', 'magnifierButton', 'magnifierZoom', 'snapButton'].forEach(id => { $(id).disabled = !hasImage || state.loading; });
    $('snapButton').setAttribute('aria-pressed', String(state.snapEnabled));
    $('snapButton').classList.toggle('active', state.snapEnabled);
    $('snapButton').title = '吸附到附近原图线条（约 8 个屏幕像素，最多 24 个原图像素）；按住 Alt 临时关闭';
    $('xMeaning').disabled = $('curveLabel').disabled = $('projectName').disabled = state.loading;
    $('saveProjectButton').disabled = !hasImage || state.loading;
    $('loadProjectButton').disabled = $('projectInput').disabled = state.loading;
    $('magnifierButton').setAttribute('aria-pressed', String(state.pinPlacing));
    $('magnifierButton').classList.toggle('active', state.pinPlacing);
    $('magnifierButton').title = state.pinPlacing ? '取消放置固定放大镜（Esc）' : '点击后在图片上选择位置，添加一个固定放大镜';
    $('demoButton').disabled = $('fileInput').disabled = state.loading;
    anchorButtons.forEach((b, i) => {
      b.disabled = !hasImage || state.loading; b.classList.toggle('set', !!state.anchors[i]);
      b.textContent = state.active === i ? '请点图中' : state.anchors[i] ? '✓ 已定位' : '定位';
      b.title = state.anchors[i] ? `原图像素 (${state.anchors[i].x.toFixed(1)}, ${state.anchors[i].y.toFixed(1)})，点击可重选` : `点击后，在图中选择 ${names[i]} 的刻度位置`;
      $(`anchorRow${i}`).classList.toggle('active', state.active === i);
    });
    $('calibrationState').textContent = ready ? '已校准' : `${state.anchors.filter(Boolean).length} / 2 点`;
    $('calibrationState').classList.toggle('done', !!ready);
    const complete = state.anchors.every(Boolean);
    $('calibrationHint').textContent = complete && !ready ? state.calibration.error : ready ? '校准完成。修改坐标设置会重新计算已有选点。' : '左下角为 (0,0)，右上角为 (1,1)。适用于水平、垂直的完整线性坐标轴。';
    $('calibrationHint').classList.toggle('error', complete && !ready);
    $('modeBadge').textContent = state.loading ? '图片解码中' : state.pinPlacing ? '放置固定镜' : state.active >= 0 ? `校准 ${names[state.active]}` : ready ? '可选点' : hasImage ? '待校准' : '等待图片';
    $('modeBadge').classList.toggle('ready', !!ready && state.active < 0);
    let instruction = '从左侧导入图片，或点击「试用示例」开始。';
    if (state.loading) instruction = state.busyMessage || '正在本地解码图片，请稍候…';
    else if (state.pinPlacing) instruction = '点击图片放置固定放大镜；跟随鼠标的放大镜仍自动显示。Esc 取消。';
    else if (state.active >= 0) {
      const i = state.active;
      instruction = i === 0 ? '请点击坐标系左下角 (0,0) 原点。放大镜会自动跟随鼠标辅助定位。' : '请点击坐标系右上角 (1,1) 的交点；可用放大镜对准辅助虚线。';
    } else if (ready) instruction = '移动鼠标预览读数，点击曲线保存。可使用缩放与方向键精确定位。';
    else if (hasImage) instruction = complete ? '校准设置有误，请检查左侧提示并修正。' : '点击「开始校准」，依次选择坐标系左下角 (0,0) 和右上角 (1,1)。';
    $('instructionText').textContent = instruction;
    $('instruction').classList.toggle('active', state.active >= 0 || state.pinPlacing);
    $('undoButton').disabled = $('clearButton').disabled = !state.points.length || state.loading;
    $('exportButton').disabled = !state.points.length || !ready || state.loading;
  }
  function showReadout(point) {
    const result = state.active < 0 ? readPoint(point) : null;
    const valid = result && result.valid;
    $('sensitivityValue').innerHTML = `${valid ? (result.sensitivity * 100).toFixed(2) : '—'}<small>%</small>`;
    $('specificityValue').innerHTML = `${valid ? (result.specificity * 100).toFixed(2) : '—'}<small>%</small>`;
    $('fprValue').textContent = valid ? pct(result.fpr) : '—';
    $('readoutTitle').textContent = state.hover && state.active < 0 ? '实时预览' : point && point.id ? `选点 P${point.id}` : '当前读数';
    $('readoutHint').textContent = state.active >= 0 ? '请先完成坐标校准' : !usable() ? '完成校准后，移动鼠标预览' : result && !result.valid ? '超出 0–100% 范围，不记录此点' : state.hover ? '点击曲线即可保存此点' : point ? '已保存到下方选点记录' : '移动鼠标到曲线上预览';
  }
  function fitScale() { return Math.min((viewport.clientWidth - 40) / state.width, (viewport.clientHeight - 40) / state.height, 1); }
  function applyScale(next, center) {
    if (!state.image) return;
    const oldScale = state.scale;
    const oldCenter = center || { x: viewport.scrollLeft + viewport.clientWidth / 2, y: viewport.scrollTop + viewport.clientHeight / 2 };
    state.scale = Math.max(Math.min(fitScale(), .05), Math.min(8, next));
    const w = state.width * state.scale, h = state.height * state.scale;
    $('imageSurface').style.width = `${w}px`; $('imageSurface').style.height = `${h}px`;
    // Only the visible window is rasterized, so large scans can be zoomed without creating huge canvases.
    overlay.style.width = `${w}px`; overlay.style.height = `${h}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    overlay.width = Math.ceil(Math.min(w, viewport.clientWidth) * dpr);
    overlay.height = Math.ceil(Math.min(h, viewport.clientHeight) * dpr);
    overlay.style.width = `${Math.min(w, viewport.clientWidth)}px`;
    overlay.style.height = `${Math.min(h, viewport.clientHeight)}px`;
    $('zoomLabel').textContent = `${Math.round(state.scale * 100)}%`;
    if (!state.fit) { viewport.scrollLeft = oldCenter.x * state.scale / oldScale - viewport.clientWidth / 2; viewport.scrollTop = oldCenter.y * state.scale / oldScale - viewport.clientHeight / 2; }
    else { viewport.scrollLeft = 0; viewport.scrollTop = 0; }
    draw();
  }
  function overlayOrigin() {
    const surface = $('imageSurface');
    const x = Math.min(Math.max(0, surface.clientWidth - parseFloat(overlay.style.width)), Math.max(0, viewport.scrollLeft - surface.offsetLeft));
    const y = Math.min(Math.max(0, surface.clientHeight - parseFloat(overlay.style.height)), Math.max(0, viewport.scrollTop - surface.offsetTop));
    overlay.style.left = `${x}px`; overlay.style.top = `${y}px`;
    return { x, y };
  }
  function draw() {
    if (!state.image) return;
    const origin = overlayOrigin(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, overlay.width / dpr, overlay.height / dpr);
    const screen = p => ({ x: p.x * state.scale - origin.x, y: p.y * state.scale - origin.y });
    drawGuides(ctx, screen, overlay.width / dpr, overlay.height / dpr);
    renderPinnedMagnifier();
  }
  function drawGuides(painter, screen, width, height) {
    painter.lineWidth = 1;
    if (usable()) {
      const lower = screen(state.anchors[0]), upper = screen(state.anchors[1]);
      painter.strokeStyle = '#277a66'; painter.lineWidth = 1.3; painter.setLineDash([]);
      painter.strokeRect(lower.x, upper.y, upper.x - lower.x, lower.y - upper.y);
      painter.strokeStyle = '#277a66aa'; painter.setLineDash([6, 5]);
      painter.beginPath(); painter.moveTo(lower.x, lower.y); painter.lineTo(upper.x, upper.y); painter.stroke();
      painter.setLineDash([]);
    }
    state.anchors.forEach((p, i) => {
      if (!p) return; const q = screen(p); painter.strokeStyle = colors[i]; painter.lineWidth = 1.5;
      painter.beginPath(); painter.arc(q.x, q.y, 4, 0, Math.PI * 2); painter.stroke();
      painter.fillStyle = colors[i]; painter.font = 'bold 10px sans-serif'; painter.fillText(i === 0 ? '(0, 0)' : '(1, 1)', q.x + 7, q.y + (i === 0 ? 17 : -8));
    });
    state.points.forEach(p => {
      const q = screen(p), result = readPoint(p); painter.fillStyle = result?.valid ? '#267c59' : '#b5663c'; painter.strokeStyle = painter.fillStyle; painter.lineWidth = 1.8;
      painter.beginPath(); painter.arc(q.x, q.y, p.id === state.selected ? 5 : 4, 0, Math.PI * 2); painter.stroke();
      painter.font = 'bold 10px sans-serif'; painter.strokeStyle = '#fff'; painter.lineWidth = 3; painter.strokeText(`P${p.id}`, q.x + 8, q.y - 8); painter.fillText(`P${p.id}`, q.x + 8, q.y - 8);
    });
    if (state.hover) {
      const q = screen(state.hover); painter.strokeStyle = '#397f63aa'; painter.lineWidth = 1; painter.setLineDash([4, 4]); painter.beginPath(); painter.moveTo(q.x, 0); painter.lineTo(q.x, q.y - 6); painter.moveTo(q.x, q.y + 6); painter.lineTo(q.x, height); painter.moveTo(0, q.y); painter.lineTo(q.x - 6, q.y); painter.moveTo(q.x + 6, q.y); painter.lineTo(width, q.y); painter.stroke(); painter.setLineDash([]);
      painter.beginPath(); painter.arc(q.x, q.y, 5, 0, Math.PI * 2); painter.strokeStyle = '#286b51'; painter.stroke();
    }
  }
  function pointFromEvent(event) {
    const rect = $('imageSurface').getBoundingClientRect();
    return { x: (event.clientX - rect.left) / state.scale, y: (event.clientY - rect.top) / state.scale };
  }
  const inside = p => p.x >= 0 && p.y >= 0 && p.x <= state.width && p.y <= state.height;
  function resetSnapSampling() {
    // Sample only a small patch from the original image, never from overlays or labels.
    sampleCanvas.width = 1; sampleCanvas.height = 1; snapReadable = true; rawPointer = null;
  }
  function resolvePointer(point, bypass = false) {
    if (!state.snapEnabled || bypass || state.pinPlacing || !snapReadable) return { point, snapped: false };
    const radius = Math.min(24, Math.max(2, 8 / state.scale)), padding = Math.ceil(radius) + 8;
    const left = Math.max(0, Math.floor(point.x) - padding), top = Math.max(0, Math.floor(point.y) - padding);
    const width = Math.min(state.width - left, padding * 2 + 1), height = Math.min(state.height - top, padding * 2 + 1);
    try {
      sampleCanvas.width = width; sampleCanvas.height = height;
      sampleContext.drawImage(state.image, left, top, width, height, 0, 0, width, height);
      const image = sampleContext.getImageData(0, 0, width, height);
      const accept = p => state.active >= 0 || !usable() || readPoint({ x: p.x + left, y: p.y + top }).valid;
      const hit = ROCSnap.find(image, { x: point.x - left, y: point.y - top }, radius, accept);
      if (hit) return { point: { x: hit.x + left, y: hit.y + top }, snapped: true };
    } catch {
      snapReadable = false; toast('此图片无法读取像素用于吸附，仍可手动选点。', true);
    }
    return { point, snapped: false };
  }
  function previewPointer() {
    if (!rawPointer || !state.image || state.loading) return;
    const resolved = resolvePointer(rawPointer, altHeld);
    state.hover = resolved.point;
    $('positionLabel').textContent = `原图像素 x ${state.hover.x.toFixed(1)} · y ${state.hover.y.toFixed(1)}${resolved.snapped ? ' · 已吸附' : altHeld ? ' · Alt 自由选点' : ''}`;
    draw(); showReadout(state.hover); showMagnifier(state.hover);
  }
  function movePointer(event) {
    if (!state.image || state.loading) return;
    const point = pointFromEvent(event); if (!inside(point)) return;
    rawPointer = point; altHeld = event.altKey;
    cancelAnimationFrame(frame); frame = requestAnimationFrame(previewPointer);
  }
  function paintLens(canvas, point, live = false) {
    const m = canvas.getContext('2d'), zoom = Number($('magnifierZoom').value);
    const w = canvas.width, h = canvas.height;
    m.clearRect(0, 0, w, h); m.fillStyle = '#fff'; m.fillRect(0, 0, w, h); m.imageSmoothingEnabled = false;
    m.drawImage(state.image, point.x - w / (2 * zoom), point.y - h / (2 * zoom), w / zoom, h / zoom, 0, 0, w, h);
    if (live) {
      drawGuides(m, p => ({ x: (p.x - point.x) * zoom + w / 2, y: (p.y - point.y) * zoom + h / 2 }), w, h);
    } else {
      m.strokeStyle = '#ffffffbb'; m.lineWidth = 3;
      function crosshair() {
        m.beginPath(); m.moveTo(w/2, 0); m.lineTo(w/2, h/2-6); m.moveTo(w/2, h/2+6); m.lineTo(w/2, h);
        m.moveTo(0, h/2); m.lineTo(w/2-6, h/2); m.moveTo(w/2+6, h/2); m.lineTo(w, h/2); m.stroke();
      }
      crosshair(); m.strokeStyle = '#276c56'; m.lineWidth = 1; crosshair();
    }
  }
  function showMagnifier(point) {
    const box = $('magnifier');
    if (!state.image || !point) { box.hidden = true; return; }
    paintLens($('magnifierCanvas'), point);
    const zoom = Number($('magnifierZoom').value);
    $('magnifierCaption').textContent = `原图 ${zoom}× · 中心为选点位置`;
    const rect = $('imageSurface').getBoundingClientRect(), view = viewport.getBoundingClientRect();
    const px = rect.left + point.x * state.scale, py = rect.top + point.y * state.scale;
    const width = 194, height = 218;
    const left = Math.max(8, view.left + 8), right = Math.min(window.innerWidth - 8, view.right - 8);
    const top = Math.max(8, view.top + 8), bottom = Math.min(window.innerHeight - 8, view.bottom - 8);
    let x = px + 24, y = py - height - 20;
    if (x + width > right) x = px - width - 24;
    if (y < top) y = py + 24;
    const clamp = (x, y) => ({ x: Math.max(left, Math.min(x, right - width)), y: Math.max(top, Math.min(y, bottom - height)) });
    let position = clamp(x, y);
    const fixedRects = [...lensNodes.values()].map(node => node.box.getBoundingClientRect());
    if (fixedRects.length) {
      const overlapArea = p => fixedRects.reduce((sum, r) => sum + Math.max(0, Math.min(p.x + width, r.right + 8) - Math.max(p.x, r.left - 8)) * Math.max(0, Math.min(p.y + height, r.bottom + 8) - Math.max(p.y, r.top - 8)), 0);
      if (overlapArea(position) > 0) {
        const candidates = [position, ...[[px - width - 24, py + 24], [px + 24, py + 24], [px - width - 24, py - height - 20], [px + 24, py - height - 20], [left, top], [right - width, top], [left, bottom - height], [right - width, bottom - height]].map(([x, y]) => clamp(x, y))];
        position = candidates.reduce((best, candidate) => overlapArea(candidate) < overlapArea(best) ? candidate : best, position);
      }
    }
    box.style.left = `${position.x}px`;
    box.style.top = `${position.y}px`;
    box.hidden = false;
  }
  function renderPinnedMagnifier() {
    const ids = new Set(state.image ? state.pinnedLenses.map(p => p.id) : []);
    for (const [id, node] of lensNodes) {
      if (!ids.has(id)) { node.box.remove(); lensNodes.delete(id); if (lensDrag?.lensId === id) lensDrag = null; }
    }
    if (!state.image) return;
    const sw = viewerStage.clientWidth, sh = viewerStage.clientHeight;
    state.pinnedLenses.forEach((p, index) => {
      let node = lensNodes.get(p.id);
      if (!node) {
        const box = $('pinnedLensTemplate').content.firstElementChild.cloneNode(true);
        box.dataset.lensId = String(p.id); box.setAttribute('aria-label', `固定放大镜 ${p.id}`);
        box.querySelector('.pinned-lens-title').textContent = `固定放大镜 ${p.id}`;
        box.querySelector('.close-pinned-lens').setAttribute('aria-label', `关闭固定放大镜 ${p.id}`);
        box.querySelector('.lens-resize-handle').setAttribute('aria-label', `调整固定镜 ${p.id} 大小`);
        box.querySelector('.pinned-lens-canvas').setAttribute('aria-label', `固定镜 ${p.id} 的实时画面`);
        node = { box, canvas: box.querySelector('.pinned-lens-canvas'), caption: box.querySelector('.pinned-lens-caption') };
        lensNodes.set(p.id, node); bindLensControls(box, p.id); viewerStage.append(box);
      }
      p.width = Math.min(sw, Math.max(160, p.width)); p.height = Math.min(sh, Math.max(150, p.height));
      p.left = Math.max(0, Math.min(p.left, sw - p.width)); p.top = Math.max(0, Math.min(p.top, sh - p.height));
      Object.assign(node.box.style, { left: `${p.left}px`, top: `${p.top}px`, width: `${p.width}px`, height: `${p.height}px`, zIndex: String(4 + index) });
      const w = Math.max(1, Math.round(p.width - 2)), h = Math.max(1, Math.round(p.height - 58));
      if (node.canvas.width !== w) node.canvas.width = w;
      if (node.canvas.height !== h) node.canvas.height = h;
      paintLens(node.canvas, p, true);
      node.caption.textContent = `${$('magnifierZoom').value}× · 实时 · x ${p.x.toFixed(1)} · y ${p.y.toFixed(1)}`;
    });
  }
  function placePinnedMagnifier(point) {
    if (state.pinnedLenses.length >= 100) { state.pinPlacing = false; updateUI(); toast('固定镜已达 100 个，请先关闭不需要的窗口。'); return; }
    const img = $('imageSurface').getBoundingClientRect(), area = viewerStage.getBoundingClientRect();
    const x = img.left - area.left + point.x * state.scale, y = img.top - area.top + point.y * state.scale;
    const width = Math.min(260, area.width), height = Math.min(260, area.height);
    state.pinnedLenses.push({ id: state.nextLensId++, ...point, width, height, left: x + width + 24 <= area.width ? x + 24 : x - width - 24, top: y + height + 24 <= area.height ? y + 24 : y - height - 24 });
    state.pinPlacing = false; renderPinnedMagnifier(); updateUI();
    toast(`固定镜 ${state.nextLensId - 1} 已添加；可再次点击按钮继续添加。`);
  }
  function leavePointer() {
    cancelAnimationFrame(frame); rawPointer = null; state.hover = null; $('magnifier').hidden = true; draw(); showReadout(selectedPoint()); $('positionLabel').textContent = '图像坐标 —';
  }
  function recordPoint(point) {
    if (!state.image || state.loading || !inside(point)) return;
    if (state.pinPlacing) { placePinnedMagnifier(point); return; }
    if (state.active >= 0) {
      const index = state.active; state.anchors[index] = { ...point };
      const next = state.anchors.findIndex((p, i) => i > index && !p);
      state.active = next >= 0 ? next : state.anchors.findIndex(p => !p);
      refreshCalibration();
      if (state.active < 0 && usable()) toast('校准完成，现在可以点击曲线读取并记录。');
      return;
    }
    if (!usable()) { toast('请先完成左侧的两点校准。'); return; }
    const result = readPoint(point);
    if (!result.valid) { toast('该位置的读数超出 0–100%，请检查选点或坐标校准。', true); return; }
    const p = { ...point, id: state.nextId++, label: $('curveLabel').value.trim() };
    state.points.push(p); state.selected = p.id; renderRecords(); updateUI(); draw(); showReadout(p);
  }
  function renderRecords() {
    const body = $('recordsBody'); body.replaceChildren(); $('recordCount').textContent = state.points.length;
    if (!state.points.length) { const tr = body.insertRow(), cell = tr.insertCell(); tr.className = 'empty-row'; cell.colSpan = 6; cell.textContent = '选中的点会保存在这里。'; return; }
    for (const p of [...state.points].reverse()) {
      const r = readPoint(p), row = body.insertRow(); row.classList.toggle('selected-row', p.id === state.selected); row.classList.toggle('invalid-row', !r?.valid);
      const values = [`P${p.id}`, p.label || '—', r?.valid ? pct(r.sensitivity) : '校准无效 / 超界', r?.valid ? pct(r.specificity) : '—', r?.valid ? pct(r.fpr) : '—'];
      values.forEach((text, i) => { const td = row.insertCell(); td.textContent = text; if (i === 1) { td.className = 'label-cell'; td.title = p.label; } });
      row.addEventListener('click', () => { state.selected = p.id; state.hover = null; showReadout(p); renderRecords(); draw(); });
      const button = document.createElement('button'); button.textContent = '×'; button.setAttribute('aria-label', `删除 P${p.id}`);
      button.addEventListener('click', event => { event.stopPropagation(); state.points = state.points.filter(x => x.id !== p.id); afterDelete(); }); row.insertCell().append(button);
    }
  }
  function afterDelete() { state.selected = state.points.at(-1)?.id ?? null; state.hover = null; renderRecords(); updateUI(); draw(); showReadout(selectedPoint()); }
  function csvCell(value) {
    let text = String(value ?? '');
    // Keep user-controlled labels and filenames literal in spreadsheet applications.
    if (/^[=+\-@\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }
  function exportCSV() {
    if (!usable() || !state.points.length) return;
    const rows = [['point_id', 'image', 'curve_label', 'pixel_x', 'pixel_y', 'sensitivity', 'specificity', 'false_positive_rate', 'sensitivity_percent', 'specificity_percent', 'valid', 'x_axis_meaning', 'calibration_method', 'origin_x_value', 'origin_y_value', 'origin_pixel_x', 'origin_pixel_y', 'upper_right_x_value', 'upper_right_y_value', 'upper_right_pixel_x', 'upper_right_pixel_y']];
    for (const p of state.points) {
      const r = readPoint(p);
      rows.push([`P${p.id}`, state.filename, p.label, p.x.toFixed(4), p.y.toFixed(4), r.valid ? r.sensitivity.toFixed(8) : '', r.valid ? r.specificity.toFixed(8) : '', r.valid ? r.fpr.toFixed(8) : '', r.valid ? (r.sensitivity * 100).toFixed(4) : '', r.valid ? (r.specificity * 100).toFixed(4) : '', r.valid ? 'true' : 'false', $('xMeaning').value, 'two_corners', ...state.anchors.flatMap((p, i) => [i, i, p.x.toFixed(4), p.y.toFixed(4)])]);
    }
    const blob = new Blob(['\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = `${state.filename.replace(/\.[^.]+$/, '') || 'ROC'}_选点读数.csv`; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast(`已导出 ${state.points.length} 个点（数值列以 0–1 为主，同时附百分数）。`);
  }
  function downloadFile(blob, filename) {
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const blobDataURL = blob => new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('无法读取图片数据。')); reader.readAsDataURL(blob);
  });
  function currentProjectName() {
    const name = $('projectName').value.trim() || '默认工作1';
    $('projectName').value = name; return name;
  }
  function projectFilename(name) {
    let stem = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\.roc\.json$/i, '').replace(/[. ]+$/g, '') || '默认工作1';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) stem = '_' + stem;
    return `${stem}.roc.json`;
  }
  async function saveProject() {
    if (!state.image || !imageBlob || state.loading) return;
    const projectName = currentProjectName(), filename = projectFilename(projectName);
    state.loading = true; state.busyMessage = '正在保存项目：图片、校准和选点…'; document.body.classList.add('loading'); updateUI();
    try {
      let handle = null;
      // Invoke the picker before any asynchronous serialization, while the click is still active.
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          handle = await window.showSaveFilePicker({
            id: 'roc-reader-project', suggestedName: filename,
            types: [{ description: 'ROC Reader 项目', accept: { 'application/json': ['.roc.json', '.json'] } }]
          });
        } catch (error) {
          if (error.name === 'AbortError') { toast('已取消保存。'); return; }
          if (!['SecurityError', 'NotAllowedError', 'NotSupportedError'].includes(error.name)) throw error;
        }
      }
      const snapshot = {
        format: 'roc-reader-project', version: 1, projectName, savedAt: new Date().toISOString(),
        image: { filename: state.filename, width: state.width, height: state.height },
        calibration: { method: 'two_corners', xAxisMeaning: $('xMeaning').value, anchors: state.anchors.map(p => p ? { ...p } : null), activeAnchor: state.active },
        points: state.points.map(p => ({ ...p, result: readPoint(p) })),
        view: { scale: state.scale, fit: state.fit, scrollLeft: viewport.scrollLeft, scrollTop: viewport.scrollTop, selected: state.selected, curveLabel: $('curveLabel').value, magnifierZoom: Number($('magnifierZoom').value), snapEnabled: state.snapEnabled, pinnedLenses: state.pinnedLenses.map(p => ({ ...p })) }
      };
      const blob = new Blob([imageBlob], { type: /\.svg$/i.test(state.filename) || /svg/i.test(imageBlob.type) ? 'image/svg+xml' : 'image/png' });
      snapshot.image.dataUrl = await blobDataURL(blob);
      ROCProject.validate(snapshot);
      const projectBlob = new Blob([JSON.stringify(snapshot)], { type: 'application/json;charset=utf-8' });
      if (handle) {
        let writable;
        try { writable = await handle.createWritable(); await writable.write(projectBlob); await writable.close(); }
        catch (error) { if (writable) { try { await writable.abort(); } catch {} } throw error; }
        toast(`已保存“${projectName}”，包含图片、校准坐标和 ${state.points.length} 个选点。`);
      } else {
        downloadFile(projectBlob, filename);
        toast('当前浏览器无法打开另存为窗口，已交由浏览器下载；保存位置由浏览器下载设置决定。');
      }
    } catch (error) { toast(`保存失败：${error.message}`, true); }
    finally { state.loading = false; state.busyMessage = ''; document.body.classList.remove('loading'); updateUI(); }
  }
  async function loadProject(file) {
    if (!file || state.loading) return;
    if (file.size > 300 * 1024 * 1024) { toast('项目文件超过 300 MB，请使用较小的项目。', true); $('projectInput').value = ''; return; }
    state.loading = true; state.busyMessage = '正在加载项目并验证图片和坐标…'; document.body.classList.add('loading'); leavePointer(); updateUI();
    let decoded;
    try {
      let data;
      try { data = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); } catch { throw new Error('项目文件不是有效的 JSON，文件可能损坏。'); }
      const project = ROCProject.validate(data);
      const [prefix, encoded] = project.image.dataUrl.split(','), binary = atob(encoded), bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: prefix.includes('svg') ? 'image/svg+xml' : 'image/png' });
      decoded = await imageFromBlob(blob);
      checkDimensions(decoded.img.naturalWidth, decoded.img.naturalHeight);
      if (decoded.img.naturalWidth !== project.image.width || decoded.img.naturalHeight !== project.image.height) throw new Error('内嵌图片尺寸与项目坐标信息不一致，未替换当前内容。');
      if (state.image && !confirm('加载项目将替换当前图片、校准和选点。未保存的内容请先保存项目。继续加载？')) return;
      if (imageURL) URL.revokeObjectURL(imageURL);
      imageURL = decoded.url; imageBlob = decoded.blob; state.image = decoded.img;
      $('projectName').value = project.projectName;
      state.filename = project.image.filename; state.width = project.image.width; state.height = project.image.height;
      state.anchors = project.calibration.anchors; state.active = project.calibration.activeAnchor;
      state.points = project.points; state.nextId = Math.max(0, ...state.points.map(p => p.id)) + 1; state.selected = project.view.selected;
      state.hover = null; state.pinPlacing = false; state.pinnedLenses = project.view.pinnedLenses; state.nextLensId = Math.max(0, ...state.pinnedLenses.map(p => p.id)) + 1; state.fit = project.view.fit; state.snapEnabled = project.view.snapEnabled; resetSnapSampling();
      $('xMeaning').value = project.calibration.xAxisMeaning; $('curveLabel').value = project.view.curveLabel; $('magnifierZoom').value = String(project.view.magnifierZoom);
      $('rocImage').src = imageURL; $('imageSurface').hidden = false; $('emptyState').hidden = true;
      $('uploadTitle').textContent = $('uploadTitle').title = state.filename;
      $('imageMeta').textContent = `${state.width} × ${state.height} px · 从项目恢复`;
      $('fileState').textContent = '已导入'; $('fileState').classList.add('done');
      refreshCalibration(); applyScale(state.fit ? fitScale() : project.view.scale);
      viewport.scrollLeft = project.view.scrollLeft; viewport.scrollTop = project.view.scrollTop;
      draw(); showReadout(selectedPoint());
      toast(`项目已恢复：${state.points.length} 个选点，可继续校准和读图。`);
    } catch (error) { toast(`加载失败：${error.message}`, true); }
    finally {
      if (decoded?.url && decoded.url !== imageURL) URL.revokeObjectURL(decoded.url);
      state.loading = false; state.busyMessage = ''; document.body.classList.remove('loading'); $('projectInput').value = ''; updateUI();
    }
  }
  const loaders = new Map();
  function loadScript(path) {
    if (!loaders.has(path)) loaders.set(path, new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = path; script.onload = resolve; script.onerror = () => { loaders.delete(path); script.remove(); reject(new Error('本地解码组件缺失，请保留 vendor 文件夹与网页在同一目录。')); }; document.head.append(script); }));
    return loaders.get(path);
  }
  function imageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob), img = new Image();
      img.onload = () => resolve({ img, url, blob }); img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('浏览器无法解码此图片。')); }; img.src = url;
    });
  }
  async function decodeFile(file) {
    const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    const head = String.fromCharCode(...bytes);
    const tiff = /\.(tif|tiff)$/i.test(file.name) || /image\/tiff/i.test(file.type) || (bytes[0] === 73 && bytes[1] === 73 && bytes[2] === 42) || (bytes[0] === 77 && bytes[1] === 77 && bytes[3] === 42);
    const heic = /\.(heic|heif)$/i.test(file.name) || /image\/hei[cf]/i.test(file.type) || /ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(head);
    if (tiff) {
      await loadScript('vendor/pako.min.js'); await loadScript('vendor/utif.js');
      const buffer = await file.arrayBuffer(), pages = UTIF.decode(buffer), first = pages.find(page => page.t256 && page.t257);
      if (!first) throw new Error('没有找到可读取的 TIFF 图像页。');
      const width = Number(first.t256[0]), height = Number(first.t257[0]);
      checkDimensions(width, height); UTIF.decodeImage(buffer, first);
      const data = UTIF.toRGBA8(first); if (!data.length) throw new Error('此 TIFF 编码无法解码，请转为 PNG。');
      const c = document.createElement('canvas'); c.width = width; c.height = height; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
      const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png')); if (!blob) throw new Error('TIFF 图像转换失败。');
      const result = await imageFromBlob(blob); result.note = pages.length > 1 ? ' · 读取第 1 页' : ''; return result;
    }
    try { return await imageFromBlob(file); }
    catch (error) {
      if (!heic) throw error;
      await loadScript('vendor/heic2any.min.js');
      let decoded;
      try { decoded = await heic2any({ blob: file, toType: 'image/png', multiple: false }); }
      catch { throw new Error('此 HEIC/HEIF 编码无法解码，请先转换为 PNG 或 JPEG。'); }
      const result = await imageFromBlob(Array.isArray(decoded) ? decoded[0] : decoded); result.note = ' · HEIC/HEIF 第 1 张'; return result;
    }
  }
  function checkDimensions(width, height) {
    if (!(width > 0 && height > 0) || width * height > 50000000 || width > 30000 || height > 30000) throw new Error('图片尺寸无效或过大（限 5000 万像素、单边 30000 像素），请缩小后重试。');
  }
  async function loadFile(file, demo = false) {
    if (!file || state.loading) return;
    if (file.size > 100 * 1024 * 1024) { toast('文件超过 100 MB，请缩小图片后重试。', true); return; }
    if (state.points.length && !confirm('更换图片将清除当前校准和选点。若需要保留，请取消并先保存项目或导出 CSV。继续更换？')) return;
    state.loading = true; document.body.classList.add('loading'); leavePointer(); updateUI();
    let result;
    try {
      result = await decodeFile(file); checkDimensions(result.img.naturalWidth, result.img.naturalHeight);
      // Freeze animations so the calibration remains attached to one image frame.
      let frozen = result;
      if (!/svg/i.test(file.type) && !/\.svg$/i.test(file.name)) {
        const canvas = document.createElement('canvas'); canvas.width = result.img.naturalWidth; canvas.height = result.img.naturalHeight;
        canvas.getContext('2d').drawImage(result.img, 0, 0);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('无法生成用于选点的静态图片。');
        frozen = await imageFromBlob(blob); URL.revokeObjectURL(result.url);
      }
      if (imageURL) URL.revokeObjectURL(imageURL); imageURL = frozen.url; imageBlob = frozen.blob;
      state.image = frozen.img; state.filename = file.name || '粘贴的图片'; state.width = frozen.img.naturalWidth; state.height = frozen.img.naturalHeight;
      state.anchors = [null, null]; state.active = -1; state.points = []; state.selected = null; state.nextId = 1; state.hover = null; state.fit = true; state.pinPlacing = false; state.pinnedLenses = []; state.nextLensId = 1; resetSnapSampling();
      // A new image may use different axes: reset assumptions and require calibration again.
      $('xMeaning').value = 'fpr';
      $('rocImage').src = imageURL; $('imageSurface').hidden = false; $('emptyState').hidden = true;
      $('uploadTitle').textContent = state.filename; $('uploadTitle').title = state.filename;
      $('imageMeta').textContent = `${state.width} × ${state.height} px · ${(file.size / 1024).toFixed(0)} KB${result.note || ''}`;
      $('fileState').textContent = '已导入'; $('fileState').classList.add('done');
      if (demo) state.anchors = [{ x: 90, y: 500 }, { x: 690, y: 50 }];
      refreshCalibration(); applyScale(fitScale());
      toast(demo ? '示例已预校准。点击绿色或蓝色曲线试读，也可重新校准练习。' : '图片已导入。请确认坐标类型，并完成两点校准。');
    } catch (error) {
      if (result?.url && result.url !== imageURL) URL.revokeObjectURL(result.url);
      toast(error.message === '浏览器无法解码此图片。' ? '无法读取此图片格式或文件已损坏。请转换为 PNG、JPEG 或 TIFF 后重试。' : error.message, true);
    } finally { state.loading = false; document.body.classList.remove('loading'); $('fileInput').value = ''; updateUI(); }
  }
  function createDemo() {
    const grid = Array.from({ length: 6 }, (_, i) => { const x = 90 + i * 120, y = 500 - i * 90, v = (i / 5).toFixed(1); return `<path d="M${x} 50V500M90 ${y}H690" stroke="#e8ece9"/><text x="${x}" y="526" text-anchor="middle">${v}</text><text x="73" y="${y + 5}" text-anchor="end">${v}</text>`; }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="580" viewBox="0 0 760 580"><rect width="760" height="580" fill="white"/><g font-family="Arial,sans-serif" font-size="14" fill="#66746c">${grid}<path d="M90 50V500H690" stroke="#65746b" stroke-width="1.5" fill="none"/><path d="M90 500 690 50" stroke="#bbc5bf" stroke-dasharray="7 6"/><path d="M90 500 108 320 138 230 180 162.5 240 122 330 90.5 450 68 570 54.5 690 50" fill="none" stroke="#287654" stroke-width="3" stroke-linejoin="round"/><path d="M90 500 120 387.5 162 297.5 222 230 300 167 390 122 510 81.5 630 59 690 50" fill="none" stroke="#6c89a8" stroke-width="2.5" stroke-linejoin="round"/><text x="390" y="565" text-anchor="middle" font-size="16">1 − Specificity (False positive rate)</text><text transform="translate(25 275) rotate(-90)" text-anchor="middle" font-size="16">Sensitivity (True positive rate)</text><text x="90" y="28" font-size="16" font-weight="bold" fill="#344a3c">ROC curves · illustrative example</text><rect x="449" y="355" width="212" height="90" rx="5" fill="#fafcf9" stroke="#e4eae2"/><path d="M468 380h30" stroke="#287654" stroke-width="3"/><text x="510" y="385">Model A (example)</text><path d="M468 414h30" stroke="#6c89a8" stroke-width="2.5"/><text x="510" y="419">Model B (example)</text></g></svg>`;
    return new File([svg], 'ROC_示例.svg', { type: 'image/svg+xml' });
  }
  $('fileInput').addEventListener('change', e => loadFile(e.target.files[0]));
  $('emptyImport').addEventListener('click', () => $('fileInput').click());
  $('demoButton').addEventListener('click', () => loadFile(createDemo(), true));
  $('calibrateButton').addEventListener('click', () => {
    if (state.active >= 0) { state.active = -1; refreshCalibration(); return; }
    state.anchors = [null, null]; state.active = 0; refreshCalibration();
  });
  $('magnifierButton').addEventListener('click', () => {
    state.pinPlacing = !state.pinPlacing; updateUI();
  });
  $('magnifierZoom').addEventListener('change', () => { showMagnifier(state.hover); renderPinnedMagnifier(); });
  function bindLensControls(box, lensId) {
    const getLens = () => state.pinnedLenses.find(p => p.id === lensId);
    box.addEventListener('pointerdown', () => {
      const p = getLens(); if (!p || state.loading) return;
      state.pinnedLenses = [...state.pinnedLenses.filter(lens => lens.id !== lensId), p];
      renderPinnedMagnifier();
    });
    box.querySelector('.close-pinned-lens').addEventListener('click', event => {
      event.stopPropagation(); if (state.loading) return;
      state.pinnedLenses = state.pinnedLenses.filter(p => p.id !== lensId); renderPinnedMagnifier();
    });
    function start(event, mode) {
      const p = getLens();
      if (!p || state.loading || (mode === 'move' && event.target.closest('button'))) return;
      event.preventDefault();
      lensDrag = { ...p, pointerId: event.pointerId, lensId, mode, startX: event.clientX, startY: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const header = box.querySelector('.pinned-lens-header'), resize = box.querySelector('.lens-resize-handle');
    header.addEventListener('pointerdown', event => start(event, 'move'));
    resize.addEventListener('pointerdown', event => start(event, 'resize'));
    for (const control of [header, resize]) {
      control.addEventListener('pointermove', event => {
        const p = getLens();
        if (!lensDrag || lensDrag.lensId !== lensId || lensDrag.pointerId !== event.pointerId || !p) return;
        const dx = event.clientX - lensDrag.startX, dy = event.clientY - lensDrag.startY;
        if (lensDrag.mode === 'move') { p.left = lensDrag.left + dx; p.top = lensDrag.top + dy; }
        else {
          p.width = Math.min(viewerStage.clientWidth - p.left, Math.max(160, lensDrag.width + dx));
          p.height = Math.min(viewerStage.clientHeight - p.top, Math.max(150, lensDrag.height + dy));
        }
        renderPinnedMagnifier();
      });
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) control.addEventListener(name, () => { if (lensDrag?.lensId === lensId) lensDrag = null; });
    }
    resize.addEventListener('keydown', event => {
      const p = getLens(); if (!p || state.loading) return;
      const direction = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
      if (!direction) return; event.preventDefault();
      p.width = Math.min(viewerStage.clientWidth - p.left, p.width + direction[0]);
      p.height = Math.min(viewerStage.clientHeight - p.top, p.height + direction[1]); renderPinnedMagnifier();
    });
  }
  $('snapButton').addEventListener('click', () => { state.snapEnabled = !state.snapEnabled; updateUI(); previewPointer(); });
  $('xMeaning').addEventListener('change', refreshCalibration);
  $('zoomIn').addEventListener('click', () => { state.fit = false; leavePointer(); applyScale(state.scale * 1.3); });
  $('zoomOut').addEventListener('click', () => { state.fit = false; leavePointer(); applyScale(state.scale / 1.3); });
  $('fitButton').addEventListener('click', () => { state.fit = true; leavePointer(); applyScale(fitScale()); });
  viewport.addEventListener('wheel', event => { if (!state.image || !(event.ctrlKey || event.metaKey)) return; event.preventDefault(); state.fit = false; leavePointer(); applyScale(state.scale * (event.deltaY > 0 ? 1 / 1.12 : 1.12)); }, { passive: false });
  viewport.addEventListener('scroll', () => { leavePointer(); });
  overlay.addEventListener('pointermove', movePointer);
  overlay.addEventListener('pointerleave', leavePointer);
  overlay.addEventListener('click', event => {
    if (state.loading || !state.image) return;
    overlay.focus({ preventScroll: true }); rawPointer = pointFromEvent(event); altHeld = event.altKey;
    cancelAnimationFrame(frame); previewPointer(); recordPoint(state.hover);
  });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Enter' && state.hover) { event.preventDefault(); recordPoint(state.hover); return; }
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction || !state.image) return;
    event.preventDefault(); cancelAnimationFrame(frame); rawPointer = null; const point = state.hover || selectedPoint() || { x: state.width / 2, y: state.height / 2 }, step = event.shiftKey ? 10 : 1;
    state.hover = { x: Math.max(0, Math.min(state.width, point.x + direction[0] * step)), y: Math.max(0, Math.min(state.height, point.y + direction[1] * step)) };
    $('positionLabel').textContent = `原图像素 x ${state.hover.x.toFixed(1)} · y ${state.hover.y.toFixed(1)}`; draw(); showReadout(state.hover); showMagnifier(state.hover);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Alt') { altHeld = true; previewPointer(); } });
  document.addEventListener('keyup', event => { if (event.key === 'Alt') { altHeld = false; previewPointer(); } });
  window.addEventListener('blur', () => { altHeld = false; leavePointer(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { if (state.pinPlacing) state.pinPlacing = false; else state.active = -1; leavePointer(); updateUI(); } });
  $('undoButton').addEventListener('click', () => { state.points.pop(); afterDelete(); });
  $('clearButton').addEventListener('click', () => { if (confirm('清空当前图片的所有选点记录？坐标校准将保留。')) { state.points = []; afterDelete(); } });
  $('exportButton').addEventListener('click', exportCSV);
  $('projectName').addEventListener('blur', currentProjectName);
  $('projectName').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } });
  $('saveProjectButton').addEventListener('click', saveProject);
  $('loadProjectButton').addEventListener('click', () => $('projectInput').click());
  $('projectInput').addEventListener('change', event => loadProject(event.target.files[0]));
  $('helpButton').addEventListener('click', () => $('helpDialog').showModal());
  ['closeHelp', 'closeHelpBottom'].forEach(id => $(id).addEventListener('click', () => $('helpDialog').close()));
  document.addEventListener('dragover', event => { if ([...event.dataTransfer.types].includes('Files')) { event.preventDefault(); document.body.classList.add('dragging'); } });
  document.addEventListener('dragleave', event => { if (!event.relatedTarget) document.body.classList.remove('dragging'); });
  document.addEventListener('drop', event => { event.preventDefault(); document.body.classList.remove('dragging'); const files = [...event.dataTransfer.files]; if (files.length) { if (/\.json$/i.test(files[0].name)) loadProject(files[0]); else loadFile(files[0]); } });
  document.addEventListener('paste', event => { const image = [...(event.clipboardData?.items || [])].find(item => item.type.startsWith('image/')); if (image) { event.preventDefault(); loadFile(image.getAsFile()); } });
  new ResizeObserver(() => { if (state.image) applyScale(state.fit ? fitScale() : state.scale); }).observe(viewport);
  window.addEventListener('beforeunload', event => { if (state.points.length) { event.preventDefault(); event.returnValue = ''; } });
  updateUI();
})();

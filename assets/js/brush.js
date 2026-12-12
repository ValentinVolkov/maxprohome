(() => {
  'use strict';

  // Lightweight non-interactive canvas: strokes are stored in document coordinates,
  // so drawings remain aligned with page content while the user scrolls.
  const canvas = document.getElementById('paintLayer');
  const clearButton = document.getElementById('clearPainting');
  if (!canvas || !clearButton) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const strokes = [];
  const MAX_STROKES = 120;
  const MAX_POINTS = 24000;
  let pointsTotal = 0;
  let current = null;
  let pointerId = null;
  let frame = 0;
  let width = 0;
  let height = 0;
  let ratio = 1;

  function enabled() {
    return document.body.classList.contains('fx-on');
  }

  function shouldIgnore(target) {
    return !(target instanceof Element) ||
      Boolean(target.closest('a,button,input,textarea,select,option,summary,dialog,[contenteditable],[role="button"],[role="link"],[data-no-paint]'));
  }

  function updateButton() {
    clearButton.hidden = !enabled() || strokes.length === 0;
  }

  function resize() {
    width = innerWidth;
    height = innerHeight;
    ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    scheduleDraw();
  }

  function drawStroke(stroke) {
    const pts = stroke.points;
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x - scrollX, pts[0].y - scrollY);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      ctx.lineTo(p.x - scrollX, p.y - scrollY);
    }
    const color = 'hsla(' + stroke.hue + ',100%,76%,.96)';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = 'hsla(' + stroke.hue + ',100%,64%,.95)';
    ctx.shadowBlur = 20;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'hsla(' + stroke.hue + ',100%,62%,.55)';
    if (pts.length === 1) {
      ctx.arc(pts[0].x - scrollX, pts[0].y - scrollY, .1, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.stroke();
  }

  function redraw() {
    frame = 0;
    ctx.clearRect(0, 0, width, height);
    if (!enabled()) return;
    for (const stroke of strokes) drawStroke(stroke);
  }

  function scheduleDraw() {
    if (!frame) frame = requestAnimationFrame(redraw);
  }

  function clearPainting() {
    strokes.length = 0;
    pointsTotal = 0;
    current = null;
    pointerId = null;
    document.body.classList.remove('is-painting');
    updateButton();
    scheduleDraw();
  }

  function addPoint(e) {
    if (!current) return;
    const point = {x: e.clientX + scrollX, y: e.clientY + scrollY};
    const pts = current.points;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(point.x - prev.x, point.y - prev.y) < 1.8) return;
    pts.push(point);
    pointsTotal++;
    if (pointsTotal > MAX_POINTS) {
      const oldest = strokes.shift();
      pointsTotal -= oldest.points.length;
      if (oldest === current) {
        current = null;
        pointerId = null;
      }
    }
    scheduleDraw();
  }

  document.addEventListener('pointerdown', e => {
    if (!enabled() || e.button !== 0 || current || shouldIgnore(e.target)) return;
    // Touch scrolling and standard mobile gestures keep their usual behavior.
    if (e.pointerType === 'touch') return;
    pointerId = e.pointerId;
    current = {hue: 181 + (strokes.length * 19) % 98, points: []};
    strokes.push(current);
    if (strokes.length > MAX_STROKES) {
      const oldest = strokes.shift();
      pointsTotal -= oldest.points.length;
    }
    document.body.classList.add('is-painting');
    addPoint(e);
    updateButton();
    e.preventDefault(); // No text selection or native image dragging while painting.
  }, true);

  document.addEventListener('pointermove', e => {
    if (pointerId === e.pointerId && current && enabled()) addPoint(e);
  }, {passive: true});

  function finish(e) {
    if (e && pointerId !== e.pointerId) return;
    pointerId = null;
    current = null;
    document.body.classList.remove('is-painting');
  }

  document.addEventListener('pointerup', finish);
  document.addEventListener('pointercancel', finish);
  addEventListener('blur', () => finish());
  document.addEventListener('dragstart', e => {
    if (current) e.preventDefault();
  }, true);

  clearButton.addEventListener('click', clearPainting);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && strokes.length && !document.querySelector('dialog[open]')) {
      clearPainting();
    }
  });

  // Existing effects switch remains the source of truth.
  const fxObserver = new MutationObserver(() => {
    if (!enabled()) clearPainting();
    else {
      updateButton();
      scheduleDraw();
    }
  });
  fxObserver.observe(document.body, {attributes: true, attributeFilter: ['class']});
  addEventListener('scroll', scheduleDraw, {passive: true});
  addEventListener('resize', resize, {passive: true});
  resize();
  updateButton();
})();

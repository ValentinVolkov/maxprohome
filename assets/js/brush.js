(() => {
  'use strict';

  // Lightweight non-interactive canvas: strokes are stored in document coordinates,
  // so drawings remain aligned with page content while the user scrolls.
  const canvas = document.getElementById('paintLayer');
  const clearButton = document.getElementById('clearPainting');
  if (!canvas || !clearButton) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const toggle=document.querySelector('.paint-toggle');
  toggle?.addEventListener('click',()=>{
    const on=document.body.classList.toggle('paint-on');
    toggle.setAttribute('aria-pressed',String(on));
    toggle.title=on?'Выключить кисть':'Рисовать кистью';
  });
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
    return document.body.classList.contains('paint-on');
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
  // Photo brush is rendered inside the modal itself. This is necessary because
  // a fullscreen <dialog> lives in the browser's top layer above page canvases.
  const gallery = document.getElementById('galleryDialog');
  const viewport = document.getElementById('photoViewport');
  const photo = document.getElementById('galleryPhoto');
  const photoCanvas = document.getElementById('photoPaintLayer');
  const photoClear = document.getElementById('clearPhotoPainting');
  if (gallery && viewport && photo && photoCanvas && photoClear) {
    const ink = photoCanvas.getContext('2d');
    if (ink) {
      let photoStrokes = [];
      let activePhotoStroke = null;
      let activePhotoPointer = null;
      let photoFrame = 0;
      let pw = 0, ph = 0, pdpr = 1;

      function photoButton() {
        photoClear.hidden = !enabled() || !gallery.open || photoStrokes.length === 0;
      }
      function photoResize() {
        const rect = viewport.getBoundingClientRect();
        pw = Math.max(1, rect.width);
        ph = Math.max(1, rect.height);
        pdpr = Math.min(devicePixelRatio || 1, 2);
        photoCanvas.width = Math.round(pw * pdpr);
        photoCanvas.height = Math.round(ph * pdpr);
        ink.setTransform(pdpr, 0, 0, pdpr, 0, 0);
        photoDraw();
      }
      function photoDraw() {
        photoFrame = 0;
        ink.clearRect(0, 0, pw, ph);
        if (!enabled() || !gallery.open) return;
        for (const stroke of photoStrokes) {
          if (!stroke.points.length) continue;
          ink.beginPath();
          const first = stroke.points[0];
          ink.moveTo(first.x, first.y);
          for (let i = 1; i < stroke.points.length; i++) {
            const p = stroke.points[i];
            ink.lineTo(p.x, p.y);
          }
          if (stroke.points.length === 1) {
            ink.lineTo(first.x + .1, first.y + .1);
          }
          ink.lineCap = 'round';
          ink.lineJoin = 'round';
          ink.lineWidth = 6;
          ink.strokeStyle = 'rgba(58,220,255,.62)';
          ink.shadowColor = '#80e7ff';
          ink.shadowBlur = 20;
          ink.stroke();
          ink.lineWidth = 2.8;
          ink.shadowBlur = 7;
          ink.strokeStyle = '#b7f4ff';
          ink.stroke();
          ink.lineWidth = 1.1;
          ink.shadowBlur = 0;
          ink.strokeStyle = '#fff';
          ink.stroke();
        }
      }
      function schedulePhoto() {
        if (!photoFrame) photoFrame = requestAnimationFrame(photoDraw);
      }
      function clearPhoto() {
        photoStrokes = [];
        activePhotoStroke = null;
        activePhotoPointer = null;
        document.body.classList.remove('is-painting');
        photoButton();
        schedulePhoto();
      }
      function photoPoint(e) {
        const rect = viewport.getBoundingClientRect();
        return {
          x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
          y: Math.max(0, Math.min(rect.height, e.clientY - rect.top))
        };
      }
      viewport.addEventListener('pointerdown', e => {
        if (!enabled() || !gallery.open || e.button !== 0 ||
            e.pointerType === 'touch' || activePhotoPointer !== null) return;
        activePhotoPointer = e.pointerId;
        activePhotoStroke = {points: [photoPoint(e)]};
        photoStrokes.push(activePhotoStroke);
        if (photoStrokes.length > 100) photoStrokes.shift();
        document.body.classList.add('is-painting');
        photoButton();
        schedulePhoto();
        e.preventDefault();
        // Keep the gallery's image-pan handler from capturing the pointer while painting.
        e.stopPropagation();
      }, true);
      document.addEventListener('pointermove', e => {
        if (activePhotoPointer !== e.pointerId || !activePhotoStroke) return;
        const p = photoPoint(e);
        const pts = activePhotoStroke.points;
        const prev = pts[pts.length - 1];
        if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1.5) {
          if (pts.length < 4000) pts.push(p);
          schedulePhoto();
        }
      }, {passive: true});
      function finishPhoto(e) {
        if (e && activePhotoPointer !== e.pointerId) return;
        activePhotoPointer = null;
        activePhotoStroke = null;
        document.body.classList.remove('is-painting');
      }
      document.addEventListener('pointerup', finishPhoto);
      document.addEventListener('pointercancel', finishPhoto);
      addEventListener('blur', () => finishPhoto());
      photoClear.addEventListener('click', clearPhoto);
      photo.addEventListener('load', photoResize);
      new MutationObserver(clearPhoto).observe(photo, {
        attributes: true, attributeFilter: ['src']
      });
      gallery.addEventListener('close', clearPhoto);
      new ResizeObserver(photoResize).observe(viewport);
      new MutationObserver(() => {
        if (!enabled()) clearPhoto();
        else {
          photoButton();
          schedulePhoto();
        }
      }).observe(document.body, {attributes: true, attributeFilter: ['class']});
      document.addEventListener('fullscreenchange', () => {
        requestAnimationFrame(photoResize);
      });
      photoResize();
    }
  }

  resize();
  updateButton();
})();

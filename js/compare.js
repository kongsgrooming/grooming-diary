/* 미용로그 — 비포·애프터 비교 카드 */
window.Compare = (function () {
  var W = 1080, H = 1350;
  var PAD = 44;
  var FONT = '"Ownglyph Malangaeul", "Apple SD Gothic Neo", ui-rounded, "SF Pro Rounded", sans-serif';
  var LAYOUT = {
    stackA: { x: PAD, y: 206, w: W - PAD * 2, h: 504 },
    stackB: { x: PAD, y: 726, w: W - PAD * 2, h: 504 },
    slider: { x: PAD, y: 206, w: W - PAD * 2, h: 1030 }
  };
  var CIRC = 2 * Math.PI * 88;

  var st = null;
  var imgs = { before: null, after: null };
  var el = {};
  var ctx = null;
  var canvas = null;
  var stage = null;
  var pointers = new Map();
  var drag = null;
  var pinch = null;
  var rafId = 0;
  var pendingSlot = 'before';

  function cache() {
    ['cmpCanvas', 'cmpStage', 'cmpLayout', 'cmpTarget', 'cmpZoom', 'cmpReset', 'cmpSplit',
      'cmpSplitRow', 'cmpOverlay', 'cmpOverlayRow', 'cmpOverlayOp', 'cmpName', 'cmpPng', 'cmpFit',
      'cmpJpg', 'cmpShare', 'cmpSaveRecord', 'cmpSlots', 'cmpTitle'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
    canvas = el.cmpCanvas;
    stage = el.cmpStage;
    if (canvas) ctx = canvas.getContext('2d');
  }

  function blank() {
    return {
      recordId: null,
      date: GL.todayISO(),
      name: '', breed: '', tags: [], duration: 0, memo: '',
      before: null, after: null,
      beforeThumb: null, afterThumb: null,
      beforeT: { zoom: 1, x: 0, y: 0 },
      afterT: { zoom: 1, x: 0, y: 0 },
      layout: 'stack',
      split: 0.5,
      overlay: false,
      overlayOp: 0.4,
      showName: true,
      target: 'after'
    };
  }

  function clampT(t, img, rect) {
    if (!img) return;
    var s0 = Math.max(rect.w / img.naturalWidth, rect.h / img.naturalHeight);
    var sc = s0 * t.zoom;
    var dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
    var mx = Math.max(0, (dw - rect.w) / (2 * rect.w));
    var my = Math.max(0, (dh - rect.h) / (2 * rect.h));
    t.x = GL.clamp(t.x, -mx, mx);
    t.y = GL.clamp(t.y, -my, my);
  }

  function tRect(target) {
    if (st.layout === 'slider') return LAYOUT.slider;
    return target === 'before' ? LAYOUT.stackA : LAYOUT.stackB;
  }

  function clampAll() {
    clampT(st.beforeT, imgs.before, LAYOUT.stackA);
    clampT(st.afterT, imgs.after, LAYOUT.stackB);
  }

  /* ---------- drawing ---------- */
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function avgColor(img) {
    if (img.__avg) return img.__avg;
    try {
      var cv = document.createElement('canvas');
      cv.width = 6; cv.height = 6;
      var g = cv.getContext('2d');
      g.drawImage(img, 0, 0, 6, 6);
      var d = g.getImageData(0, 0, 6, 6).data;
      var r = 0, gg = 0, b = 0, n = d.length / 4;
      for (var i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      img.__avg = 'rgb(' + Math.round(r / n * 0.26 + 186) + ',' + Math.round(gg / n * 0.26 + 182) + ',' + Math.round(b / n * 0.26 + 175) + ')';
    } catch (e) { img.__avg = '#211d1a'; }
    return img.__avg;
  }

  function coverDraw(c, img, rect, t, opts) {
    var iw = img.naturalWidth, ih = img.naturalHeight;
    var s0 = Math.max(rect.w / iw, rect.h / ih);
    var sc = s0 * t.zoom;
    var dw = iw * sc, dh = ih * sc;
    var cx = rect.x + rect.w / 2 + t.x * rect.w;
    var cy = rect.y + rect.h / 2 + t.y * rect.h;
    var covers = dw >= rect.w - 1 && dh >= rect.h - 1;
    if (!covers && !(opts && opts.noBackdrop)) {
      // 사진이 패널보다 작을 때: 사진의 평균색으로 여백을 채워 액자처럼 보이게
      c.fillStyle = avgColor(img);
      c.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
    c.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  }

  function photoPanel(c, rect, img, t, opts) {
    opts = opts || {};
    c.save();
    rr(c, rect.x, rect.y, rect.w, rect.h, opts.radius || 26);
    c.clip();
    if (img) {
      if (opts.clipX) {
        c.beginPath();
        if (opts.clipSide === 'left') c.rect(rect.x - 2, rect.y - 2, rect.w * opts.clipX + 2, rect.h + 4);
        else c.rect(rect.x + rect.w * opts.clipX, rect.y - 2, rect.w * (1 - opts.clipX) + 2, rect.h + 4);
        c.clip();
      }
      if (opts.alpha) c.globalAlpha = opts.alpha;
      coverDraw(c, img, rect, t, { noBackdrop: !!opts.alpha });
      c.globalAlpha = 1;
    } else {
      c.fillStyle = '#eae6e0';
      c.fillRect(rect.x, rect.y, rect.w, rect.h);
      c.fillStyle = '#b3aca4';
      c.font = '500 30px ' + FONT;
      c.textAlign = 'center';
      c.fillText(opts.emptyText || '사진 없음', rect.x + rect.w / 2, rect.y + rect.h / 2);
      c.textAlign = 'left';
    }
    c.restore();
    // hairline
    c.save();
    rr(c, rect.x, rect.y, rect.w, rect.h, opts.radius || 26);
    c.strokeStyle = 'rgba(0,0,0,.06)';
    c.lineWidth = 2;
    c.stroke();
    c.restore();
  }

  function fitText(c, text, maxW) {
    if (c.measureText(text).width <= maxW) return text;
    var t = text;
    while (t.length > 1 && c.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }

  function pill(c, x, y, text, alignRight) {
    c.font = '700 25px ' + FONT;
    var tw = c.measureText(text).width;
    var w = tw + 34, h = 44;
    var px = alignRight ? x - w : x;
    c.fillStyle = 'rgba(18,16,14,.46)';
    rr(c, px, y, w, h, 22);
    c.fill();
    c.fillStyle = '#fff';
    c.textBaseline = 'middle';
    c.fillText(text, px + 17, y + h / 2 + 1);
    c.textBaseline = 'alphabetic';
  }

  function drawCard(c, sc, s, images) {
    c.save();
    c.scale(sc, sc);
    c.fillStyle = '#fdfbf7';
    c.fillRect(0, 0, W, H);

    // header
    var name = (s.showName && s.name) ? s.name : '미용 기록';
    c.fillStyle = '#272422';
    c.font = '700 52px ' + FONT;
    c.fillText(fitText(c, name, 620), PAD, 114);

    var subs = [];
    if (s.showName && s.breed) subs.push(s.breed);
    if (s.tags && s.tags.length) subs.push(s.tags.slice(0, 3).join(' · '));
    var sub = subs.join('   ·   ') || '미용 기록';
    c.fillStyle = '#8d867e';
    c.font = '400 27px ' + FONT;
    c.fillText(fitText(c, sub, 700), PAD, 156);

    c.textAlign = 'right';
    c.fillStyle = '#a49c93';
    c.font = '700 25px ' + FONT;
    c.fillText('Grooming Diary', W - PAD, 110);
    c.fillStyle = '#c3bbb2';
    c.font = '500 19px ' + FONT;
    c.fillText('G R O O M I N G   L O G', W - PAD, 142);
    c.textAlign = 'left';

    c.strokeStyle = '#ece6de';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(PAD, 180);
    c.lineTo(W - PAD, 180);
    c.stroke();

    if (s.layout === 'slider') {
      var p = LAYOUT.slider;
      var split = GL.clamp(s.split, 0.06, 0.94);
      c.save();
      rr(c, p.x, p.y, p.w, p.h, 26);
      c.clip();
      c.fillStyle = '#e9e4dd';
      c.fillRect(p.x, p.y, p.w, p.h);
      c.restore();

      photoPanel(c, p, images.before, s.beforeT, { clipX: split, clipSide: 'left', emptyText: '비포 사진 없음' });
      photoPanel(c, p, images.after, s.afterT, { clipX: split, clipSide: 'right', emptyText: '애프터 사진 없음' });

      // divider
      var dx = p.x + p.w * split;
      c.save();
      c.strokeStyle = 'rgba(255,255,255,.92)';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(dx, p.y);
      c.lineTo(dx, p.y + p.h);
      c.stroke();
      c.beginPath();
      c.arc(dx, p.y + p.h / 2, 30, 0, Math.PI * 2);
      c.fillStyle = '#fff';
      c.shadowColor = 'rgba(0,0,0,.22)';
      c.shadowBlur = 12;
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = '#4a4642';
      c.beginPath();
      c.moveTo(dx - 15, p.y + p.h / 2);
      c.lineTo(dx - 5, p.y + p.h / 2 - 8);
      c.lineTo(dx - 5, p.y + p.h / 2 + 8);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(dx + 15, p.y + p.h / 2);
      c.lineTo(dx + 5, p.y + p.h / 2 - 8);
      c.lineTo(dx + 5, p.y + p.h / 2 + 8);
      c.closePath();
      c.fill();
      c.restore();

      pill(c, p.x + 18, p.y + 18, '비포');
      pill(c, p.x + p.w - 18, p.y + 18, '애프터', true);
    } else {
      var a = LAYOUT.stackA, b = LAYOUT.stackB;
      photoPanel(c, a, images.before, s.beforeT, { emptyText: '비포 사진 없음' });
      photoPanel(c, b, images.after, s.afterT, { emptyText: '애프터 사진 없음' });
      if (s.overlay && images.before && s.overlayOp > 0) {
        photoPanel(c, b, images.before, s.afterT, { alpha: s.overlayOp });
      }
      pill(c, a.x + 18, a.y + 18, '비포');
      pill(c, b.x + 18, b.y + 18, '애프터');
    }

    // footer
    c.fillStyle = '#8d867e';
    c.font = '500 26px ' + FONT;
    c.fillText(GL.fmtDate(s.date), PAD, 1300);
    c.textAlign = 'right';
    c.fillStyle = '#b3aba2';
    c.font = '600 22px ' + FONT;
    c.fillText('Grooming Diary · grooming log', W - PAD, 1300);
    c.textAlign = 'left';

    c.restore();
  }

  function draw() {
    if (!canvas) return;
    var cssW = stage.clientWidth || 320;
    var cssH = cssW * H / W;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawCard(ctx, canvas.width / W, st, imgs);
  }

  function schedule() {
    if (rafId) return;
    rafId = requestAnimationFrame(function () {
      rafId = 0;
      draw();
    });
  }

  /* ---------- interactions ---------- */
  function toUnits(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width * W,
      y: (e.clientY - r.top) / r.height * H,
      r: r
    };
  }

  function currentT() { return st.target === 'before' ? st.beforeT : st.afterT; }

  function refitFitted() {
    ['before', 'after'].forEach(function (k) {
      var t = st[k + 'T'];
      var img = imgs[k];
      if (!img || t.zoom >= 1) return;
      var rect = tRect(k);
      var cover = Math.max(rect.w / img.naturalWidth, rect.h / img.naturalHeight);
      var contain = Math.min(rect.w / img.naturalWidth, rect.h / img.naturalHeight);
      t.zoom = GL.clamp(contain / cover, 0.3, 3.2);
      t.x = 0;
      t.y = 0;
    });
    clampAll();
  }

  function syncUI() {
    el.cmpLayout.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.layout === st.layout);
    });
    el.cmpTarget.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.target === st.target);
    });
    el.cmpZoom.value = String(Math.round(currentT().zoom * 100));
    el.cmpSplit.value = String(Math.round(st.split * 100));
    el.cmpSplitRow.hidden = st.layout !== 'slider';
    el.cmpOverlay.checked = !!st.overlay;
    var ovSwitch = el.cmpOverlay.closest('.switch-row');
    if (ovSwitch) ovSwitch.hidden = st.layout === 'slider';
    el.cmpOverlayRow.hidden = !st.overlay || st.layout === 'slider';
    el.cmpOverlayOp.value = String(Math.round(st.overlayOp * 100));
    el.cmpName.checked = !!st.showName;
    if (el.cmpSlots) {
      el.cmpSlots.hidden = !!st.recordId;
      var b = el.cmpSlots.querySelector('[data-cmp-slot="before"]');
      var a = el.cmpSlots.querySelector('[data-cmp-slot="after"]');
      if (b) { b.classList.toggle('has', !!st.before); b.querySelector('span').textContent = st.before ? '비포 사진 바꾸기' : '비포 사진 넣기'; }
      if (a) { a.classList.toggle('has', !!st.after); a.querySelector('span').textContent = st.after ? '애프터 사진 바꾸기' : '애프터 사진 넣기'; }
    }
  }

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      pinch = {
        d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        zoom: currentT().zoom
      };
      drag = null;
      return;
    }
    if (pointers.size > 2) return;

    var u = toUnits(e);
    if (st.layout === 'slider' && Math.abs(u.x - (LAYOUT.slider.x + LAYOUT.slider.w * st.split)) < 55) {
      drag = { mode: 'split' };
    } else {
      if (st.layout === 'stack') {
        st.target = u.y < LAYOUT.stackB.y - 6 ? 'before' : 'after';
        syncUI();
      }
      drag = { mode: 'img', t0: { x: currentT().x, y: currentT().y }, u0: u };
    }
  }

  function onMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size >= 2 && pinch) {
      var pts = Array.from(pointers.values()).slice(0, 2);
      var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinch.d > 4) {
        var t = currentT();
        t.zoom = GL.clamp(pinch.zoom * (d / pinch.d), 1, 3.2);
        clampAll();
        syncUI();
        schedule();
      }
      return;
    }

    if (!drag) return;
    var u = toUnits(e);
    if (drag.mode === 'split') {
      st.split = GL.clamp((u.x - LAYOUT.slider.x) / LAYOUT.slider.w, 0.08, 0.92);
      syncUI();
      schedule();
      return;
    }
    var rect = tRect(st.target);
    var t = currentT();
    t.x = drag.t0.x + (u.x - drag.u0.x) / rect.w;
    t.y = drag.t0.y + (u.y - drag.u0.y) / rect.h;
    clampAll();
    schedule();
  }

  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) drag = null;
  }

  function onWheel(e) {
    e.preventDefault();
    var t = currentT();
    t.zoom = GL.clamp(t.zoom * Math.exp(-e.deltaY * 0.0018), 1, 3.2);
    clampAll();
    syncUI();
    schedule();
  }

  function bind() {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    el.cmpLayout.addEventListener('click', function (e) {
      var b = e.target.closest('[data-layout]');
      if (!b) return;
      st.layout = b.dataset.layout;
      refitFitted();
      syncUI();
      schedule();
    });
    el.cmpTarget.addEventListener('click', function (e) {
      var b = e.target.closest('[data-target]');
      if (!b) return;
      st.target = b.dataset.target;
      syncUI();
      schedule();
    });
    el.cmpZoom.addEventListener('input', function () {
      var t = currentT();
      t.zoom = Number(el.cmpZoom.value) / 100;
      clampAll();
      schedule();
    });
    el.cmpReset.addEventListener('click', function () {
      var t = currentT();
      t.zoom = 1; t.x = 0; t.y = 0;
      clampAll();
      syncUI();
      schedule();
    });
    el.cmpFit.addEventListener('click', function () {
      var t = currentT();
      var img = st.target === 'before' ? imgs.before : imgs.after;
      var rect = tRect(st.target);
      if (img) {
        var cover = Math.max(rect.w / img.naturalWidth, rect.h / img.naturalHeight);
        var contain = Math.min(rect.w / img.naturalWidth, rect.h / img.naturalHeight);
        t.zoom = GL.clamp(contain / cover, 0.3, 3.2);
      }
      t.x = 0; t.y = 0;
      clampAll();
      syncUI();
      schedule();
    });
    el.cmpSplit.addEventListener('input', function () {
      st.split = Number(el.cmpSplit.value) / 100;
      schedule();
    });
    el.cmpOverlay.addEventListener('change', function () {
      st.overlay = el.cmpOverlay.checked;
      syncUI();
      schedule();
    });
    el.cmpOverlayOp.addEventListener('input', function () {
      st.overlayOp = Number(el.cmpOverlayOp.value) / 100;
      schedule();
    });
    el.cmpName.addEventListener('change', function () {
      st.showName = el.cmpName.checked;
      schedule();
    });
    el.cmpPng.addEventListener('click', function () { exportCard('png'); });
    el.cmpJpg.addEventListener('click', function () { exportCard('jpg'); });
    el.cmpShare.addEventListener('click', shareCard);
    el.cmpSaveRecord.addEventListener('click', save);

    el.cmpSlots.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cmp-slot]');
      if (!b) return;
      pendingSlot = b.dataset.cmpSlot;
      var input = slotInput();
      input.value = '';
      input.click();
    });
    slotInput().addEventListener('change', function () {
      var f = slotInput().files && slotInput().files[0];
      if (!f) return;
      GL.photoFromFile(f).then(function (p) {
        if (pendingSlot === 'before') {
          st.before = p.full; st.beforeThumb = p.thumb;
          return GL.loadImage(p.full).then(function (img) { imgs.before = img; });
        }
        st.after = p.full; st.afterThumb = p.thumb;
        return GL.loadImage(p.full).then(function (img) { imgs.after = img; });
      }).then(function () {
        clampAll();
        syncUI();
        schedule();
      }).catch(function () {
        GL.toast('사진을 읽지 못했어요');
      });
    });

    if (window.ResizeObserver) {
      new ResizeObserver(function () { schedule(); }).observe(stage);
    } else {
      window.addEventListener('resize', schedule);
    }
  }

  function slotInput() {
    if (!el.slotFile) {
      el.slotFile = document.createElement('input');
      el.slotFile.type = 'file';
      el.slotFile.accept = 'image/*';
      el.slotFile.setAttribute('aria-hidden', 'true');
      el.slotFile.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
      document.body.appendChild(el.slotFile);
    }
    return el.slotFile;
  }

  function fileName(ext) {
    var d = st.date ? st.date.replace(/-/g, '') : '';
    var n = GL.safeFileName(st.name || '미용기록');
    return '미용카드_' + (d || '') + '_' + n + '.' + ext;
  }

  function renderExport(type) {
    var c = document.createElement('canvas');
    c.width = W * 2;
    c.height = H * 2;
    var cx = c.getContext('2d');
    drawCard(cx, 2, st, imgs);
    return type === 'jpg' ? c.toDataURL('image/jpeg', 0.93) : c.toDataURL('image/png');
  }

  function exportCard(type) {
    if (!imgs.before && !imgs.after) { GL.toast('사진을 먼저 넣어 주세요'); return; }
    var url = renderExport(type);
    GL.download(url, fileName(type === 'jpg' ? 'jpg' : 'png'));
    GL.toast(type.toUpperCase() + ' 카드를 저장했어요');
  }

  function shareCard() {
    if (!imgs.before && !imgs.after) { GL.toast('사진을 먼저 넣어 주세요'); return; }
    var c = document.createElement('canvas');
    c.width = W * 2; c.height = H * 2;
    drawCard(c.getContext('2d'), 2, st, imgs);
    c.toBlob(function (blob) {
      if (!blob) { GL.toast('카드를 만들지 못했어요'); return; }
      var file = new File([blob], fileName('png'), { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: '미용 비교 카드' }).catch(function () {});
      } else {
        GL.download(c.toDataURL('image/png'), fileName('png'));
        GL.toast('공유 대신 PNG로 저장했어요');
      }
    }, 'image/png');
  }

  function save() {
    if (!st.before && !st.after) { GL.toast('사진을 먼저 넣어 주세요'); return; }
    var now = Date.now();
    var base = {
      date: st.date || GL.todayISO(),
      name: st.name || '',
      breed: st.breed || '',
      tags: st.tags || [],
      duration: st.duration || 0,
      memo: st.memo || '',
      before: st.before, after: st.after,
      beforeThumb: st.beforeThumb, afterThumb: st.afterThumb,
      beforeT: st.beforeT, afterT: st.afterT,
      layout: st.layout, split: st.split,
      overlay: st.overlay, overlayOp: st.overlayOp,
      showName: st.showName,
      updatedAt: now
    };
    var job;
    if (st.recordId) {
      job = DB.get(st.recordId).then(function (rec) {
        if (!rec) {
          base.id = GL.uid();
          base.createdAt = now;
          return DB.put(base);
        }
        var prevBefore = rec.before, prevAfter = rec.after;
        Object.keys(base).forEach(function (k) { rec[k] = base[k]; });
        // 여러 장 중 대표(첫) 사진을 바꿨다면 사진 목록의 첫 장도 같이 바꿔 둔다
        if (Array.isArray(rec.beforePhotos) && rec.beforePhotos.length && base.before && base.before !== prevBefore) {
          rec.beforePhotos[0] = { full: base.before, thumb: base.beforeThumb };
        }
        if (Array.isArray(rec.afterPhotos) && rec.afterPhotos.length && base.after && base.after !== prevAfter) {
          rec.afterPhotos[0] = { full: base.after, thumb: base.afterThumb };
        }
        return DB.put(rec);
      }).then(function () {
        GL.toast('카드 설정을 저장했어요');
        if (window.App) App.refreshAll();
      });
    } else {
      base.id = GL.uid();
      base.createdAt = now;
      job = DB.put(base).then(function (rec) {
        st.recordId = rec.id;
        GL.toast('기록으로 저장했어요');
        if (window.App) {
          App.refreshAll();
          App.openDetail(rec.id);
        }
      });
    }
    job.catch(function () { GL.toast('저장하지 못했어요. 저장 공간을 확인해 주세요.'); });
  }

  function open(opts) {
    if (!canvas) { cache(); bind(); }
    opts = opts || {};
    st = blank();
    if (opts.record) {
      var r = opts.record;
      st.recordId = r.id;
      st.date = r.date || GL.todayISO();
      st.name = r.name || '';
      st.breed = r.breed || '';
      st.tags = (r.tags || []).slice();
      st.duration = r.duration || 0;
      st.memo = r.memo || '';
      st.before = r.before || null;
      st.after = r.after || null;
      st.beforeThumb = r.beforeThumb || null;
      st.afterThumb = r.afterThumb || null;
      st.beforeT = Object.assign({ zoom: 1, x: 0, y: 0 }, r.beforeT || {});
      st.afterT = Object.assign({ zoom: 1, x: 0, y: 0 }, r.afterT || {});
      st.layout = r.layout === 'slider' ? 'slider' : 'stack';
      st.split = typeof r.split === 'number' ? r.split : 0.5;
      st.overlay = !!r.overlay;
      st.overlayOp = typeof r.overlayOp === 'number' ? r.overlayOp : 0.4;
      st.showName = r.showName !== false;
    }
    imgs.before = null;
    imgs.after = null;
    el.cmpTitle.textContent = st.name ? st.name + ' 비교 카드' : '비교 카드';
    if (window.App) App.showView('compare');

    var jobs = [];
    if (st.before) jobs.push(GL.loadImage(st.before).then(function (i) { imgs.before = i; }));
    if (st.after) jobs.push(GL.loadImage(st.after).then(function (i) { imgs.after = i; }));
    syncUI();
    requestAnimationFrame(function () { draw(); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { schedule(); });
    }
    Promise.all(jobs).catch(function () {}).then(function () {
      clampAll();
      syncUI();
      requestAnimationFrame(function () { draw(); });
    });
  }

  return { open: open, draw: draw };
})();

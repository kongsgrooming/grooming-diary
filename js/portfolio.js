/* 미용로그 — 포트폴리오 PDF
   고른 기록을 A4 카드 레이아웃으로 Canvas에 그리고,
   외부 라이브러리 없이 PDF 1.4(JPEG /DCTDecode 이미지 스트림) 바이너리로 묶어 내려받는다.
   (오프라인 PWA · iOS Safari 동작) */
window.Portfolio = (function () {
  var PW = 1240;            // 디자인 기준 폭 (A4 비율)
  var PH = 1754;            // 디자인 기준 높이 (1240 / 1754 ≈ A4 210 / 297)
  var PT_W = 595.28;        // A4 폭 (pt)
  var PT_H = 841.89;        // A4 높이 (pt)
  var PAD = 84;
  var FONT = '"Ownglyph Malangaeul", "Apple SD Gothic Neo", ui-rounded, "SF Pro Rounded", sans-serif';
  var LS_TITLE = 'miyonglog.portfolio.title';
  var LS_AUTHOR = 'miyonglog.portfolio.author';
  var LS_THEME = 'miyonglog.portfolio.theme';
  var LS_SPECIAL = 'miyonglog.portfolio.special';

  var THEMES = {
    white: {
      bg: '#ffffff', ink: '#33302c', sub: '#8d867e', line: '#eee8e0',
      card: '#faf7f2', accent: '#a9cbbd', accentSoft: '#eef6f1',
      chipBg: '#f1f8f4', chipInk: '#4d7668', pill: 'rgba(32,29,26,.42)', pillInk: '#fff'
    },
    kitty: {
      bg: '#fff8fa', ink: '#4b3a41', sub: '#a98d97', line: '#f7dee6',
      card: '#fff0f5', accent: '#f2a3bb', accentSoft: '#ffe9f0',
      chipBg: '#ffe6ee', chipInk: '#c1577a', pill: 'rgba(90,58,68,.45)', pillInk: '#fff'
    }
  };

  var el = {};
  var canvas = null;
  var ctx = null;
  var stage = null;
  var records = [];
  var sel = {};
  var page = 0;
  var theme = 'white';
  var includeSpecial = false;   // 강아지 특이사항은 기본으로 PDF에서 뺀다
  var imgCache = {};

  /* 예전 기록의 specialNotes / caution 필드를 모두 '미용 특이사항'으로 읽는다 */
  function specialOf(r) { return (r && (r.specialNotes || r.caution)) || ''; }
  var busy = false;

  function cache() {
    ['pfTitle', 'pfAuthor', 'pfTheme', 'pfList', 'pfEmpty', 'pfCount', 'pfSelectAll',
      'pfStage', 'pfCanvas', 'pfPrev', 'pfNext', 'pfPageNum', 'pfMake', 'pfMakeTop', 'pfSpecial',
      'btnQuickPortfolio', 'btnPdfFromRecords'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
    canvas = el.pfCanvas;
    stage = el.pfStage;
    if (canvas) ctx = canvas.getContext('2d');
  }

  /* ---------- state ---------- */
  function loadPrefs() {
    try {
      el.pfTitle.value = localStorage.getItem(LS_TITLE) || '';
      el.pfAuthor.value = localStorage.getItem(LS_AUTHOR) || '';
      var t = localStorage.getItem(LS_THEME);
      if (t === 'kitty' || t === 'white') theme = t;
      includeSpecial = localStorage.getItem(LS_SPECIAL) === '1';
    } catch (e) {}
    if (!el.pfTitle.value) {
      var y = new Date().getFullYear();
      el.pfTitle.value = y + ' 미용 포트폴리오';
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(LS_TITLE, el.pfTitle.value.trim());
      localStorage.setItem(LS_AUTHOR, el.pfAuthor.value.trim());
      localStorage.setItem(LS_THEME, theme);
      localStorage.setItem(LS_SPECIAL, includeSpecial ? '1' : '0');
    } catch (e) {}
  }

  function pal() { return THEMES[theme] || THEMES.white; }

  function title() { return (el.pfTitle.value || '').trim() || '미용 포트폴리오'; }
  function author() { return (el.pfAuthor.value || '').trim(); }

  function selected() {
    return records.filter(function (r) { return !!sel[r.id]; });
  }

  function pages() {
    var list = [{ type: 'cover' }];
    selected().forEach(function (r) { list.push({ type: 'record', rec: r }); });
    return list;
  }

  /* ---------- list ---------- */
  function renderList() {
    if (!el.pfList) return;
    el.pfList.innerHTML = records.map(function (r) {
      var thumb = GL.primaryThumb(r);
      var extra = GL.photoCount(r, 'before') + GL.photoCount(r, 'after');
      var photo = thumb
        ? '<img src="' + thumb + '" alt="" loading="lazy" />'
        : '<span class="pf-ph">' + GL.iconSvg('image') + '</span>';
      var meta = [GL.fmtDateSimple(r.date), r.breed,
        r.duration ? GL.fmtMinutes(r.duration) : ''].filter(Boolean).join(' · ');
      if (extra > 2) meta += ' · 사진 ' + extra + '장';
      return '<label class="pf-row' + (sel[r.id] ? ' on' : '') + '">' +
        '<input type="checkbox" data-pf-sel="' + GL.esc(r.id) + '"' + (sel[r.id] ? ' checked' : '') + ' />' +
        '<span class="pf-thumb">' + photo + '</span>' +
        '<span class="pf-info"><span class="pf-name">' + GL.esc(r.name || '이름 없음') +
        (specialOf(r) ? '<span class="rec-flag">특이사항</span>' : '') + '</span>' +
        '<span class="pf-meta">' + GL.esc(meta) + '</span></span>' +
        '</label>';
    }).join('');
    GL.hydrateIcons(el.pfList);
    el.pfEmpty.hidden = records.length > 0;
    el.pfList.hidden = records.length === 0;
    updateCounts();
  }

  function updateCounts() {
    var n = selected().length;
    if (el.pfCount) el.pfCount.textContent = String(n);
    var all = records.length > 0 && n === records.length;
    if (el.pfSelectAll) el.pfSelectAll.textContent = all ? '전체 해제' : '전체 선택';
    var total = n + 1;
    if (el.pfPageNum) el.pfPageNum.textContent = n ? (page + 1) + ' / ' + total : '0 / 0';
    if (el.pfPrev) el.pfPrev.disabled = n === 0 || page <= 0;
    if (el.pfNext) el.pfNext.disabled = n === 0 || page >= total - 1;
  }

  function syncTheme() {
    if (!el.pfTheme) return;
    GL.$$('button', el.pfTheme).forEach(function (b) {
      b.classList.toggle('on', b.dataset.pfTheme === theme);
    });
  }

  /* ---------- drawing helpers ---------- */
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function fitText(c, text, maxW) {
    text = String(text || '');
    if (c.measureText(text).width <= maxW) return text;
    var t = text;
    while (t.length > 1 && c.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }

  function wrapText(c, text, maxW, maxLines) {
    text = String(text || '').replace(/\r/g, '');
    var out = [];
    String(text).split('\n').forEach(function (para) {
      var line = '';
      for (var i = 0; i < para.length; i++) {
        var ch = para[i];
        var test = line + ch;
        if (c.measureText(test).width > maxW && line) {
          out.push(line);
          line = ch;
          if (maxLines && out.length >= maxLines) return;
        } else {
          line = test;
        }
      }
      out.push(line);
    });
    if (maxLines && out.length > maxLines) {
      out = out.slice(0, maxLines);
      var last = out[maxLines - 1] || '';
      while (last.length > 1 && c.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      out[maxLines - 1] = last + '…';
    }
    return out;
  }

  function photoPanel(c, rect, img, t, label, opts) {
    opts = opts || {};
    var p = pal();
    c.save();
    rr(c, rect.x, rect.y, rect.w, rect.h, opts.radius || 30);
    c.clip();
    c.fillStyle = p.card;
    c.fillRect(rect.x, rect.y, rect.w, rect.h);
    if (img && img.naturalWidth) {
      var iw = img.naturalWidth, ih = img.naturalHeight;
      var fit = opts.fit || 'cover';
      if (fit === 'auto') {
        // 칸 모양과 사진 모양이 크게 다르면(파노라마 등) 잘리지 않게 맞춰 넣고,
        // 보통은 칸을 가득 채운다
        var arCell = rect.w / rect.h, arImg = iw / ih;
        fit = Math.abs(Math.log(arCell / arImg)) > 0.9 ? 'contain' : 'cover';
      }
      var s0 = fit === 'contain'
        ? Math.min(rect.w / iw, rect.h / ih)
        : Math.max(rect.w / iw, rect.h / ih);
      var zoom = (t && t.zoom) || 1;
      var sc = s0 * zoom;
      var dw = iw * sc, dh = ih * sc;
      var cx = rect.x + rect.w / 2 + ((t && t.x) || 0) * rect.w;
      var cy = rect.y + rect.h / 2 + ((t && t.y) || 0) * rect.h;
      // 세로로 잘리는 그리드 칸은 위쪽(머리)을 살짝 살린다
      var bias = opts.bias || 0;
      if (bias && dh > rect.h) cy -= (dh - rect.h) * bias;
      c.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      c.fillStyle = p.sub;
      c.font = '400 34px ' + FONT;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('사진 없음', rect.x + rect.w / 2, rect.y + rect.h / 2);
      c.textAlign = 'left';
      c.textBaseline = 'alphabetic';
    }
    if (label) {
      c.font = '400 26px ' + FONT;
      var tw = c.measureText(label).width;
      var w = tw + 40, h = 48;
      c.fillStyle = p.pill;
      rr(c, rect.x + 22, rect.y + 22, w, h, 24);
      c.fill();
      c.fillStyle = p.pillInk;
      c.textBaseline = 'middle';
      c.fillText(label, rect.x + 42, rect.y + 22 + h / 2 + 1);
      c.textBaseline = 'alphabetic';
    }
    c.restore();
    c.save();
    rr(c, rect.x, rect.y, rect.w, rect.h, opts.radius || 30);
    c.strokeStyle = p.line;
    c.lineWidth = 2;
    c.stroke();
    c.restore();
  }

  /* 한 영역(비포/애프터)에 담긴 사진 여려 장을 고르게 배치한 칸들을 계산한다.
     1장이면 크게 1장, 2장은 2열, 3~4장은 2x2, 그 이상은 3열 그리드. */
  function gridRects(x, y, w, h, n, gap, centerLast) {
    if (n <= 0) return [];
    if (n === 1) return [{ x: x, y: y, w: w, h: h }];
    var cols, rows;
    if (n === 2) {
      // 넓은 자리면 나란히 2열, 세로로 긴 자리(반쪽 칸)면 위아래 두 줄 — 사진이 덜 잘린다
      if (w / h >= 1.05) { cols = 2; rows = 1; } else { cols = 1; rows = 2; }
    } else if (n <= 4) { cols = 2; rows = 2; }
    else { cols = 3; rows = Math.ceil(n / 3); }
    var cw = (w - gap * (cols - 1)) / cols;
    var ch = (h - gap * (rows - 1)) / rows;
    var out = [];
    for (var i = 0; i < n; i++) {
      var row = Math.floor(i / cols), col = i % cols;
      var inRow = Math.min(cols, n - row * cols);
      var rowW = inRow * cw + (inRow - 1) * gap;
      var rowX = centerLast ? x + (w - rowW) / 2 : x;   // 마지막 줄이 덜 채워졌을 때
      out.push({ x: rowX + col * (cw + gap), y: y + row * (ch + gap), w: cw, h: ch });
    }
    return out;
  }

  function drawPhotoBlock(c, x, y, w, h, list, t, label, opts) {
    opts = opts || {};
    var rects = gridRects(x, y, w, h, list.length, 24, opts.centerLast !== false);
    rects.forEach(function (rect, i) {
      photoPanel(c, rect, list[i], i === 0 ? t : null, i === 0 ? label : '',
        { radius: rects.length === 1 ? 30 : 24, fit: 'auto', bias: 0.3 });
    });
  }

  function brand(c, s, x, y, size, color, right) {
    c.font = '400 ' + size + 'px ' + FONT;
    c.fillStyle = color;
    c.textAlign = right ? 'right' : 'left';
    c.fillText(s, x, y);
    c.textAlign = 'left';
  }

  /* ---------- pages ---------- */
  function drawCover(c, sc, s) {
    var p = pal();
    var list = selected();
    c.save();
    c.scale(sc, sc);

    c.fillStyle = p.bg;
    c.fillRect(0, 0, PW, PH);

    // 부드러운 파스텔 원
    c.fillStyle = p.accentSoft;
    c.beginPath();
    c.arc(PW - 130, 210, 250, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 0.55;
    c.beginPath();
    c.arc(90, PH - 120, 210, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;

    brand(c, 'Grooming Diary', PAD, 130, 34, p.ink);
    brand(c, 'PORTFOLIO', PW - PAD, 130, 28, p.sub, true);

    c.strokeStyle = p.line;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(PAD, 168);
    c.lineTo(PW - PAD, 168);
    c.stroke();

    var t = title();
    c.fillStyle = p.ink;
    c.font = '700 92px ' + FONT;
    var lines = wrapText(c, t, PW - PAD * 2, 3);
    var y = 470;
    lines.forEach(function (line) { c.fillText(line, PAD, y); y += 116; });

    // 밑줄 포인트
    c.fillStyle = p.accent;
    rr(c, PAD, y - 52, 132, 10, 5);
    c.fill();

    var meta = [];
    if (author()) meta.push(author());
    if (list.length) {
      var dates = list.map(function (r) { return r.date || ''; }).filter(Boolean).sort();
      if (dates.length) {
        meta.push(GL.fmtDateSimple(dates[0]) + ' – ' + GL.fmtDateSimple(dates[dates.length - 1]));
      }
      meta.push(list.length + '개의 미용 기록');
    }
    c.fillStyle = p.sub;
    c.font = '400 38px ' + FONT;
    var my = y + 34;
    meta.forEach(function (m) {
      c.fillText(fitText(c, m, PW - PAD * 2), PAD, my);
      my += 54;
    });

    // 사진 띠 (최대 3장)
    var shots = [];
    list.forEach(function (r) {
      var src = GL.photoThumb(r, 'after') || GL.photoThumb(r, 'before');
      if (src && shots.indexOf(src) < 0) shots.push(src);
    });
    shots = shots.slice(0, 3);
    if (shots.length) {
      var w = 330, h = 460, gap = 20;
      var totalW = shots.length * w + (shots.length - 1) * gap;
      var x0 = (PW - totalW) / 2;
      var y0 = 1010;
      shots.forEach(function (src, i) {
        var r = { x: x0 + i * (w + gap), y: y0, w: w, h: h };
        c.save();
        rr(c, r.x, r.y, r.w, r.h, 26);
        c.clip();
        c.fillStyle = p.card;
        c.fillRect(r.x, r.y, r.w, r.h);
        c.restore();
      });
      // 이미지는 비동기 로드 후 그린다
      s.pending = shots.map(function (src, i) {
        return { src: src, rect: { x: x0 + i * (w + gap), y: y0, w: w, h: h } };
      });
    } else {
      s.pending = [];
    }

    c.fillStyle = p.sub;
    c.font = '400 26px ' + FONT;
    c.fillText('made with Grooming Diary', PAD, PH - 80);
    c.textAlign = 'right';
    c.fillText('01', PW - PAD, PH - 80);
    c.textAlign = 'left';

    c.restore();
  }

  function drawRecord(c, sc, s, photos, pageNo, pageTotal) {
    var p = pal();
    var r = s.rec;
    var beforeList = (photos && photos.before) || [];
    var afterList = (photos && photos.after) || [];
    c.save();
    c.scale(sc, sc);

    c.fillStyle = p.bg;
    c.fillRect(0, 0, PW, PH);

    brand(c, 'Grooming Diary', PAD, 116, 28, p.sub);
    c.textAlign = 'right';
    c.fillStyle = p.sub;
    c.font = '400 28px ' + FONT;
    c.fillText(GL.fmtDateSimple(r.date), PW - PAD, 116);
    c.textAlign = 'left';

    // 이름 · 견종
    c.fillStyle = p.ink;
    c.font = '700 76px ' + FONT;
    c.fillText(fitText(c, r.name || '이름 없음', PW - PAD * 2 - 220), PAD, 236);

    var sub = [];
    if (r.breed) sub.push(r.breed);
    if (r.duration) sub.push(GL.fmtMinutes(r.duration));
    if (sub.length) {
      c.fillStyle = p.sub;
      c.font = '400 34px ' + FONT;
      c.fillText(fitText(c, sub.join(' · '), PW - PAD * 2), PAD, 296);
    }

    // 미용 스타일 칩
    var chipY = 340;
    if (r.tags && r.tags.length) {
      var cx = PAD;
      c.font = '400 28px ' + FONT;
      r.tags.slice(0, 6).forEach(function (tag) {
        var tw = c.measureText(tag).width;
        var w = tw + 44;
        if (cx + w > PW - PAD) return;
        c.fillStyle = p.chipBg;
        rr(c, cx, chipY, w, 50, 25);
        c.fill();
        c.fillStyle = p.chipInk;
        c.textBaseline = 'middle';
        c.fillText(tag, cx + 22, chipY + 26);
        c.textBaseline = 'alphabetic';
        cx += w + 12;
      });
    }

    // 비포 · 애프터 — 없는 쪽은 빈 자리를 차지하지 않는다
    var top = 430;
    var gap = 26;
    var fullW = PW - PAD * 2;
    var halfW = (fullW - gap) / 2;
    var photoH = 730;
    var hasBefore = beforeList.length > 0;
    var hasAfter = afterList.length > 0;
    var emptyPhotos = !hasBefore && !hasAfter;

    if (hasBefore && hasAfter) {
      if (beforeList.length === 1 && afterList.length === 1) {
        // 한 장씩이면 지금처럼 반반 크게
        photoPanel(c, { x: PAD, y: top, w: halfW, h: photoH }, beforeList[0], r.beforeT, 'BEFORE');
        photoPanel(c, { x: PAD + halfW + gap, y: top, w: halfW, h: photoH }, afterList[0], r.afterT, 'AFTER');
      } else {
        drawPhotoBlock(c, PAD, top, halfW, photoH, beforeList, r.beforeT, 'BEFORE', { centerLast: false });
        drawPhotoBlock(c, PAD + halfW + gap, top, halfW, photoH, afterList, r.afterT, 'AFTER', { centerLast: false });
      }
    } else if (hasAfter) {
      // 비포가 없으면 애프터 사진만 페이지를 넓게 쓴다 (1장=크게, 2장=2열, 3~4장=2x2, 그 이상=3열)
      drawPhotoBlock(c, PAD, top, fullW, photoH, afterList, r.afterT, 'AFTER');
    } else if (hasBefore) {
      drawPhotoBlock(c, PAD, top, fullW, photoH, beforeList, r.beforeT, 'BEFORE');
    } else {
      photoPanel(c, { x: PAD, y: top, w: halfW, h: photoH }, null, null, 'BEFORE');
      photoPanel(c, { x: PAD + halfW + gap, y: top, w: halfW, h: photoH }, null, null, 'AFTER');
    }

    // 메모 · (선택) 강아지 특이사항
    var showSpecial = includeSpecial && !!specialOf(r).trim();
    var areaBottom = PH - 130;
    var specialH = showSpecial ? 142 : 0;
    var memoBottom = areaBottom - specialH;
    var y = top + photoH + 84;
    if (r.memo) {
      c.fillStyle = p.accent;
      c.font = '400 26px ' + FONT;
      c.fillText('MEMO', PAD, y);
      y += 56;
      c.fillStyle = p.ink;
      c.font = '400 34px ' + FONT;
      // 사진이 큰 자리를 다 쓰는 경우엔 메모가 넘치지 않게 줄 수를 줄인다
      var maxLines = Math.min(6, Math.max(1, Math.floor((memoBottom - y) / 52)));
      wrapText(c, r.memo, PW - PAD * 2, maxLines).forEach(function (line) {
        c.fillText(line, PAD, y);
        y += 52;
      });
    }

    if (showSpecial) {
      var sy = areaBottom - 126;
      c.fillStyle = p.accentSoft;
      rr(c, PAD, sy, PW - PAD * 2, 118, 20);
      c.fill();
      c.fillStyle = p.chipInk;
      c.font = '400 22px ' + FONT;
      c.fillText('미용 특이사항', PAD + 26, sy + 36);
      c.fillStyle = p.ink;
      c.font = '400 28px ' + FONT;
      wrapText(c, specialOf(r), PW - PAD * 2 - 52, 2).forEach(function (line, i) {
        c.fillText(line, PAD + 26, sy + 74 + i * 34);
      });
    }

    // 푸터
    c.strokeStyle = p.line;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(PAD, PH - 110);
    c.lineTo(PW - PAD, PH - 110);
    c.stroke();
    brand(c, 'Grooming Diary · 미용 포트폴리오', PAD, PH - 66, 26, p.sub);
    c.textAlign = 'right';
    c.fillStyle = p.sub;
    c.font = '400 26px ' + FONT;
    c.fillText(num2(pageNo) + ' / ' + num2(pageTotal), PW - PAD, PH - 66);
    c.textAlign = 'left';

    c.restore();
  }

  function num2(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- images ---------- */
  function loadImg(src) {
    if (!src) return Promise.resolve(null);
    if (imgCache[src] !== undefined) return Promise.resolve(imgCache[src]);
    return GL.loadImage(src).then(function (img) {
      imgCache[src] = img;
      return img;
    }).catch(function () {
      imgCache[src] = null;
      return null;
    });
  }

  function coverStripImages() {
    var p = pal();
    var shots = [];
    selected().forEach(function (r) {
      var src = GL.photoThumb(r, 'after') || GL.photoThumb(r, 'before');
      if (src && shots.indexOf(src) < 0) shots.push(src);
    });
    return Promise.all(shots.slice(0, 3).map(function (src) {
      return loadImg(src).then(function (img) { return { img: img, src: src }; });
    }));
  }

  /* ---------- preview ---------- */
  function drawPageTo(c, pageIndex, scale, pageTotal) {
    var list = pages();
    var pg = list[clampPage(pageIndex)];
    if (!pg) return Promise.resolve();
    if (pg.type === 'cover') {
      var s = {};
      drawCover(c, scale, s);
      return coverStripImages().then(function (imgs) {
        var p = pal();
        (s.pending || []).forEach(function (slot, i) {
          var item = imgs[i];
          if (!item || !item.img) return;
          var img = item.img, rect = slot.rect;
          var iw = img.naturalWidth, ih = img.naturalHeight;
          var sc = Math.max(rect.w / iw, rect.h / ih);
          c.save();
          c.scale(scale, scale);
          rr(c, rect.x, rect.y, rect.w, rect.h, 26);
          c.clip();
          c.fillStyle = p.card;
          c.fillRect(rect.x, rect.y, rect.w, rect.h);
          c.drawImage(img, rect.x + (rect.w - iw * sc) / 2, rect.y + (rect.h - ih * sc) / 2, iw * sc, ih * sc);
          c.restore();
        });
      });
    }
    var r = pg.rec;
    var beforeSrc = GL.photoList(r, 'before').map(function (p) { return p.full || p.thumb; });
    var afterSrc = GL.photoList(r, 'after').map(function (p) { return p.full || p.thumb; });
    return Promise.all([
      Promise.all(beforeSrc.map(loadImg)),
      Promise.all(afterSrc.map(loadImg))
    ]).then(function (res) {
      drawRecord(c, scale, pg, {
        before: res[0].filter(Boolean),
        after: res[1].filter(Boolean)
      }, clampPage(pageIndex) + 1, pageTotal);
    });
  }

  function clampPage(i) {
    var n = pages().length;
    return GL.clamp(i, 0, n - 1);
  }

  function drawEmptyStage(c, w, h) {
    var p = pal();
    var sc = w / PW;
    c.save();
    c.scale(sc, sc);
    c.fillStyle = p.bg;
    c.fillRect(0, 0, PW, PH);
    c.strokeStyle = p.line;
    c.lineWidth = 3;
    c.setLineDash([16, 14]);
    rr(c, 70, 70, PW - 140, PH - 140, 40);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = p.sub;
    c.textAlign = 'center';
    c.font = '400 54px ' + FONT;
    c.fillText('담을 기록을 골라 주세요', PW / 2, PH / 2 - 40);
    c.font = '400 32px ' + FONT;
    c.fillText('위 목록에서 마음에 드는 기록을 누르면', PW / 2, PH / 2 + 50);
    c.fillText('여기에 한 장씩 미리 보여요', PW / 2, PH / 2 + 100);
    c.textAlign = 'left';
    c.restore();
  }

  function preview() {
    if (!canvas || !ctx) return;
    var total = pages().length;
    page = clampPage(page);
    updateCounts();
    var cssW = stage.clientWidth || 320;
    var cssH = cssW * PH / PW;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = pal().bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!selected().length) {
      drawEmptyStage(ctx, bw, bh);
      return;
    }
    var sc = bw / PW;
    drawPageTo(ctx, page, sc, total).catch(function () {});
  }

  /* ---------- PDF ---------- */
  function renderPageImage(pageIndex, pageTotal) {
    var c = document.createElement('canvas');
    c.width = PW;
    c.height = PH;
    var cx = c.getContext('2d');
    cx.fillStyle = pal().bg;
    cx.fillRect(0, 0, PW, PH);
    return drawPageTo(cx, pageIndex, 1, pageTotal).then(function () {
      var url = c.toDataURL('image/jpeg', 0.9);
      var b64 = url.slice(url.indexOf(',') + 1);
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var out = { bytes: bytes, w: PW, h: PH };
      c.width = 1; c.height = 1;
      return out;
    });
  }

  function pdfText(s) {
    s = String(s == null ? '' : s);
    if (!/[^\x20-\x7e]/.test(s)) {
      return '(' + s.replace(/[\\()]/g, function (ch) { return '\\' + ch; }) + ')';
    }
    var hex = 'FEFF';
    for (var i = 0; i < s.length; i++) {
      hex += ('0000' + s.charCodeAt(i).toString(16).toUpperCase()).slice(-4);
    }
    return '<' + hex + '>';
  }

  function pdfDate(d) {
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return 'D:' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + "+09'00'";
  }

  function buildPdf(pageImages, meta) {
    var enc = new TextEncoder();
    var out = [];
    var size = 0;
    var offs = {};
    var n = pageImages.length;
    var objCount = 3 + n * 3;

    function put(data) {
      var b = (typeof data === 'string') ? enc.encode(data) : data;
      out.push(b);
      size += b.length;
    }
    function obj(num, body) {
      offs[num] = size;
      put(num + ' 0 obj\n');
      put(body);
      put('\nendobj\n');
    }

    put('%PDF-1.4\n');
    put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    var kids = [];
    for (var i = 0; i < n; i++) kids.push((4 + i * 3) + ' 0 R');

    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Count ' + n + ' /Kids [' + kids.join(' ') + '] >>');
    obj(3, '<< /Title ' + pdfText(meta.title) + ' /Author ' + pdfText(meta.author || '') +
      ' /Subject ' + pdfText(meta.subject || '') +
      ' /Creator ' + pdfText('Grooming Diary') + ' /Producer ' + pdfText('Grooming Diary Portfolio PDF') +
      ' /CreationDate (' + pdfDate(new Date()) + ') >>');

    for (var k = 0; k < n; k++) {
      var img = pageImages[k];
      var pageNo = 4 + k * 3;
      var contNo = pageNo + 1;
      var imgNo = pageNo + 2;

      obj(pageNo, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PT_W + ' ' + PT_H + '] ' +
        '/Resources << /ProcSet [/PDF /ImageC] /XObject << /Im0 ' + imgNo + ' 0 R >> >> ' +
        '/Contents ' + contNo + ' 0 R >>');

      var content = 'q\n' + PT_W + ' 0 0 ' + PT_H + ' 0 0 cm\n/Im0 Do\nQ\n';
      offs[contNo] = size;
      put(contNo + ' 0 obj\n');
      put('<< /Length ' + enc.encode(content).length + ' >>\nstream\n');
      put(content);
      put('endstream');
      put('\nendobj\n');

      offs[imgNo] = size;
      put(imgNo + ' 0 obj\n');
      put('<< /Type /XObject /Subtype /Image /Width ' + img.w + ' /Height ' + img.h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.bytes.length + ' >>\nstream\n');
      put(img.bytes);
      put('\nendstream');
      put('\nendobj\n');
    }

    var xref = size;
    put('xref\n0 ' + (objCount + 1) + '\n');
    put('0000000000 65535 f \n');
    for (var o = 1; o <= objCount; o++) {
      var off = offs[o] || 0;
      put(('0000000000' + off).slice(-10) + ' 00000 n \n');
    }
    put('trailer\n<< /Size ' + (objCount + 1) + ' /Root 1 0 R /Info 3 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');

    var bytes = new Uint8Array(size);
    var at = 0;
    out.forEach(function (b) { bytes.set(b, at); at += b.length; });
    return { bytes: bytes, pages: n };
  }

  function validatePdf(bytes) {
    function head(n) {
      var h = '';
      for (var i = 0; i < n && i < bytes.length; i++) h += String.fromCharCode(bytes[i]);
      return h;
    }
    var header = head(9);
    var tail = '';
    for (var i = Math.max(0, bytes.length - 32); i < bytes.length; i++) tail += String.fromCharCode(bytes[i]);
    return {
      ok: header.indexOf('%PDF-1.') === 0 && tail.indexOf('%%EOF') >= 0,
      header: header,
      hasEof: tail.indexOf('%%EOF') >= 0,
      size: bytes.length
    };
  }

  function fontReady() {
    return (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
  }

  function setBusy(on, label) {
    busy = !!on;
    if (el.pfMake) {
      el.pfMake.disabled = busy;
      el.pfMake.textContent = label || 'PDF 만들기';
    }
    if (el.pfMakeTop) el.pfMakeTop.disabled = busy;
  }

  function generatePdf() {
    if (busy) return Promise.reject(new Error('busy'));
    var list = selected();
    if (!list.length) {
      GL.toast('PDF에 담을 기록을 먼저 골라 주세요');
      return Promise.reject(new Error('empty'));
    }
    savePrefs();
    var total = list.length + 1;
    var imgs = [];
    setBusy(true, 'PDF 만드는 중…');

    var chain = Promise.resolve().then(function () { return fontReady(); });
    for (var i = 0; i < total; i++) {
      (function (idx) {
        chain = chain.then(function () {
          if (el.pfMake) el.pfMake.textContent = 'PDF 만드는 중… ' + (idx + 1) + '/' + total;
          return renderPageImage(idx, total).then(function (img) {
            imgs.push(img);
            imgCache = {};   // 페이지마다 사진 캐시를 비워 메모리를 아낌
          });
        });
      })(i);
    }

    return chain.then(function () {
      var built = buildPdf(imgs, {
        title: title(),
        author: author(),
        subject: (el.pfTitle.value || '') + ' · Grooming Diary Portfolio'
      });
      var check = validatePdf(built.bytes);
      if (!check.ok) throw new Error('invalid-pdf');
      var blob = new Blob([built.bytes], { type: 'application/pdf' });
      var stamp = GL.todayISO().replace(/-/g, '');
      var name = 'Grooming_Diary_Portfolio_' + stamp + '_' + GL.safeFileName(title()) + '.pdf';
      var result = { blob: blob, bytes: built.bytes, pages: built.pages, fileName: name, check: check };
      setBusy(false);
      return result;
    }).catch(function (err) {
      setBusy(false);
      throw err;
    });
  }

  function makeAndDownload() {
    if (!records.length) { GL.toast('먼저 미용 기록을 남겨 주세요'); return Promise.resolve(null); }
    return generatePdf().then(function (res) {
      GL.downloadBlob(res.blob, res.fileName);
      GL.toast(res.pages + '장 PDF를 만들었어요 (' + Math.round(res.bytes.length / 1024) + 'KB)');
      return res;
    }).catch(function (err) {
      if (err && err.message === 'empty') return null;
      GL.toast('PDF를 만들지 못했어요. 사진 용량을 확인해 주세요');
      return null;
    });
  }

  /* ---------- wiring ---------- */
  function bind() {
    if (el.pfList) {
      el.pfList.addEventListener('change', function (e) {
        var box = e.target.closest('[data-pf-sel]');
        if (!box) return;
        var id = box.dataset.pfSel;
        if (box.checked) sel[id] = true; else delete sel[id];
        var row = box.closest('.pf-row');
        if (row) row.classList.toggle('on', box.checked);
        page = 0;
        updateCounts();
        preview();
      });
    }
    if (el.pfSelectAll) {
      el.pfSelectAll.addEventListener('click', function () {
        var all = records.length > 0 && selected().length === records.length;
        sel = {};
        if (!all) records.forEach(function (r) { sel[r.id] = true; });
        page = 0;
        renderList();
        preview();
      });
    }
    if (el.pfPrev) el.pfPrev.addEventListener('click', function () { page = clampPage(page - 1); updateCounts(); preview(); });
    if (el.pfNext) el.pfNext.addEventListener('click', function () { page = clampPage(page + 1); updateCounts(); preview(); });
    if (el.pfTheme) {
      el.pfTheme.addEventListener('click', function (e) {
        var b = e.target.closest('[data-pf-theme]');
        if (!b) return;
        theme = b.dataset.pfTheme === 'kitty' ? 'kitty' : 'white';
        syncTheme();
        savePrefs();
        preview();
      });
    }
    ['pfTitle', 'pfAuthor'].forEach(function (k) {
      if (!el[k]) return;
      el[k].addEventListener('input', function () {
        page = 0;
        savePrefs();
        preview();
      });
    });
    if (el.pfSpecial) {
      el.pfSpecial.checked = includeSpecial;
      el.pfSpecial.addEventListener('change', function () {
        includeSpecial = !!el.pfSpecial.checked;
        savePrefs();
        preview();
      });
    }
    if (el.pfMake) el.pfMake.addEventListener('click', makeAndDownload);
    if (el.pfMakeTop) el.pfMakeTop.addEventListener('click', makeAndDownload);
    if (el.btnQuickPortfolio) el.btnQuickPortfolio.addEventListener('click', function () { open(); });
    if (el.btnPdfFromRecords) el.btnPdfFromRecords.addEventListener('click', function () { open(); });
    if (window.ResizeObserver && stage) {
      var lastW = 0;
      new ResizeObserver(function () {
        var w = stage.clientWidth;
        if (w && w !== lastW) { lastW = w; preview(); }
      }).observe(stage);
    }
  }

  function open(opts) {
    opts = opts || {};
    if (!canvas) { cache(); loadPrefs(); bind(); }
    if (window.App) App.showView('portfolio');
    return DB.all().then(function (list) {
      records = list || [];
      var pick = {};
      if (opts.preselect) {
        // 기록 상세에서 '담기'로 들어온 경우 그 기록만 골라 둔다
        if (records.some(function (r) { return r.id === opts.preselect; })) pick[opts.preselect] = true;
      } else {
        // 이전에 고른 기록은 기억하되, 처음 열 때는 아무것도 고르지 않는다
        Object.keys(sel).forEach(function (id) {
          if (records.some(function (r) { return r.id === id; })) pick[id] = true;
        });
      }
      sel = pick;
      page = 0;
      theme = theme === 'kitty' ? 'kitty' : 'white';
      syncTheme();
      renderList();
      fontReady().then(function () { requestAnimationFrame(preview); });
      return records;
    }).catch(function () {
      records = [];
      renderList();
      GL.toast('기록을 불러오지 못했어요');
    });
  }

  function init() {
    cache();
    if (!canvas) return;
    loadPrefs();
    theme = theme === 'kitty' ? 'kitty' : 'white';
    syncTheme();
    bind();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    open: open,
    generatePdf: generatePdf,
    validatePdf: validatePdf,
    makeAndDownload: makeAndDownload,
    preview: preview,
    setTheme: function (t) { theme = t === 'kitty' ? 'kitty' : 'white'; syncTheme(); preview(); },
    selectAll: function () { sel = {}; records.forEach(function (r) { sel[r.id] = true; }); page = 0; renderList(); preview(); }
  };
})();

/* 미용로그 — 공통 유틸리티 / 아이콘 */
window.GL = window.GL || {};

(function () {
  var GL = window.GL;

  GL.$ = function (sel, root) { return (root || document).querySelector(sel); };
  GL.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  GL.uid = function () { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  GL.clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  GL.pad = function (n) { return String(n).padStart(2, '0'); };

  GL.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  GL.fmtClock = function (sec) {
    sec = Math.max(0, Math.ceil(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? h + ':' + GL.pad(m) + ':' + GL.pad(s) : GL.pad(m) + ':' + GL.pad(s);
  };

  var WD = ['일', '월', '화', '수', '목', '금', '토'];

  GL.todayISO = function () {
    var d = new Date();
    return d.getFullYear() + '-' + GL.pad(d.getMonth() + 1) + '-' + GL.pad(d.getDate());
  };

  GL.fmtDate = function (iso) {
    if (!iso) return '';
    var p = iso.split('-').map(Number);
    if (p.length < 3 || !p[0]) return iso;
    var dt = new Date(p[0], p[1] - 1, p[2]);
    return p[0] + '. ' + GL.pad(p[1]) + '. ' + GL.pad(p[2]) + ' (' + WD[dt.getDay()] + ')';
  };

  GL.fmtDateSimple = function (iso) {
    if (!iso) return '';
    var p = iso.split('-').map(Number);
    if (p.length < 3) return iso;
    return p[0] + '. ' + GL.pad(p[1]) + '. ' + GL.pad(p[2]);
  };

  /* ---------- 사진 목록 (여러 장 + 예전 단일 사진 호환) ----------
     새 기록은 beforePhotos / afterPhotos 배열 [{full, thumb}]에 사진을 담고,
     예전 기록은 before / after / beforeThumb / afterThumb 한 장만 갖고 있다.
     어느 쪽이든 같은 모양([{full, thumb}])으로 읽어 준다. 첫 장이 대표 사진. */
  GL.photoList = function (rec, key) {
    if (!rec) return [];
    var out = [];
    var arr = rec[key + 'Photos'];
    if (Array.isArray(arr)) {
      arr.forEach(function (p) {
        if (!p) return;
        if (typeof p === 'string') { out.push({ full: p, thumb: p }); return; }
        var full = p.full || p.thumb || '';
        if (!full) return;
        out.push({ full: full, thumb: p.thumb || full });
      });
    }
    if (!out.length && rec[key]) {
      out.push({ full: rec[key], thumb: rec[key + 'Thumb'] || rec[key] });
    }
    return out;
  };

  GL.photoThumbAt = function (rec, key, i) {
    var list = GL.photoList(rec, key);
    var p = list[i || 0];
    return p ? (p.thumb || p.full) : '';
  };

  GL.photoThumb = function (rec, key) { return GL.photoThumbAt(rec, key, 0); };
  GL.photoCount = function (rec, key) { return GL.photoList(rec, key).length; };

  /* 홈·목록 카드에 쓰는 대표 사진 — 애프터가 있으면 애프터, 없으면 비포 */
  GL.primaryThumb = function (rec) {
    return GL.photoThumb(rec, 'after') || GL.photoThumb(rec, 'before') || '';
  };

  GL.fmtMinutes = function (min) {
    min = Number(min) || 0;
    if (!min) return '';
    var h = Math.floor(min / 60), m = min % 60;
    if (h && m) return h + '시간 ' + m + '분';
    if (h) return h + '시간';
    return m + '분';
  };

  GL.monthKey = function (iso) { return (iso || '').slice(0, 7); };

  /* ---------- toast ---------- */
  var toastTimer = null;
  GL.toast = function (msg) {
    var el = GL.$('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  };

  /* ---------- confirm dialog ---------- */
  GL.confirm = function (opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var wrap = GL.$('#dialogWrap');
      var title = GL.$('#dlgTitle');
      var msg = GL.$('#dlgMsg');
      var ok = GL.$('#dlgOk');
      var cancel = GL.$('#dlgCancel');
      title.textContent = opts.title || '확인';
      msg.textContent = opts.message || '';
      ok.textContent = opts.okText || '확인';
      cancel.textContent = opts.cancelText || '취소';
      ok.classList.toggle('danger', !!opts.danger);
      wrap.hidden = false;

      function done(val) {
        wrap.hidden = true;
        ok.removeEventListener('click', onOk);
        cancel.removeEventListener('click', onCancel);
        wrap.removeEventListener('click', onBackdrop);
        resolve(val);
      }
      function onOk() { done(true); }
      function onCancel() { done(false); }
      function onBackdrop(e) { if (e.target === wrap) done(false); }
      ok.addEventListener('click', onOk);
      cancel.addEventListener('click', onCancel);
      wrap.addEventListener('click', onBackdrop);
    });
  };

  /* ---------- files & images ---------- */
  GL.download = function (href, filename) {
    var a = document.createElement('a');
    if (typeof href === 'string' && href.slice(0, 5) === 'data:') {
      a.href = href;
    } else {
      a.href = href;
    }
    a.download = filename || 'download';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 400);
  };

  GL.loadImage = function (src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('이미지를 읽지 못했어요')); };
      img.src = src;
    });
  };

  GL.drawToDataURL = function (img, maxSide, quality) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var scale = Math.min(1, maxSide / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    var ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality || 0.85);
  };

  GL.photoFromFile = function (file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) { reject(new Error('이미지 파일이 아니에요')); return; }
      var url = URL.createObjectURL(file);
      GL.loadImage(url).then(function (img) {
        var out = {
          full: GL.drawToDataURL(img, 1600, 0.86),
          thumb: GL.drawToDataURL(img, 620, 0.8)
        };
        URL.revokeObjectURL(url);
        resolve(out);
      }).catch(function (err) {
        URL.revokeObjectURL(url);
        reject(err);
      });
    });
  };

  GL.photoFromDataURL = function (dataUrl) {
    return GL.loadImage(dataUrl).then(function (img) {
      return {
        full: GL.drawToDataURL(img, 1600, 0.86),
        thumb: GL.drawToDataURL(img, 620, 0.8)
      };
    });
  };

  GL.downloadBlob = function (blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename || 'download';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 6000);
    return url;
  };

  GL.safeFileName = function (s) {
    return String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'miyong';
  };

  /* ---------- icons ---------- */
  function stroke(body, extra) {
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extra || '') + '>' + body + '</svg>';
  }

  var PAW = '<svg class="ic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<ellipse cx="7.1" cy="7.6" rx="2.35" ry="3.05"/>' +
    '<ellipse cx="12" cy="5.8" rx="2.45" ry="3.25"/>' +
    '<ellipse cx="16.9" cy="7.6" rx="2.35" ry="3.05"/>' +
    '<ellipse cx="20.6" cy="12.8" rx="2.1" ry="2.7" transform="rotate(28 20.6 12.8)"/>' +
    '<path d="M12 10.4c3.4 0 6.7 3.1 6.7 6.4 0 2.3-1.8 3.7-3.9 3.7-1.2 0-2-.4-2.8-.4s-1.6.4-2.8.4c-2.1 0-3.9-1.4-3.9-3.7 0-3.3 3.3-6.4 6.7-6.4Z"/></svg>';

  var CAT = '<svg class="ic" viewBox="0 0 140 128" fill="none" aria-hidden="true">' +
    '<defs>' +
    '<linearGradient id="catFur" x1="38" y1="28" x2="104" y2="114" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0" stop-color="#ffffff"/><stop offset=".62" stop-color="#fffafc"/><stop offset="1" stop-color="#ffedf3"/>' +
    '</linearGradient>' +
    '<linearGradient id="catBow" x1="-12" y1="-9" x2="12" y2="9" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0" stop-color="#ffb8cb"/><stop offset=".55" stop-color="#fb9ab5"/><stop offset="1" stop-color="#ef7d9d"/>' +
    '</linearGradient>' +
    '</defs>' +
    '<path d="M113 13.5c.5 0 .8.5.9 1.6.3 2 1 2.7 3 3 .9.1 1.5.4 1.5.9s-.6.8-1.5.9c-2 .3-2.7 1-3 3-.1 1.1-.4 1.6-.9 1.6s-.8-.5-.9-1.6c-.3-2-1-2.7-3-3-.9-.1-1.5-.4-1.5-.9s.6-.8 1.5-.9c2-.3 2.7-1 3-3 .1-1.1.4-1.6.9-1.6Z" fill="#ffcfdc"/>' +
    '<path d="M21 20c.4 0 .6.4.7 1.2.2 1.6.8 2.1 2.3 2.3.7.1 1.1.3 1.1.7s-.4.6-1.1.7c-1.5.2-2.1.7-2.3 2.3-.1.8-.3 1.2-.7 1.2s-.6-.4-.7-1.2c-.2-1.6-.8-2.1-2.3-2.3-.7-.1-1.1-.3-1.1-.7s.4-.6 1.1-.7c1.5-.2 2.1-.7 2.3-2.3.1-.8.3-1.2.7-1.2Z" fill="#ffe2ea"/>' +
    '<path d="M34 48 27 15.8c-.7-4 3.7-6.2 6.8-3.4L57 31" fill="url(#catFur)" stroke="#e794ac" stroke-width="3.4" stroke-linejoin="round"/>' +
    '<path d="M106 48l7-32.2c.7-4-3.7-6.2-6.8-3.4L83 31" fill="url(#catFur)" stroke="#e794ac" stroke-width="3.4" stroke-linejoin="round"/>' +
    '<path d="M37.5 40.5 34 22.6l14 9.2c.3.2.2.6-.2.6l-10.3 8.1Z" fill="#ffdbe5"/>' +
    '<path d="M102.5 40.5 106 22.6l-14 9.2c-.3.2-.2.6.2.6l10.3 8.1Z" fill="#ffdbe5"/>' +
    '<ellipse cx="70" cy="71" rx="45.5" ry="39.5" fill="url(#catFur)" stroke="#e794ac" stroke-width="3.4"/>' +
    '<ellipse cx="53.5" cy="86" rx="8.2" ry="4.6" fill="#ffc9d8" opacity=".85"/>' +
    '<ellipse cx="86.5" cy="86" rx="8.2" ry="4.6" fill="#ffc9d8" opacity=".85"/>' +
    '<ellipse cx="55" cy="68.5" rx="4.1" ry="6.1" fill="#5a3a44"/>' +
    '<ellipse cx="85" cy="68.5" rx="4.1" ry="6.1" fill="#5a3a44"/>' +
    '<circle cx="56.6" cy="66" r="1.5" fill="#fff"/>' +
    '<circle cx="86.6" cy="66" r="1.5" fill="#fff"/>' +
    '<circle cx="54" cy="71.4" r=".85" fill="#fff" opacity=".8"/>' +
    '<circle cx="84" cy="71.4" r=".85" fill="#fff" opacity=".8"/>' +
    '<path d="M70 78.4c1.6 0 2.8 1 2.8 2.1 0 1.4-1.4 2.4-2.8 2.4s-2.8-1-2.8-2.4c0-1.1 1.2-2.1 2.8-2.1Z" fill="#f294ad"/>' +
    '<path d="M70 83.2c0 3.1-2.9 5-6 5M70 83.2c0 3.1 2.9 5 6 5" stroke="#5a3a44" stroke-width="2.1" stroke-linecap="round"/>' +
    '<path d="M26 75.5H14.5M26 84H13M114 75.5h11.5M114 84h13" stroke="#eab6c4" stroke-width="2.1" stroke-linecap="round"/>' +
    '<g transform="translate(31 20) rotate(-17)">' +
    '<path d="M-2 3c-10-9-24-6.5-22 4.5 2 9.5 15 8.5 22-2.5Z" fill="url(#catBow)" stroke="#e37a99" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M2 3c10-9 24-6.5 22 4.5-2 9.5-15 8.5-22-2.5Z" fill="url(#catBow)" stroke="#e37a99" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M-13 4.5c3-3.4 7.6-4.2 11-1.9" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".55"/>' +
    '<path d="M-5 6.2 1.2 4.4-1 16.5c-.3 1.9-2.6 2.2-3.3.4L-6.5 8.7Z" fill="#f2869f" stroke="#e37a99" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<path d="M5 6.2 1.2 4.4l2.6 12.1c.4 1.9 2.7 2 3.3.2L9.2 8.7Z" fill="#f2869f" stroke="#e37a99" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<circle cx="0" cy="4" r="5.6" fill="url(#catBow)" stroke="#e37a99" stroke-width="1.6"/>' +
    '<ellipse cx="-1.6" cy="1.6" rx="2" ry="1.4" fill="#fff" opacity=".7"/>' +
    '</g></svg>';

  var ICONS = {
    paw: PAW,
    cat: CAT,
    camera: stroke('<path d="M4 8.6A2.6 2.6 0 0 1 6.6 6h1.1c.5 0 1-.3 1.2-.7l.6-1c.2-.4.6-.7 1.1-.7h3.8c.5 0 .9.3 1.1.7l.6 1c.2.4.7.7 1.2.7h1.1A2.6 2.6 0 0 1 21 8.6v8.8A2.6 2.6 0 0 1 18.4 20H6.6A2.6 2.6 0 0 1 3 17.4V8.6Z"/><circle cx="12" cy="13" r="3.4"/>'),
    timer: stroke('<circle cx="12" cy="12.5" r="8"/><path d="M12 8v4.6l3 1.8"/><path d="M9.5 3h5"/>'),
    cards: stroke('<rect x="3.5" y="4.5" width="17" height="6.2" rx="2"/><rect x="3.5" y="13.3" width="17" height="6.2" rx="2"/>'),
    book: stroke('<path d="M4 6a2 2 0 0 1 2-2h4v16H6a2 2 0 0 1-2-2V6Z"/><path d="M20 6a2 2 0 0 0-2-2h-4v16h4a2 2 0 0 0 2-2V6Z"/><path d="M10 8.5h1M13 8.5h1"/>'),
    save: stroke('<path d="M12 4v10"/><path d="m8 10.5 4 4 4-4"/><path d="M5 19.5h14"/>'),
    download: stroke('<path d="M12 4v10"/><path d="m8 10.5 4 4 4-4"/><path d="M5 19.5h14"/>'),
    upload: stroke('<path d="M12 20V10"/><path d="m8 13.5 4-4 4 4"/><path d="M5 4.5h14"/>'),
    plus: stroke('<path d="M12 5v14M5 12h14"/>'),
    search: stroke('<circle cx="11" cy="11" r="6.4"/><path d="m15.8 15.8 4.2 4.2"/>'),
    'chevron-left': stroke('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
    home: stroke('<path d="M4 10.6 12 4l8 6.6V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-9.4Z"/>'),
    book2: stroke('<path d="M4 5.5A2 2 0 0 1 6 3.5h11v17H6a2 2 0 0 1-2-2v-13Z"/><path d="M7.5 8h6"/>'),
    settings: stroke('<circle cx="12" cy="12" r="3.1"/><path d="M19.2 14.6a1.6 1.6 0 0 0 .3 1.8l.1.1a1.9 1.9 0 1 1-2.7 2.7l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a1.9 1.9 0 1 1-3.8 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1A1.9 1.9 0 1 1 4.6 16.6l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3.3a1.9 1.9 0 1 1 0-3.8h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1A1.9 1.9 0 1 1 7.2 4.6l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3.3a1.9 1.9 0 1 1 3.8 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a1.9 1.9 0 1 1 2.7 2.7l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1h.2a1.9 1.9 0 1 1 0 3.8h-.1a1.6 1.6 0 0 0-1.5 1Z"/>'),
    reset: stroke('<path d="M4.5 11.2a7.5 7.5 0 1 1 2.2 5.9"/><path d="M4.2 5.4v6h6"/>'),
    play: stroke('<path d="M8.5 5.6v12.8L19 12 8.5 5.6Z" fill="currentColor"/>'),
    pause: stroke('<path d="M9 5.5v13M15 5.5v13" stroke-width="2.6"/>'),
    next: stroke('<path d="M6.5 5.6v12.8L15 12 6.5 5.6Z" fill="currentColor"/><path d="M18.5 5.4v13.2"/>'),
    check: stroke('<path d="m5 12.6 4.6 4.6L19 7"/>'),
    image: stroke('<rect x="3.5" y="5" width="17" height="14" rx="2.6"/><circle cx="9" cy="10" r="1.6"/><path d="m4.6 17 4.5-4.3a1.6 1.6 0 0 1 2.2 0l2.9 2.8 1.9-1.8a1.6 1.6 0 0 1 2.2 0l1.9 1.8"/>'),
    sparkle: stroke('<path d="M12 3.6 13.7 9 19 10.7 13.7 12.4 12 17.8 10.3 12.4 5 10.7 10.3 9 12 3.6Z"/>'),
    pdf: stroke('<path d="M7 3.6h7l4.2 4.2v12.6H7V3.6Z"/><path d="M13.8 3.6v4.4h4.4"/><path d="M9.6 13.4h4.8M9.6 16.4h4.8"/>'),
    scissors: stroke('<circle cx="6.4" cy="7" r="2.4"/><circle cx="6.4" cy="17" r="2.4"/><path d="M8.6 8.5 19.5 18M8.6 15.5 19.5 6"/>'),
    edit: stroke('<path d="M4.5 19.5h4l9.6-9.6a2.1 2.1 0 0 0-3-3L5.5 16.5v3Z"/><path d="m13.4 6.3 3 3"/>'),
    share: stroke('<path d="M12 3.5v11"/><path d="m8.2 7.3 3.8-3.8 3.8 3.8"/><path d="M5.5 13v5.5a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V13"/>'),
    trash: stroke('<path d="M4.5 7h15"/><path d="M9.8 7V5.6A1.6 1.6 0 0 1 11.4 4h1.2a1.6 1.6 0 0 1 1.6 1.6V7"/><path d="m6.8 7 .8 11.4A1.7 1.7 0 0 0 9.3 20h5.4a1.7 1.7 0 0 0 1.7-1.6L17.2 7"/><path d="M10.6 11v5.6M13.4 11v5.6"/>')
  };

  GL.iconSvg = function (name) { return ICONS[name] || ''; };

  GL.hydrateIcons = function (root) {
    var scope = root || document;
    GL.$$('[data-icon]', scope).forEach(function (node) {
      if (node.dataset.iconDone === '1') return;
      var svg = ICONS[node.dataset.icon];
      if (svg) {
        node.innerHTML = svg;
        node.dataset.iconDone = '1';
      }
    });
  };
})();

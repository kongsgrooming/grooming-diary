/* 미용로그 — 가이드 촬영 카메라 */
window.Camera = (function () {
  var el = {};
  var stream = null;
  var facing = 'environment';
  var active = false;
  var captured = null;
  var cb = {};
  var guide = { preset: 'face', w: 100, h: 100, x: 0, y: 0 };

  var GUIDES = {
    face:
      '<ellipse cx="50" cy="45" rx="29" ry="33" fill="rgba(255,255,255,0.05)" stroke="#fff" stroke-width="1.1" vector-effect="non-scaling-stroke"/>' +
      '<path d="M21 40h58" stroke="#fff" stroke-opacity=".45" stroke-width=".8" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>' +
      '<path d="M50 12v66" stroke="#fff" stroke-opacity=".25" stroke-width=".8" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>' +
      '<path d="M38 62q12 9 24 0" stroke="#fff" stroke-opacity=".55" stroke-width=".9" fill="none" vector-effect="non-scaling-stroke"/>' +
      '<circle cx="50" cy="56" r="1.1" fill="#fff" fill-opacity=".9"/>',
    full:
      '<rect x="23" y="4" width="54" height="90" rx="15" fill="rgba(255,255,255,0.04)" stroke="#fff" stroke-width="1.1" vector-effect="non-scaling-stroke"/>' +
      '<path d="M50 4v90" stroke="#fff" stroke-opacity=".28" stroke-width=".8" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>' +
      '<path d="M23 27h54M23 66h54" stroke="#fff" stroke-opacity=".26" stroke-width=".8" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>',
    side:
      '<path d="M13 62c0-15 8-24 22-26l2-9 7 9c7 1 11 5 13 9 7 1 11 5 11 10v7c0 3-2 5-5 5H18c-3 0-5-2-5-5v-7Z" fill="rgba(255,255,255,0.05)" stroke="#fff" stroke-width="1.1" vector-effect="non-scaling-stroke"/>' +
      '<path d="M28 66v18M44 66v18M74 66v18M86 66v14" stroke="#fff" stroke-opacity=".5" stroke-width=".9" vector-effect="non-scaling-stroke"/>' +
      '<path d="M58 27v34" stroke="#fff" stroke-opacity=".22" stroke-width=".8" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>',
    wig:
      '<circle cx="50" cy="34" r="24" fill="rgba(255,255,255,0.05)" stroke="#fff" stroke-width="1.1" vector-effect="non-scaling-stroke"/>' +
      '<path d="M50 58v22M30 82h40" stroke="#fff" stroke-width=".9" stroke-opacity=".7" vector-effect="non-scaling-stroke"/>' +
      '<path d="M50 10v46M26 34h48" stroke="#fff" stroke-opacity=".24" stroke-width=".8" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>',
    none: ''
  };


  function cache() {
    ['cameraModal', 'camVideo', 'camStill', 'camGuide', 'camStatus', 'camPresets', 'camPanel',
      'gW', 'gH', 'gX', 'gY', 'camOverlay', 'camOverlayRow', 'camOverlayToggle', 'camOverlayRange',
      'camClose', 'camFlip', 'camShutter', 'camAlbum', 'camGuideToggle', 'camConfirm', 'camRetake',
      'camUse', 'camTitle'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
  }

  function albumInput() {
    if (!el.ownFile) {
      el.ownFile = document.createElement('input');
      el.ownFile.type = 'file';
      el.ownFile.accept = 'image/*';
      el.ownFile.addEventListener('change', function () {
        if (!active) return;
        var f = el.ownFile.files && el.ownFile.files[0];
        if (!f) return;
        if (cb.onFile) cb.onFile(f);
        close();
      });
      document.body.appendChild(el.ownFile);
    }
    return el.ownFile;
  }

  function bind() {
    el.camClose.addEventListener('click', close);
    el.camShutter.addEventListener('click', capture);
    el.camRetake.addEventListener('click', retake);
    el.camUse.addEventListener('click', useShot);
    el.camAlbum.addEventListener('click', function () {
      var input = albumInput();
      input.value = '';
      input.click();
    });
    el.camFlip.addEventListener('click', function () {
      facing = facing === 'environment' ? 'user' : 'environment';
      start();
    });
    el.camPresets.addEventListener('click', function (e) {
      var b = e.target.closest('[data-preset]');
      if (!b) return;
      guide.preset = b.dataset.preset;
      try { localStorage.setItem('miyonglog.guide', guide.preset); } catch (err) {}
      Array.prototype.forEach.call(el.camPresets.children, function (c) {
        c.classList.toggle('on', c === b);
      });
      renderGuide();
    });
    ['gW', 'gH', 'gX', 'gY'].forEach(function (id) {
      el[id].addEventListener('input', function () {
        guide.w = Number(el.gW.value);
        guide.h = Number(el.gH.value);
        guide.x = Number(el.gX.value);
        guide.y = Number(el.gY.value);
        renderGuide();
      });
    });
    el.camGuideToggle.addEventListener('click', function () {
      el.camGuide.hidden = !el.camGuide.hidden;
    });
    el.camOverlayToggle.addEventListener('change', updateOverlay);
    el.camOverlayRange.addEventListener('input', updateOverlay);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && active) stop();
    });
  }

  function renderGuide() {
    var inner = GUIDES[guide.preset] || '';
    if (!inner) { el.camGuide.innerHTML = ''; return; }
    el.camGuide.innerHTML =
      '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">' + inner + '</svg>';
    el.camGuide.style.transform =
      'translate(' + (guide.x * 0.9) + '%, ' + (guide.y * 0.9) + '%) scale(' +
      (guide.w / 100) + ', ' + (guide.h / 100) + ')';
  }

  function setStatus(text) {
    if (!text) { el.camStatus.hidden = true; el.camStatus.textContent = ''; return; }
    el.camStatus.hidden = false;
    el.camStatus.textContent = text;
  }

  function updateOverlay() {
    var on = el.camOverlayToggle.checked;
    var op = Number(el.camOverlayRange.value) / 100;
    el.camOverlay.hidden = !on;
    var img = el.camOverlay.querySelector('img');
    if (img) img.style.opacity = String(op);
  }

  function stop() {
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    if (el.camVideo) el.camVideo.srcObject = null;
  }

  function start() {
    setStatus('');
    el.camStill.hidden = true;
    el.camVideo.hidden = false;
    el.camConfirm.hidden = true;
    el.camShutter.disabled = false;
    stop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      el.camShutter.disabled = true;
      setStatus('이 주소에서는 카메라를 열 수 없어요. 앨범 사진을 선택하거나, HTTPS 주소에서 다시 열어 주세요.');
      return;
    }
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      audio: false
    }).then(function (s) {
      stream = s;
      el.camVideo.srcObject = s;
      el.camVideo.muted = true;
      var p = el.camVideo.play();
      if (p && p.catch) p.catch(function () {});
      setStatus('');
    }).catch(function (err) {
      el.camShutter.disabled = true;
      var msg = '카메라를 열지 못했어요. 앨범에서 사진을 선택해 주세요.';
      if (err && err.name === 'NotAllowedError') msg = '카메라 권한이 꺼져 있어요. 브라우저 설정에서 카메라를 허용하거나, 앨범 사진을 선택해 주세요.';
      if (err && err.name === 'NotFoundError') msg = '카메라를 찾지 못했어요. 앨범에서 사진을 선택해 주세요.';
      setStatus(msg);
    });
  }

  function capture() {
    if (!stream || !el.camVideo.videoWidth) {
      setStatus('카메라 화면이 아직 준비되지 않았어요. 잠시 후 다시 눌러 주세요.');
      return;
    }
    var v = el.camVideo;
    var c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    var ctx = c.getContext('2d');
    ctx.drawImage(v, 0, 0, c.width, c.height);
    captured = c.toDataURL('image/jpeg', 0.92);
    el.camStill.src = captured;
    el.camStill.hidden = false;
    el.camVideo.hidden = true;
    el.camGuide.hidden = true;
    el.camOverlay.hidden = true;
    el.camConfirm.hidden = false;
    setStatus('');
  }

  function retake() {
    captured = null;
    el.camGuide.hidden = false;
    el.camConfirm.hidden = true;
    el.camStill.hidden = true;
    el.camStill.removeAttribute('src');
    updateOverlay();
    start();
  }

  function useShot() {
    if (!captured) return;
    var data = captured;
    var handler = cb.onCapture;
    close();
    if (handler) handler(data);
  }

  function close() {
    active = false;
    stop();
    el.cameraModal.hidden = true;
    el.camStill.removeAttribute('src');
    el.camStill.hidden = true;
    el.camConfirm.hidden = true;
    el.camGuide.hidden = false;
    el.camOverlay.hidden = true;
    document.body.style.overflow = '';
    cb = {};
  }

  function open(opts) {
    if (!el.cameraModal) { cache(); bind(); }
    opts = opts || {};
    cb = { onCapture: opts.onCapture, onFile: opts.onFile };
    active = true;
    captured = null;
    facing = 'environment';
    el.camTitle.textContent = opts.title || '촬영';
    el.cameraModal.hidden = false;
    document.body.style.overflow = 'hidden';

    var saved = 'face';
    try { saved = localStorage.getItem('miyonglog.guide') || 'face'; } catch (e) {}
    guide = { preset: saved, w: 100, h: 100, x: 0, y: 0 };
    Array.prototype.forEach.call(el.camPresets.children, function (c) {
      c.classList.toggle('on', c.dataset.preset === saved);
    });
    el.gW.value = 100; el.gH.value = 100; el.gX.value = 0; el.gY.value = 0;
    renderGuide();

    if (opts.overlaySrc) {
      el.camOverlayRow.hidden = false;
      el.camOverlayToggle.checked = true;
      el.camOverlay.querySelector('img').src = opts.overlaySrc;
      updateOverlay();
    } else {
      el.camOverlayRow.hidden = true;
      el.camOverlay.hidden = true;
      el.camOverlay.querySelector('img').removeAttribute('src');
    }

    start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { cache(); bind(); });
  } else {
    cache(); bind();
  }

  return { open: open, close: close };
})();

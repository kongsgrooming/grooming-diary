/* 미용로그 — 초벌 · 목욕·드라이 · 재벌 · 마무리 단계별 미용 타이머
   · 타이머 모드
     - goal(목표시간): 단계별 목표 시간이 되면 다음 단계로 자동 전환
     - free(시간재기): 목표 카운트다운·자동 전환 없이 단계마다 00:00부터 실제 시간을 재고,
       [다음]을 눌러야 다음 켜진 단계로 넘어간다 (기록용)
   · 단계별 ON/OFF 스위치: 오늘 하지 않는 단계는 끄고 필요한 단계만 잰다 (localStorage 저장)
   · 화면이 꺼지거나 앱을 벗어나도 시간이 이어지도록 Date.now() 타임스탬프와
     localStorage 세션(miyonglog.timer.session)으로 경과를 계산한다. */
window.Timer = (function () {
  var STORE_MIN = 'miyonglog.timer.minutes';
  var STORE_OPT = 'miyonglog.timer.options';
  var STORE_ON = 'miyonglog.timer.enabled';
  var STORE_MODE = 'miyonglog.timer.mode';
  var STORE_SESSION = 'miyonglog.timer.session';

  /* 초벌 → 목욕 · 드라이 → 재벌(얼굴컷 · 바디컷 · 클리핑) → 마무리 */
  var BASE = [
    { id: 'chicken', group: '초벌', name: '닭발미용', tip: '', def: 10 },
    { id: 'hygiene', group: '초벌', name: '위생미용', tip: '', def: 10 },
    { id: 'precut', group: '초벌', name: '초벌미용', tip: '', def: 15 },
    { id: 'brush', group: '초벌', name: '브러싱', tip: '', def: 10 },
    { id: 'bath', group: '목욕 · 드라이', name: '목욕 · 드라이', tip: '샴푸와 드라이', def: 20 },
    { id: 'face', group: '재벌', name: '얼굴컷', tip: '', def: 20 },
    { id: 'body', group: '재벌', name: '바디컷', tip: '', def: 20 },
    { id: 'clip', group: '재벌', name: '클리핑', tip: '', def: 15 },
    { id: 'finish', group: '마무리', name: '마무리', tip: '정리와 사진 촬영', def: 10 }
  ];

  var steps = [];
  var opts = { voice: true, beep: true, vibe: true, wake: true };
  var state = {
    index: 0,
    elapsed: 0,        // 현재 단계에서 잰 시간 (ms)
    baseElapsed: 0,    // 이번 구간 앞에 이미 쌓인 시간 (ms)
    stepStartedAt: 0,  // 이번 구간을 시작한 Date.now() 시각
    running: false,
    finished: false,
    mode: 'goal',
    actual: {},        // 단계 id → 실제 소요 시간 (ms)
    done: {},          // 단계 id → 완료 여부
    alerted: false
  };
  var el = {};
  var ticker = null;
  var actx = null;
  var voice = null;
  var wakeLock = null;
  var bootedAt = 0;

  /* ---------- storage ---------- */
  function load() {
    steps = BASE.map(function (s) { return Object.assign({}, s, { on: true }); });
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_MIN) || 'null');
      if (saved && typeof saved === 'object') {
        steps.forEach(function (s) {
          var v = Number(saved[s.id]);
          if (v >= 1 && v <= 300) s.min = Math.round(v);
        });
      }
      var on = JSON.parse(localStorage.getItem(STORE_ON) || 'null');
      if (on && typeof on === 'object') {
        steps.forEach(function (s) {
          if (typeof on[s.id] === 'boolean') s.on = on[s.id];
        });
      }
      var mode = localStorage.getItem(STORE_MODE);
      if (mode === 'free' || mode === 'goal') state.mode = mode;
      var o = JSON.parse(localStorage.getItem(STORE_OPT) || 'null');
      if (o && typeof o === 'object') {
        ['voice', 'beep', 'vibe', 'wake'].forEach(function (k) {
          if (typeof o[k] === 'boolean') opts[k] = o[k];
        });
      }
    } catch (e) {}
    steps.forEach(function (s) { if (!s.min) s.min = s.def; });
    if (!steps.some(function (s) { return s.on; })) steps.forEach(function (s) { s.on = true; });
  }

  function saveMinutes() {
    var map = {};
    steps.forEach(function (s) { map[s.id] = s.min; });
    try { localStorage.setItem(STORE_MIN, JSON.stringify(map)); } catch (e) {}
  }

  function saveEnabled() {
    var map = {};
    steps.forEach(function (s) { map[s.id] = !!s.on; });
    try { localStorage.setItem(STORE_ON, JSON.stringify(map)); } catch (e) {}
  }

  function saveMode() {
    try { localStorage.setItem(STORE_MODE, state.mode); } catch (e) {}
  }

  function saveOptions() {
    try { localStorage.setItem(STORE_OPT, JSON.stringify(opts)); } catch (e) {}
  }

  var MODE_LABEL = { goal: '목표시간', free: '시간재기' };
  var MODE_HINT = {
    goal: '목표 시간이 되면 다음 단계로 자동 전환',
    free: '목표 시간 없이 단계마다 실제 시간을 재요'
  };
  var STEP_HINT = {
    goal: '오늘 하지 않는 단계는 스위치를 꺼 두면 재지 않고 건너뛰어요.',
    free: '시간이 다 돼도 자동으로 넘어가지 않아요. 다 재면 [다음]을 눌러 주세요. 하지 않는 단계는 스위치를 꺼 두세요.'
  };

  /* ---------- 세션 (화면 꺼짐·백그라운드 대응) ---------- */
  function nowMs() { return Date.now(); }

  function liveElapsed(now) {
    if (!state.running) return Math.max(0, state.elapsed);
    return Math.max(0, state.baseElapsed + Math.max(0, (now || nowMs()) - state.stepStartedAt));
  }

  function saveSession(now) {
    var snap = {
      v: 2,
      mode: state.mode,
      index: state.index,
      stepId: steps[state.index] ? steps[state.index].id : null,
      running: !!state.running,
      finished: !!state.finished,
      stepStartedAt: state.running ? state.stepStartedAt : null,
      baseElapsed: Math.max(0, Math.round(state.running ? state.baseElapsed : state.elapsed)),
      elapsed: Math.max(0, Math.round(state.running ? liveElapsed(now) : state.elapsed)),
      actual: state.actual,
      done: state.done,
      updatedAt: now || nowMs()
    };
    try { localStorage.setItem(STORE_SESSION, JSON.stringify(snap)); } catch (e) {}
  }

  function clearSession() {
    try { localStorage.removeItem(STORE_SESSION); } catch (e) {}
  }

  function restoreSession() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORE_SESSION) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return false;
    var now = nowMs();
    /* 시간재기 모드는 자동 종료가 없어 세션이 계속 살아 있다.
       12시간 넘게 지난 세션은 지난 미용의 기록이므로 새로 시작한다. */
    var rawMode = raw.mode === 'free' ? 'free' : 'goal';
    var savedAt = Number(raw.updatedAt) || 0;
    if (rawMode === 'free' && (!savedAt || now - savedAt > 12 * 3600 * 1000)) {
      clearSession();
      return false;
    }
    var byId = {};
    steps.forEach(function (s) { byId[s.id] = s; });

    state.actual = {};
    if (raw.actual && typeof raw.actual === 'object') {
      Object.keys(raw.actual).forEach(function (id) {
        var v = Number(raw.actual[id]);
        if (byId[id] && isFinite(v) && v > 0) state.actual[id] = v;
      });
    }
    state.done = {};
    if (raw.done && typeof raw.done === 'object') {
      Object.keys(raw.done).forEach(function (id) {
        if (byId[id] && raw.done[id]) state.done[id] = true;
      });
    }

    var idx = -1;
    if (typeof raw.stepId === 'string' && byId[raw.stepId]) idx = steps.indexOf(byId[raw.stepId]);
    if (idx < 0) {
      var n = Math.round(Number(raw.index));
      if (isFinite(n) && n >= 0 && n < steps.length) idx = n;
    }
    if (idx < 0) idx = Math.max(0, firstIndex());
    if (!steps[idx] || !steps[idx].on) {
      var found = -1;
      for (var k = idx; k < steps.length && found < 0; k++) if (steps[k].on) found = k;
      for (var j = Math.min(idx, steps.length - 1); j >= 0 && found < 0; j--) if (steps[j].on) found = j;
      idx = found < 0 ? Math.max(0, firstIndex()) : found;
    }
    state.index = idx;
    state.mode = rawMode;

    var base = Math.max(0, Math.round(Number(raw.baseElapsed) || 0));
    var el2 = Math.max(base, Math.round(Number(raw.elapsed) || 0));

    if (raw.finished) {
      // 완료 요약은 같은 날 안에서만 다시 보여 준다
      var fin = Number(raw.updatedAt) || 0;
      if (!fin || now - fin > 12 * 3600 * 1000 ||
        new Date(fin).toDateString() !== new Date(now).toDateString()) {
        clearSession();
        return false;
      }
      state.running = false;
      state.finished = true;
      state.baseElapsed = 0;
      state.stepStartedAt = 0;
      state.elapsed = el2;
      return true;
    }

    state.finished = false;
    state.running = !!raw.running;
    if (state.running) {
      var t = Number(raw.stepStartedAt);
      if (isFinite(t) && t > 0 && t <= now + 60000) {
        state.stepStartedAt = t;
        state.baseElapsed = base;
        state.elapsed = base + Math.max(0, now - t);
      } else {
        // 값이 망가졌으면 멈춘 상태로 되살린다
        state.running = false;
        state.stepStartedAt = 0;
        state.baseElapsed = el2;
        state.elapsed = el2;
      }
    } else {
      state.stepStartedAt = 0;
      state.baseElapsed = el2;
      state.elapsed = el2;
    }
    return true;
  }

  /* 지금 시각까지 상태를 맞춘다.
     목표시간 모드에서 목표를 넘긴 단계는 done·actual에 반영하고 다음 켜진 단계로 넘어간다. */
  function syncSession(now) {
    now = now || nowMs();
    var res = { advanced: 0, finished: false };
    if (state.finished) return res;
    if (!state.running) {
      state.elapsed = state.baseElapsed;
      return res;
    }

    var live = state.baseElapsed + Math.max(0, now - state.stepStartedAt);

    if (isFree()) {
      // 시간재기: 자동 전환 없이 현재 단계에 흐른 시간을 그대로 쌓는다
      state.elapsed = live;
      return res;
    }

    var carry = live;
    var advanced = 0;
    var ended = false;
    var guard = 0;
    while (guard++ < 500) {
      var s = steps[state.index];
      if (!s) { state.running = false; break; }
      var planned = s.min * 60000;
      if (carry < planned) break;
      state.actual[s.id] = Math.max(state.actual[s.id] || 0, planned);
      state.done[s.id] = true;
      advanced++;
      carry -= planned;
      var nxt = nextIndex(state.index);
      if (nxt < 0) { ended = true; break; }
      state.index = nxt;
      state.alerted = false;
    }

    res.advanced = advanced;
    if (ended) {
      res.finished = true;
      state.elapsed = Math.max(0, carry);
      finishQuiet();
      return res;
    }

    // 남은 시간은 다음 구간으로 넘기되, 단계 시작 시각은 실제 시각 그대로 둔다
    state.baseElapsed = 0;
    state.stepStartedAt = now - carry;
    state.elapsed = carry;
    return res;
  }

  function finishQuiet() {
    state.running = false;
    state.finished = true;
    state.baseElapsed = 0;
    state.stepStartedAt = 0;
    state.alerted = false;
    releaseWake();
    saveSession();
  }

  function cache() {
    ['timerGroup', 'timerStepName', 'timerTime', 'timerSub', 'ringFg', 'timerNote',
      'btnTimerStart', 'timerStartLabel', 'btnTimerReset', 'btnTimerNext', 'timerSteps',
      'timerSummary', 'timerSummaryLine', 'timerSummaryList', 'btnTimerToRecord',
      'btnTimerSettings', 'timerSettingsPanel', 'timerMinuteInputs', 'timerTotalText',
      'btnTimerDefault', 'tVoice', 'tBeep', 'tVibe', 'tWake', 'btnSoundTest',
      'timerMode', 'timerModeHint', 'timerStepHint'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
  }

  /* ---------- enabled steps ---------- */
  function isFree() { return state.mode === 'free'; }

  function enabledCount() {
    return steps.filter(function (s) { return s.on; }).length;
  }

  function nextIndex(from) {
    for (var i = from + 1; i < steps.length; i++) if (steps[i].on) return i;
    return -1;
  }

  function prevIndex(from) {
    for (var i = from - 1; i >= 0; i--) if (steps[i].on) return i;
    return -1;
  }

  function firstIndex() {
    return nextIndex(-1);
  }

  function totalPlanned() {
    return steps.reduce(function (a, s) { return a + (s.on ? s.min : 0); }, 0);
  }

  function remainingOf(i) {
    var s = steps[i];
    if (!s || !s.on) return 0;
    var spent = (i === state.index) ? state.elapsed : (state.done[s.id] ? s.min * 60000 : 0);
    return Math.max(0, s.min * 60000 - spent);
  }

  function totalRemaining() {
    var sum = 0;
    for (var i = state.index; i < steps.length; i++) sum += remainingOf(i);
    return sum;
  }

  function totalActual() {
    return steps.reduce(function (a, s) {
      return a + (s.on ? (state.actual[s.id] || 0) : 0);
    }, 0);
  }

  /* ---------- sound ---------- */
  function audio() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }

  function beep(count, freq, gap) {
    if (!opts.beep) return;
    var a = audio();
    if (!a) return;
    var t0 = a.currentTime + 0.01;
    count = count || 1;
    gap = gap || 0.18;
    for (var i = 0; i < count; i++) {
      var o = a.createOscillator();
      var g = a.createGain();
      o.type = 'sine';
      o.frequency.value = freq || 880;
      var s = t0 + i * gap;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.28, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
      o.connect(g).connect(a.destination);
      o.start(s);
      o.stop(s + 0.2);
    }
  }

  function pickVoice() {
    if (voice) return voice;
    if (!('speechSynthesis' in window)) return null;
    var list = speechSynthesis.getVoices() || [];
    voice = list.filter(function (v) { return /ko(-|_)?KR/i.test(v.lang); })[0] ||
      list.filter(function (v) { return /^ko/i.test(v.lang); })[0] || null;
    return voice;
  }

  function speak(text) {
    if (!opts.voice) return;
    if (!('speechSynthesis' in window)) return;
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = 1;
      u.pitch = 1.05;
      var v = pickVoice();
      if (v) u.voice = v;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  function vibrate(pattern) {
    if (!opts.vibe) return;
    if (navigator.vibrate) { try { navigator.vibrate(pattern || 80); } catch (e) {} }
  }

  /* ---------- wake lock ---------- */
  function requestWake() {
    if (!opts.wake || !('wakeLock' in navigator) || wakeLock) return;
    navigator.wakeLock.request('screen').then(function (l) {
      wakeLock = l;
      l.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () {});
  }
  function releaseWake() {
    if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
  }

  /* ---------- ring ---------- */
  function setRing(progress) {
    var C = 2 * Math.PI * 88;
    el.ringFg.style.strokeDasharray = String(C);
    el.ringFg.style.strokeDashoffset = String(C * (1 - GL.clamp(progress, 0, 1)));
  }

  function stepProgress(i) {
    var s = steps[i];
    if (!s || !s.on) return 0;
    if (state.done[s.id]) return 1;
    if (i !== state.index) return 0;
    return GL.clamp(state.elapsed / (s.min * 60000), 0, 1);
  }

  /* 초침이 흔들리지 않도록 숫자 폭을 고정해 그린다 */
  function setClock(node, text) {
    if (!node) return;
    if (node.dataset.clock === text) return;
    node.dataset.clock = text;
    node.innerHTML = String(text).split('').map(function (c) {
      return '<span class="' + (/[0-9]/.test(c) ? 'd' : 'c') + '">' + c + '</span>';
    }).join('');
  }

  function renderSteps() {
    var html = '';
    var lastGroup = '';
    steps.forEach(function (s, i) {
      if (s.group !== lastGroup) {
        html += '<div class="step-group">' + GL.esc(s.group) + '</div>';
        lastGroup = s.group;
      }
      var done = !!state.done[s.id];
      var cls = 'step';
      if (i === state.index && !state.finished) cls += ' active';
      if (done) cls += ' done';
      var act = state.actual[s.id];
      var right;
      if (done && act) {
        right = '<span class="step-time">' + GL.fmtClock(act / 1000) + '</span>';
      } else if (isFree()) {
        // 시간재기: 목표 대신 이 단계에서 잰 시간을 보여 준다
        right = '<span class="step-time">' +
          (i === state.index && state.elapsed > 0 ? GL.fmtClock(state.elapsed / 1000) : '') +
          '</span>';
      } else {
        right = '<span class="step-time">' + s.min + '분</span>';
      }
      html += '<div class="step-item' + (s.on ? '' : ' off') + '">' +
        '<button type="button" class="' + cls + '" data-step="' + i + '">' +
        '<span class="step-num">' + (done ? '<span class="check" data-icon="check"></span>' : (i + 1)) + '</span>' +
        '<span class="step-main"><span class="step-name">' + GL.esc(s.name) + '</span>' +
        (s.tip ? '<span class="step-tip">' + GL.esc(s.tip) + '</span>' : '') + '</span>' +
        right +
        '<span class="step-progress"><i style="width:' + Math.round(stepProgress(i) * 100) + '%"></i></span>' +
        '</button>' +
        '<label class="step-switch" title="' + GL.esc(s.name) + ' 켜기/끄기">' +
        '<input type="checkbox" data-toggle="' + i + '"' + (s.on ? ' checked' : '') +
        ' aria-label="' + GL.esc(s.name) + ' 단계 사용" />' +
        '<span class="ss-track" aria-hidden="true"><span class="ss-thumb"></span></span>' +
        '</label>' +
        '</div>';
    });
    el.timerSteps.innerHTML = html;
    GL.hydrateIcons(el.timerSteps);
  }

  function renderMode() {
    if (el.timerMode) {
      GL.$$('button', el.timerMode).forEach(function (b) {
        var on = b.dataset.mode === state.mode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    if (el.timerModeHint) el.timerModeHint.textContent = MODE_HINT[state.mode] || MODE_HINT.goal;
    if (el.timerStepHint) el.timerStepHint.textContent = STEP_HINT[isFree() ? 'free' : 'goal'];
  }

  function render() {
    var s = steps[state.index];
    if (!s) return;
    var free = isFree();
    var remain = remainingOf(state.index);
    var shown = free ? state.elapsed : (state.finished ? 0 : remain);

    el.timerGroup.textContent = s.group;
    el.timerStepName.textContent = state.finished ? '완료' : s.name;
    setClock(el.timerTime, state.finished ? '00:00' : GL.fmtClock(shown / 1000));
    var tr = state.finished ? 0 : totalRemaining() / 1000;
    if (state.finished) {
      el.timerSub.textContent = free
        ? '총 ' + fmtDur(totalActual())
        : '계획 ' + totalPlanned() + '분 · 실제 ' + fmtDur(totalActual());
    } else if (free) {
      el.timerSub.textContent = '여기까지 ' + GL.fmtClock((totalActual() + state.elapsed) / 1000);
    } else {
      el.timerSub.textContent = '전체 ' + totalPlanned() + '분 · 남은 ' + GL.fmtClock(tr);
    }
    // 시간재기: 1분마다 링이 한 바퀴(스톱워치 느낌) · 목표시간: 목표 대비 진행
    setRing(state.finished ? 1 : (free
      ? ((state.elapsed % 60000) / 60000)
      : GL.clamp(state.elapsed / (s.min * 60000), 0, 1)));

    el.timerStartLabel.textContent = state.running
      ? '일시정지'
      : (state.finished ? '다시 시작' : (state.elapsed > 0 ? '계속' : '시작'));
    var iconHost = el.btnTimerStart.querySelector('[data-icon]');
    if (iconHost) {
      iconHost.dataset.icon = state.running ? 'pause' : 'play';
      iconHost.innerHTML = GL.iconSvg(state.running ? 'pause' : 'play');
      iconHost.dataset.iconDone = '1';
    }

    if (state.finished) {
      el.timerNote.textContent = '수고했어요. 단계별 시간을 확인해 보세요.';
    } else if (state.running) {
      el.timerNote.textContent = free
        ? s.name + ' 재는 중 · 다 됐으면 다음을 눌러요.'
        : s.name + ' 진행 중 · 화면을 꺼도 시간은 계속 흘러요.';
    } else if (state.elapsed > 0) {
      el.timerNote.textContent = '일시정지 중이에요. 시작을 누르면 이어서 재요.';
    } else {
      el.timerNote.textContent = free
        ? '시작을 눌러 이 단계 시간을 재고, 다 되면 다음을 눌러 주세요.'
        : '시작을 누르면 다음 단계로 자동 전환돼요.';
    }

    // active step progress only (avoid full re-render each tick)
    var active = el.timerSteps.querySelector('.step.active .step-progress i');
    if (active) active.style.width = Math.round(stepProgress(state.index) * 100) + '%';
    if (free) {
      var activeTime = el.timerSteps.querySelector('.step.active .step-time');
      if (activeTime) activeTime.textContent = state.elapsed > 0 ? GL.fmtClock(state.elapsed / 1000) : '';
    }
    el.timerSummary.hidden = !state.finished;
    if (state.finished) renderSummary();
  }

  function fmtDur(ms) {
    var sec = Math.round((ms || 0) / 1000);
    if (sec < 60) return sec + '초';
    return GL.fmtMinutes(Math.round(sec / 60));
  }

  function renderSummary() {
    var free = isFree();
    el.timerSummaryLine.textContent = free
      ? '총 ' + fmtDur(totalActual())
      : '계획 ' + totalPlanned() + '분 · 실제 ' + fmtDur(totalActual());
    var html = '';
    steps.forEach(function (s) {
      if (!s.on) return;
      var act = state.actual[s.id] ? GL.fmtClock(state.actual[s.id] / 1000) : '-';
      html += '<div class="s-row"><span>' + GL.esc(s.name) + '</span><b>' + act +
        (free ? '' : ' / ' + s.min + '분') + '</b></div>';
    });
    el.timerSummaryList.innerHTML = html;
  }

  /* ---------- engine ---------- */
  function announceAdvance(res, beforeName) {
    if (res.finished) {
      beep(3, 1040, 0.22);
      speak('미용 끝. 수고했어요.');
      vibrate([120, 70, 120, 70, 180]);
      return;
    }
    if (res.advanced > 1) {
      beep(2, 980, 0.18);
      vibrate([90, 60, 90]);
      speak('그동안 ' + res.advanced + '단계가 지나 ' + steps[state.index].name + ' 단계예요.');
    } else if (res.advanced === 1) {
      beep(2, 920, 0.16);
      vibrate([70, 50, 70]);
      speak(beforeName + ' 끝. ' + steps[state.index].name + ' 시작합니다.');
    }
  }

  function tick() {
    if (!state.running) return;
    var now = nowMs();
    var beforeName = steps[state.index] ? steps[state.index].name : '';
    var res = syncSession(now);

    if (res.advanced > 0) {
      saveSession(now);
      renderSteps();
      announceAdvance(res, beforeName);
      render();
      return;
    }

    // 목표시간 모드에서만 30초 남음 알림 (시간재기는 조용히)
    if (state.mode === 'goal') {
      var s = steps[state.index];
      if (s) {
        var left = s.min * 60000 - state.elapsed;
        if (left > 0 && left <= 30000 && !state.alerted) {
          state.alerted = true;
          beep(1, 1040);
          speak('30초 남았습니다');
        }
      }
    }
    render();
  }

  function start() {
    if (!enabledCount()) {
      GL.toast('켜 둔 단계가 없어요. 단계 스위치를 먼저 켜 주세요');
      return;
    }
    if (state.finished) reset(true);
    if (state.running) { pause(); return; }
    var now = nowMs();
    audio();
    state.running = true;
    state.baseElapsed = state.elapsed;
    state.stepStartedAt = now;
    requestWake();
    saveSession(now);
    render();
    var s = steps[state.index];
    if (s) speak(state.elapsed > 0 ? s.name + ' 이어서 시작합니다.' : s.name + ' 시작합니다.');
    beep(1, 760);
  }

  function pause() {
    var now = nowMs();
    var res = syncSession(now);
    if (res.advanced > 0 || state.finished) {
      renderSteps();
      if (state.finished) announceAdvance(res, '');
      render();
      if (state.finished) return;
    }
    state.elapsed = state.baseElapsed + Math.max(0, now - state.stepStartedAt);
    state.running = false;
    state.baseElapsed = state.elapsed;
    state.stepStartedAt = 0;
    releaseWake();
    saveSession(now);
    render();
  }

  function reset(silent) {
    state.running = false;
    state.finished = false;
    state.index = Math.max(0, firstIndex());
    state.elapsed = 0;
    state.baseElapsed = 0;
    state.stepStartedAt = 0;
    state.actual = {};
    state.done = {};
    state.alerted = false;
    releaseWake();
    clearSession();
    el.timerSummary.hidden = true;
    renderSteps();
    render();
    if (!silent) GL.toast('타이머를 처음으로 돌렸어요');
  }

  function next() {
    if (state.finished) return;
    if (!enabledCount()) { GL.toast('켜 둔 단계가 없어요'); return; }
    var now = nowMs();
    if (state.running) {
      var res = syncSession(now);
      if (res.advanced > 0 || state.finished) {
        renderSteps();
        if (state.finished) { render(); return; }
        render();
      }
    }
    var s = steps[state.index];
    if (!s) return;
    state.actual[s.id] = Math.max(0, state.elapsed);
    state.done[s.id] = true;
    var nxt = nextIndex(state.index);
    beep(1, 640);
    if (nxt < 0) {
      finishQuiet();
      renderSteps();
      render();
      announceAdvance({ advanced: 1, finished: true }, s.name);
      return;
    }
    state.index = nxt;
    state.elapsed = 0;
    state.baseElapsed = 0;
    state.stepStartedAt = state.running ? now : 0;
    state.alerted = false;
    saveSession(now);
    renderSteps();
    render();
    GL.toast('다음 단계로 넘어갔어요');
  }

  function jump(i) {
    if (!steps[i]) return;
    if (!steps[i].on) { GL.toast('꺼 둔 단계예요. 스위치를 켜면 잴 수 있어요'); return; }
    if (state.finished) reset(true);
    if (state.running && i === state.index) return;
    var now = nowMs();
    if (state.running) syncSession(now);
    /* 시간재기: 다른 단계를 눌러 옮겨 가도 지금까지 잰 시간은 그 단계 기록으로 남긴다 */
    var cur = steps[state.index];
    if (isFree() && cur && i !== state.index && state.elapsed > 0) {
      state.actual[cur.id] = Math.max(state.actual[cur.id] || 0, Math.round(state.elapsed));
      state.done[cur.id] = true;
    }
    state.index = GL.clamp(i, 0, steps.length - 1);
    state.elapsed = 0;
    state.baseElapsed = 0;
    state.stepStartedAt = state.running ? now : 0;
    state.alerted = false;
    saveSession(now);
    renderSteps();
    render();
  }

  function setMode(mode) {
    if (!MODE_LABEL[mode] || state.mode === mode) return;
    var dirty = state.running || state.elapsed > 0 || state.finished ||
      Object.keys(state.done).length > 0 || Object.keys(state.actual).length > 0;
    if (!dirty) { applyMode(mode); return; }
    GL.confirm({
      title: '모드 바꾸기',
      message: '지금 재고 있는 시간이 지워져요. ' + MODE_LABEL[mode] + ' 모드로 바꿀까요?',
      okText: '바꾸기'
    }).then(function (ok) { if (ok) applyMode(mode); });
  }

  function applyMode(mode) {
    state.mode = mode;
    state.running = false;
    state.finished = false;
    state.index = Math.max(0, firstIndex());
    state.elapsed = 0;
    state.baseElapsed = 0;
    state.stepStartedAt = 0;
    state.actual = {};
    state.done = {};
    state.alerted = false;
    releaseWake();
    clearSession();
    saveMode();
    if (el.timerSummary) el.timerSummary.hidden = true;
    renderMode();
    renderSteps();
    render();
    GL.toast(MODE_LABEL[mode] + ' 모드예요 · ' + (mode === 'free'
      ? '단계별로 재고 [다음]을 눌러 넘어가요'
      : '시간이 되면 자동으로 넘어가요'));
  }

  function setEnabled(i, on) {
    var s = steps[i];
    if (!s) return;
    if (!on) {
      var others = steps.filter(function (x, k) { return k !== i && x.on; }).length;
      if (!others) { GL.toast('한 단계는 켜 두어야 해요'); renderSteps(); return; }
    }
    s.on = !!on;
    saveEnabled();
    if (!s.on) {
      delete state.done[s.id];
      delete state.actual[s.id];
      if (state.index === i) {
        var nxt = nextIndex(i);
        if (nxt < 0) nxt = prevIndex(i);
        state.index = Math.max(0, nxt);
        state.elapsed = 0;
        state.baseElapsed = 0;
        state.stepStartedAt = state.running ? nowMs() : 0;
        state.alerted = false;
      }
    } else if (i < state.index && !state.running && !state.elapsed &&
      !Object.keys(state.done).length) {
      // 꺼 두었다가 다시 켠 앞 단계로는 처음부터 다시 시작
      state.index = i;
    }
    saveSession();
    renderSteps();
    renderMinutes();
    render();
    GL.toast(s.on ? s.name + ' 단계를 켰어요' : s.name + ' 단계를 껐어요 (건너뜀)');
  }

  function renderMinutes() {
    var html = '';
    steps.forEach(function (s) {
      html += '<div class="minute-row' + (s.on ? '' : ' off') + '"><span>' + GL.esc(s.name) +
        (s.on ? '' : ' <em class="off-mark">꺼짐</em>') + '</span>' +
        '<input type="number" min="1" max="300" inputmode="numeric" value="' + s.min + '" data-min="' + s.id + '" aria-label="' + GL.esc(s.name) + ' 시간 (분)" /></div>';
    });
    el.timerMinuteInputs.innerHTML = html;
    el.timerTotalText.textContent = totalPlanned() + '분';
  }

  /* 화면으로 돌아왔을 때: 그동안 흐른 시간을 반영하고, 넘어간 단계를 알린다 */
  function onResume() {
    if (!state.running || document.hidden) return;
    var now = nowMs();
    var beforeName = steps[state.index] ? steps[state.index].name : '';
    var res = syncSession(now);
    if (res.advanced > 0) {
      saveSession(now);
      renderSteps();
      if (now - bootedAt > 1500) announceAdvance(res, beforeName);
      render();
      if (res.finished) return;
    } else {
      render();
    }
    requestWake();
  }

  function bind() {
    el.btnTimerStart.addEventListener('click', start);
    el.btnTimerReset.addEventListener('click', function () {
      GL.confirm({ title: '타이머 리셋', message: '진행 중인 시간을 모두 지우고 처음부터 시작할까요?', okText: '리셋' }).then(function (ok) {
        if (ok) reset();
      });
    });
    el.btnTimerNext.addEventListener('click', next);
    el.timerSteps.addEventListener('click', function (e) {
      if (e.target.closest('.step-switch') || e.target.closest('[data-toggle]')) return;
      var b = e.target.closest('[data-step]');
      if (!b) return;
      jump(Number(b.dataset.step));
    });
    el.timerSteps.addEventListener('change', function (e) {
      var t = e.target.closest('[data-toggle]');
      if (!t) return;
      setEnabled(Number(t.dataset.toggle), t.checked);
    });
    if (el.timerMode) {
      el.timerMode.addEventListener('click', function (e) {
        var b = e.target.closest('[data-mode]');
        if (b) setMode(b.dataset.mode);
      });
    }
    el.btnTimerSettings.addEventListener('click', function () {
      el.timerSettingsPanel.hidden = !el.timerSettingsPanel.hidden;
      el.btnTimerSettings.textContent = el.timerSettingsPanel.hidden ? '시간 설정' : '접기';
    });
    el.timerMinuteInputs.addEventListener('input', function (e) {
      var input = e.target.closest('[data-min]');
      if (!input) return;
      var v = Math.round(Number(input.value));
      if (!v || v < 1) v = 1;
      if (v > 300) v = 300;
      var s = steps.filter(function (x) { return x.id === input.dataset.min; })[0];
      if (s) s.min = v;
      saveMinutes();
      el.timerTotalText.textContent = totalPlanned() + '분';
      if (!state.running && !state.finished) {
        renderSteps();
        render();
      }
    });
    el.timerMinuteInputs.addEventListener('change', function (e) {
      var input = e.target.closest('[data-min]');
      if (input) input.value = String(steps.filter(function (x) { return x.id === input.dataset.min; })[0].min);
    });
    el.btnTimerDefault.addEventListener('click', function () {
      steps.forEach(function (s) { s.min = s.def; });
      saveMinutes();
      renderMinutes();
      renderSteps();
      render();
      GL.toast('기본 시간으로 돌렸어요');
    });
    ['voice', 'beep', 'vibe', 'wake'].forEach(function (k) {
      var input = el['t' + k.charAt(0).toUpperCase() + k.slice(1)];
      input.checked = opts[k];
      input.addEventListener('change', function () {
        opts[k] = input.checked;
        saveOptions();
        if (k === 'wake') { if (!opts.wake) releaseWake(); else if (state.running) requestWake(); }
      });
    });
    el.btnSoundTest.addEventListener('click', function () {
      audio();
      beep(2, 900, 0.2);
      speak('소리 안내를 시작합니다. 차례대로 단계가 넘어가요.');
      GL.toast('소리와 음성을 확인해 보세요');
    });
    el.btnTimerToRecord.addEventListener('click', function () {
      var minutes = Math.max(1, Math.round(totalActual() / 60000));
      if (window.App) App.openFormFromTimer(minutes);
    });

    // 화면 꺼짐 / 백그라운드 → 복귀 시각에 맞춰 즉시 동기화
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (state.running || state.finished) saveSession();
      } else {
        onResume();
      }
    });
    window.addEventListener('pageshow', function () { onResume(); });
    window.addEventListener('focus', function () { onResume(); });
    window.addEventListener('pagehide', function () {
      if (state.running || state.finished) saveSession();
    });
  }

  function init() {
    bootedAt = nowMs();
    cache();
    load();
    state.index = Math.max(0, firstIndex());
    var restored = restoreSession();
    if (restored && state.running) {
      var now = nowMs();
      var res = syncSession(now);
      if (res.advanced > 0) {
        saveSession(now);
        GL.toast(res.finished
          ? '그동안 미용 단계가 모두 지나 완료됐어요'
          : '그동안 ' + res.advanced + '단계가 지나 ' + steps[state.index].name + ' 단계예요');
      }
    }
    bind();
    renderMode();
    renderMinutes();
    renderSteps();
    render();
    if ('speechSynthesis' in window) {
      try { speechSynthesis.onvoiceschanged = function () { voice = null; pickVoice(); }; } catch (e) {}
    }
    ticker = setInterval(tick, 200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    stop: function () { if (state.running) pause(); },
    minutesTotal: function () { return totalPlanned(); },
    mode: function () { return state.mode; },
    elapsedMs: function () { return state.finished ? state.elapsed : liveElapsed(); },
    running: function () { return !!state.running; },
    steps: function () { return steps.map(function (s) { return { id: s.id, name: s.name, group: s.group, tip: s.tip, on: s.on, min: s.min }; }); },
    session: function () { try { return JSON.parse(localStorage.getItem(STORE_SESSION) || 'null'); } catch (e) { return null; } }
  };
})();

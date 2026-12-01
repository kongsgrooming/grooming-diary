/* 미용로그 — 화면 흐름, 기록 저장, 테마 */
window.App = (function () {
  var el = {};
  var records = [];
  var stack = ['home'];
  var current = 'home';
  var detailId = null;
  var detailRecord = null;
  var viewerList = [];
  var viewerIdx = 0;
  var draft = null;
  var pendingSlot = 'before';
  var lastBackupKey = 'miyonglog.lastBackup';
  var DRAFT_KEY = 'miyonglog.record.draft';
  var pendingDraft = null;
  var draftTimer = null;

  var CUT_OPTIONS = ['전체 가위컷', '얼굴 가위컷', '몸통 클리퍼', '전체 클리퍼', '얼굴 클리퍼', '다리 가위컷', '부분 가위컷'];
  var STYLE_OPTIONS = ['램클립', '테디베어', '곰돌이', '알머리', '하이바', '귀툭튀', '보노보노', '베이비컷', '스포팅', '장화컷', '양말컷'];
  var CARE_OPTIONS = ['목욕', '드라이', '위생미용', '닭발 미용', '발바닥 미용', '발톱 관리', '귀 청소', '부분미용'];
  var WORK_LABEL = { solo: '혼자 전체 작업', assisted: '일부 도움받음', cutOnly: '커트만 진행', etc: '기타' };

  /* 예전 기록의 specialNotes / caution 필드를 모두 '미용 특이사항'으로 읽는다 */
  function specialOf(rec) { return (rec && (rec.specialNotes || rec.caution)) || ''; }
  function improveOf(rec) { return (rec && rec.improvements) || ''; }

  function cache() {
    ['homeDate', 'homeStat', 'recentList', 'recentEmpty', 'recList', 'recEmpty', 'recCountText',
      'recNoResult', 'btnNoResultReset', 'btnFilterToggle', 'filterBody', 'filterBadge', 'filterResult',
      'btnFilterReset', 'fRecType', 'fRecBreed', 'fRecStyle', 'fRecFrom', 'fRecTo', 'fRecBest',
      'recSearch', 'btnNewRecord', 'btnNewRecord2', 'btnEmptyNew', 'btnQuickCompare',
      'formTitle', 'fDate', 'fName', 'fBreed', 'fOwner', 'fDetail', 'fApprox', 'fPrice', 'fWork',
      'fRecordType', 'fItemsCut', 'fItemsStyle', 'fItemsCare', 'tagCount',
      'draftBanner', 'draftTime', 'btnDraftResume', 'btnDraftDiscard', 'btnDraftSave', 'draftState',
      'fTags', 'fTagInput', 'fTagAdd', 'fHours',
      'fMinutes', 'fMemo', 'fSpecial', 'fImprove', 'btnSaveRecord', 'btnSaveRecord2', 'overlayBar', 'formOverlay',
      'formOverlayRange', 'detailBody', 'dTitle', 'btnDetailEdit', 'themeToggle', 'themeSeg',
      'statCount', 'statSize', 'lastBackup', 'btnExport', 'btnImport', 'fileImport',
      'btnPersist', 'btnWipe', 'installTip', 'installTipBtn', 'appVersion', 'fileAlbum',
      'metaThemeColor', 'photoGrid', 'stripBefore', 'stripAfter', 'photoViewer', 'pvImg',
      'pvCount', 'pvPrev', 'pvNext', 'pvClose'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
  }

  /* ---------- navigation ---------- */
  function setTab(name) {
    GL.$$('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.tab === name); });
  }

  function showView(name, opts) {
    opts = opts || {};
    current = name;
    GL.$$('.view').forEach(function (v) {
      v.classList.toggle('active', v.id === 'view-' + name);
    });
    setTab(name);
    var appEl = document.querySelector('.app');
    if (appEl) appEl.classList.toggle('subpage', name === 'form' || name === 'detail' || name === 'compare' || name === 'portfolio');
    window.scrollTo(0, 0);
    if (name === 'home') renderHome();
    if (name === 'records') renderRecords();
    if (name === 'settings') renderSettings();
    if (!opts.silent) {
      if (opts.replace) {
        stack[stack.length - 1] = name;
        try { history.replaceState({ miyongView: name }, ''); } catch (e) {}
      } else {
        stack.push(name);
        try { history.pushState({ miyongView: name }, ''); } catch (e) {}
      }
    }
  }

  function goBack() {
    if (stack.length > 1) stack.pop();
    var prev = stack[stack.length - 1] || 'home';
    showView(prev, { silent: true });
    try { history.replaceState({ miyongView: prev }, ''); } catch (e) {}
  }

  window.addEventListener('popstate', function () {
    if (stack.length > 1) stack.pop();
    var prev = stack[stack.length - 1] || 'home';
    showView(prev, { silent: true });
  });

  /* ---------- theme ---------- */
  function setTheme(theme, persist) {
    if (theme !== 'kitty') theme = 'white';
    document.documentElement.setAttribute('data-theme', theme);
    if (el.metaThemeColor) el.metaThemeColor.setAttribute('content', theme === 'kitty' ? '#fff4f7' : '#ffffff');
    if (persist) { try { localStorage.setItem('miyonglog.theme', theme); } catch (e) {} }
    if (el.themeSeg) {
      GL.$$('button', el.themeSeg).forEach(function (b) {
        b.classList.toggle('on', b.dataset.themeOpt === theme);
      });
    }
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'kitty' ? 'kitty' : 'white';
  }

  /* ---------- record rendering ---------- */
  function thumbOf(rec) { return GL.primaryThumb(rec); }

  function recentHtml(rec) {
    var thumb = thumbOf(rec);
    var photo = thumb
      ? '<img src="' + thumb + '" alt="" loading="lazy" />'
      : '<div class="ph-empty">' + GL.iconSvg('image') + '</div>';
    return '<button type="button" class="recent-card" data-id="' + GL.esc(rec.id) + '">' +
      '<span class="recent-photo">' + photo + '</span>' +
      '<span class="recent-caption"><span class="recent-name">' + GL.esc(rec.name || '이름 없음') + '</span>' +
      '<span class="recent-meta">' + GL.esc(GL.fmtDateSimple(rec.date)) + '</span></span></button>';
  }

  function renderHome() {
    if (!el.homeDate) return;
    el.homeDate.textContent = GL.fmtDate(GL.todayISO());
    var month = GL.todayISO().slice(0, 7);
    var mCount = records.filter(function (r) { return (r.date || '').slice(0, 7) === month; }).length;
    el.homeStat.textContent = '이번 달 ' + mCount + '건 · 전체 ' + records.length + '건';
    var list = records.slice(0, 8);
    el.recentList.innerHTML = list.map(recentHtml).join('');
    el.recentList.hidden = list.length === 0;
    el.recentEmpty.hidden = list.length > 0;
  }

  function recHtml(rec) {
    function thumb(src) {
      return src ? '<img src="' + src + '" alt="" loading="lazy" />'
        : '<div class="ph">' + GL.iconSvg('image') + '</div>';
    }
    var tags = (rec.tags || []).slice(0, 3).map(function (t) {
      return '<span>' + GL.esc(t) + '</span>';
    }).join('');
    var meta = [];
    if (rec.recordType === 'practice') meta.push('연습·모델견');
    meta.push(GL.fmtDate(rec.date));
    if (rec.duration) meta.push(GL.fmtMinutes(rec.duration));
    if (rec.owner) meta.push('보호자 ' + rec.owner);
    return '<div class="rec-row">' +
      '<button type="button" class="rec-card" data-id="' + GL.esc(rec.id) + '">' +
      '<span class="rec-thumbs">' + thumb(GL.photoThumb(rec, 'before')) + thumb(GL.photoThumb(rec, 'after')) + '</span>' +
      '<span class="rec-info">' +
      '<span class="rec-name">' + GL.esc(rec.name || '이름 없음') +
      (rec.breed ? '<span class="breed">' + GL.esc(rec.breed) + '</span>' : '') + '</span>' +
      '<span class="rec-meta">' + GL.esc(meta.join(' · ')) + '</span>' +
      (tags ? '<span class="rec-tags">' + tags + '</span>' : '') +
      (specialOf(rec) ? '<span class="rec-flag">미용 특이사항</span>' : '') +
      '</span></button>' +
      '<button type="button" class="star-btn' + (rec.best ? ' on' : '') + '" data-best="' + GL.esc(rec.id) +
      '" aria-label="' + (rec.best ? '베스트 작품 해제' : '베스트 작품으로 표시') + '" title="베스트 작품">★</button>' +
      '</div>';
  }

  function filterState() {
    return {
      q: (el.recSearch && el.recSearch.value || '').trim().toLowerCase(),
      type: (el.fRecType && el.fRecType.value) || 'all',
      breed: (el.fRecBreed && el.fRecBreed.value || '').trim().toLowerCase(),
      style: (el.fRecStyle && el.fRecStyle.value || '').trim().toLowerCase(),
      from: (el.fRecFrom && el.fRecFrom.value) || '',
      to: (el.fRecTo && el.fRecTo.value) || '',
      best: !!(el.fRecBest && el.fRecBest.checked)
    };
  }

  function activeFilterCount(f) {
    var n = 0;
    if (f.q) n++;
    if (f.type !== 'all') n++;
    if (f.breed) n++;
    if (f.style) n++;
    if (f.from || f.to) n++;
    if (f.best) n++;
    return n;
  }

  function matchesFilter(r, f) {
    if (f.type !== 'all' && (r.recordType || 'shop') !== f.type) return false;
    if (f.best && !r.best) return false;
    if (f.from && (r.date || '') < f.from) return false;
    if (f.to && (r.date || '') > f.to) return false;
    if (f.breed && (r.breed || '').toLowerCase().indexOf(f.breed) < 0) return false;
    if (f.style) {
      var hay = ((r.tags || []).join(' ') + ' ' + (r.detail || '')).toLowerCase();
      if (hay.indexOf(f.style) < 0) return false;
    }
    if (f.q) {
      var all = [r.name, r.owner, r.breed, r.memo, specialOf(r), improveOf(r), r.detail,
        (r.tags || []).join(' ')].join(' ').toLowerCase();
      if (all.indexOf(f.q) < 0) return false;
    }
    return true;
  }

  function filteredRecords() {
    var f = filterState();
    return records.filter(function (r) { return matchesFilter(r, f); });
  }

  function renderRecords() {
    if (!el.recList) return;
    var f = filterState();
    var list = records.filter(function (r) { return matchesFilter(r, f); });
    el.recList.innerHTML = list.map(recHtml).join('');
    var hasAny = records.length > 0;
    var active = activeFilterCount(f);
    if (el.recEmpty) el.recEmpty.hidden = hasAny;
    if (el.recNoResult) el.recNoResult.hidden = !hasAny || list.length > 0;
    el.recList.hidden = list.length === 0;
    if (el.filterBadge) {
      el.filterBadge.hidden = active === 0;
      el.filterBadge.textContent = String(active);
    }
    if (el.filterResult) el.filterResult.textContent = list.length + '개 결과';
    el.recCountText.textContent = active
      ? list.length + '건 (전체 ' + records.length + '건)'
      : records.length + '건의 기록';
  }

  function resetFilters() {
    if (el.recSearch) el.recSearch.value = '';
    if (el.fRecType) el.fRecType.value = 'all';
    if (el.fRecBreed) el.fRecBreed.value = '';
    if (el.fRecStyle) el.fRecStyle.value = '';
    if (el.fRecFrom) el.fRecFrom.value = '';
    if (el.fRecTo) el.fRecTo.value = '';
    if (el.fRecBest) el.fRecBest.checked = false;
    renderRecords();
  }

  /* ---------- data ---------- */
  function refreshAll() {
    return DB.all().then(function (list) {
      records = list;
      renderHome();
      renderRecords();
      renderSettings();
      return records;
    }).catch(function () {
      GL.toast('기록을 불러오지 못했어요');
    });
  }

  function renderSettings() {
    if (!el.statCount) return;
    var bytes = 0;
    records.forEach(function (r) {
      ['before', 'after'].forEach(function (key) {
        var arr = r[key + 'Photos'];
        if (Array.isArray(arr) && arr.length) {
          arr.forEach(function (p) { bytes += ((p && p.full) || '').length; });
        } else {
          bytes += (r[key] || '').length;
        }
      });
    });
    el.statCount.textContent = String(records.length);
    el.statSize.textContent = bytes > 0 ? (bytes / 1024 / 1024).toFixed(1) + 'MB' : '0MB';
    var lb = '';
    try { lb = localStorage.getItem(lastBackupKey) || ''; } catch (e) {}
    el.lastBackup.textContent = lb ? '마지막 백업: ' + lb : '마지막 백업: 없음';
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(function (est) {
        if (!est || !est.usage) return;
        var mb = est.usage / 1024 / 1024;
        el.statSize.textContent = mb < 0.1 ? '0.1MB 이하' : mb.toFixed(1) + 'MB';
      }).catch(function () {});
    }
    setTheme(currentTheme(), false);
  }

  /* ---------- form ---------- */
  function blankDraft() {
    return {
      id: null, createdAt: null,
      date: GL.todayISO(), name: '', breed: '', owner: '',
      recordType: 'shop', tags: [], workStyle: 'solo',
      minutes: 0, approx: false, price: null,
      detail: '', memo: '', specialNotes: '', improvements: '', best: false,
      before: null, after: null, beforeThumb: null, afterThumb: null,
      beforePhotos: [], afterPhotos: [],
      beforeT: { zoom: 1, x: 0, y: 0 }, afterT: { zoom: 1, x: 0, y: 0 },
      layout: 'stack', split: 0.5, overlay: false, overlayOp: 0.4, showName: true
    };
  }

  /* ---------- 임시저장 ---------- */
  function stamp(ts) {
    var d = new Date(ts);
    var h = d.getHours();
    var ap = h < 12 ? '오전' : '오후';
    var hh = h % 12 || 12;
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. ' +
      ap + ' ' + hh + ':' + GL.pad(d.getMinutes()) + ':' + GL.pad(d.getSeconds());
  }

  function readDraft() {
    try {
      var raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!raw || typeof raw !== 'object' || !raw.draft) return null;
      return raw;
    } catch (e) { return null; }
  }

  function writeDraft(silent) {
    if (!draft || draft.id) return false;
    readFormFields();
    var savedAt = Date.now();
    function write(obj) {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: savedAt, draft: obj }));
        return true;
      } catch (e) { return false; }
    }
    var ok = write(draft);
    if (!ok) {
      // 사진이 너무 커서 저장이 안 되면 글 내용만이라도 보관한다
      ok = write(Object.assign({}, draft, {
        before: null, after: null, beforeThumb: null, afterThumb: null,
        beforePhotos: [], afterPhotos: []
      }));
    }
    if (ok && el.draftState) el.draftState.textContent = stamp(savedAt) + ' 임시저장';
    if (ok && !silent) GL.toast('임시저장했어요');
    return ok;
  }

  function clearDraft() {
    clearTimeout(draftTimer);
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
    pendingDraft = null;
    if (el.draftBanner) el.draftBanner.hidden = true;
    if (el.draftState) el.draftState.textContent = '';
  }

  function scheduleDraft() {
    if (!draft || draft.id) return;
    clearTimeout(draftTimer);
    // 사진이 많이 담겨 임시저장 내용이 커지면(수 MB) 저장 간격을 늘려 타이핑이 끌리지 않게 한다
    var heavy = 0;
    ['before', 'after'].forEach(function (k) {
      (photosOfDraft(k) || []).forEach(function (p) { heavy += (p.full || '').length; });
    });
    draftTimer = setTimeout(function () { writeDraft(true); }, heavy > 2 * 1024 * 1024 ? 2500 : 700);
  }

  /* ---------- 미용 스타일 / 관리 내용 ---------- */
  function styleGroups() {
    return [
      { acc: 'fAccCut', el: el.fItemsCut, items: CUT_OPTIONS },
      { acc: 'fAccStyle', el: el.fItemsStyle, items: STYLE_OPTIONS },
      { acc: 'fAccCare', el: el.fItemsCare, items: CARE_OPTIONS }
    ];
  }

  function renderStyleItems() {
    styleGroups().forEach(function (g) {
      if (!g.el) return;
      g.el.innerHTML = g.items.map(function (t) {
        var on = (draft.tags || []).indexOf(t) >= 0;
        return '<button type="button" class="style-item' + (on ? ' on' : '') + '" data-tag="' + GL.esc(t) + '">' +
          (on ? '✓ ' : '+ ') + GL.esc(t) + '</button>';
      }).join('');
    });
  }

  function syncStyleHeads() {
    styleGroups().forEach(function (g) {
      var acc = document.getElementById(g.acc);
      if (!acc) return;
      var picked = (draft.tags || []).filter(function (t) { return g.items.indexOf(t) >= 0; });
      var val = acc.querySelector('.acc-val');
      if (val) val.textContent = picked.length ? picked.join(' · ') : '선택하지 않음';
    });
  }

  function renderTagChips() {
    renderStyleItems();
    syncStyleHeads();
    var list = draft.tags || [];
    if (el.tagCount) el.tagCount.textContent = list.length + '개 선택';
    if (!el.fTags) return;
    el.fTags.innerHTML = list.length
      ? list.map(function (t) {
        return '<button type="button" class="tag on" data-tag="' + GL.esc(t) + '">' + GL.esc(t) + ' ✕</button>';
      }).join('')
      : '<span class="tag-empty">아직 선택한 항목이 없어요.</span>';
  }

  function toggleTag(tag) {
    if (!draft) return;
    var i = draft.tags.indexOf(tag);
    if (i >= 0) draft.tags.splice(i, 1);
    else draft.tags.push(tag);
    renderTagChips();
    scheduleDraft();
  }

  function renderWorkChips() {
    if (!el.fWork) return;
    GL.$$('[data-work]', el.fWork).forEach(function (b) {
      b.classList.toggle('on', b.dataset.work === draft.workStyle);
    });
  }

  function renderRecordType() {
    if (!el.fRecordType) return;
    GL.$$('[data-rtype]', el.fRecordType).forEach(function (b) {
      b.classList.toggle('on', (b.dataset.rtype || 'shop') === (draft.recordType || 'shop'));
    });
  }

  function renderDurationOptions() {
    if (el.fHours && el.fHours.dataset.ready !== '1') {
      var ho = '<option value="">선택</option>';
      for (var h = 0; h <= 12; h++) ho += '<option value="' + h + '">' + (h ? h + '시간' : '0시간') + '</option>';
      el.fHours.innerHTML = ho;
      el.fHours.dataset.ready = '1';
    }
    if (el.fMinutes && el.fMinutes.dataset.ready !== '1') {
      var mo = '<option value="">선택</option>';
      for (var m = 0; m <= 59; m++) mo += '<option value="' + m + '">' + m + '분</option>';
      el.fMinutes.innerHTML = mo;
      el.fMinutes.dataset.ready = '1';
    }
  }

  function fillForm() {
    el.formTitle.textContent = draft.id ? '기록 수정' : '새 미용 기록';
    el.fDate.value = draft.date || GL.todayISO();
    el.fName.value = draft.name || '';
    el.fBreed.value = draft.breed || '';
    el.fOwner.value = draft.owner || '';
    el.fDetail.value = draft.detail || '';
    el.fMemo.value = draft.memo || '';
    el.fSpecial.value = draft.specialNotes || '';
    if (el.fImprove) el.fImprove.value = draft.improvements || '';
    el.fApprox.checked = !!draft.approx;
    el.fPrice.value = (draft.price === null || draft.price === undefined || draft.price === '')
      ? '' : String(draft.price);
    renderDurationOptions();
    el.fHours.value = String(Math.floor((draft.minutes || 0) / 60));
    el.fMinutes.value = String((draft.minutes || 0) % 60);
    el.fTagInput.value = '';
    draft.tags = draft.tags || [];
    renderTagChips();
    renderWorkChips();
    renderRecordType();
    renderPhotoSlots();
  }

  function openForm(opts) {
    opts = opts || {};
    if (opts.record) {
      var r = opts.record;
      draft = blankDraft();
      Object.keys(draft).forEach(function (k) {
        if (r[k] !== undefined && r[k] !== null) draft[k] = r[k];
      });
      draft.id = r.id;
      draft.createdAt = r.createdAt;
      draft.tags = (r.tags || []).slice();
      draft.specialNotes = specialOf(r);   // 예전 caution 필드도 이어받기
      draft.improvements = improveOf(r);
      // 여러 장 사진을 배열로 읽고, 예전 단일 사진 필드는 비운다 (용량 중복 방지)
      draft.beforePhotos = GL.photoList(r, 'before');
      draft.afterPhotos = GL.photoList(r, 'after');
      draft.before = null; draft.after = null;
      draft.beforeThumb = null; draft.afterThumb = null;
      pendingDraft = null;
    } else {
      draft = blankDraft();
      if (opts.minutes) draft.minutes = Number(opts.minutes) || 0;
      if (opts.name) draft.name = String(opts.name);
      pendingDraft = readDraft();
    }
    fillForm();
    /* 타이머 단계별 시간은 메모가 비어 있으면 채우고, 이미 적은 메모가 있으면 아래에 덧붙인다 */
    if (opts.memo) {
      var before = (el.fMemo.value || '').trim();
      el.fMemo.value = before ? before + '\n\n' + opts.memo : String(opts.memo);
      draft.memo = el.fMemo.value;
      scheduleDraft();
    }
    if (el.draftBanner) {
      if (pendingDraft) {
        el.draftBanner.hidden = false;
        el.draftTime.textContent = stamp(pendingDraft.savedAt) + '에 임시저장한 내용을 이어 쓸 수 있어요.';
      } else {
        el.draftBanner.hidden = true;
      }
    }
    if (el.draftState) el.draftState.textContent = '';
    showView('form');
  }

  function openFormFromTimer(minutes, memo, name) {
    var opts = { minutes: minutes };
    if (memo) opts.memo = memo;
    if (name) opts.name = String(name);
    openForm(opts);
    GL.toast(memo ? '타이머 시간과 파트별 내역을 채워 두었어요' : '타이머 시간을 채워 두었어요');
  }

  /* ---------- 사진 (비포·애프터 여러 장) ---------- */
  function photosOfDraft(key) {
    if (!draft) return [];
    if (!Array.isArray(draft[key + 'Photos'])) {
      draft[key + 'Photos'] = GL.photoList(draft, key);
    }
    return draft[key + 'Photos'];
  }

  function renderPhotoSlots() {
    if (!draft) return;
    ['before', 'after'].forEach(function (key) {
      var list = photosOfDraft(key);
      var slotEl = GL.$('.photo-slot[data-slot="' + key + '"]');
      if (!slotEl) return;
      var img = slotEl.querySelector('.slot-img');
      var frame = slotEl.querySelector('.slot-frame');
      var hint = slotEl.querySelector('.slot-hint');
      var count = slotEl.querySelector('.slot-count');
      if (list.length) {
        img.src = list[0].thumb || list[0].full;
        img.hidden = false;
        frame.classList.add('has-img');
        hint.textContent = '＋ 터치해서 더 추가';
      } else {
        img.removeAttribute('src');
        img.hidden = true;
        frame.classList.remove('has-img');
        hint.textContent = '터치해서 선택';
      }
      if (count) count.textContent = list.length + '장';
      var strip = key === 'before' ? el.stripBefore : el.stripAfter;
      if (!strip) return;
      strip.innerHTML = list.map(function (p, i) {
        return '<span class="strip-item' + (i === 0 && list.length > 1 ? ' is-rep' : '') + '"' +
          ' data-photo-key="' + key + '" data-photo-idx="' + i + '" role="button" tabindex="0"' +
          ' title="' + (i === 0 ? '대표 사진' : '누르면 대표 사진이 돼요') + '">' +
          '<img src="' + p.thumb + '" alt="' + (key === 'before' ? '비포' : '애프터') + ' 사진 ' + (i + 1) + '" />' +
          (i === 0 && list.length > 1 ? '<span class="strip-rep">대표</span>' : '') +
          '<button type="button" class="strip-x" data-del-photo="' + i + '" data-photo-key="' + key + '" aria-label="사진 삭제">✕</button>' +
          '</span>';
      }).join('') +
        '<button type="button" class="strip-add" data-add-photo="' + key + '" aria-label="사진 추가">＋</button>';
    });

    var before = photosOfDraft('before');
    var after = photosOfDraft('after');
    var ov = GL.$('.photo-slot[data-slot="after"] .slot-overlay');
    var hasBoth = !!(before.length && after.length);
    if (el.overlayBar) el.overlayBar.hidden = !hasBoth;
    if (ov) {
      if (hasBoth && el.formOverlay.checked) {
        ov.src = before[0].thumb || before[0].full;
        ov.hidden = false;
        ov.style.opacity = String(Number(el.formOverlayRange.value) / 100);
      } else {
        ov.hidden = true;
        ov.removeAttribute('src');
      }
    }
    if (!hasBoth && el.formOverlay) el.formOverlay.checked = false;
  }

  function addPhotos(key, photos) {
    if (!draft || !photos || !photos.length) return 0;
    var list = photosOfDraft(key);
    photos.forEach(function (p) { list.push({ full: p.full, thumb: p.thumb }); });
    renderPhotoSlots();
    scheduleDraft();
    return photos.length;
  }

  function removePhoto(key, idx) {
    var list = photosOfDraft(key);
    if (idx < 0 || idx >= list.length) return;
    list.splice(idx, 1);
    renderPhotoSlots();
    scheduleDraft();
    GL.toast('사진을 뺐어요');
  }

  function promotePhoto(key, idx) {
    var list = photosOfDraft(key);
    if (idx <= 0 || idx >= list.length) return;
    var p = list.splice(idx, 1)[0];
    list.unshift(p);
    renderPhotoSlots();
    scheduleDraft();
    GL.toast('대표 사진으로 정했어요');
  }

  /* 앨범에서 여러 장 골라 한 번에 더한다 */
  function addFilesToSlot(key, files) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) {
      return f && /^image\//.test(f.type || '');
    });
    if (!list.length) { GL.toast('사진 파일이 아니에요'); return; }
    // 한 장씩 순서대로 줄여서 넣는다 (많이 고르면 메모리를 아끼기 위해)
    list.reduce(function (chain, file) {
      return chain.then(function () {
        return GL.photoFromFile(file).then(function (p) { addPhotos(key, [p]); });
      }).catch(function () {});
    }, Promise.resolve()).then(function () {
      GL.toast(list.length > 1 ? '사진 ' + list.length + '장을 넣었어요' : (key === 'before' ? '비포 사진을 넣었어요' : '애프터 사진을 넣었어요'));
    });
  }

  function openPhotoPicker(key) {
    if (!draft) return;
    pendingSlot = key;
    el.fileAlbum.value = '';
    el.fileAlbum.click();
  }

  function readFormFields() {
    if (!draft) return;
    draft.date = el.fDate.value || GL.todayISO();
    draft.name = el.fName.value.trim();
    draft.breed = el.fBreed.value.trim();
    draft.owner = el.fOwner.value.trim();
    draft.detail = el.fDetail.value.trim();
    draft.memo = el.fMemo.value.trim();
    draft.specialNotes = el.fSpecial.value.trim();
    draft.improvements = el.fImprove ? el.fImprove.value.trim() : '';
    draft.approx = !!el.fApprox.checked;
    var rawPrice = el.fPrice.value;
    draft.price = (rawPrice === '' || rawPrice === null || rawPrice === undefined)
      ? null : Math.max(0, Math.round(Number(rawPrice) || 0));
    var h = Number(el.fHours.value) || 0;
    var m = Number(el.fMinutes.value) || 0;
    draft.minutes = Math.max(0, h * 60 + m);
  }

  function saveForm() {
    if (!draft) return;
    readFormFields();
    if (!photosOfDraft('before').length && !photosOfDraft('after').length && !draft.name) {
      GL.confirm({ title: '그대로 저장할까요?', message: '사진과 이름이 모두 비어 있어요. 내용을 조금 더 채우면 기록이 더 보기 좋아요.', okText: '저장' }).then(function (ok) {
        if (ok) persistForm();
      });
      return;
    }
    persistForm();
  }

  function persistForm() {
    var now = Date.now();
    var beforeList = photosOfDraft('before');
    var afterList = photosOfDraft('after');
    var rec = {
      id: draft.id || GL.uid(),
      date: draft.date,
      name: draft.name,
      breed: draft.breed,
      owner: draft.owner || '',
      recordType: draft.recordType || 'shop',
      tags: draft.tags.slice(),
      workStyle: draft.workStyle || '',
      duration: draft.minutes,
      approx: !!draft.approx,
      price: draft.price,
      detail: draft.detail || '',
      memo: draft.memo,
      specialNotes: draft.specialNotes,
      improvements: draft.improvements || '',
      best: !!draft.best,
      beforePhotos: beforeList.map(function (p) { return { full: p.full, thumb: p.thumb }; }),
      afterPhotos: afterList.map(function (p) { return { full: p.full, thumb: p.thumb }; }),
      /* 첫 장은 대표 사진으로 기존 필드에도 같이 넣어 둔다 (홈·목록·비교 카드·백업 호환) */
      before: beforeList.length ? beforeList[0].full : null,
      after: afterList.length ? afterList[0].full : null,
      beforeThumb: beforeList.length ? beforeList[0].thumb : null,
      afterThumb: afterList.length ? afterList[0].thumb : null,
      beforeT: draft.beforeT,
      afterT: draft.afterT,
      layout: draft.layout,
      split: draft.split,
      overlay: draft.overlay,
      overlayOp: draft.overlayOp,
      showName: draft.showName,
      createdAt: draft.createdAt || now,
      updatedAt: now
    };
    draft.id = rec.id;            // 저장 뒤 임시저장이 다시 생기지 않도록
    clearTimeout(draftTimer);
    DB.put(rec).then(function () {
      clearDraft();
      GL.toast('기록을 저장했어요');
      return refreshAll().then(function () {
        openDetail(rec.id, { replace: true });
      });
    }).catch(function () {
      GL.toast('저장하지 못했어요. 저장 공간을 확인해 주세요.');
    });
  }

  /* ---------- detail ---------- */
  function photosHtml(rec) {
    var before = GL.photoList(rec, 'before');
    var after = GL.photoList(rec, 'after');
    if (before.length <= 1 && after.length <= 1) {
      function fig(p, label) {
        if (!p) {
          return '<figure><div class="no-photo">사진 없음</div><figcaption>' + label + '</figcaption></figure>';
        }
        return '<figure data-view="1" data-key="' + label.toLowerCase() + '" data-idx="0">' +
          '<img src="' + p.thumb + '" alt="' + label + ' 사진" /><figcaption>' + label + '</figcaption></figure>';
      }
      return '<div class="detail-photos">' + fig(before[0], 'BEFORE') + fig(after[0], 'AFTER') + '</div>';
    }
    function group(list, label) {
      if (!list.length) return '';
      return '<div class="dpg">' +
        '<div class="dpg-head"><span class="dpg-label">' + label + '</span>' +
        '<span class="dpg-count">' + list.length + '장</span></div>' +
        '<div class="dpg-grid">' + list.map(function (p, i) {
          return '<figure data-view="1" data-key="' + label.toLowerCase() + '" data-idx="' + i + '">' +
            '<img src="' + p.thumb + '" alt="' + label + ' 사진 ' + (i + 1) + '" loading="lazy" />' +
            (i === 0 && list.length > 1 ? '<span class="dpg-rep">대표</span>' : '') + '</figure>';
        }).join('') + '</div></div>';
    }
    return '<div class="detail-photo-groups">' + group(before, 'BEFORE') + group(after, 'AFTER') + '</div>';
  }

  function openViewer(list, idx) {
    if (!list || !list.length) return;
    viewerList = list;
    viewerIdx = GL.clamp(idx || 0, 0, list.length - 1);
    showViewer();
    if (el.photoViewer) el.photoViewer.hidden = false;
  }

  function showViewer() {
    if (!viewerList.length) return;
    var p = viewerList[viewerIdx] || {};
    if (el.pvImg) el.pvImg.src = p.full || p.thumb;
    if (el.pvCount) el.pvCount.textContent = (viewerIdx + 1) + ' / ' + viewerList.length;
    if (el.pvPrev) el.pvPrev.disabled = viewerIdx <= 0;
    if (el.pvNext) el.pvNext.disabled = viewerIdx >= viewerList.length - 1;
  }

  function stepViewer(d) {
    if (!viewerList.length) return;
    viewerIdx = GL.clamp(viewerIdx + d, 0, viewerList.length - 1);
    showViewer();
  }

  function closeViewer() {
    if (el.photoViewer) el.photoViewer.hidden = true;
    if (el.pvImg) el.pvImg.removeAttribute('src');
  }

  function openDetail(id, opts) {
    opts = opts || {};
    DB.get(id).then(function (rec) {
      if (!rec) { GL.toast('기록을 찾지 못했어요'); return; }
      detailId = id;
      renderDetail(rec);
      showView('detail', { replace: !!opts.replace });
    });
  }

  function renderDetail(rec) {
    detailRecord = rec;
    el.dTitle.textContent = rec.name || '미용 기록';
    var rows = '';
    function row(k, v) {
      if (v === null || v === undefined || v === '') return;
      rows += '<div class="info-row"><span class="k">' + GL.esc(k) + '</span><span class="v">' + GL.esc(v) + '</span></div>';
    }
    row('미용 날짜', GL.fmtDate(rec.date));
    row('기록 유형', rec.recordType === 'practice' ? '연습·모델견' : '미용샵');
    row('보호자', rec.owner);
    row('견종', rec.breed);
    if (rec.tags && rec.tags.length) row('미용 스타일', rec.tags.join(' · '));
    row('작업 방식', rec.workStyle ? (WORK_LABEL[rec.workStyle] || rec.workStyle) : '');
    if (rec.duration) {
      row('총 미용 시간', GL.fmtMinutes(rec.duration) + (rec.approx ? ' (대략)' : ''));
    }
    if (rec.price !== null && rec.price !== undefined && rec.price !== '') {
      row('결제 금액', Number(rec.price).toLocaleString('ko-KR') + '원');
    }
    if (rec.detail) {
      rows += '<div class="info-block"><span class="k">오늘 진행한 미용 상세</span><span class="v">' + GL.esc(rec.detail) + '</span></div>';
    }
    if (rec.memo) {
      rows += '<div class="info-block"><span class="k">오늘의 미용 메모</span><span class="v">' + GL.esc(rec.memo) + '</span></div>';
    }
    if (specialOf(rec)) {
      rows += '<div class="info-block special"><span class="k">미용 특이사항</span><span class="v">' + GL.esc(specialOf(rec)) + '</span></div>';
    }
    if (improveOf(rec)) {
      rows += '<div class="info-block improve"><span class="k">보완해야 할 점</span><span class="v">' + GL.esc(improveOf(rec)) + '</span></div>';
    }
    el.detailBody.innerHTML =
      photosHtml(rec) +
      '<div class="detail-head">' +
      '<div class="detail-name-row"><div class="detail-name">' + GL.esc(rec.name || '이름 없음') +
      (rec.best ? '<span class="best-badge">★ 베스트</span>' : '') + '</div>' +
      '<button class="star-btn big' + (rec.best ? ' on' : '') + '" type="button" id="dBest" aria-label="베스트 작품 표시">★</button></div>' +
      '<div class="detail-sub">' + GL.esc(GL.fmtDate(rec.date)) +
      (rec.breed ? ' · ' + GL.esc(rec.breed) : '') +
      (rec.owner ? ' · 보호자 ' + GL.esc(rec.owner) : '') + '</div>' +
      '</div>' +
      (rows ? '<div class="card"><div class="info-list">' + rows + '</div></div>' : '') +
      '<div class="detail-actions">' +
      '<button class="btn primary block" type="button" id="dCompare">' + GL.iconSvg('cards') + ' 비교 카드 만들기</button>' +
      '<button class="btn line block" type="button" id="dPortfolio">' + GL.iconSvg('pdf') + ' 이 기록 포트폴리오에 담기</button>' +
      '<button class="btn line block" type="button" id="dEdit">' + GL.iconSvg('edit') + ' 기록 수정</button>' +
      '<button class="btn ghost block danger-txt" type="button" id="dDelete">기록 삭제</button>' +
      '</div>';

    var bestBtn = GL.$('#dBest');
    if (bestBtn) bestBtn.addEventListener('click', function () {
      DB.put(Object.assign({}, rec, { best: !rec.best, updatedAt: Date.now() })).then(function () {
        return DB.get(rec.id);
      }).then(function (fresh) {
        if (!fresh) return;
        GL.toast(fresh.best ? '베스트 작품으로 표시했어요' : '베스트 표시를 해제했어요');
        refreshAll().then(function () { renderDetail(fresh); });
      }).catch(function () { GL.toast('바꾸지 못했어요'); });
    });

    var cmp = GL.$('#dCompare');
    if (cmp) cmp.addEventListener('click', function () {
      Compare.open({ record: rec });
    });
    var edit = GL.$('#dEdit');
    if (edit) edit.addEventListener('click', function () {
      openForm({ record: rec });
    });
    var pfb = GL.$('#dPortfolio');
    if (pfb) pfb.addEventListener('click', function () {
      if (window.Portfolio) Portfolio.open({ preselect: rec.id });
    });
    var del = GL.$('#dDelete');
    if (del) del.addEventListener('click', function () {
      GL.confirm({
        title: '기록을 삭제할까요?',
        message: '사진과 메모가 함께 지워지고 되돌릴 수 없어요.',
        okText: '삭제',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        DB.del(rec.id).then(function () {
          GL.toast('기록을 삭제했어요');
          refreshAll().then(function () { goBack(); });
        });
      });
    });
  }

  /* ---------- backup ---------- */
  function exportAll() {
    if (!records.length) { GL.toast('백업할 기록이 없어요'); return; }
    var payload = {
      app: 'miyonglog',
      version: 1,
      exportedAt: new Date().toISOString(),
      count: records.length,
      records: records
    };
    var text = JSON.stringify(payload);
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    GL.download(url, 'Grooming_Diary_backup_' + GL.todayISO().replace(/-/g, '') + '.json');
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    var stamp = GL.fmtDateSimple(GL.todayISO());
    try { localStorage.setItem(lastBackupKey, stamp); } catch (e) {}
    el.lastBackup.textContent = '마지막 백업: ' + stamp;
    GL.toast(records.length + '건을 백업 파일로 저장했어요');
  }

  function importFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result)); } catch (e) {
        GL.toast('백업 파일을 읽지 못했어요');
        return;
      }
      var list = Array.isArray(data) ? data : (data && Array.isArray(data.records) ? data.records : null);
      if (!list) { GL.toast('이 앱의 백업 파일이 아니에요'); return; }
      var valid = list.filter(function (r) { return r && r.id && r.date; });
      if (!valid.length) { GL.toast('가져올 기록이 없어요'); return; }
      GL.confirm({
        title: '백업을 가져올까요?',
        message: valid.length + '건의 기록을 확인했어요. 같은 기록은 더 최근 것으로 갱신해요.',
        okText: '가져오기'
      }).then(function (ok) {
        if (!ok) return;
        var existing = {};
        records.forEach(function (r) { existing[r.id] = r; });
        var toPut = [];
        var added = 0, updated = 0, skipped = 0;
        valid.forEach(function (r) {
          var cur = existing[r.id];
          if (!cur) { toPut.push(r); added++; }
          else if ((r.updatedAt || 0) > (cur.updatedAt || 0)) { toPut.push(r); updated++; }
          else skipped++;
        });
        DB.bulk(toPut).then(function () {
          return refreshAll();
        }).then(function () {
          GL.confirm({
            title: '가져오기 완료',
            message: '추가 ' + added + '건 · 갱신 ' + updated + '건 · 건너뜀 ' + skipped + '건',
            okText: '확인',
            cancelText: '닫기'
          });
        }).catch(function () {
          GL.toast('가져오지 못했어요');
        });
      });
    };
    reader.onerror = function () { GL.toast('파일을 읽지 못했어요'); };
    reader.readAsText(file);
  }

  /* ---------- wiring ---------- */
  function bind() {
    GL.$$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { showView(t.dataset.tab); });
    });
    GL.$$('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { showView(b.dataset.go); });
    });
    GL.$$('[data-back]').forEach(function (b) {
      b.addEventListener('click', goBack);
    });
    el.btnNewRecord.addEventListener('click', function () { openForm({}); });
    if (el.btnNewRecord2) el.btnNewRecord2.addEventListener('click', function () { openForm({}); });
    if (el.btnEmptyNew) el.btnEmptyNew.addEventListener('click', function () { openForm({}); });
    el.btnQuickCompare.addEventListener('click', function () { Compare.open({}); });

    el.themeToggle.addEventListener('click', function () {
      setTheme(currentTheme() === 'kitty' ? 'white' : 'kitty', true);
    });
    if (el.themeSeg) {
      el.themeSeg.addEventListener('click', function (e) {
        var b = e.target.closest('[data-theme-opt]');
        if (!b) return;
        setTheme(b.dataset.themeOpt, true);
      });
    }

    el.recentList.addEventListener('click', function (e) {
      var b = e.target.closest('[data-id]');
      if (b) openDetail(b.dataset.id);
    });
    el.recList.addEventListener('click', function (e) {
      var star = e.target.closest('[data-best]');
      if (star) {
        e.preventDefault();
        e.stopPropagation();
        toggleBest(star.dataset.best);
        return;
      }
      var b = e.target.closest('[data-id]');
      if (b) openDetail(b.dataset.id);
    });

    ['recSearch', 'fRecBreed', 'fRecStyle'].forEach(function (id) {
      if (el[id]) el[id].addEventListener('input', renderRecords);
    });
    ['fRecType', 'fRecFrom', 'fRecTo', 'fRecBest'].forEach(function (id) {
      if (el[id]) el[id].addEventListener('change', renderRecords);
    });
    if (el.btnFilterToggle && el.filterBody) {
      el.btnFilterToggle.addEventListener('click', function () {
        var willOpen = el.filterBody.hidden;
        el.filterBody.hidden = !willOpen;
        el.btnFilterToggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        el.btnFilterToggle.classList.toggle('collapsed', !willOpen);
      });
    }
    if (el.btnFilterReset) el.btnFilterReset.addEventListener('click', resetFilters);
    if (el.btnNoResultReset) el.btnNoResultReset.addEventListener('click', resetFilters);

    // 사진 칸: 칸이나 ＋를 누르면 앨범에서 여러 장 선택, 썸네일 ✕는 한 장 삭제, 썸네일 누르면 대표 사진
    if (el.photoGrid) {
      el.photoGrid.addEventListener('click', function (e) {
        if (!draft) return;
        var del = e.target.closest('[data-del-photo]');
        if (del) {
          e.preventDefault();
          e.stopPropagation();
          removePhoto(del.dataset.photoKey, Number(del.dataset.delPhoto));
          return;
        }
        var add = e.target.closest('[data-add-photo]');
        if (add) {
          e.preventDefault();
          openPhotoPicker(add.dataset.addPhoto);
          return;
        }
        var item = e.target.closest('.strip-item');
        if (item) {
          promotePhoto(item.dataset.photoKey, Number(item.dataset.photoIdx));
          return;
        }
        var frame = e.target.closest('.slot-frame');
        if (frame) {
          var slotEl = frame.closest('.photo-slot');
          if (slotEl) openPhotoPicker(slotEl.dataset.slot);
        }
      });
      el.photoGrid.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var item = e.target.closest('.strip-item');
        if (!item) return;
        e.preventDefault();
        promotePhoto(item.dataset.photoKey, Number(item.dataset.photoIdx));
      });
    }

    GL.$$('[data-guide]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.dataset.guide;
        var beforeList = draft ? photosOfDraft('before') : [];
        Camera.open({
          title: key === 'before' ? '비포 가이드 촬영' : '애프터 가이드 촬영',
          overlaySrc: key === 'after' && beforeList.length ? beforeList[0].full : null,
          onCapture: function (dataUrl) {
            GL.photoFromDataURL(dataUrl).then(function (p) { addPhotos(key, [p]); })
              .catch(function () { GL.toast('사진을 처리하지 못했어요'); });
          },
          onFile: function (file) {
            GL.photoFromFile(file).then(function (p) { addPhotos(key, [p]); })
              .catch(function () { GL.toast('사진을 처리하지 못했어요'); });
          }
        });
      });
    });

    el.fileAlbum.addEventListener('change', function () {
      var files = el.fileAlbum.files;
      if (!files || !files.length) return;
      addFilesToSlot(pendingSlot, files);
    });

    el.formOverlay.addEventListener('change', renderPhotoSlots);
    el.formOverlayRange.addEventListener('input', function () {
      var ov = GL.$('.photo-slot[data-slot="after"] .slot-overlay');
      if (ov && !ov.hidden) ov.style.opacity = String(Number(el.formOverlayRange.value) / 100);
    });

    /* 상세 사진 크게 보기 */
    if (el.detailBody) {
      el.detailBody.addEventListener('click', function (e) {
        var fig = e.target.closest('[data-view]');
        if (!fig || !detailRecord) return;
        var rec = detailRecord;
        var all = [];
        ['before', 'after'].forEach(function (k) {
          GL.photoList(rec, k).forEach(function (p) { all.push({ key: k, p: p }); });
        });
        var start = 0;
        var key = fig.dataset.key;
        if (key) {
          for (var i = 0; i < all.length; i++) {
            if (all[i].key === key) { start = i + Number(fig.dataset.idx || 0); break; }
          }
        }
        openViewer(all.map(function (x) { return x.p; }), start);
      });
    }
    if (el.pvClose) el.pvClose.addEventListener('click', closeViewer);
    if (el.pvPrev) el.pvPrev.addEventListener('click', function () { stepViewer(-1); });
    if (el.pvNext) el.pvNext.addEventListener('click', function () { stepViewer(1); });
    if (el.photoViewer) {
      el.photoViewer.addEventListener('click', function (e) {
        if (e.target === el.photoViewer || e.target.classList.contains('pv-stage')) closeViewer();
      });
    }

    el.fTags.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tag]');
      if (b) toggleTag(b.dataset.tag);
    });
    ['fItemsCut', 'fItemsStyle', 'fItemsCare'].forEach(function (id) {
      var host = el[id];
      if (host) {
        host.addEventListener('click', function (e) {
          var b = e.target.closest('[data-tag]');
          if (b) toggleTag(b.dataset.tag);
        });
      }
    });
    GL.$$('.style-acc .acc-head').forEach(function (b) {
      b.addEventListener('click', function () {
        var acc = b.closest('.style-acc');
        var open = !acc.classList.contains('open');
        acc.classList.toggle('open', open);
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });
    if (el.fWork) {
      el.fWork.addEventListener('click', function (e) {
        var b = e.target.closest('[data-work]');
        if (!b) return;
        draft.workStyle = draft.workStyle === b.dataset.work ? '' : b.dataset.work;
        renderWorkChips();
        scheduleDraft();
      });
    }
    if (el.fRecordType) {
      el.fRecordType.addEventListener('click', function (e) {
        var b = e.target.closest('[data-rtype]');
        if (!b) return;
        draft.recordType = b.dataset.rtype;
        renderRecordType();
        scheduleDraft();
      });
    }
    el.fTagAdd.addEventListener('click', addCustomTag);
    el.fTagInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addCustomTag(); }
    });

    var formView = GL.$('#view-form');
    if (formView) {
      ['input', 'change'].forEach(function (evt) {
        formView.addEventListener(evt, function () {
          if (!draft) return;
          readFormFields();
          scheduleDraft();
        });
      });
    }
    if (el.btnDraftSave) {
      el.btnDraftSave.addEventListener('click', function () {
        if (draft && draft.id) { GL.toast('수정 중인 기록은 저장하면 바로 반영돼요'); return; }
        writeDraft(false);
      });
    }
    if (el.btnDraftResume) {
      el.btnDraftResume.addEventListener('click', function () {
        if (!pendingDraft || !pendingDraft.draft) return;
        var d = pendingDraft.draft;
        draft = blankDraft();
        Object.keys(draft).forEach(function (k) {
          if (d[k] !== undefined && d[k] !== null) draft[k] = d[k];
        });
        draft.id = null;
        draft.tags = (d.tags || []).slice();
        draft.beforePhotos = GL.photoList(d, 'before');
        draft.afterPhotos = GL.photoList(d, 'after');
        draft.before = null; draft.after = null;
        draft.beforeThumb = null; draft.afterThumb = null;
        pendingDraft = null;
        fillForm();
        el.draftBanner.hidden = true;
        GL.toast('임시저장한 내용을 불러왔어요');
      });
    }
    if (el.btnDraftDiscard) {
      el.btnDraftDiscard.addEventListener('click', function () {
        clearDraft();
        GL.toast('임시저장을 삭제했어요');
      });
    }

    el.btnSaveRecord.addEventListener('click', saveForm);
    el.btnSaveRecord2.addEventListener('click', saveForm);
    el.btnDetailEdit.addEventListener('click', function () {
      DB.get(detailId).then(function (rec) { if (rec) openForm({ record: rec }); });
    });

    el.btnExport.addEventListener('click', exportAll);
    el.btnImport.addEventListener('click', function () {
      el.fileImport.value = '';
      el.fileImport.click();
    });
    el.fileImport.addEventListener('change', function () {
      var f = el.fileImport.files && el.fileImport.files[0];
      if (f) importFile(f);
    });

    el.btnPersist.addEventListener('click', function () {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().then(function (granted) {
          GL.toast(granted ? '기기가 저장을 유지하도록 허용됐어요' : '브라우저가 아직 허용하지 않았어요');
        }).catch(function () { GL.toast('지원하지 않는 기능이에요'); });
      } else {
        GL.toast('이 브라우저에서는 지원하지 않아요');
      }
    });

    el.btnWipe.addEventListener('click', function () {
      GL.confirm({
        title: '모든 기록을 삭제할까요?',
        message: '이 기기에 저장된 기록 ' + records.length + '건과 사진이 모두 사라져요. 백업 파일이 없다면 되돌릴 수 없어요.',
        okText: '모두 삭제',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        DB.clear().then(function () {
          GL.toast('모든 기록을 삭제했어요');
          return refreshAll();
        }).then(function () { showView('home'); });
      });
    });

    el.installTipBtn.addEventListener('click', function () { showView('settings'); });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (el.photoViewer && !el.photoViewer.hidden) { closeViewer(); return; }
        if (!GL.$('#cameraModal').hidden) Camera.close();
      }
      if (el.photoViewer && !el.photoViewer.hidden) {
        if (e.key === 'ArrowLeft') stepViewer(-1);
        if (e.key === 'ArrowRight') stepViewer(1);
      }
    });
  }

  function addCustomTag() {
    var v = el.fTagInput.value.trim();
    if (!v) return;
    if (!draft) return;
    if (draft.tags.indexOf(v) < 0) draft.tags.push(v);
    el.fTagInput.value = '';
    renderTagChips();
    scheduleDraft();
  }

  function toggleBest(id) {
    var rec = records.filter(function (r) { return r.id === id; })[0];
    if (!rec) return;
    var next = !rec.best;
    DB.put(Object.assign({}, rec, { best: next, updatedAt: Date.now() })).then(function () {
      return refreshAll();
    }).then(function () {
      GL.toast(next ? '베스트 작품으로 표시했어요' : '베스트 표시를 해제했어요');
    }).catch(function () {
      GL.toast('바꾸지 못했어요');
    });
  }

  /* ---------- init ---------- */
  function init() {
    cache();
    GL.hydrateIcons();
    renderDurationOptions();
    var theme = 'white';
    try { theme = localStorage.getItem('miyonglog.theme') || 'white'; } catch (e) {}
    setTheme(theme, false);
    bind();
    if (el.appVersion) el.appVersion.textContent = 'v1.3.8';

    // iOS 홈 화면 추가 안내
    try {
      var ua = navigator.userAgent;
      var iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      var standalone = window.navigator.standalone === true ||
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
      if (iOS && !standalone && !localStorage.getItem('miyonglog.installTipDismissed')) {
        el.installTip.hidden = false;
        el.installTipBtn.addEventListener('click', function () {
          try { localStorage.setItem('miyonglog.installTipDismissed', '1'); } catch (e) {}
        });
      }
    } catch (e) {}

    refreshAll();
    showView('home', { silent: true });
    stack = ['home'];

    /* 서비스 워커는 새 버전을 빨리 받도록 등록한다.
       updateViaCache: 'none' → sw.js 는 HTTP 캐시를 거치지 않고 항상 새로 확인한다.
       앱을 다시 열 때(화면이 보일 때)도 업데이트를 한 번 확인해서,
       새 버전을 배포하면 껐다 켜는 것만으로 바로 반영되게 한다. */
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
          .then(function (reg) {
            function checkUpdate() { reg.update().catch(function () {}); }
            checkUpdate();
            document.addEventListener('visibilitychange', function () {
              if (document.visibilityState === 'visible') checkUpdate();
            });
          })
          .catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    showView: showView,
    goBack: goBack,
    openForm: openForm,
    openFormFromTimer: openFormFromTimer,
    openDetail: openDetail,
    refreshAll: refreshAll,
    setTheme: setTheme
  };
})();

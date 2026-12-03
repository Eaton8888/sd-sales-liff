/* SD上達_業務系統｜v8 單一工作台（/app/）
 * - 用 #hash 切頁：#home #report #buy #stock #journal #month #shift #help；切頁不重載、不重新 liff.init
 * - 各頁沿用既有模組（report／buy／stock／today／month／shift），畫在工作台自己的容器
 * - 底部導覽：首頁／回報／在庫／班表／本月（班表用青色，與賣車紅、收車綠區分） */
(function (global) {
  var SD = global.SD;
  var el = SD.el;
  var Data = SD.WbData;
  var params = new URLSearchParams(location.search);
  var MOCK = params.get('mock') === '1';
  var TIMEOUT_MS = MOCK && Number(params.get('timeout')) > 0 ? Number(params.get('timeout')) : 20000;
  SD.setApiTimeout(TIMEOUT_MS);

  var ICO = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>',
    filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16l-6 7v6l-4 2v-8z"/></svg>',
    note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.5V14"/><path d="M12 17.5v.01"/></svg>'
  };
  SD.ICO.filter = ICO.filter;

  var ROUTES = ['home', 'report', 'buy', 'stock', 'journal', 'month', 'shift', 'help'];
  var NAV = [
    { name: 'home', label: '首頁', ico: ICO.home, match: ['home', 'journal', 'help'] },
    { name: 'report', label: '回報', ico: SD.ICO.clip, match: ['report', 'buy'] },
    { name: 'stock', label: '在庫', ico: null, match: ['stock'] },
    { name: 'shift', label: '班表', ico: SD.ICO.cal, match: ['shift'], cls: 'is-shift' },
    { name: 'month', label: '本月', ico: SD.ICO.chart, match: ['month'] }
  ];
  // 要搬進 hash 的深層連結參數（其餘如 mock／role 留在網址列給模擬模式用）
  var DEEP = ['mode', 'scope', 'range', 'date', 'focus', 'id', 'staffId', 'compose', 'filter', 'tab', 'success'];
  var VIEW_ALIAS = { today: 'journal', journal: 'journal', summary: 'journal', report: 'report', visit: 'report', buy: 'buy', stock: 'stock', shift: 'shift', month: 'month', help: 'help', home: 'home' };

  function liffStateParams() {
    var stt = params.get('liff.state') || '';
    if (!stt) return null;
    try { stt = decodeURIComponent(stt); } catch (e) {}
    var q = stt.indexOf('?') >= 0 ? stt.slice(stt.indexOf('?') + 1) : stt.replace(/^[#/]+/, '');
    var hashPart = '';
    if (q.indexOf('#') >= 0) { hashPart = q.slice(q.indexOf('#') + 1); q = q.slice(0, q.indexOf('#')); }
    return { q: new URLSearchParams(q), hash: hashPart };
  }

  /** 開啟時決定第一頁：#hash 優先，其次 ?view=…（含 LIFF 的 liff.state），都沒有就首頁 */
  function initialRoute() {
    var h = parseHash(location.hash);
    if (h && h.name) return h;
    var ls = liffStateParams();
    if (ls && ls.hash) { var lh = parseHash('#' + ls.hash); if (lh && lh.name) return lh; }
    var src = new URLSearchParams(params.toString());
    if (ls) ls.q.forEach(function (v, k) { if (!src.get(k)) src.set(k, v); });
    var view = VIEW_ALIAS[src.get('view') || ''] || '';
    if (!view) {
      if (src.get('focus') || src.get('compose') || src.get('scope') || src.get('range')) view = 'journal';
      else if (src.get('mode') === 'buy') view = 'journal';
    }
    var p = new URLSearchParams();
    DEEP.forEach(function (k) { if (src.get(k)) p.set(k, src.get(k)); });
    if (view === 'buy' || view === 'stock') p.delete('mode');
    return { name: view || 'home', params: p };
  }

  function parseHash(hash) {
    var h = String(hash || '').replace(/^#/, '');
    if (!h) return null;
    var name = h.split('?')[0];
    if (ROUTES.indexOf(name) < 0) return null;
    return { name: name, params: new URLSearchParams(h.indexOf('?') >= 0 ? h.slice(h.indexOf('?') + 1) : '') };
  }
  function hashOf(name, p) {
    var qs = p ? p.toString() : '';
    return '#' + name + (qs ? '?' + qs : '');
  }

  /** 把 ?view=… 等深層參數移出網址列（只留模擬模式參數），改寫成 #hash，之後重整也停在同一頁 */
  function cleanUrl(route) {
    var keep = new URLSearchParams();
    params.forEach(function (v, k) { if (k !== 'view' && k !== 'liff.state' && DEEP.indexOf(k) < 0) keep.set(k, v); });
    var qs = keep.toString();
    try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + hashOf(route.name, route.params)); } catch (e) {}
  }

  /* ---------- 殼 ---------- */
  var ctx0 = null;      // SD.start 給的 ctx（已換成工作台的 api）
  var me = null;
  var views = {};       // key → { key, box, ctrl, mounted, paramsStr, theme, scrollY }
  var current = null;   // { name, key }
  var shellEl = null, mainEl = null, navEl = null, topEl = null;
  var ignoreHash = '';

  function viewKey(name) { return (name === 'buy' || name === 'stock' || name === 'report') ? 'report' : name; }

  function themeNow() { return document.documentElement.classList.contains('kind-buy') ? 'buy' : 'sell'; }
  function applyTheme(t) { SD.setKindTheme(t === 'buy' ? 'buy' : 'sell'); }

  function makeSetApp(v) {
    return function (nodes) {
      var box = v.box;
      var active = current && current.key === v.key;
      var y = global.pageYOffset || document.documentElement.scrollTop || 0;
      v.theme = themeNow(); // 模組畫面前會先設定賣車／收車配色
      box.textContent = '';
      (Array.isArray(nodes) ? nodes : [nodes]).forEach(function (n) {
        if (!n) return;
        if (n.classList && n.classList.contains('topbar')) return; // 工作台已有自己的頂列
        box.appendChild(n);
      });
      if (active) { global.scrollTo(0, y); }
      else if (current && views[current.key]) applyTheme(views[current.key].theme); // 背景頁重畫不影響目前頁配色
    };
  }

  function viewCtx(v) {
    var c = Object.assign({}, ctx0, {
      setApp: makeSetApp(v),
      close: function () { go('home'); }
    });
    if (v.key === 'journal') {
      c.setParams = function (obj) {
        var p = current && current.key === 'journal' ? new URLSearchParams(parseHash(location.hash) ? parseHash(location.hash).params : '') : new URLSearchParams();
        Object.keys(obj).forEach(function (k) { if (obj[k]) p.set(k, obj[k]); else p.delete(k); });
        ['focus', 'id', 'staffId', 'compose'].forEach(function (k) { p.delete(k); });
        v.paramsStr = p.toString();
        SD.setViewParams(p);
        replaceHash('journal', p);
      };
    }
    return c;
  }

  function replaceHash(name, p) {
    var h = hashOf(name, p);
    if (location.hash === h) return;
    ignoreHash = h;
    try { history.replaceState(null, '', location.pathname + location.search + h); } catch (e) { location.hash = h; }
  }

  function go(name, p) {
    var h = hashOf(name, p);
    if (location.hash === h) { show(parseHash(h)); return; }
    location.hash = h; // hashchange → show
  }

  function mountView(v, route) {
    var c = viewCtx(v);
    var run;
    if (v.key === 'home') run = function () { renderHome(v); };
    else if (v.key === 'report') run = function () {
      return SD.ReportPage.mount(c, {
        view: route.name === 'report' ? 'report' : route.name,
        expose: function (ctrl) { v.ctrl = ctrl; },
        onViewChange: function (nv) { v.sub = nv; replaceHash(nv, new URLSearchParams()); setNav(nv); }
      });
    };
    else if (v.key === 'journal') run = function () { return SD.TodayPage.mount(c, { compact: true }); };
    else if (v.key === 'month') run = function () { return SD.MonthPage.mount(c, {}); };
    else if (v.key === 'shift') run = function () { return SD.Shift.mount(c, {}); };
    else if (v.key === 'help') run = function () { SD.renderHelp(c.setApp); };
    v.mounted = true;
    v.dataVer = Data.version();
    v.sub = route.name;
    v.paramsStr = route.params.toString();
    try {
      var r = run();
      if (r && r.catch) r.catch(function (err) { viewError(v, route, err); });
    } catch (err) { viewError(v, route, err); }
  }

  function viewError(v, route, err) {
    console.error(err);
    makeSetApp(v)([el('div', { class: 'wrap' }, retryCard('這一頁載入失敗', err, function () { remount(v, route); }))]);
  }
  function remount(v, route) {
    v.box.textContent = '';
    v.ctrl = null;
    mountView(v, route);
  }

  function secText(ms) { return (ms % 1000 ? (ms / 1000).toFixed(1) : ms / 1000) + ' 秒'; }
  function retryCard(title, err, onRetry) {
    var timeout = err && err.code === 'TIMEOUT';
    return el('div', { class: 'card wb-retry', role: 'alert' },
      el('div', { class: 'wb-retry-title', text: title }),
      el('p', { text: timeout ? '連線逾時（超過 ' + secText(TIMEOUT_MS) + '），可能是網路較慢。' : ((err && err.message) || '請稍後再試。') }),
      el('button', { class: 'btn btn-primary btn-block wb-retry-btn', type: 'button', text: '重試', onclick: onRetry })
    );
  }

  function setNav(name) {
    if (!navEl) return;
    Array.prototype.forEach.call(navEl.querySelectorAll('.wb-nav-item'), function (b) {
      var item = NAV.filter(function (n) { return n.name === b.getAttribute('data-nav'); })[0];
      var on = item && item.match.indexOf(name) >= 0;
      b.classList.toggle('is-on', !!on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    document.documentElement.setAttribute('data-wb-view', name);
  }

  function show(route) {
    if (!route) route = { name: 'home', params: new URLSearchParams() };
    var key = viewKey(route.name);
    if (current && views[current.key]) {
      var cur = views[current.key];
      cur.scrollY = global.pageYOffset || 0;
      if (cur.box.parentNode) cur.box.parentNode.removeChild(cur.box); // 拿出畫面（保留狀態），避免兩頁的欄位 id 重複
    }
    var v = views[key];
    var pstr = route.params.toString();
    SD.setViewParams(route.params);
    if (!v) {
      v = views[key] = { key: key, box: el('section', { class: 'wb-view wb-view-' + key, 'data-view': key }), theme: 'sell', scrollY: 0 };
    }
    current = { name: route.name, key: key };
    mainEl.appendChild(v.box);
    setNav(route.name);
    if (!v.mounted) {
      mountView(v, route);
      global.scrollTo(0, 0);
    } else if (key === 'report') {
      if (v.ctrl && v.sub !== route.name) { v.sub = route.name; v.ctrl.setView(route.name); }
      applyTheme(v.theme = (route.name === 'buy' ? 'buy' : 'sell'));
      global.scrollTo(0, v.scrollY || 0);
    } else if ((key === 'journal' || key === 'month') && v.dataVer !== Data.version()) {
      remount(v, route); // 別頁送出過資料：用記憶體裡已更新的資料重畫（不連線）
      global.scrollTo(0, 0);
    } else if (key !== 'home' && pstr && pstr !== v.paramsStr) {
      remount(v, route); // 帶新參數（例如首頁「待回覆」）開同一頁：重新以新參數畫
      global.scrollTo(0, 0);
    } else {
      if (key === 'home') renderHome(v);
      applyTheme(v.theme);
      global.scrollTo(0, v.scrollY || 0);
    }
    if (key === 'home' || key === 'shift' || key === 'help') applyTheme('sell');
    if (key === 'shift' && !homeShiftLoaded) loadHomeShift();
  }

  function onHash() {
    if (ignoreHash && location.hash === ignoreHash) { ignoreHash = ''; return; }
    ignoreHash = '';
    show(parseHash(location.hash) || { name: 'home', params: new URLSearchParams() });
  }

  function buildShell() {
    topEl = el('header', { class: 'topbar wb-top' },
      el('div', { class: 'topbar-inner' },
        el('a', { class: 'wb-brand', href: '#home', 'aria-label': '回首頁' }, el('img', { class: 'brand-logo', src: '../img/logo.png', alt: '上達汽車' })),
        el('div', { class: 'who' },
          el('div', { class: 'who-name', text: me.name || '' }),
          el('div', { class: 'who-role', text: me.role || '' })
        )
      ),
      el('div', { class: 'rule' })
    );
    mainEl = el('main', { class: 'wb-main', id: 'wb-main' });
    navEl = el('nav', { class: 'wb-nav', 'aria-label': '主要頁面' }, NAV.map(function (n) {
      return el('button', { class: 'wb-nav-item' + (n.cls ? ' ' + n.cls : ''), type: 'button', 'data-nav': n.name, onclick: function () { go(n.name); } },
        n.ico ? SD.svg(n.ico, 'ico') : SD.svg(SD.ICO.car || SD.ICO.clip, 'ico'),
        el('span', { text: n.label })
      );
    }));
    shellEl = el('div', { class: 'wb-shell' }, topEl, mainEl, navEl);
    SD.setApp([shellEl]);
  }

  /* ---------- 首頁 ---------- */
  var bootErr = null;
  var homeShift = null, homeShiftLoaded = false, homeShiftErr = null;
  function weekStartOf(d) {
    var p = d.split('-'); var dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
    return dt.toISOString().slice(0, 10);
  }
  function addDays(d, n) { var p = d.split('-'); var dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return dt.toISOString().slice(0, 10); }
  function loadHomeShift() {
    // 班表點到才載：首頁畫完後才在背景拿本週（與班表頁同一個請求，進班表頁就不用再等）
    if (homeShiftLoaded) return;
    homeShiftLoaded = true;
    var ws = weekStartOf(ctx0.today());
    Data.api('listMyShifts', { fromDate: ws, toDate: addDays(ws, 6) }).then(function (d) {
      homeShift = d; homeShiftErr = null;
      ctx0.cacheSet('home_shift', d);
      if (current && current.key === 'home') renderHome(views.home);
    }, function (err) {
      homeShiftErr = err;
      if (current && current.key === 'home') renderHome(views.home);
    });
  }

  function todayData() {
    var t = ctx0.today(), m = ctx0.month();
    function get(action, payload, cacheName) {
      var d = Data.peek(action, payload);
      if (d) return d;
      return ctx0.cacheGet(cacheName);
    }
    return {
      summary: get('todaySummary', { date: t }, 'boot_todaySummary_' + t),
      list: get('listToday', { date: t }, 'boot_listToday_' + t),
      buy: get('buyToday', { date: t }, 'boot_buyToday_' + t),
      month: get('monthStats', { month: m }, 'boot_monthStats_' + m)
    };
  }
  function saveBootCache() {
    var t = ctx0.today(), m = ctx0.month();
    [['todaySummary', { date: t }, 'boot_todaySummary_' + t], ['listToday', { date: t }, 'boot_listToday_' + t], ['buyToday', { date: t }, 'boot_buyToday_' + t], ['monthStats', { month: m }, 'boot_monthStats_' + m]].forEach(function (x) {
      var d = Data.peek(x[0], x[1]);
      if (d) ctx0.cacheSet(x[2], d);
    });
  }

  function countFlags(list) {
    var o = { n: 0, order: 0, deal: 0, cancel: 0 };
    (list || []).forEach(function (r) { var f = SD.flagsOf(r); o.n++; if (f.ordered) o.order++; if (f.dealt) o.deal++; if (f.cancelled) o.cancel++; });
    return o;
  }
  function weekdayZh(d) { var p = d.split('-'); return '日一二三四五六'.charAt(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()); }
  function greet() {
    var h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', hour: 'numeric', hour12: false }).format(new Date())) % 24;
    return h < 11 ? '早安' : h < 18 ? '午安' : '晚安';
  }

  function row(label, value, href, opts) {
    opts = opts || {};
    var kids = [
      el('span', { class: 'wb-row-label', text: label }),
      el('span', { class: 'wb-row-value' + (opts.alert ? ' is-alert' : ''), text: value }),
      href ? SD.svg(SD.ICO.chevR, 'ico wb-row-go') : null
    ];
    return href
      ? el('a', { class: 'wb-row' + (opts.cls ? ' ' + opts.cls : ''), href: href }, kids)
      : el('div', { class: 'wb-row' + (opts.cls ? ' ' + opts.cls : '') }, kids);
  }
  function group(title, kids, extra) {
    return el('section', { class: 'wb-group' },
      el('div', { class: 'wb-group-h' }, el('span', { text: title }), extra || null),
      el('div', { class: 'wb-list' }, kids)
    );
  }

  function shiftRow() {
    var t = ctx0.today();
    var d = homeShift || ctx0.cacheGet('home_shift');
    var text, sub = '';
    if (!d && !homeShiftErr) text = '讀取中…';
    else if (homeShiftErr && !d) text = SD.isUpdatingError(homeShiftErr) ? '班表功能更新中' : '點此查看班表';
    else {
      var rows = ((d && d.shifts) || []).filter(function (s) { return s.date === t; });
      if (!rows.length) text = d && d.message ? '尚無班表資料' : '今天未排班';
      else {
        text = rows.map(function (r) { return r.shift; }).join('、');
        sub = rows.map(function (r) { return r.time; }).filter(Boolean).join('、');
      }
    }
    return el('a', { class: 'wb-shift-row', href: '#shift', 'aria-label': '我的班表' },
      SD.svg(SD.ICO.cal, 'ico'),
      el('span', { class: 'wb-shift-k', text: '今天班別' }),
      el('span', { class: 'wb-shift-v', text: text }),
      sub ? el('span', { class: 'wb-shift-t', text: sub }) : null,
      SD.svg(SD.ICO.chevR, 'ico wb-row-go')
    );
  }

  function renderHome(v) {
    var isMgr = SD.isManagerRole(me.role);
    var t = ctx0.today();
    var d = todayData();
    var kids = [];
    kids.push(el('div', { class: 'wb-hello' },
      el('div', { class: 'wb-hello-name', text: (me.name || '') + '，' + greet() }),
      el('div', { class: 'wb-hello-date', text: Number(t.slice(5, 7)) + '/' + Number(t.slice(8)) + '（' + weekdayZh(t) + '）' })
    ));
    kids.push(shiftRow());
    if (bootErr && !d.summary) {
      kids.push(retryCard('今天的資料還沒載入', bootErr, retryBoot));
    }
    // 主要操作
    kids.push(el('div', { class: 'wb-actions' },
      el('a', { class: 'btn btn-primary wb-act', href: '#report' }, SD.svg(ICO.plus, 'ico'), el('span', { text: '回報看車' })),
      el('a', { class: 'btn wb-act wb-act-buy', href: '#buy' }, SD.svg(ICO.plus, 'ico'), el('span', { text: '回報收車' }))
    ));
    // 今日狀態（我的）
    var loadingTxt = '…';
    var myVisits = d.list ? (d.list.visits || []).filter(function (x) { return x.staffId === me.staffId; }) : null;
    var myBuys = d.buy ? (d.buy.records || []).filter(function (x) { return x.staffId === me.staffId; }) : null;
    var notes = d.summary ? (d.summary.dailyNotes || []).filter(function (n) { return n.staffId === me.staffId && String(n.note || '').trim(); }) : null;
    var cv = myVisits ? countFlags(myVisits) : null;
    var cb = myBuys ? countFlags(myBuys) : null;
    kids.push(group('我的今天', [
      row('賣車', cv ? '帶看 ' + cv.n + '・下訂 ' + cv.order + '・成交 ' + cv.deal : loadingTxt, '#journal', { cls: 'wb-row-sell' }),
      row('收車', cb ? '估車 ' + cb.n + '・下訂 ' + cb.order + '・成交 ' + cb.deal : loadingTxt, '#journal?mode=buy', { cls: 'wb-row-buy' }),
      row('工作日誌', notes ? (notes.length ? '已填 ' + notes.length + ' 則' : '尚未填寫') : loadingTxt, '#journal?compose=1', { alert: notes && !notes.length })
    ], el('a', { class: 'wb-group-link', href: '#journal', text: '今日總結 ›' })));

    if (isMgr) {
      var pn = d.summary ? (d.summary.dailyNotes || []).filter(SD.pendingJournal).length : null;
      var pr = (d.list && d.buy) ? (d.list.visits || []).filter(SD.pendingRemark).length + (d.buy.records || []).filter(SD.pendingRemark).length : null;
      var pendTotal = (pn || 0) + (pr || 0);
      kids.push(group('待回覆', [
        row(pn == null ? '讀取中' : (pendTotal ? '日誌 ' + pn + '・備註 ' + pr : '目前沒有待回覆'), pendTotal ? '去回覆' : '', pendTotal ? '#journal?scope=store&filter=pending' : null, { alert: pendTotal > 0, cls: 'wb-row-pending' })
      ]));
      var unrep = (d.list && d.list.unreported) || [];
      var storeRows = [
        row('看車', d.summary ? d.summary.visitCount + ' 筆・下訂 ' + (d.summary.orderCount || 0) + '・成交 ' + (d.summary.dealCount || 0) : loadingTxt, '#journal?scope=store'),
        row('收車', d.buy ? (d.buy.appraisalCount || 0) + ' 筆・成交 ' + (d.buy.dealCount || 0) : loadingTxt, '#journal?scope=store&mode=buy'),
        row('尚未回報', d.list ? unrep.length + ' 人' : loadingTxt, null, { alert: unrep.length > 0 })
      ];
      var store = group('全店今天', storeRows);
      if (unrep.length) {
        store.appendChild(el('details', { class: 'wb-more' },
          el('summary', { text: '看名單' }),
          el('div', { class: 'unreported' }, unrep.map(function (s) { return el('span', { class: 'pill', text: s.name }); }))
        ));
      }
      kids.push(store);
    }

    var ms = d.month;
    var st = ms ? (ms.scope === 'store' ? (ms.storeTotals || ms.stats) : ms.stats) : null;
    var goal = st && st.goal && st.goal.set ? st.goal : (ms && ms.goal && ms.goal.set ? ms.goal : null);
    kids.push(group(ms && ms.scope === 'store' ? '本月（全店）' : '本月（我的）', [
      row('看車', st ? '帶看 ' + (st.visitCount || 0) + '・下訂 ' + (st.orderCount || 0) + '・成交 ' + (st.dealCount || 0) : loadingTxt, '#month'),
      goal ? row('目標進度', '帶看 ' + Math.round((goal.visitProgress || 0) * 100) + '%・成交 ' + Math.round((goal.dealProgress || 0) * 100) + '%', '#month') : null
    ]));

    kids.push(el('div', { class: 'wb-foot' },
      el('a', { href: '#help', class: 'wb-foot-link' }, SD.svg(ICO.help, 'ico'), el('span', { text: '使用說明' })),
      el('a', { href: '#stock', class: 'wb-foot-link' }, el('span', { text: '查在庫車' }))
    ));

    makeSetApp(v)([el('div', { class: 'wrap wb-home' }, kids)]);
    if (current && current.key === 'home') applyTheme('sell');
  }

  function retryBoot() {
    bootErr = null;
    if (views.home && current && current.key === 'home') renderHome(views.home);
    Data.reloadToday(ctx0.today(), ctx0.month()).catch(function () {});
  }

  Data.onChange(function (ev) {
    if (!ctx0) return;
    if (ev.type === 'boot') {
      bootErr = ev.fatal || null;
      saveBootCache();
    }
    if (ev.type === 'write') saveBootCache();
    if (current && current.key === 'home' && views.home) renderHome(views.home);
  });

  function skeletonBoot() {
    return el('div', { class: 'wb-boot' },
      el('div', { class: 'wb-boot-top' }),
      el('div', { class: 'wrap' }, SD.skeleton(5))
    );
  }

  function startShell(ctx, isRestart) {
    ctx0 = Object.assign({}, ctx, {
      api: Data.api,
      batch: Data.batch
    });
    ctx0.swr = Data.swrFor(ctx0);
    me = ctx.me;
    Data.setMe(me);
    if (isRestart) { views = {}; current = null; }
    buildShell();
    var route = parseHash(location.hash) || initialRoute();
    cleanUrl(route);
    show(route);
    // 首頁的「今天班別」在開頁合併請求完成後才另外拿（不跟今日資料搶第一個請求）
    var lb = Data.lastBoot();
    if (lb) lb.then(loadHomeShift, loadHomeShift); else setTimeout(loadHomeShift, 0);
  }

  global.addEventListener('hashchange', onHash);

  var first = initialRoute();
  cleanUrl(first);
  var ids = (global.SD_CONFIG || {}).liffIds || {};
  SD.start({
    page: 'app',
    liffId: ids.app || ids.today,
    bootNode: skeletonBoot,
    prefetchMe: function () { return Data.boot(SD.todayStr ? SD.todayStr() : new Date().toISOString().slice(0, 10), SD.monthStr ? SD.monthStr() : ''); },
    wrapCtx: function (c) {
      return Object.assign(c, { api: Data.api, batch: Data.batch });
    },
    onIdentityChange: function (ctx) {
      // 角色或帳號變了：快取已整批清掉，記憶體也清掉，用新身分重畫（不重新 liff.init）
      Data.clear();
      startShell(ctx, true);
      Data.reloadToday(ctx.today(), ctx.month()).catch(function () {});
    },
    onReady: function (ctx) { startShell(ctx, false); }
  });

  SD.Workbench = { go: go, show: show, current: function () { return current; }, views: function () { return views; } };
})(window);

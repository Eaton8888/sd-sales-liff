/* SD上達_業務系統｜共用：LIFF 登入、API、模擬模式、介面元件 */
(function (global) {
  var TZ = 'Asia/Taipei';
  var cfg = global.SD_CONFIG || {};
  var params = new URLSearchParams(location.search);
  var MOCK = params.get('mock') === '1';
  var PAGE = '';
  // v8 工作台（/app/）：同一頁用 #hash 切換；舊頁面不設這個旗標，行為不變
  var WB = !!global.SD_WORKBENCH;
  var viewParams = null;   // 工作台目前頁面的 hash 參數（#journal?range=week）
  var API_TIMEOUT_MS = 0;  // 0＝不設逾時（舊頁面）；工作台設 20 秒

  /* ---------- 日期（台北） ---------- */
  function taipeiParts(d) {
    var fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
    var o = {};
    fmt.formatToParts(d || new Date()).forEach(function (p) { o[p.type] = p.value; });
    if (o.hour === '24') o.hour = '00';
    return o;
  }
  function todayStr() {
    var p = taipeiParts();
    return p.year + '-' + p.month + '-' + p.day;
  }
  function monthStr(d) {
    var p = taipeiParts(d);
    return p.year + '-' + p.month;
  }
  function nowStr() {
    var p = taipeiParts();
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
  }

  /**
   * 顯示台灣時間 HH:MM。
   * - 帶 Z 或 ±時區的 ISO 瞬間值：依 Asia/Taipei 換算（避免把 08:49Z 切成 08:49）。
   * - 無時區的「yyyy-MM-dd HH:mm:ss」（後端 nowStr_ / formatMaybeDate_ 的台北牆鐘）：直接取 HH:MM，不經 new Date()，以免瀏覽器時區把台北時間再加減一次。
   */
  function shortTime(value) {
    if (value == null || value === '') return '';
    if (value instanceof Date) {
      if (isNaN(value.getTime())) return '';
      var pd = taipeiParts(value);
      return pd.hour + ':' + pd.minute;
    }
    var s = String(value).trim();
    if (!s) return '';
    var inst = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i);
    if (inst) {
      var iso = s.indexOf('T') >= 0 ? s : s.replace(' ', 'T');
      var d = new Date(iso);
      if (!isNaN(d.getTime())) {
        var p2 = taipeiParts(d);
        return p2.hour + ':' + p2.minute;
      }
    }
    var naive = s.match(/^\d{4}-\d{2}-\d{2}[T ](\d{2}:\d{2})/);
    if (naive) return naive[1];
    if (/^\d{2}:\d{2}/.test(s)) return s.slice(0, 5);
    return s;
  }
  function ymLabel(ym) {
    var a = String(ym || '').split('-');
    return a[0] + '年' + Number(a[1]) + '月';
  }
  function shiftMonth(ym, delta) {
    var a = String(ym).split('-');
    var dt = new Date(Number(a[0]), Number(a[1]) - 1 + delta, 1);
    var m = dt.getMonth() + 1;
    return dt.getFullYear() + '-' + (m < 10 ? '0' : '') + m;
  }
  function shiftDay(ymd, n) {
    var p = String(ymd).split('-');
    var dt = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n));
    return dt.getUTCFullYear() + '-' + ('0' + (dt.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + dt.getUTCDate()).slice(-2);
  }
  function daysInclusive(fromDate, toDate) {
    var a = String(fromDate).split('-');
    var b = String(toDate).split('-');
    var d1 = Date.UTC(Number(a[0]), Number(a[1]) - 1, Number(a[2]));
    var d2 = Date.UTC(Number(b[0]), Number(b[1]) - 1, Number(b[2]));
    return Math.round((d2 - d1) / 86400000) + 1;
  }
  function pct(n) {
    if (n == null || isNaN(n)) return '—';
    return (Math.round(n * 1000) / 10).toFixed(1).replace(/\.0$/, '') + '%';
  }

  /* ---------- DOM ---------- */
  function el(tag, attrs) {
    var node = document.createElement(tag);
    var a = attrs || {};
    Object.keys(a).forEach(function (k) {
      if (k === 'class') node.className = a[k];
      else if (k === 'text') node.textContent = a[k];
      else if (k === 'html') node.innerHTML = a[k];
      else if (k === 'style' && typeof a[k] === 'object') Object.assign(node.style, a[k]);
      else if (k.slice(0, 2) === 'on' && typeof a[k] === 'function') node.addEventListener(k.slice(2), a[k]);
      else if (a[k] === false || a[k] == null) return;
      else if (a[k] === true) node.setAttribute(k, '');
      else node.setAttribute(k, a[k]);
    });
    function appendAll(items) {
      items.forEach(function (c) {
        if (c == null || c === false || c === true) return;
        if (Array.isArray(c)) { appendAll(c); return; }
        if (typeof c === 'string' || typeof c === 'number') {
          node.appendChild(document.createTextNode(String(c)));
          return;
        }
        if (c.nodeType) node.appendChild(c);
      });
    }
    appendAll(Array.prototype.slice.call(arguments, 2));
    return node;
  }
  function svg(html, cls) {
    var n = el('span', { class: cls || 'ico', html: html });
    return n;
  }

  var ICO = {
    sd: '<svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true"><rect width="36" height="36" rx="4" fill="#d7192a"/><text x="18" y="24.5" text-anchor="middle" fill="#fff" font-size="15" font-weight="800" font-family="Arial,sans-serif" letter-spacing="-0.5">SD</text></svg>',
    clip: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="10" width="20" height="28" rx="2"/><path d="M18 10V8h12v2"/><path d="M18 24l5 5 9-11"/></svg>',
    cal: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="12" width="28" height="26" rx="2"/><path d="M10 20h28M18 8v8M30 8v8"/><circle cx="18" cy="28" r="1.4" fill="currentColor" stroke="none"/><circle cx="24" cy="28" r="1.4" fill="currentColor" stroke="none"/><circle cx="30" cy="28" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="33" r="1.4" fill="currentColor" stroke="none"/><circle cx="24" cy="33" r="1.4" fill="currentColor" stroke="none"/></svg>',
    chart: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 36V22h8v14M20 36V14h8v22M28 36V26h8v10"/></svg>',
    alert: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="24" cy="24" r="16"/><path d="M24 16v12M24 32.5v.5"/></svg>',
    check: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="28" cy="28" r="20"/><path d="M18 29l7 7 14-16"/></svg>',
    chevL: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 5l-7 7 7 7"/></svg>',
    chevR: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 5l7 7-7 7"/></svg>',
    key: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="17" cy="24" r="7"/><path d="M24 24h16M34 24v6M40 24v5"/></svg>',
    send: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 24L42 8L26 40l-3-14L8 24z"/><path d="M23 26L42 8"/></svg>'
  };

  /* ---------- Toast / header ---------- */
  function toast(msg) {
    var t = document.querySelector('.toast');
    if (!t) {
      t = el('div', { class: 'toast', role: 'status' });
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._id);
    toast._id = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  function logoSrc() {
    var sc = document.querySelector('script[src*="js/app.js"]');
    return sc ? sc.src.replace(/js\/app\.js.*$/, 'img/logo.png') : 'img/logo.png';
  }

  function brandBlock() {
    return el('div', { class: 'brand' },
      el('img', { class: 'brand-logo', src: logoSrc(), alt: '上達汽車' }),
      el('div', { class: 'brand-text' },
        el('div', { class: 'brand-en', text: 'Shang Da Motors' })
      )
    );
  }

  function topbar(me) {
    var bar = el('header', { class: 'topbar' },
      el('div', { class: 'topbar-inner' },
        brandBlock(),
        me ? el('div', { class: 'who' },
          el('div', { class: 'who-name', text: me.name || '' }),
          el('div', { class: 'who-role', text: me.role || '' })
        ) : null
      ),
      el('div', { class: 'rule' })
    );
    return bar;
  }

  function pageHead(title, sub, icon) {
    return el('div', { class: 'page-head' },
      icon ? svg(icon, 'ico') : null,
      el('div', {},
        el('h1', { class: 'page-title', text: title }),
        el('p', { class: 'page-sub', text: sub })
      )
    );
  }

  function setApp(nodes) {
    var app = document.getElementById('app');
    // 保留目前捲動位置，點選項重畫畫面時不會跳回最上方
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    app.style.minHeight = app.offsetHeight + 'px';
    app.textContent = '';
    (Array.isArray(nodes) ? nodes : [nodes]).forEach(function (n) { if (n) app.appendChild(n); });
    app.style.minHeight = '';
    window.scrollTo(0, y);
  }

  function bootScreen(text) {
    return el('div', { class: 'screen' },
      brandBlock(),
      el('div', { class: 'spinner', 'aria-hidden': 'true' }),
      el('p', { text: text || '載入中…' })
    );
  }

  function errorScreen(title, msg, onRetry) {
    return el('div', { class: 'screen' },
      brandBlock(),
      svg(ICO.alert, 'screen-ico ico'),
      el('h1', { text: title || '無法繼續' }),
      el('p', { text: msg || '請稍後再試。' }),
      el('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: onRetry || function () { location.reload(); }, text: '重試' })
    );
  }

  /* ---------- API ---------- */
  function apiError(message, code) {
    var e = new Error(message);
    e.code = code || 'SERVER';
    return e;
  }

  async function realApi(action, payload, idToken) {
    var body = Object.assign({ action: action, idToken: idToken }, payload || {});
    var res;
    try {
      res = await fetch(cfg.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        redirect: 'follow'
      });
    } catch (err) {
      throw apiError('網路連線失敗，請檢查後再試。', 'NETWORK');
    }
    var text = await res.text();
    var json;
    try { json = JSON.parse(text); } catch (err) {
      throw apiError('系統回應異常，請稍後再試。', 'SERVER');
    }
    if (!json.ok) throw apiError(json.error || '操作失敗', json.code || 'SERVER');
    return json.data;
  }

  function isManagerRole(role) {
    return role === '管理員' || role === '主管' || role === '老闆';
  }
  function canSeeFloor(role) {
    return isManagerRole(role) || role === '超級業務';
  }

  /* ---------- 模擬資料與 API ---------- */
  function mockRole() {
    var r = params.get('role');
    if (r === 'manager' || r === 'admin') return '管理員';
    if (r === 'boss') return '老闆';
    if (r === 'super') return '超級業務';
    return '業務';
  }

  function seedMock() {
    var today = todayStr();
    var month = monthStr();
    var prev = shiftMonth(month, -1);
    var staff = [
      { staffId: 'SD000', name: '林主管', role: '管理員', status: '啟用', boundAt: '2026-11-01 09:00:00' },
      { staffId: 'SD001', name: '王小明', role: '超級業務', status: '啟用', boundAt: '2026-11-02 10:12:00' },
      { staffId: 'SD002', name: '陳美玲', role: '業務', status: '啟用', boundAt: '2026-11-02 11:00:00' },
      { staffId: 'SD003', name: '黃志偉', role: '超級業務', status: '啟用', boundAt: '2026-11-03 09:30:00' },
      { staffId: 'SD004', name: '張大同', role: '業務', status: '啟用', boundAt: '2026-11-03 14:00:00' },
      { staffId: 'SD005', name: '模擬業務A', role: '超級業務', status: '啟用', boundAt: '' },
      { staffId: 'SD006', name: '模擬業務B', role: '超級業務', status: '啟用', boundAt: '' },
      { staffId: 'SD007', name: '模擬老闆C', role: '老闆', status: '啟用', boundAt: '' }
    ];
    var options = {
      '角色': ['業務', '超級業務', '老闆', '管理員'],
      '狀態': ['啟用', '待審核', '停用'],
      '客戶來源': ['抖音', 'IG Reels', 'FB粉專', '8891', '官方LINE', '過路客', '老客回流', '親友介紹', '網路搜尋／AI', '其他'],
      '客戶熱度': ['A', 'B', 'C', 'D'],
      '追蹤狀態': ['再約', '考慮中', '未成交'],
      '收車熱度': ['A', 'B', 'C'],
      '備鑰': ['有', '無']
    };
    function V(id, staffId, name, date, created, customer, phone, source, car, stock, budget, heat, result, next, note) {
      return {
        visitId: id, createdAt: created, visitDate: date, staffId: staffId, staffName: name,
        customerName: customer, customerPhone: phone, customerSource: source, carModel: car,
        stockId: stock, budgetRange: budget, heat: heat,
        ordered: result === '下訂' || result === '下訂成交', dealt: result === '成交' || result === '下訂成交', cancelled: result === '退訂',
        followStatus: /^(再約|考慮中|未成交)$/.test(result) ? result : '',
        nextContactDate: next || '', note: note || '', updatedAt: created,
        spareKey: (result === '成交' || result === '下訂' || result === '下訂成交') ? '有' : '無'
      };
    }
    var visits = [
      V('V' + today.replace(/-/g, '') + '-0001', 'SD001', '王小明', today, today + ' 10:18:00', '王先生', '0912-345-678', 'FB廣告', 'Porsche Macan', 'A208', '150–200萬', 'A', '再約', today, '週末再來試乘，已留白色車款。'),
      V('V' + today.replace(/-/g, '') + '-0002', 'SD001', '王小明', today, today + ' 13:42:00', '林小姐', '0988-112-233', '現場', 'BMW 530i', 'B031', '200–250萬', 'B', '考慮中', '', '比較 520i 與 530i，明天再回電。'),
      V('V' + today.replace(/-/g, '') + '-0003', 'SD002', '陳美玲', today, today + ' 11:05:00', '陳先生', '0920-555-666', 'IG廣告', 'Mercedes-Benz GLB', 'C117', '180–220萬', 'A', '下訂', '', '已收訂金，待調色。\n交車時程需再跟進。'),
      V('V' + today.replace(/-/g, '') + '-0004', 'SD003', '黃志偉', today, today + ' 15:20:00', '劉太太', '0933-000-111', 'LINE', 'Tesla Model 3', 'T044', '120–150萬', 'C', '未成交', '', '預算不足，先加入追蹤。'),
      V('V20261102-0008', 'SD001', '王小明', today <= '2026-11-02' ? today : '2026-11-02', '2026-11-02 16:00:00', '周先生', '0911-222-333', '介紹', 'Porsche Taycan', 'P009', '250萬以上', 'A', '成交', '', '已交車。'),
      V('V' + today.replace(/-/g, '') + '-0006', 'SD002', '陳美玲', today, today + ' 16:10:00', '趙先生', '', '其他', 'Audi A4', '', '100–150萬', 'B', '考慮中', '', '【來源】車商論壇\n客人希望再比較顏色。'),
      V('V' + today.replace(/-/g, '') + '-0007', 'SD002', '陳美玲', today, today + ' 16:40:00', '吳小姐', '', '其他', 'Mazda CX-5', '', '', 'C', '未成交', '', '【來源】親友轉介'),
      V('V' + today.replace(/-/g, '') + '-0008', 'SD002', '陳美玲', today, today + ' 17:05:00', '範例無備註', '', '過路客', 'Honda CR-V', '', '', 'C', '未成交', '', '')
    ];
    /* 補一些本月與上月紀錄，讓月報有數字 */
    function fillMonth(ym, startN, staffId, name, resultCycle) {
      var y = ym.split('-')[0], m = ym.split('-')[1];
      var lastDay = new Date(Number(y), Number(m), 0).getDate();
      for (var i = 0; i < 6; i++) {
        var day = Math.min(lastDay, 3 + i * 3);
        var ds = ym + '-' + (day < 10 ? '0' : '') + day;
        if (ds >= today) continue;
        var res = resultCycle[i % resultCycle.length];
        visits.push(V(
          'V' + ds.replace(/-/g, '') + '-' + String(startN + i).padStart(4, '0'),
          staffId, name, ds, ds + ' 14:00:00',
          '客戶' + (startN + i), '09' + String(10000000 + startN + i),
          options['客戶來源'][i % options['客戶來源'].length], ['Porsche Macan', 'BMW 530i', 'Mercedes-Benz GLB', 'Tesla Model 3'][i % 4],
          '', '150–200萬', ['A', 'B', 'C'][i % 3], res, res === '再約' ? ds : '', ''
        ));
      }
    }
    fillMonth(month, 20, 'SD001', '王小明', ['下訂成交', '再約', '考慮中', '下訂', '退訂', '再約']);
    fillMonth(month, 30, 'SD002', '陳美玲', ['下訂', '成交', '再約', '考慮中', '成交', '再約']);
    fillMonth(month, 40, 'SD003', '黃志偉', ['考慮中', '未成交', '再約', '考慮中', '下訂', '未成交']);
    fillMonth(prev, 10, 'SD001', '王小明', ['再約', '考慮中', '成交', '未成交', '下訂', '再約']);
    fillMonth(prev, 16, 'SD002', '陳美玲', ['成交', '下訂', '再約', '考慮中', '未成交', '成交']);
    fillMonth(prev, 50, 'SD003', '黃志偉', ['未成交', '考慮中', '再約', '未成交', '考慮中', '下訂']);
    /* v7.7：過去日期、有客戶備註的看車（給「查看並回覆」深層連結測試用；虛構資料） */
    var dPast = shiftDay(today, -5);
    visits.push(V('V' + dPast.replace(/-/g, '') + '-0099', 'SD002', '陳美玲', dPast, dPast + ' 15:30:00', '範例客戶甲', '', 'FB廣告', 'Lexus RX350', '', '200–250萬', 'A', '考慮中', '', '客人想再看一次內裝，週末帶家人來。'));

    var d1 = shiftDay(today, -1);
    var d3 = shiftDay(today, -3);
    var monOff = (function () {
      var p = today.split('-');
      var dt = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
      return (dt.getUTCDay() + 6) % 7;
    })();
    var thisMon = shiftDay(today, -monOff);
    var prevMon = shiftDay(thisMon, -7);
    var prevWed = shiftDay(prevMon, 2);
    var prevFri = shiftDay(prevMon, 4);
    var notes = [
      { date: today, staffId: 'SD001', staffName: '王小明', note: '下午現場客人偏多，Macan 詢問度高。已跟進王先生週末試乘。', createdAt: today + ' 17:10:00' },
      { date: today, staffId: 'SD002', staffName: '陳美玲', note: 'GLB 下訂一筆，需注意交車時程。', createdAt: today + ' 16:40:00' },
      { date: d1, staffId: 'SD001', staffName: '王小明', note: '昨日主攻現場賞車，兩組客人考慮中。', createdAt: d1 + ' 18:00:00' },
      { date: d1, staffId: 'SD003', staffName: '黃志偉', note: '收車詢問一通，已約本週估車。', createdAt: d1 + ' 17:20:00', managerReply: '好，估車前先對里程與備件。', managerReplyBy: '林主管', managerReplyAt: d1 + ' 19:00:00' },
      { date: d3, staffId: 'SD002', staffName: '陳美玲', note: '庫存詢問偏休旅，已回覆兩位客人。', createdAt: d3 + ' 16:15:00' },
      { date: prevWed, staffId: 'SD001', staffName: '王小明', note: '上週三例行跟進，兩位再約週末。', createdAt: prevWed + ' 17:40:00' },
      { date: prevFri, staffId: 'SD004', staffName: '張大同', note: '上週五現場較少，已電話回訪一組。', createdAt: prevFri + ' 16:50:00' },
      { date: prevFri, staffId: 'SD002', staffName: '陳美玲', note: '交車前檢查已完成。', createdAt: prevFri + ' 18:10:00', managerReply: '收到，辛苦了。', managerReplyBy: '林主管', managerReplyAt: prevFri + ' 19:30:00' }
    ];
    var goals = [
      { month: month, staffId: 'SD001', staffName: '王小明', visitGoal: 20, orderGoal: 4, dealGoal: 2 },
      { month: month, staffId: 'SD002', staffName: '陳美玲', visitGoal: 18, orderGoal: 4, dealGoal: 2 },
      { month: month, staffId: 'SD003', staffName: '黃志偉', visitGoal: 16, orderGoal: 3, dealGoal: 1 },
      { month: prev, staffId: 'SD001', staffName: '王小明', visitGoal: 18, orderGoal: 3, dealGoal: 2 }
    ];
    function B(id, staffId, name, date, created, seller, src, car, year, km, ask, offer, heat, flags, follow, next, note) {
      return {
        kind: 'buy', buyId: id, createdAt: created, buyDate: date, staffId: staffId, staffName: name,
        sellerName: seller, sellerPhone: '', customerSource: src, carModel: car, carYear: year, mileage: km,
        askPrice: ask, offerPrice: offer, heat: heat,
        ordered: flags.indexOf('o') > -1, dealt: flags.indexOf('d') > -1, cancelled: flags.indexOf('x') > -1,
        followStatus: follow || '', nextContactDate: next || '', note: note || '', updatedAt: created,
        spareKey: flags.indexOf('d') > -1 || flags.indexOf('o') > -1 ? '有' : '無'
      };
    }
    var tid = today.replace(/-/g, '');
    var buys = [
      B('P' + tid + '-0001', 'SD001', '王小明', today, today + ' 11:20:00', '範例賣方甲', '8891', 'Lexus NX200', '2019', 4.5, 120, 105, 'A', 'o', '', '', '車況正常，想賣是因為換車。'),
      B('P' + tid + '-0002', 'SD002', '陳美玲', today, today + ' 14:05:00', '範例賣方乙', '其他', 'Toyota RAV4', '2020', 3.2, 85, 78, 'B', '', '考慮中', today, '【來源】車友社團\n里程已確認，希望本週看車。'),
      B('P' + tid + '-0003', 'SD002', '陳美玲', today, today + ' 15:40:00', '範例賣方丙', '過路客', 'BMW 320i', '2018', 6.1, 95, 88, 'A', 'od', '', '', ''),
      B('P' + tid + '-0004', 'SD002', '陳美玲', today, today + ' 16:20:00', '範例賣方丁', '其他', 'Honda Fit', '2017', 8.0, 40, 35, 'C', '', '未成交', '', '【來源】只填來源')
    ];
    buys.push(B('P' + dPast.replace(/-/g, '') + '-0099', 'SD002', '陳美玲', dPast, dPast + ' 16:10:00', '範例賣方戊', '8891', 'Toyota Camry', '2018', 7.2, 70, 62, 'B', '', '考慮中', '', '賣方想再議價，週末再聯絡。'));
    var d2m = shiftDay(today, -2);
    var messages = [{ messageId: 'M' + d2m.replace(/-/g, '') + '-0001', date: d2m, staffId: 'SD002', staffName: '陳美玲', text: '上週的試乘客戶記得這週回電確認，結果在日誌補一下。', byName: '林主管', createdAt: d2m + ' 09:30:00', readAt: d2m + ' 10:05:00' }];
    goals.forEach(function (g) { g.buyVisitGoal = 8; g.buyOrderGoal = 3; g.buyDealGoal = 2; });
    function withReply(o) {
      if (o.managerReply == null) o.managerReply = '';
      if (o.managerReplyBy == null) o.managerReplyBy = '';
      if (o.managerReplyAt == null) o.managerReplyAt = '';
      return o;
    }
    visits.forEach(withReply);
    buys.forEach(withReply);
    notes.forEach(withReply);
    return { staff: staff, options: options, visits: visits, buys: buys, notes: notes, goals: goals, messages: messages, seq: 4 };
  }

  var mockStore = null;
  function persistMockStore() {
    try {
      if (mockStore) sessionStorage.setItem('sd-mock-store', JSON.stringify(mockStore));
    } catch (e) {}
  }
  function store() {
    if (!mockStore) {
      try {
        var raw = sessionStorage.getItem('sd-mock-store');
        if (raw) mockStore = JSON.parse(raw);
      } catch (e) { mockStore = null; }
      if (!mockStore) mockStore = seedMock();
      if (params.get('names') === 'test') mockStore = testNames(mockStore);
    }
    return mockStore;
  }
  /** ?names=test：截圖用，模擬資料的人名一律換成「測試甲、測試乙…」 */
  var TEST_NAMES = [['林主管', '測試經理'], ['王小明', '測試甲'], ['陳美玲', '測試乙'], ['黃志偉', '測試丙'], ['張大同', '測試丁'], ['模擬業務A', '測試戊'], ['模擬業務B', '測試己'], ['模擬老闆C', '測試老闆']];
  function testNames(db) {
    var txt = JSON.stringify(db);
    TEST_NAMES.forEach(function (p) { txt = txt.split(p[0]).join(p[1]); });
    return JSON.parse(txt);
  }
  function currentMockStaff() {
    var role = mockRole();
    var list = store().staff;
    if (role === '管理員') return list[0];
    if (role === '老闆') return { staffId: 'SD099', name: params.get('names') === 'test' ? '測試老闆' : '模擬老闆', role: '老闆', status: '啟用', boundAt: '2026-11-01 09:00:00' };
    if (role === '超級業務') return list[1];
    return list[2];
  }

  function visitInMonth(v, ym) { return v.visitDate && v.visitDate.slice(0, 7) === ym; }
  function ratio(n, d) { return d ? Math.round((n / d) * 10000) / 10000 : 0; }
  function countBy(list, key, known) {
    var out = {};
    (known || []).forEach(function (k) { out[k] = 0; });
    list.forEach(function (it) {
      var raw = it[key] || '（未填）';
      var k = key === 'customerSource' ? mapLegacySource(raw) : raw;
      if (!k) k = '（未填）';
      out[k] = (out[k] || 0) + 1;
    });
    return out;
  }
  function summarize(visits, options) {
    var visitCount = visits.length, orderCount = 0, dealCount = 0, cancelCount = 0, follow = {};
    (options['追蹤狀態'] || []).forEach(function (k) { follow[k] = 0; });
    visits.forEach(function (v) {
      var f = flagsOf(v);
      if (f.ordered) orderCount++;
      if (f.dealt) dealCount++;
      if (f.cancelled) cancelCount++;
      if (f.followStatus) follow[f.followStatus] = (follow[f.followStatus] || 0) + 1;
    });
    return {
      visitCount: visitCount, orderCount: orderCount, dealCount: dealCount, cancelCount: cancelCount,
      orderRate: ratio(orderCount, visitCount), dealRate: ratio(dealCount, visitCount),
      resultCounts: { '下訂': orderCount, '成交': dealCount, '退訂': cancelCount },
      followCounts: follow,
      sourceCounts: countBy(visits, 'customerSource', options['客戶來源'])
    };
  }
  function goalView(goal, counts) {
    if (!goal) {
      return { set: false, visitGoal: null, orderGoal: null, dealGoal: null, visitProgress: null, orderProgress: null, dealProgress: null };
    }
    return {
      set: true, visitGoal: goal.visitGoal, orderGoal: goal.orderGoal, dealGoal: goal.dealGoal,
      visitProgress: ratio(counts.visitCount, goal.visitGoal),
      orderProgress: ratio(counts.orderCount, goal.orderGoal),
      dealProgress: ratio(counts.dealCount, goal.dealGoal)
    };
  }

  function mockApi(action, payload, idToken) {
    if (params.get('token') === 'bad' || idToken === 'bad') {
      throw apiError('登入已過期或無效，請關閉頁面後重新開啟。', 'INVALID_TOKEN');
    }
    if (params.get('disabled') === '1') {
      throw apiError('此帳號已停用，請聯絡主管。', 'DISABLED');
    }
    if (params.get('oldapi') === '1' && (action === 'batch' || action === 'inventory' || action === 'listDailyNotesRange' || action === 'listMyShifts' || action === 'listShiftsByDate' || action === 'listVisitsRange' || action === 'listBuysRange' || action === 'locateRecord' || action === 'listStaffMessages' || action === 'sendStaffMessage' || action === 'markStaffMessagesRead' || /Buy$|^buy/.test(action))) {
      throw apiError('未知的操作。', 'UNKNOWN_ACTION'); // 模擬尚未重新部署的舊後端
    }
    var db = store();
    var me0 = currentMockStaff();
    var me = Object.assign({}, me0, { status: '啟用' });

    // v7.5 模擬：同一 requestId 重複送出回傳既有紀錄（duplicate: true），不新增
    if ((action === 'createVisit' || action === 'createBuy' || action === 'saveDailyNote') && payload.requestId) {
      db.reqs = db.reqs || {};
      var rqKey = action + ':' + me.staffId + ':' + payload.requestId;
      if (db.reqs[rqKey]) return Object.assign({}, db.reqs[rqKey], { duplicate: true });
      var made = mockApi(action, Object.assign({}, payload, { requestId: '' }), idToken);
      db.reqs[rqKey] = made;
      return made;
    }

    if (action === 'me') {
      if (params.get('pending') === '1' || me0._pending) throw apiError('已送出申請（' + (me0._pendingName || me.name) + '），等待主管啟用。', 'PENDING');
      if (params.get('unbound') === '1' && !me._bound) throw apiError('尚未綁定業務帳號，請先完成綁定。', 'UNBOUND');
      return params.get('oldapi') === '1' ? me : Object.assign({ apiVersion: 3 }, me);
    }
    if (action === 'listUnboundNames') {
      if (params.get('oldapi') === '1') throw apiError('未知的操作。', 'UNKNOWN_ACTION');
      if (params.get('pending') === '1' || me0._pending) throw apiError('已送出申請（' + (me0._pendingName || me.name) + '），等待主管啟用。', 'PENDING');
      if (params.get('unbound') === '1' && !me._bound) {
        return {
          bound: false,
          names: db.staff.filter(function (s) { return !s.boundAt && s.role !== '管理員' && s.role !== '主管'; }).map(function (s) {
            return { staffId: s.staffId, name: s.name };
          })
        };
      }
      return { bound: true, staff: me, names: [] };
    }
    if (action === 'bind') {
      if (!payload.staffId) throw apiError('請選擇你的姓名。', 'VALIDATION');
      if (payload.bindCode !== undefined) {
        if (!payload.bindCode) throw apiError('請輸入業務編號和綁定驗證碼。', 'VALIDATION');
        if (payload.bindCode !== '1234' && payload.bindCode !== me.staffId) {
          throw apiError('業務編號或綁定驗證碼不正確。', 'VALIDATION');
        }
        var hitOld = db.staff.filter(function (s) { return s.staffId === payload.staffId; })[0];
        if (!hitOld) throw apiError('業務編號或綁定驗證碼不正確。', 'VALIDATION');
        me0._bound = true;
        hitOld.boundAt = nowStr();
        return Object.assign({}, hitOld, { status: '啟用' });
      }
      var hit = db.staff.filter(function (s) { return s.staffId === payload.staffId; })[0];
      if (!hit) throw apiError('找不到對應的業務資料，請重新整理後再試。', 'VALIDATION');
      me0._bound = true;
      me0._pending = true;
      me0._pendingName = hit.name;
      hit.boundAt = nowStr();
      hit.status = '待審核';
      return Object.assign({}, hit);
    }
    if (action === 'options') return db.options;
    if (action === 'inventory') {
      // 模擬伺服器：只回在庫車；底價給管理員／老闆／超級業務；其餘內部欄位只給管理員／老闆
      var inv = typeof global.SD_MOCK_INVENTORY === 'function' ? global.SD_MOCK_INVENTORY() : [];
      var PUB = ['id', 'status', 'brand', 'model', 'cc', 'color', 'interior', 'year', 'mileage', 'price', 'priceText', 'plate', 'factoryCert', 'cert', 'original'];
      var mgr = isManagerRole(me.role);
      var seeFloor = canSeeFloor(me.role);
      return {
        manager: mgr,
        canSeeFloor: seeFloor,
        updatedAt: nowStr(),
        cars: inv.filter(function (c) { return c.status === '在庫'; }).map(function (c) {
          if (mgr) return Object.assign({}, c);
          var o = {};
          PUB.forEach(function (k) { if (k in c) o[k] = c[k]; });
          if (seeFloor) {
            if ('floor' in c) o.floor = c.floor;
            if ('floorText' in c) o.floorText = c.floorText;
          }
          return o;
        })
      };
    }
    if (action === 'batch') {
      return (payload.calls || []).map(function (c) {
        try { var md = mockApi(c.action, c, idToken); persistMockStore(); return { ok: true, data: md }; }
        catch (e) { return { ok: false, error: e.message, code: e.code }; }
      });
    }

    function canSee(v, filterId, forManagerAll) {
      if (isManagerRole(me.role)) {
        if (filterId) return v.staffId === filterId;
        return true;
      }
      return v.staffId === me.staffId;
    }

    if (action === 'createVisit') {
      db.seq += 1;
      var date = payload.visitDate || todayStr();
      var id = 'V' + date.replace(/-/g, '') + '-' + String(db.seq).padStart(4, '0');
      var rec = {
        visitId: id, createdAt: nowStr(), visitDate: date, staffId: me.staffId, staffName: me.name,
        customerName: payload.customerName, customerPhone: payload.customerPhone || '',
        customerSource: payload.customerSource, carModel: payload.carModel,
        stockId: payload.stockId || '', budgetRange: payload.budgetRange || '',
        heat: payload.heat,
        ordered: !!payload.ordered, dealt: !!payload.dealt, cancelled: !!payload.cancelled, followStatus: payload.followStatus || '',
        nextContactDate: payload.nextContactDate || '', note: payload.note || '',
        updatedAt: nowStr(),
        carPlate: String(payload.carPlate || '').toUpperCase(),
        carPrice: payload.carPrice === '' || payload.carPrice == null ? '' : Number(payload.carPrice),
        spareKey: payload.spareKey || '',
        managerReply: '', managerReplyBy: '', managerReplyAt: ''
      };
      db.visits.unshift(rec);
      maybeMockManagerNotify_('visit', rec, true, '');
      return rec;
    }
    if (action === 'updateVisit') {
      var found = db.visits.filter(function (v) { return v.visitId === payload.visitId; })[0];
      if (!found) throw apiError('找不到這筆看車紀錄。', 'NOT_FOUND');
      if (!isManagerRole(me.role) && found.staffId !== me.staffId) throw apiError('只能修改自己的紀錄。', 'FORBIDDEN');
      if (!isManagerRole(me.role) && found.visitDate !== todayStr()) throw apiError('已超過可修改時間，僅能修改當日紀錄，請洽主管協助。', 'FORBIDDEN');
      var prevVisitNote = found.note;
      ['visitDate', 'customerName', 'customerPhone', 'customerSource', 'carModel', 'budgetRange', 'heat', 'ordered', 'dealt', 'cancelled', 'followStatus', 'nextContactDate', 'note', 'carPlate', 'carPrice', 'spareKey'].forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== undefined) found[k] = payload[k];
      });
      found.updatedAt = nowStr();
      maybeMockManagerNotify_('visit', found, false, prevVisitNote);
      return found;
    }
    if (action === 'listToday') {
      var date = payload.date || todayStr();
      var filterId = payload.staffId || '';
      var visits = db.visits.filter(function (v) { return v.visitDate === date && canSee(v, filterId); });
      visits.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
      var data = { date: date, visits: visits };
      if (isManagerRole(me.role)) {
        var reported = {};
        db.visits.forEach(function (v) { if (v.visitDate === date) reported[v.staffId] = true; });
        data.unreported = db.staff.filter(function (s) {
          return s.status === '啟用' && (s.role === '業務' || s.role === '超級業務') && !reported[s.staffId] && (!filterId || s.staffId === filterId);
        }).map(function (s) { return { staffId: s.staffId, name: s.name }; });
      }
      return data;
    }
    if (action === 'saveDailyNote') {
      var d = payload.date || todayStr();
      var row = { date: d, staffId: me.staffId, staffName: me.name, note: payload.note, createdAt: nowStr(), managerReply: '', managerReplyBy: '', managerReplyAt: '' };
      db.notes.push(row);
      var savedNote = Object.assign({ updated: false }, row);
      if (String(payload.note || '').trim()) maybeMockManagerNotify_('note', savedNote, true, '');
      return savedNote;
    }
    if (action === 'todaySummary') {
      var d2 = payload.date || todayStr();
      var fid = payload.staffId || '';
      var todays = db.visits.filter(function (v) { return v.visitDate === d2 && canSee(v, fid); });
      var followUps = db.visits.filter(function (v) { return v.nextContactDate === d2 && canSee(v, fid); });
      var sm0 = summarize(todays, db.options);
      var out = {
        date: d2, visitCount: todays.length, orderCount: sm0.orderCount, dealCount: sm0.dealCount, cancelCount: sm0.cancelCount,
        resultCounts: sm0.resultCounts, followCounts: sm0.followCounts,
        sourceCounts: sm0.sourceCounts,
        followUps: followUps
      };
      var notesForDate = db.notes.filter(function (n) { return n.date === d2; }).slice().sort(function (a, b) {
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
      if (isManagerRole(me.role) && !fid) {
        out.dailyNotes = notesForDate;
        var reported2 = {};
        db.visits.forEach(function (v) { if (v.visitDate === d2) reported2[v.staffId] = true; });
        out.unreported = db.staff.filter(function (s) {
          return s.status === '啟用' && (s.role === '業務' || s.role === '超級業務') && !reported2[s.staffId];
        }).map(function (s) { return { staffId: s.staffId, name: s.name }; });
      } else {
        var sid = fid || me.staffId;
        var mine = notesForDate.filter(function (n) { return n.staffId === sid; });
        out.dailyNotes = mine;
        var latest = mine.length ? mine[0] : null;
        out.dailyNote = latest ? latest.note : '';
        out.dailyNoteMeta = latest || null;
      }
      return out;
    }
    if (action === 'listVisitsRange' || action === 'listBuysRange') {
      // 模擬 v7.5：依月份或區間（最長 62 天）列逐筆紀錄；業務只看自己
      var rIsBuy = action === 'listBuysRange';
      var rMonth = String(payload.month || '').trim();
      var rFrom = String(payload.fromDate || '').trim(), rTo = String(payload.toDate || '').trim();
      if (rMonth) {
        if (!/^\d{4}-\d{2}$/.test(rMonth)) throw apiError('月份格式須為 YYYY-MM。', 'VALIDATION');
        var rp = rMonth.split('-');
        rFrom = rMonth + '-01';
        rTo = rMonth + '-' + ('0' + new Date(Date.UTC(+rp[0], +rp[1], 0)).getUTCDate()).slice(-2);
      } else if (!rFrom && !rTo) {
        rFrom = todayStr().slice(0, 8) + '01'; rTo = todayStr();
      } else {
        if (!rFrom || !rTo) throw apiError('請填寫起訖日期。', 'VALIDATION');
        if (rFrom > rTo) throw apiError('起始日期不可晚於結束日期。', 'VALIDATION');
        if (daysInclusive(rFrom, rTo) > 62) throw apiError('查詢區間最長 62 天。', 'VALIDATION');
      }
      var rSid = String(payload.staffId || '').trim();
      if (!isManagerRole(me.role)) {
        if (rSid && rSid !== me.staffId) throw apiError('只能查看自己的紀錄。', 'FORBIDDEN');
        rSid = me.staffId;
      }
      var rKey = rIsBuy ? 'buyDate' : 'visitDate';
      var rRecs = (rIsBuy ? db.buys : db.visits).filter(function (x) {
        return x[rKey] && x[rKey] >= rFrom && x[rKey] <= rTo && (!rSid || x.staffId === rSid);
      }).slice().sort(function (a, b) {
        if (a[rKey] !== b[rKey]) return a[rKey] < b[rKey] ? 1 : -1;
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
      var rCounts = { count: rRecs.length, orderCount: 0, dealCount: 0, cancelCount: 0 };
      rRecs.forEach(function (x) { var f = flagsOf(x); if (f.ordered) rCounts.orderCount++; if (f.dealt) rCounts.dealCount++; if (f.cancelled) rCounts.cancelCount++; });
      var rStaff = rSid ? db.staff.filter(function (x) { return x.staffId === rSid; })[0] : null;
      return {
        kind: rIsBuy ? 'buy' : 'visit', fromDate: rFrom, toDate: rTo, month: rMonth, scope: rSid ? 'self' : 'store',
        staffId: rSid, staffName: rStaff ? rStaff.name : (rSid === me.staffId ? me.name : ''), counts: rCounts,
        records: rRecs.map(function (x) { return Object.assign({}, x); })
      };
    }
    if (action === 'listMyShifts' || action === 'listShiftsByDate') {
      // 模擬班表：全部是虛構資料（依日期規律輪替），?noshift=1 模擬班表尚無資料
      var SHIFT_NAMES = db.staff.map(function (s) { return s.name; }).concat(['測試甲']);
      var SHIFT_PLAN = ['休息日', 'A正值班', 'B副值班', 'C副值班', '業務待班', 'A正值班', '業務待班'];
      var SHIFT_TIME = { 'A': '09:00-19:00', 'B': '12:00-21:00', 'C': '13:00-22:00', '業': '10:00-19:00' };
      var sgKey = function (sh) { return sh.indexOf('特休') > -1 ? 'LEAVE' : sh.indexOf('休') > -1 ? 'OFF' : sh.indexOf('待班') > -1 ? 'WAIT' : sh.charAt(0); };
      var sDow = function (ymd) { var q = ymd.split('-'); return new Date(Date.UTC(+q[0], +q[1] - 1, +q[2])).getUTCDay(); };
      var sIdx = function (ymd) { var q = ymd.split('-'); return Math.round(Date.UTC(+q[0], +q[1] - 1, +q[2]) / 86400000); };
      var ZH = ['日', '一', '二', '三', '四', '五', '六'];
      var shiftRow = function (name, pi, ymd) {
        var n = sIdx(ymd);
        var sh = (n + pi * 2) % 19 === 0 ? '特休' : SHIFT_PLAN[(n + pi * 2) % 7];
        var g = sgKey(sh);
        var time = g === 'OFF' || g === 'LEAVE' ? '' : (SHIFT_TIME[sh.charAt(0)] || '');
        return { date: ymd, weekday: ZH[sDow(ymd)], name: name, shift: sh, group: g, time: time, note: (n + pi) % 17 === 0 && time ? '外展支援' : '' };
      };
      var ymdOk = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(v); };
      var sAdd = function (ymd, k) { var q = ymd.split('-'); var dt = new Date(Date.UTC(+q[0], +q[1] - 1, +q[2] + k)); return dt.getUTCFullYear() + '-' + ('0' + (dt.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + dt.getUTCDate()).slice(-2); };
      var sToday = todayStr();
      if (action === 'listMyShifts') {
        var sf = String(payload.fromDate || '').trim(), st = String(payload.toDate || '').trim();
        if (!sf && !st) { var mon = sAdd(sToday, -((sDow(sToday) + 6) % 7)); sf = mon; st = sAdd(mon, 6); }
        if (sf && !st) st = sAdd(sf, 6);
        if (!sf && st) sf = sAdd(st, -6);
        if (!ymdOk(sf) || !ymdOk(st)) throw apiError('日期格式須為 YYYY-MM-DD。', 'VALIDATION');
        if (sf > st) throw apiError('起始日期不可晚於結束日期。', 'VALIDATION');
        if (daysInclusive(sf, st) > 62) throw apiError('查詢區間最長 62 天。', 'VALIDATION');
        var mineOut = { fromDate: sf, toDate: st, today: sToday, staffName: me.name, available: true, matched: true, message: '', shifts: [] };
        if (params.get('noshift') === '1') { mineOut.available = false; mineOut.matched = false; mineOut.message = '尚未建立班表，請洽主管。'; return mineOut; }
        var pi0 = SHIFT_NAMES.indexOf(me.name);
        if (pi0 < 0) { mineOut.matched = false; mineOut.message = '班表上找不到你的姓名，請洽主管確認姓名是否一致。'; return mineOut; }
        for (var dd = sf; dd <= st; dd = sAdd(dd, 1)) {
          if (sIdx(dd) < sIdx(sToday) - 40 || sIdx(dd) > sIdx(sToday) + 45) continue; // 模擬：只有近期有班表
          mineOut.shifts.push(shiftRow(me.name, pi0, dd));
        }
        if (!mineOut.shifts.length) mineOut.message = '這段期間沒有排班資料。';
        return mineOut;
      }
      if (!isManagerRole(me.role)) throw apiError('只有管理員可以查看全店班表。', 'FORBIDDEN');
      var sdate = String(payload.date || '').trim() || sToday;
      if (!ymdOk(sdate)) throw apiError('日期格式須為 YYYY-MM-DD。', 'VALIDATION');
      var KEYS = [['A', 'A正值班'], ['B', 'B副值班'], ['C', 'C副值班'], ['WAIT', '業務待班'], ['OFF', '休息'], ['LEAVE', '特休']];
      var groups = KEYS.map(function (k) { return { key: k[0], label: k[1], count: 0, members: [] }; });
      var total = 0;
      var inRange = sIdx(sdate) >= sIdx(sToday) - 40 && sIdx(sdate) <= sIdx(sToday) + 45;
      if (params.get('noshift') !== '1' && inRange) {
        SHIFT_NAMES.forEach(function (nm, i) {
          var r = shiftRow(nm, i, sdate);
          groups.forEach(function (g) { if (g.key === r.group) { g.members.push({ name: r.name, shift: r.shift, time: r.time, note: r.note }); g.count++; total++; } });
        });
      }
      return {
        date: sdate, weekday: ZH[sDow(sdate)], today: sToday, available: params.get('noshift') !== '1', total: total,
        workingCount: groups[0].count + groups[1].count + groups[2].count + groups[3].count,
        message: params.get('noshift') === '1' ? '尚未建立班表，請洽主管。' : (total ? '' : '這一天沒有班表資料。'),
        groups: groups
      };
    }
    if (action === 'listDailyNotesRange') {
      if (!isManagerRole(me.role)) throw apiError('沒有權限回覆。', 'FORBIDDEN');
      var fromDate = String(payload.fromDate == null ? '' : payload.fromDate).trim();
      var toDate = String(payload.toDate == null ? '' : payload.toDate).trim();
      if (!fromDate) throw apiError('請填寫起始日期。', 'VALIDATION');
      if (!toDate) throw apiError('請填寫結束日期。', 'VALIDATION');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) throw apiError('起始日期格式須為 YYYY-MM-DD。', 'VALIDATION');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(toDate)) throw apiError('結束日期格式須為 YYYY-MM-DD。', 'VALIDATION');
      if (fromDate > toDate) throw apiError('起始日期不可晚於結束日期。', 'VALIDATION');
      if (toDate > todayStr()) throw apiError('不可查詢未來日期。', 'VALIDATION');
      if (daysInclusive(fromDate, toDate) > 31) throw apiError('查詢區間最長 31 天。', 'VALIDATION');
      var fidR = String(payload.staffId || '').trim();
      var rangeNotes = db.notes.filter(function (n) {
        if (!n.date || n.date < fromDate || n.date > toDate) return false;
        if (fidR && n.staffId !== fidR) return false;
        return true;
      }).slice().sort(function (a, b) {
        if (a.date < b.date) return 1;
        if (a.date > b.date) return -1;
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
      var byStaff = {};
      var order = [];
      var pendingCount = 0;
      rangeNotes.forEach(function (n) {
        var sid = n.staffId || '';
        if (!byStaff[sid]) {
          byStaff[sid] = { staffId: sid, staffName: n.staffName || '', noteCount: 0, pendingCount: 0 };
          order.push(sid);
        }
        byStaff[sid].noteCount += 1;
        var pending = !!(n && String(n.note || '').trim()) && !String((n && n.managerReply) || '').trim();
        if (pending) {
          byStaff[sid].pendingCount += 1;
          pendingCount += 1;
        }
      });
      var staffSummary = order.map(function (id) { return byStaff[id]; });
      staffSummary.sort(function (a, b) {
        if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount;
        if (b.noteCount !== a.noteCount) return b.noteCount - a.noteCount;
        return String(a.staffName || '').localeCompare(String(b.staffName || ''));
      });
      return { fromDate: fromDate, toDate: toDate, notes: rangeNotes, staffSummary: staffSummary, noteCount: rangeNotes.length, pendingCount: pendingCount };
    }
    if (action === 'replyDailyNote' || action === 'replyVisitNote' || action === 'replyBuyNote') {

      if (!isManagerRole(me.role)) throw apiError('沒有權限回覆。', 'FORBIDDEN');
      var replyText = String(payload.reply == null ? '' : payload.reply).trim();
      if (!replyText) throw apiError('請填寫回覆內容。', 'VALIDATION');
      var target = null;
      if (action === 'replyDailyNote') {
        var rd = payload.date || todayStr();
        var rs = payload.staffId || '';
        var wantAt = payload.createdAt || '';
        var cands = db.notes.filter(function (n) { return n.date === rd && n.staffId === rs; });
        target = wantAt ? cands.filter(function (n) { return String(n.createdAt || '') === String(wantAt); })[0] : cands[0];
        if (!target) throw apiError('找不到這筆工作日誌。', 'NOT_FOUND');
      } else if (action === 'replyVisitNote') {
        target = db.visits.filter(function (v) { return v.visitId === payload.visitId; })[0];
        if (!target) throw apiError('找不到這筆看車紀錄。', 'NOT_FOUND');
      } else {
        target = db.buys.filter(function (b) { return b.buyId === payload.buyId; })[0];
        if (!target) throw apiError('找不到這筆收車紀錄。', 'NOT_FOUND');
      }
      target.managerReply = replyText;
      target.managerReplyBy = me.name;
      target.managerReplyAt = nowStr();
      var kind = action === 'replyDailyNote' ? 'note' : (action === 'replyVisitNote' ? 'visit' : 'buy');
      recordManagerNotify(staffReplyNotifyFlex(kind, target, me.name), 'staff');
      return Object.assign({}, target);
    }
    if (action === 'locateRecord') {
      var lk = String(payload.kind || '').trim(), lid = String(payload.id || '').trim();
      if (lk !== 'visit' && lk !== 'buy') throw apiError('紀錄類型不正確。', 'VALIDATION');
      if (!lid) throw apiError('缺少紀錄編號。', 'VALIDATION');
      var lrec = (lk === 'buy' ? db.buys : db.visits).filter(function (x) { return (lk === 'buy' ? x.buyId : x.visitId) === lid; })[0];
      if (!lrec || (!isManagerRole(me.role) && lrec.staffId !== me.staffId)) throw apiError('找不到這筆紀錄。', 'NOT_FOUND');
      return { kind: lk, id: lid, date: lk === 'buy' ? lrec.buyDate : lrec.visitDate };
    }
    if (action === 'sendStaffMessage') {
      if (!isManagerRole(me.role)) throw apiError('沒有權限留言給業務。', 'FORBIDDEN');
      var msId = String(payload.staffId || '').trim();
      if (!msId) throw apiError('請選擇要留言的業務。', 'VALIDATION');
      var msText = String(payload.text == null ? '' : payload.text).trim();
      if (!msText) throw apiError('請填寫留言內容。', 'VALIDATION');
      if (msText.length > 2000) throw apiError('留言請精簡在 2000 字以內。', 'VALIDATION');
      var msTarget = db.staff.filter(function (x) { return x.staffId === msId; })[0];
      if (!msTarget || msTarget.status !== '啟用') throw apiError('找不到這位業務，或帳號尚未啟用。', 'NOT_FOUND');
      if (msTarget.staffId === me.staffId) throw apiError('不能留言給自己。', 'VALIDATION');
      db.messages = db.messages || [];
      var msDate = todayStr();
      var msPrefix = 'M' + msDate.replace(/-/g, '') + '-';
      var msMax = 0;
      db.messages.forEach(function (x) { if (x.messageId.indexOf(msPrefix) === 0) msMax = Math.max(msMax, parseInt(x.messageId.slice(msPrefix.length), 10) || 0); });
      var msRec = { messageId: msPrefix + String(msMax + 1).padStart(4, '0'), date: msDate, staffId: msTarget.staffId, staffName: msTarget.name, text: msText, byName: me.name, createdAt: nowStr(), readAt: '' };
      db.messages.unshift(msRec);
      var msPushed = !!msTarget.boundAt; // 模擬：沒綁定 LINE（boundAt 空）就只存檔
      if (msPushed) recordManagerNotify(staffMessageFlex(msRec, me.name), 'staff');
      return { message: Object.assign({}, msRec), pushed: msPushed, pushStatus: msPushed ? 'sent' : 'unbound' };
    }
    if (action === 'listStaffMessages') {
      db.messages = db.messages || [];
      var lsMgr = isManagerRole(me.role);
      var lsId = String(payload.staffId || '').trim();
      if (!lsMgr) {
        if (lsId && lsId !== me.staffId) throw apiError('只能查看自己的留言。', 'FORBIDDEN');
        lsId = me.staffId;
      }
      var lsDays = parseInt(payload.days, 10);
      if (isNaN(lsDays) || lsDays < 1) lsDays = 7;
      if (lsDays > 62) lsDays = 62;
      var lsFrom = shiftDay(todayStr(), -(lsDays - 1));
      var lsMsgs = db.messages.filter(function (x) { return x.date >= lsFrom && x.date <= todayStr() && (!lsId || x.staffId === lsId); })
        .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : (a.messageId < b.messageId ? 1 : -1); })
        .map(function (x) { return Object.assign({}, x); });
      var lsOut = { fromDate: lsFrom, toDate: todayStr(), days: lsDays, staffId: lsId, messages: lsMsgs, total: lsMsgs.length,
        unreadCount: lsMsgs.filter(function (x) { return x.staffId === me.staffId && !x.readAt; }).length };
      if (lsMgr) {
        lsOut.staffList = db.staff.filter(function (x) { return x.status === '啟用' && (x.role === '業務' || x.role === '超級業務') && x.staffId !== me.staffId; })
          .map(function (x) { return { staffId: x.staffId, name: x.name, bound: !!x.boundAt }; });
      }
      return lsOut;
    }
    if (action === 'markStaffMessagesRead') {
      db.messages = db.messages || [];
      var mkAt = nowStr(), mkN = 0;
      db.messages.forEach(function (x) { if (x.staffId === me.staffId && !x.readAt) { x.readAt = mkAt; mkN++; } });
      return { marked: mkN, readAt: mkN ? mkAt : '' };
    }
    if (action === 'monthStats') {
      var month = payload.month || monthStr();
      var prev = shiftMonth(month, -1);
      var fid2 = payload.staffId || '';
      var isMgr = isManagerRole(me.role);
      function goalOf(ym, sid) {
        return db.goals.filter(function (g) { return g.month === ym && g.staffId === sid; })[0] || null;
      }
      function sumGoals(ym) {
        var rows = db.goals.filter(function (g) { return g.month === ym; });
        if (!rows.length) return null;
        return rows.reduce(function (a, g) {
          a.visitGoal += g.visitGoal || 0; a.orderGoal += g.orderGoal || 0; a.dealGoal += g.dealGoal || 0;
          return a;
        }, { visitGoal: 0, orderGoal: 0, dealGoal: 0 });
      }
      if (isMgr && !fid2) {
        var mv = db.visits.filter(function (v) { return visitInMonth(v, month); });
        var pv = db.visits.filter(function (v) { return visitInMonth(v, prev); });
        var st = summarize(mv, db.options);
        var pst = summarize(pv, db.options);
        st.vsPrevious = { visitCount: st.visitCount - pst.visitCount, orderCount: st.orderCount - pst.orderCount, dealCount: st.dealCount - pst.dealCount, cancelCount: st.cancelCount - pst.cancelCount };
        st.goal = goalView(sumGoals(month), st);
        var staffTable = db.staff.filter(function (s) { return s.status === '啟用'; }).map(function (s) {
          var sm = db.visits.filter(function (v) { return v.staffId === s.staffId && visitInMonth(v, month); });
          var sp = db.visits.filter(function (v) { return v.staffId === s.staffId && visitInMonth(v, prev); });
          var ss = summarize(sm, db.options);
          var ssp = summarize(sp, db.options);
          ss.vsPrevious = { visitCount: ss.visitCount - ssp.visitCount, orderCount: ss.orderCount - ssp.orderCount, dealCount: ss.dealCount - ssp.dealCount, cancelCount: ss.cancelCount - ssp.cancelCount };
          ss.goal = goalView(goalOf(month, s.staffId), ss);
          return { staffId: s.staffId, name: s.name, role: s.role, status: s.status, stats: ss, previous: ssp, goal: ss.goal, sourceCounts: ss.sourceCounts };
        });
        return {
          month: month, previousMonth: prev, scope: 'store',
          stats: st, previous: pst, sourceCounts: st.sourceCounts, goal: st.goal,
          staffTable: staffTable,
          storeTotals: { visitCount: st.visitCount, orderCount: st.orderCount, dealCount: st.dealCount, orderRate: st.orderRate, dealRate: st.dealRate, vsPrevious: st.vsPrevious, resultCounts: st.resultCounts, previous: pst, goal: st.goal, sourceCounts: st.sourceCounts }
        };
      }
      var sid2 = isMgr ? fid2 : me.staffId;
      var mine = db.visits.filter(function (v) { return v.staffId === sid2 && visitInMonth(v, month); });
      var mineP = db.visits.filter(function (v) { return v.staffId === sid2 && visitInMonth(v, prev); });
      var st2 = summarize(mine, db.options);
      var pst2 = summarize(mineP, db.options);
      st2.vsPrevious = { visitCount: st2.visitCount - pst2.visitCount, orderCount: st2.orderCount - pst2.orderCount, dealCount: st2.dealCount - pst2.dealCount, cancelCount: st2.cancelCount - pst2.cancelCount };
      var g = goalOf(month, sid2);
      st2.goal = goalView(g, st2);
      var name = (db.staff.filter(function (s) { return s.staffId === sid2; })[0] || {}).name || me.name;
      return { month: month, previousMonth: prev, scope: 'self', staffId: sid2, staffName: name, stats: st2, previous: pst2, sourceCounts: st2.sourceCounts, goal: st2.goal };
    }
    /* ---- 收車（模擬） ---- */
    if (action === 'createBuy' || action === 'updateBuy') {
      if (!payload.sellerName) throw apiError('請填寫賣方客人姓名。', 'VALIDATION');
      var bRec;
      var prevBuyNote = '';
      if (action === 'createBuy') {
        db.seq += 1;
        var bd = payload.buyDate || todayStr();
        bRec = { kind: 'buy', buyId: 'P' + bd.replace(/-/g, '') + '-' + String(db.seq).padStart(4, '0'), createdAt: nowStr(), staffId: me.staffId, staffName: me.name };
        db.buys.unshift(bRec);
      } else {
        bRec = db.buys.filter(function (b) { return b.buyId === payload.buyId; })[0];
        if (!bRec) throw apiError('找不到這筆收車紀錄。', 'NOT_FOUND');
        if (!isManagerRole(me.role) && bRec.staffId !== me.staffId) throw apiError('只能修改自己的紀錄。', 'FORBIDDEN');
        prevBuyNote = bRec.note || '';
      }
      ['buyDate', 'sellerName', 'sellerPhone', 'customerSource', 'carModel', 'carYear', 'heat', 'followStatus', 'nextContactDate', 'note', 'spareKey'].forEach(function (k) {
        if (k in payload) bRec[k] = payload[k] == null ? '' : payload[k];
      });
      ['mileage', 'askPrice', 'offerPrice'].forEach(function (k) {
        if (k in payload) bRec[k] = payload[k] === '' || payload[k] == null ? '' : Number(payload[k]);
      });
      ['ordered', 'dealt', 'cancelled'].forEach(function (k) { if (k in payload) bRec[k] = !!payload[k]; });
      if (!bRec.buyDate) bRec.buyDate = todayStr();
      if (bRec.managerReply == null) bRec.managerReply = '';
      if (bRec.managerReplyBy == null) bRec.managerReplyBy = '';
      if (bRec.managerReplyAt == null) bRec.managerReplyAt = '';
      bRec.updatedAt = nowStr();
      maybeMockManagerNotify_('buy', bRec, action === 'createBuy', prevBuyNote);
      return Object.assign({}, bRec);
    }
    if (action === 'buyToday') {
      var bd2 = payload.date || todayStr();
      var bf = payload.staffId || '';
      var recs = db.buys.filter(function (b) { return b.buyDate === bd2 && canSee(b, bf); });
      recs.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
      var bsum = summarize(recs, db.options);
      return {
        date: bd2, kind: 'buy', appraisalCount: recs.length, orderCount: bsum.orderCount, dealCount: bsum.dealCount, cancelCount: bsum.cancelCount,
        resultCounts: bsum.resultCounts, followCounts: bsum.followCounts, sourceCounts: bsum.sourceCounts,
        records: recs,
        followUps: db.buys.filter(function (b) { return b.nextContactDate === bd2 && canSee(b, bf); })
      };
    }
    if (action === 'buyMonth') {
      var bm = payload.month || monthStr();
      var bprev = shiftMonth(bm, -1);
      var bfid = payload.staffId || '';
      var inM = function (b, ym) { return b.buyDate && b.buyDate.slice(0, 7) === ym; };
      var bgoal = function (sid) {
        var gs = db.goals.filter(function (g) { return g.month === bm && (!sid || g.staffId === sid); });
        if (!gs.length) return null;
        return gs.reduce(function (a, g) { a.visitGoal += g.buyVisitGoal || 0; a.orderGoal += g.buyOrderGoal || 0; a.dealGoal += g.buyDealGoal || 0; return a; }, { visitGoal: 0, orderGoal: 0, dealGoal: 0 });
      };
      var bstat = function (list, plist, goal) {
        var a = summarize(list, db.options), b = summarize(plist, db.options);
        a.vsPrevious = { visitCount: a.visitCount - b.visitCount, orderCount: a.orderCount - b.orderCount, dealCount: a.dealCount - b.dealCount, cancelCount: a.cancelCount - b.cancelCount };
        a.goal = goalView(goal, a);
        return { st: a, prev: b };
      };
      if (isManagerRole(me.role) && !bfid) {
        var sAll = bstat(db.buys.filter(function (b) { return inM(b, bm); }), db.buys.filter(function (b) { return inM(b, bprev); }), bgoal(''));
        return {
          month: bm, previousMonth: bprev, kind: 'buy', scope: 'store', stats: sAll.st, previous: sAll.prev, sourceCounts: sAll.st.sourceCounts, goal: sAll.st.goal,
          staffTable: db.staff.filter(function (s) { return s.status === '啟用'; }).map(function (s) {
            var x = bstat(db.buys.filter(function (b) { return b.staffId === s.staffId && inM(b, bm); }), db.buys.filter(function (b) { return b.staffId === s.staffId && inM(b, bprev); }), bgoal(s.staffId));
            return { staffId: s.staffId, name: s.name, role: s.role, status: s.status, stats: x.st, previous: x.prev, goal: x.st.goal, sourceCounts: x.st.sourceCounts };
          })
        };
      }
      var bsid = isManagerRole(me.role) ? bfid : me.staffId;
      var sOne = bstat(db.buys.filter(function (b) { return b.staffId === bsid && inM(b, bm); }), db.buys.filter(function (b) { return b.staffId === bsid && inM(b, bprev); }), bgoal(bsid));
      var bname = (db.staff.filter(function (s) { return s.staffId === bsid; })[0] || {}).name || me.name;
      return { month: bm, previousMonth: bprev, kind: 'buy', scope: 'self', staffId: bsid, staffName: bname, stats: sOne.st, previous: sOne.prev, sourceCounts: sOne.st.sourceCounts, goal: sOne.st.goal };
    }
    throw apiError('未知的操作。', 'UNKNOWN_ACTION');
  }

  var idToken = '';
  var meCache = null;
  var CACHE_SUB = '';
  // LIFF 初始化完成（拿到 idToken）前，API 先排隊等待；畫面可先用快取顯示
  var liffReadyResolve, liffReadyReject;
  var liffReady = new Promise(function (res, rej) { liffReadyResolve = res; liffReadyReject = rej; });
  liffReady.catch(function () {});

  /** 工作台：請求逾時（約 20 秒）就丟 TIMEOUT，畫面顯示「重試」。舊頁面 API_TIMEOUT_MS=0 不受影響。 */
  function withTimeout(p, action) {
    if (!API_TIMEOUT_MS) return p;
    var ms = API_TIMEOUT_MS;
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () {
        reject(apiError('連線逾時（超過 ' + (ms % 1000 ? (ms / 1000).toFixed(1) : ms / 1000) + ' 秒），請按「重試」。', 'TIMEOUT'));
      }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }
  async function api(action, payload) {
    return withTimeout(apiInner(action, payload), action);
  }
  async function apiInner(action, payload) {
    if (MOCK) {
      (global.__sdCalls = global.__sdCalls || []).push({ action: action, payload: JSON.parse(JSON.stringify(payload || {})) }); // 測試用
      await new Promise(function (r) { setTimeout(r, MOCK_DELAY); });
      // ?hang=動作名：模擬這個請求卡住一次（測逾時與重試）；batch 內含該動作也算
      var hangOn = params.get('hang');
      if (hangOn && !global.__sdHung && (action === hangOn || (action === 'batch' && ((payload && payload.calls) || []).some(function (c) { return c.action === hangOn; })))) {
        global.__sdHung = true;
        await new Promise(function () {});
      }
      var mr = mockApi(action, payload || {}, idToken); persistMockStore();
      // ?lostreply=1：模擬「後端已存好但回應沒收到」一次（測重按不重複）
      if (params.get('lostreply') === '1' && /^(createVisit|createBuy|saveDailyNote)$/.test(action) && !global.__sdLost) {
        global.__sdLost = true;
        throw apiError('網路不穩，請再按一次。', 'NETWORK');
      }
      return mr;
    }
    await liffReady;
    return realApi(action, payload, idToken);
  }
  var MOCK_DELAY = Number(params.get('delay') || 180);

  /** 合併請求：一次連線拿多種資料。回傳陣列，每項是資料或 Error。
   *  伺服器還沒更新（不認得 batch）時，自動改成分開送。 */
  async function apiBatch(calls) {
    try {
      var res = await api('batch', { calls: calls });
      if (!Array.isArray(res)) throw apiError('bad batch', 'SERVER');
      return res.map(function (r) { return r && r.ok ? r.data : apiError((r && r.error) || '操作失敗', (r && r.code) || 'SERVER'); });
    } catch (err) {
      if (err.code !== 'UNKNOWN_ACTION' && err.code !== 'SERVER') throw err;
      return Promise.all(calls.map(function (c) {
        var p = Object.assign({}, c); delete p.action;
        return api(c.action, p).catch(function (e) { return e; });
      }));
    }
  }

  /* ---------- 本機快取（先顯示上次資料，背景再更新） ---------- */
  var CACHE_PREFIX = 'sd_c_';
  function cacheKey(name) {
    if (WB) return WB_CACHE_PREFIX + (CACHE_SUB || 'anon') + '_' + roleTag(meCache) + '_' + name;
    return CACHE_PREFIX + (CACHE_SUB || 'anon') + '_' + name;
  }
  /* 工作台快取鍵：「LINE 使用者＋角色（含業務編號）＋資料名」。角色或帳號一變，舊鍵全部用不到並被清掉。 */
  var WB_CACHE_PREFIX = 'sd_w_';
  function roleTag(me) {
    if (!me) return 'none';
    return encodeURIComponent(String(me.role || '') + '.' + String(me.staffId || '')).replace(/%/g, '');
  }
  /** 清掉工作台快取：keepTag 有給時只留「目前帳號＋這個角色」的鍵，其餘全部刪。 */
  function wbCachePurge(keepSub, keepTag) {
    var removed = 0;
    try {
      var keep = keepSub && keepTag ? WB_CACHE_PREFIX + keepSub + '_' + keepTag + '_' : null;
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (!k || k.indexOf(WB_CACHE_PREFIX) !== 0) continue;
        if (keep && k.indexOf(keep) === 0) continue;
        localStorage.removeItem(k);
        removed++;
      }
    } catch (e) {}
    return removed;
  }
  function cacheGet(name, maxAgeMs) {
    try {
      var o = JSON.parse(localStorage.getItem(cacheKey(name)) || 'null');
      if (!o || !('data' in o)) return null;
      if (maxAgeMs && Date.now() - o.ts > maxAgeMs) return null;
      return o.data;
    } catch (e) { return null; }
  }
  function cacheSet(name, data) {
    try { localStorage.setItem(cacheKey(name), JSON.stringify({ ts: Date.now(), data: data })); } catch (e) {}
  }
  function cachePrune() {
    try {
      var limit = Date.now() - 3 * 86400 * 1000;
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (!k || (k.indexOf(CACHE_PREFIX) !== 0 && k.indexOf(WB_CACHE_PREFIX) !== 0)) continue;
        var o = JSON.parse(localStorage.getItem(k) || 'null');
        if (!o || o.ts < limit) localStorage.removeItem(k);
      }
    } catch (e) {}
  }
  /** 先回傳快取（若有）給 onData，同時向伺服器拿最新資料，拿到後再呼叫 onData。 */
  function swr(name, action, payload, onData) {
    var cached = cacheGet(name, 3 * 86400 * 1000);
    var hadCache = cached != null;
    if (hadCache) { try { onData(cached, true); } catch (e) { console.error(e); } }
    var p = (typeof action === 'function' ? action() : api(action, payload)).then(function (fresh) {
      cacheSet(name, fresh);
      if (!hadCache || JSON.stringify(fresh) !== JSON.stringify(cached)) onData(fresh, false);
      return fresh;
    });
    return { cached: hadCache, promise: p };
  }

  function waitForSdk(ms) {
    return new Promise(function (resolve) {
      if (global.liff) { resolve(true); return; }
      var t0 = Date.now();
      (function tick() {
        if (global.liff) { resolve(true); return; }
        if (Date.now() - t0 > ms) { resolve(false); return; }
        setTimeout(tick, 25);
      })();
    });
  }

  async function initLiff(liffId) {
    if (MOCK) {
      idToken = 'mock-token';
      global.liff = {
        closeWindow: function () { toast('已關閉（模擬）'); },
        isInClient: function () { return false; },
        isLoggedIn: function () { return true; }
      };
      liffReadyResolve();
      return {};
    }
    await waitForSdk(15000);
    if (!global.liff) throw apiError('無法載入 LINE 元件，請從官方帳號重新開啟。', 'INVALID_TOKEN');
    await global.liff.init({ liffId: liffId });
    if (!global.liff.isLoggedIn()) {
      global.liff.login({ redirectUri: location.href.split('#')[0] });
      return { redirected: true };
    }
    idToken = global.liff.getIDToken() || '';
    if (!idToken) throw apiError('請在 LINE 內重新開啟本頁，無法確認身分。', 'INVALID_TOKEN');
    liffReadyResolve();
    return {};
  }

  function pendingScreen(msg) {
    return el('div', { class: 'screen' },
      brandBlock(),
      svg(ICO.alert, 'screen-ico ico'),
      el('h1', { text: '等待主管啟用' }),
      el('p', { text: msg || '申請已送出，等待主管在名單將狀態改為「啟用」後即可開始使用。' }),
      el('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: function () { location.reload(); }, text: '重新檢查狀態' })
    );
  }

  function legacyBindForm(onBound) {
    var errBox = el('div', { class: 'banner is-hidden' });
    var staffIn = el('input', { class: 'input', id: 'bind-id', autocomplete: 'off', placeholder: '例如 SD001' });
    var codeIn = el('input', { class: 'input', id: 'bind-code', autocomplete: 'off', placeholder: '請輸入主管提供的驗證碼' });
    var btn = el('button', { class: 'btn btn-primary btn-block', type: 'submit', text: '綁定' });
    var form = el('form', {},
      el('div', { class: 'field' },
        el('label', { class: 'label', for: 'bind-id', text: '業務編號' }, el('span', { class: 'req', text: ' *' })),
        staffIn
      ),
      el('div', { class: 'field' },
        el('label', { class: 'label', for: 'bind-code', text: '綁定驗證碼' }, el('span', { class: 'req', text: ' *' })),
        codeIn
      ),
      errBox,
      btn
    );
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errBox.classList.add('is-hidden');
      btn.disabled = true;
      btn.textContent = '綁定中…';
      try {
        var data = await api('bind', { staffId: staffIn.value.trim(), bindCode: codeIn.value.trim() });
        onBound(data);
      } catch (err) {
        errBox.textContent = err.message || '綁定失敗';
        errBox.classList.remove('is-hidden');
        btn.disabled = false;
        btn.textContent = '綁定';
      }
    });
    return el('div', {},
      topbar(null),
      pageHead('綁定帳號', 'LINK ACCOUNT', ICO.clip),
      el('div', { class: 'wrap' },
        el('p', { class: 'hint', style: { marginBottom: '16px' }, text: '第一次使用，請輸入主管提供的業務編號和綁定驗證碼。' }),
        form
      )
    );
  }

  function nameBindForm(names, onBound, onRefreshNames) {
    var errBox = el('div', { class: 'banner is-hidden' });
    var sel = el('select', { class: 'select', id: 'bind-name' },
      el('option', { value: '', text: '請選擇你的姓名' })
    );
    names.forEach(function (n) {
      sel.appendChild(el('option', { value: n.staffId, text: n.name }));
    });
    var btn = el('button', { class: 'btn btn-primary btn-block', type: 'submit', text: '送出申請' });
    var form = el('form', {},
      el('div', { class: 'field' },
        el('label', { class: 'label', for: 'bind-name', text: '姓名' }, el('span', { class: 'req', text: ' *' })),
        sel
      ),
      errBox,
      btn
    );
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var sid = sel.value;
      if (!sid) {
        errBox.textContent = '請選擇你的姓名。';
        errBox.classList.remove('is-hidden');
        return;
      }
      errBox.classList.add('is-hidden');
      btn.disabled = true;
      btn.textContent = '送出中…';
      try {
        var data = await api('bind', { staffId: sid });
        onBound(data);
      } catch (err) {
        if (err.code === 'PENDING') {
          setApp(pendingScreen(err.message));
          return;
        }
        errBox.textContent = err.message || '送出失敗';
        errBox.classList.remove('is-hidden');
        btn.disabled = false;
        btn.textContent = '送出申請';
        if (err.code === 'CONFLICT' && onRefreshNames) {
          onRefreshNames(err.message);
        }
      }
    });
    return el('div', {},
      topbar(null),
      pageHead('身分綁定', 'LINK ACCOUNT', ICO.clip),
      el('div', { class: 'wrap' },
        el('p', { class: 'hint', style: { marginBottom: '16px' }, text: '第一次使用，請選擇你的姓名送出申請，待主管啟用後即可開始使用。' }),
        form
      )
    );
  }

  async function loadBindScreen(opts, bannerMsg) {
    setApp(bootScreen('讀取名單中…'));
    function acceptBound(data) {
      if (data && data.status === '待審核') {
        setApp(pendingScreen('已送出申請（' + (data.name || '') + '），等待主管啟用。'));
        return;
      }
      if (data && data.status && data.status !== '啟用') {
        setApp(errorScreen('帳號已停用', '此帳號已停用，請聯絡主管。'));
        return;
      }
      meCache = data;
      saveMe(data);
      opts.onReady(ctxFor(data));
    }
    try {
      var res = await api('listUnboundNames');
      if (res && res.bound && res.staff) {
        acceptBound(res.staff);
        return;
      }
      var names = (res && res.names) || [];
      if (!names.length) {
        setApp(errorScreen('目前沒有可選填的名單', '所有名單都已綁定完成，若找不到你的姓名請聯絡主管。'));
        return;
      }
      var screen = nameBindForm(names, acceptBound, function (msg) {
        loadBindScreen(opts, msg);
      });
      if (bannerMsg) {
        var b = screen.querySelector('.banner');
        if (b) { b.textContent = bannerMsg; b.classList.remove('is-hidden'); }
      }
      setApp(screen);
    } catch (err) {
      if (err.code === 'PENDING') { setApp(pendingScreen(err.message)); return; }
      if (err.code === 'DISABLED') { setApp(errorScreen('帳號已停用', err.message)); return; }
      if (err.code === 'UNKNOWN_ACTION') {
        // 後端尚未更新為選填名單時，退回舊版驗證碼綁定畫面
        setApp(legacyBindForm(acceptBound));
        return;
      }
      setApp(errorScreen('無法載入名單', err.message || '請稍後再試。'));
    }
  }

  var ME_LAST = 'sd_me_last';
  var START_OPTS = null;
  function ctxFor(me) {
    var c = {
      me: me, api: api, mock: MOCK, close: closeWindow, today: todayStr, month: monthStr, toast: toast,
      swr: swr, cacheGet: cacheGet, cacheSet: cacheSet, batch: apiBatch
    };
    if (START_OPTS && typeof START_OPTS.wrapCtx === 'function') c = START_OPTS.wrapCtx(c) || c;
    return c;
  }
  function handleMeError(err, opts) {
    try { localStorage.removeItem(ME_LAST); } catch (e) {}
    if (err.code === 'UNBOUND') {
      loadBindScreen(opts);
      return true;
    }
    if (err.code === 'PENDING') { setApp(pendingScreen(err.message)); return true; }
    if (err.code === 'DISABLED') { setApp(errorScreen('帳號已停用', err.message)); return true; }
    if (err.code === 'INVALID_TOKEN') { setApp(errorScreen('請重新登入', err.message)); return true; }
    return false;
  }
  function currentSub() {
    try {
      var tok = (!MOCK && global.liff && global.liff.getDecodedIDToken) ? global.liff.getDecodedIDToken() : null;
      if (tok && tok.sub) return tok.sub;
    } catch (e) {}
    return MOCK ? 'mock-' + mockRole() : '';
  }
  function saveMe(data) {
    var sub = currentSub();
    if (!sub) return;
    try { localStorage.setItem(ME_LAST, JSON.stringify({ sub: sub, ts: Date.now(), data: data })); } catch (e) {}
  }

  function injectSkeletonCss() {
    if (document.getElementById('sd-sk-css')) return;
    var st = document.createElement('style');
    st.id = 'sd-sk-css';
    st.textContent = '.sk{padding:4px 0}.sk-block{height:64px;border-radius:10px;margin:0 0 12px;' +
      'background:linear-gradient(90deg,rgba(127,127,127,.12) 25%,rgba(127,127,127,.22) 37%,rgba(127,127,127,.12) 63%);' +
      'background-size:400% 100%;animation:sdsk 1.2s ease infinite}.sk-tall{height:110px}' +
      '@keyframes sdsk{0%{background-position:100% 50%}100%{background-position:0 50%}}' +
      '.sk-note{display:flex;align-items:center;gap:6px;font-size:12px;opacity:.65;margin:0 0 10px}' +
      '.sk-dot{width:6px;height:6px;border-radius:50%;background:var(--accent);animation:sdpulse 1s ease infinite}' +
      '@keyframes sdpulse{50%{opacity:.25}}' +
      '.badge-heat-D{color:var(--dim);border-style:dashed;opacity:.85}' +
      '.heat-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
      '.heat-opt{display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;padding:10px 12px;min-height:84px;' +
      'border-radius:10px;border:1px solid var(--border);background:rgba(255,255,255,.03);color:#fff;font:inherit;cursor:pointer}' +
      '.heat-opt .hl{font-weight:700;font-size:15px}' +
      '.heat-opt .hd{font-size:12px;line-height:1.45;color:var(--dim)}' +
      '.heat-opt.is-on{border-color:var(--accent);background:rgba(var(--accent-rgb),.16);box-shadow:inset 0 0 0 1px var(--accent)}' +
      '.heat-opt.is-on .hd{color:var(--muted)}' +
      '.heat-opt.h-D .hl{color:var(--muted)}' +
      '.heat-opt.h-D.is-on{border-color:#8a8a90;background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 1px #8a8a90}';
    document.head.appendChild(st);
  }

  function wantsView(name) {
    if (params.get('view') === name) return true;
    var stt = params.get('liff.state') || '';
    if (!stt) return false;
    try { stt = decodeURIComponent(stt); } catch (e) {}
    return new RegExp('(^|[?&])view=' + name + '(&|$)').test(stt);
  }

  async function start(opts) {
    PAGE = opts.page;
    START_OPTS = opts;
    // 工作台：開頁的第一個請求（合併 me＋今日＋本月）；舊頁面沒有這個 hook，照舊只打 me
    function fetchMe() { return typeof opts.prefetchMe === 'function' ? opts.prefetchMe() : api('me'); }
    injectSkeletonCss();
    cachePrune();
    // 使用說明：不需綁定或登入，避免被帶去綁定頁。在 LINE 內只安靜初始化，不呼叫 login()。
    if (!WB && wantsView('help')) {
      if (typeof SD.renderHelp === 'function') {
        try { SD.renderHelp(); } catch (e) {
          console.error(e);
          setApp(errorScreen('無法開啟使用說明', e.message || '請重新整理頁面。'));
        }
      } else {
        setApp(errorScreen('無法開啟使用說明', '請重新整理頁面。'));
      }
      try {
        if (!MOCK) {
          await waitForSdk(8000);
          if (global.liff) {
            await global.liff.init({ liffId: opts.liffId });
            liffReadyResolve();
          }
        }
      } catch (err) { console.error(err); }
      return;
    }
    // 1) 這支手機開過：直接用上次的業務資料畫出頁面，LINE 登入和 API 在背景進行
    var last = null;
    try { last = JSON.parse(localStorage.getItem(ME_LAST) || 'null'); } catch (e) {}
    if (!last && !MOCK) {
      // 舊版存的 sd_me_<sub> 也拿來用，更新後第一次開就能秒開
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf('sd_me_') === 0 && k !== ME_LAST) {
            var o = JSON.parse(localStorage.getItem(k) || 'null');
            if (o && o.data) { last = { sub: k.slice(6), ts: o.ts, data: o.data }; break; }
          }
        }
      } catch (e) {}
    }
    if (MOCK && last && last.sub !== 'mock-' + mockRole()) last = null;
    if (params.get('nocache') === '1') last = null;
    if (last && last.data && last.sub && (Date.now() - last.ts) < 14 * 86400 * 1000) {
      CACHE_SUB = last.sub;
      meCache = last.data;
      if (WB) wbCachePurge(CACHE_SUB, roleTag(last.data));
      var initP = initLiff(opts.liffId);
      // 工作台：合併請求先送出（會等 LIFF 登入完成才真的連線），畫面同時用上次的資料先畫
      var meP = typeof opts.prefetchMe === 'function' ? fetchMe() : null;
      if (meP) meP.catch(function () {});
      try { opts.onReady(ctxFor(last.data)); } catch (e) { console.error(e); }
      try {
        var r = await initP;
        if (r && r.redirected) return;
        var sub = currentSub();
        if (sub && sub !== last.sub) {
          // 換了 LINE 帳號：清掉記住的資料重新開啟
          try { localStorage.removeItem(ME_LAST); } catch (e) {}
          if (WB) wbCachePurge('', '');
          location.reload();
          return;
        }
        var fresh = await (meP || fetchMe());
        saveMe(fresh);
        meCache = fresh;
        if (fresh.role !== last.data.role || fresh.staffId !== last.data.staffId || fresh.status !== last.data.status) {
          if (typeof opts.onIdentityChange === 'function') {
            // 工作台：角色／帳號變了 → 整批快取作廢，不整頁重載，直接用新身分重畫
            wbCachePurge(CACHE_SUB, roleTag(fresh));
            opts.onIdentityChange(ctxFor(fresh), last.data);
            return;
          }
          location.reload();
        }
      } catch (err) {
        console.error(err);
        liffReadyReject(err);
        if (!handleMeError(err, opts)) toast(err.message || '連線失敗，請稍後再試');
      }
      return;
    }
    // 2) 第一次開：照原流程（登入 → 讀業務資料）
    setApp(typeof opts.bootNode === 'function' ? opts.bootNode() : bootScreen('載入中…'));
    try {
      var init = await initLiff(opts.liffId);
      if (init && init.redirected) return;
      CACHE_SUB = currentSub() || 'anon';
      var profile;
      try {
        profile = await fetchMe();
        saveMe(profile);
      } catch (err) {
        if (handleMeError(err, opts)) return;
        throw err;
      }
      meCache = profile;
      if (WB) wbCachePurge(CACHE_SUB, roleTag(profile));
      opts.onReady(ctxFor(profile));
    } catch (err) {
      console.error(err);
      liffReadyReject(err);
      setApp(errorScreen('無法開啟頁面', err.message || '請稍後再試。', WB ? retryFirstOpen : undefined));
    }
    /** 工作台：開頁的合併請求失敗（例如逾時）時，「重試」只重送請求，不整頁重載、不重新 liff.init */
    async function retryFirstOpen() {
      setApp(typeof opts.bootNode === 'function' ? opts.bootNode() : bootScreen('載入中…'));
      try {
        var p2 = await fetchMe();
        saveMe(p2);
        meCache = p2;
        wbCachePurge(CACHE_SUB, roleTag(p2));
        opts.onReady(ctxFor(p2));
      } catch (err2) {
        console.error(err2);
        if (handleMeError(err2, opts)) return;
        setApp(errorScreen('無法開啟頁面', err2.message || '請稍後再試。', retryFirstOpen));
      }
    }
  }

  /** 資料還沒到時的骨架畫面（灰色方塊），比空白轉圈圈更快看到版面 */
  function skeleton(rows) {
    var kids = [];
    for (var i = 0; i < (rows || 4); i++) kids.push(el('div', { class: 'sk-block' + (i === 0 ? ' sk-tall' : '') }));
    return el('div', { class: 'sk', 'aria-busy': 'true', 'aria-label': '載入中' }, kids);
  }
  function loadingNote(text) {
    return el('div', { class: 'sk-note' }, el('span', { class: 'sk-dot' }), text || '更新中…');
  }

  function closeWindow() {
    if (global.liff && typeof global.liff.closeWindow === 'function') {
      try { global.liff.closeWindow(); return; } catch (err) {}
    }
    toast('請關閉此頁面返回聊天室');
  }

  function vsText(n, unit) {
    if (n == null || n === 0) return { text: '與上月相同', cls: '' };
    if (n > 0) return { text: '較上月 +' + n + (unit || ''), cls: 'up' };
    return { text: '較上月 ' + n + (unit || ''), cls: 'down' };
  }


  /* ---------- 聊天室紀錄（liff.sendMessages） ---------- */
  var CHAT_CTX_OK = { utou: 1, group: 1, room: 1, square_chat: 1 };
  /* ---------- 客戶來源 ----------
   * 選「其他」時，填的來源文字存在「備註」第一行：【來源】文字
   * （客戶來源欄仍存「其他」，伺服器驗證不用改、不必重新部署） */
  var SOURCE_TAG = '【來源】';
  var SOURCE_LEGACY = {
    'TikTok': '抖音',
    'IG': 'IG Reels', 'IG廣告': 'IG Reels',
    'FB': 'FB粉專', 'FB廣告': 'FB粉專',
    'LINE': '官方LINE',
    '現場': '過路客',
    'Threads': '其他',
    '介紹': '親友介紹',
    '來電': '其他'
  };
  function splitSourceNote(note) {
    var s = String(note == null ? '' : note);
    if (s.indexOf(SOURCE_TAG) !== 0) return { sourceText: '', note: s };
    var nl = s.indexOf('\n');
    var line = nl < 0 ? s : s.slice(0, nl);
    return { sourceText: line.slice(SOURCE_TAG.length).trim(), note: nl < 0 ? '' : s.slice(nl + 1) };
  }
  function joinSourceNote(sourceText, note) {
    var t = String(sourceText || '').replace(/\s+/g, ' ').trim();
    var n = String(note || '').trim();
    if (!t) return n;
    return SOURCE_TAG + t + (n ? '\n' + n : '');
  }
  /** 顯示用：舊來源對到新名稱；其他（文字） */
  function sourceDisplay(rec) {
    rec = rec || {};
    var raw = String(rec.customerSource || '').trim();
    var src = mapLegacySource(raw);
    if (src === '其他') {
      var t = splitSourceNote(rec.note).sourceText;
      if (!t && raw && raw !== '其他') t = raw;
      return t ? '其他（' + t + '）' : '其他';
    }
    return src;
  }
  /** 去掉「其他」來源內部品後的乾淨備註；沒有內容則為空字串 */
  function cleanNote(rec) {
    return splitSourceNote(rec && rec.note).note.trim();
  }
  function clipNote(s, n) {
    s = String(s == null ? '' : s).replace(/[ \t]+\n/g, '\n').trim();
    if (s.length <= n) return s;
    return s.slice(0, Math.max(0, n - 1)) + '…';
  }
  /** 看車／收車卡片備註：去掉「其他」來源內部品，沒有內容就不顯示 */
  function visitNoteBlock(rec) {
    var note = cleanNote(rec);
    if (!note) return null;
    return el('div', { class: 'visit-note' },
      el('div', { class: 'visit-note-lab', text: '備註' }),
      el('div', { class: 'visit-note-text', text: note })
    );
  }
  /** 舊選項對應到新選項（編輯舊紀錄、統計合併用） */
  function mapLegacySource(src) {
    src = String(src || '').trim();
    return SOURCE_LEGACY[src] || src;
  }
  function mergeSourceCounts(map) {
    var out = {};
    Object.keys(map || {}).forEach(function (k) {
      var nk = mapLegacySource(k);
      out[nk] = (out[nk] || 0) + (map[k] || 0);
    });
    return out;
  }

  /* ---------- v3：下訂／成交／退訂（可同時勾）＋追蹤狀態 ----------
   * 新後端回傳 ordered／dealt／cancelled／followStatus；舊後端只有 result，這裡換算，畫面兩種都能用。 */
  var FOLLOW_STATES = ['再約', '考慮中', '未成交'];
  function flagsOf(v) {
    v = v || {};
    if ('ordered' in v || 'dealt' in v || 'cancelled' in v || 'followStatus' in v) {
      return { ordered: !!v.ordered, dealt: !!v.dealt, cancelled: !!v.cancelled, followStatus: v.followStatus || '' };
    }
    var r = String(v.result || '').trim();
    return {
      ordered: r === '下訂', dealt: r === '成交', cancelled: r === '退訂',
      followStatus: FOLLOW_STATES.indexOf(r) > -1 ? r : ''
    };
  }
  /** 勾選的項目，例如 ['下訂', '成交'] */
  function flagList(v) {
    var f = flagsOf(v), out = [];
    if (f.ordered) out.push('下訂');
    if (f.dealt) out.push('成交');
    if (f.cancelled) out.push('退訂');
    return out;
  }
  /** 一行文字：「下訂、成交」或追蹤狀態 */
  function resultText(v) {
    var a = flagList(v);
    var f = flagsOf(v);
    if (a.length) return a.join('、') + (f.followStatus ? '（' + f.followStatus + '）' : '');
    return f.followStatus || '';
  }
  /** 看車／收車紀錄上的備鑰（有／無）；空白就不顯示 */
  function spareKeyText(v) {
    var s = String((v && v.spareKey) || '').trim();
    if (s === '有') return '備鑰 有';
    if (s === '無') return '備鑰 無';
    return '';
  }
  /** 舊後端（還沒重新部署）只認得單一「結果」：送出時一起附上，讓舊後端也能存 */
  function legacyResult(f) {
    if (f.dealt) return '成交';
    if (f.ordered) return '下訂';
    return f.followStatus || '考慮中';
  }

  /** 讀網址參數：LIFF 第一次開啟時參數包在 liff.state 裡，兩種都要認得 */
  function qp(name) {
    if (WB) {
      // 工作台：只看目前頁面的 #hash 參數（開啟時的 ?view=…／liff.state 已由工作台搬進 hash）
      var hv = viewParams ? viewParams.get(name) : '';
      return hv == null ? '' : hv;
    }
    var v = params.get(name);
    if (v != null && v !== '') return v;
    var stt = params.get('liff.state') || '';
    if (!stt) return '';
    try { stt = decodeURIComponent(stt); } catch (e) {}
    var m = stt.match(new RegExp('(?:^|[?&#])' + name + '=([^&#]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }
  /** 賣車／收車：?mode=buy 或 ?view=buy 開啟收車 */
  function initialKind() {
    return (qp('mode') === 'buy' || qp('view') === 'buy') ? 'buy' : 'sell';
  }
  /** 收車畫面改用金色點綴；賣車維持紅色。加在 html 與 body 上。 */
  function setKindTheme(kind) {
    var on = kind === 'buy';
    document.documentElement.classList.toggle('kind-buy', on);
    if (document.body) document.body.classList.toggle('kind-buy', on);
  }
  setKindTheme(initialKind());
  /** 後端還沒重新部署、不認得收車功能 */
  function isUpdatingError(err) {
    return !!err && (err.code === 'UNKNOWN_ACTION' || /未知的操作|不能合併/.test(String(err.message || '')));
  }
  function updatingCard() {
    return el('div', { class: 'card updating' },
      svg(ICO.alert, 'screen-ico ico'),
      el('h2', { text: '系統更新中，請稍後' }),
      el('p', { text: '收車功能正在更新，更新完成後就能使用。賣車的功能不受影響。' })
    );
  }
  function kindSwitch(kind, onChange) {
    setKindTheme(kind);
    function b(k, label) {
      return el('button', { class: 'tab tab-' + k + (kind === k ? ' is-on' : ''), type: 'button', text: label, onclick: function () { if (kind !== k) onChange(k); } });
    }
    return el('div', { class: 'tabs kind-switch', role: 'tablist' }, b('sell', '賣車'), b('buy', '收車'));
  }

  var HEAT_LABEL = { A: 'A（熱）', B: 'B（溫）', C: 'C（冷）', D: 'D（無效）' };
  // 回報表單選熱度時顯示的說明（試算表存的仍是 A/B/C/D）
  var HEAT_INFO = {
    A: { label: 'A（熱）', desc: '很想買，有談價、問貸款或約再來看，約 2 週內有機會成交' },
    B: { label: 'B（溫）', desc: '有興趣，還在比較車款或價格，約 1 個月內考慮' },
    C: { label: 'C（冷）', desc: '先看看，預算或購車時間不確定' },
    D: { label: 'D（無效）', desc: '沒有購買意願，如陪朋友、路過、預算差太多、聯絡不到' }
  };

  function clipText(s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    return s.slice(0, Math.max(0, n - 1)) + '…';
  }

  function clipRaw(s, n) {
    s = String(s == null ? '' : s);
    if (s.length <= n) return s;
    return s.slice(0, Math.max(0, n - 1)) + '…';
  }

  function heatLabel(v) {
    var s = String(v || '').trim();
    return HEAT_LABEL[s] || s;
  }

  function flexAccentBar(color) {
    return {
      type: 'box',
      layout: 'vertical',
      contents: [{ type: 'filler' }],
      height: '3px',
      backgroundColor: color || '#D40000',
      margin: 'md'
    };
  }

  function flexRow(label, value) {
    var v = String(value == null ? '' : value).trim();
    if (!v) return null;
    return {
      type: 'box',
      layout: 'horizontal',
      spacing: 'md',
      contents: [
        { type: 'text', text: label, size: 'sm', color: '#999999', flex: 3, wrap: true },
        { type: 'text', text: v, size: 'sm', color: '#FFFFFF', flex: 5, wrap: true, align: 'end', weight: 'bold' }
      ]
    };
  }

  function flexHeader(title, accent) {
    return {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#0A0A0A',
      paddingAll: '16px',
      paddingBottom: '8px',
      contents: [
        { type: 'text', text: '上達汽車', size: 'xxs', color: '#AAAAAA', weight: 'bold' },
        { type: 'text', text: title, size: 'lg', weight: 'bold', color: '#FFFFFF', margin: 'sm', wrap: true },
        flexAccentBar(accent)
      ]
    };
  }

  function flexBubble(title, bodyContents, accent) {
    return {
      type: 'bubble',
      size: 'kilo',
      styles: {
        header: { backgroundColor: '#0A0A0A' },
        body: { backgroundColor: '#0A0A0A' }
      },
      header: flexHeader(title, accent),
      body: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#0A0A0A',
        paddingAll: '16px',
        paddingTop: '8px',
        spacing: 'sm',
        contents: bodyContents
      }
    };
  }

  function visitTitle(isUpdate) {
    return isUpdate ? '✅ 已更新看車' : '✅ 已回報看車';
  }

  function visitAltText(rec, isUpdate) {
    var title = isUpdate ? '已更新看車' : '已回報看車';
    var bits = [rec && rec.customerName, rec && rec.carModel].filter(function (x) {
      return x && String(x).trim();
    });
    return clipText(bits.length ? (title + '：' + bits.join(' ')) : title, 400);
  }

  function visitPlainText(rec, isUpdate) {
    rec = rec || {};
    var lines = [visitTitle(isUpdate)];
    var rows = [
      ['客戶稱呼', rec.customerName],
      ['看車車款', rec.carModel],
      ['車牌', rec.carPlate],
      ['備鑰', rec.spareKey],
      ['客戶來源', sourceDisplay(rec)],
      ['客戶熱度', rec.heat ? heatLabel(rec.heat) : ''],
      ['結果', flagList(rec).join('、')],
      ['追蹤狀態', flagsOf(rec).followStatus],
      ['下次聯絡日', rec.nextContactDate]
    ];
    rows.forEach(function (r) {
      if (r[1] && String(r[1]).trim()) lines.push(r[0] + '：' + String(r[1]).trim());
    });
    var note = clipNote(cleanNote(rec), 200);
    if (note) lines.push('備註：' + note);
    if (rec.visitId) lines.push('紀錄編號：' + rec.visitId);
    return clipRaw(lines.join('\n'), 5000);
  }

  var LIFF_TODAY_URL = 'https://liff.line.me/2012761459-Dj3AfwMQ';

  function recordManagerNotify(flex, channel) {
    if (typeof global !== 'undefined') {
      global.__sdLastManagerNotifies = global.__sdLastManagerNotifies || [];
      global.__sdLastStaffNotifies = global.__sdLastStaffNotifies || [];
      if (channel === 'staff') {
        global.__sdLastStaffNotifies.push(flex);
        global.__sdLastStaffNotify = flex;
      } else {
        global.__sdLastManagerNotifies.push(flex);
        global.__sdLastManagerNotify = flex;
      }
    }
    return flex;
  }

  function maybeMockManagerNotify_(kind, rec, isNew, prevNote) {
    try {
      var now = cleanNote(rec);
      if (kind === 'note') now = String((rec && rec.note) || '').trim();
      if (!now) return;
      var prev = kind === 'note' ? '' : cleanNote({ note: prevNote || '' });
      if (!isNew && now === prev) return;
      var msg = kind === 'buy' ? managerBuyNotifyFlex(rec)
        : kind === 'note' ? managerDailyNoteNotifyFlex(rec)
        : managerVisitNotifyFlex(rec);
      recordManagerNotify(msg, 'manager');
    } catch (err) {
      console.warn('[SD] mock 主管通知略過', err);
    }
  }

  function todayLiffUrl(query) {
    var q = String(query || '');
    if (q && q.charAt(0) !== '?') q = '?' + q;
    return LIFF_TODAY_URL + q;
  }

  function flexNotifyBubble(title, rows, buttonLabel, uri, accent) {
    var contents = (rows || []).filter(Boolean);
    return {
      type: 'bubble',
      size: 'kilo',
      styles: {
        header: { backgroundColor: '#0A0A0A' },
        body: { backgroundColor: '#0A0A0A' },
        footer: { backgroundColor: '#0A0A0A' }
      },
      header: flexHeader(title, accent || '#D7192A'),
      body: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#0A0A0A',
        paddingAll: '16px',
        paddingTop: '8px',
        spacing: 'sm',
        contents: contents.length ? contents : [{ type: 'text', text: '請至今日總結查看', size: 'sm', color: '#FFFFFF', wrap: true }]
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#0A0A0A',
        paddingAll: '16px',
        paddingTop: '0px',
        contents: [{
          type: 'button',
          style: 'primary',
          height: 'sm',
          color: accent || '#D7192A',
          action: { type: 'uri', label: buttonLabel, uri: uri }
        }]
      }
    };
  }

  /** v7.7：深層連結固定用「查一天」並帶紀錄日期（與後端 dayQuery_ 相同）。 */
  function dayQuery(date) {
    var d = String(date || '').trim();
    return '&range=day' + (/^\d{4}-\d{2}-\d{2}$/.test(d) ? '&date=' + encodeURIComponent(d) : '');
  }

  function managerVisitNotifyFlex(rec) {
    rec = rec || {};
    var note = clipNote(cleanNote(rec), 120);
    var rows = [
      flexRow('業務', rec.staffName),
      flexRow('客戶稱呼', rec.customerName),
      flexRow('看車車款', rec.carModel),
      flexRow('備註', note)
    ];
    var uri = todayLiffUrl('scope=store&focus=visit&id=' + encodeURIComponent(rec.visitId || '') + dayQuery(rec.visitDate));
    return {
      type: 'flex',
      altText: clipText('業務提交客戶備註：' + (rec.staffName || '') + ' ' + (rec.customerName || '') + ' ' + note, 400),
      contents: flexNotifyBubble('業務提交客戶備註', rows, '查看並回覆', uri, '#D7192A')
    };
  }

  function managerBuyNotifyFlex(rec) {
    rec = rec || {};
    var note = clipNote(cleanNote(rec), 120);
    var rows = [
      flexRow('業務', rec.staffName),
      flexRow('賣方客人', rec.sellerName),
      flexRow('車款', rec.carModel),
      flexRow('備註', note)
    ];
    var uri = todayLiffUrl('mode=buy&scope=store&focus=buy&id=' + encodeURIComponent(rec.buyId || '') + dayQuery(rec.buyDate));
    return {
      type: 'flex',
      altText: clipText('業務提交收車備註：' + (rec.staffName || '') + ' ' + (rec.sellerName || '') + ' ' + note, 400),
      contents: flexNotifyBubble('業務提交收車備註', rows, '查看並回覆', uri, '#D7192A')
    };
  }

  function managerDailyNoteNotifyFlex(rec) {
    rec = rec || {};
    var preview = clipNote(rec.note || '', 120);
    var rows = [
      flexRow('業務', rec.staffName),
      flexRow('日期', rec.date),
      flexRow('工作日誌', preview)
    ];
    var uri = todayLiffUrl('scope=store&focus=note&staffId=' + encodeURIComponent(rec.staffId || '') + dayQuery(rec.date));
    return {
      type: 'flex',
      altText: clipText('業務提交每日工作日誌：' + (rec.staffName || '') + ' ' + preview, 400),
      contents: flexNotifyBubble('業務提交每日工作日誌', rows, '查看並回覆', uri, '#D7192A')
    };
  }

  function staffReplyNotifyFlex(kind, rec, managerName) {
    rec = rec || {};
    var reply = clipNote(rec.managerReply || '', 120);
    var title = '主管已回覆你的工作日誌';
    var subjectLabel = '工作日誌';
    var subject = rec.date || '';
    var query = 'focus=note&staffId=' + encodeURIComponent(rec.staffId || '') + dayQuery(rec.date);
    if (kind === 'visit') {
      title = '主管已回覆你的看車備註';
      subjectLabel = '客戶／車款';
      subject = String((rec.customerName || '') + '　' + (rec.carModel || '')).trim();
      query = 'focus=visit&id=' + encodeURIComponent(rec.visitId || '') + dayQuery(rec.visitDate);
    } else if (kind === 'buy') {
      title = '主管已回覆你的收車備註';
      subjectLabel = '賣方／車款';
      subject = String((rec.sellerName || '') + '　' + (rec.carModel || '')).trim();
      query = 'mode=buy&focus=buy&id=' + encodeURIComponent(rec.buyId || '') + dayQuery(rec.buyDate);
    }
    var rows = [
      flexRow('回覆主管', managerName || rec.managerReplyBy),
      flexRow(subjectLabel, subject),
      flexRow('回覆內容', reply)
    ];
    return {
      type: 'flex',
      altText: clipText(title + '：' + reply, 400),
      contents: flexNotifyBubble(title, rows, '查看詳情', todayLiffUrl(query), '#D7192A')
    };
  }

  /** v7.7：主管留言卡（與後端 staffMessageFlex_ 相同；模擬模式只記錄、不送）。 */
  function staffMessageFlex(rec, managerName) {
    rec = rec || {};
    var text = clipNote(String(rec.text || '').trim(), 160);
    var rows = [
      flexRow('留言主管', managerName || rec.byName),
      flexRow('日期', rec.date),
      flexRow('留言內容', text)
    ];
    var uri = todayLiffUrl('scope=self&focus=message&id=' + encodeURIComponent(rec.messageId || ''));
    return {
      type: 'flex',
      altText: clipText('主管留言：' + text, 400),
      contents: flexNotifyBubble('💬 主管留言', rows, '查看留言', uri, '#D7192A')
    };
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function renderFlexRowHtml(row) {
    if (!row) return '';
    if (row.type === 'separator') return '<div class="fx-sep"></div>';
    if (row.type === 'text') {
      return '<div class="fx-text" style="color:' + escapeHtml(row.color || '#fff') + '">' + escapeHtml(row.text) + '</div>';
    }
    if (row.type === 'box' && row.layout === 'horizontal') {
      var a = row.contents && row.contents[0];
      var b = row.contents && row.contents[1];
      return '<div class="fx-row"><span class="fx-lab">' + escapeHtml(a && a.text) + '</span><span class="fx-val">' + escapeHtml(b && b.text) + '</span></div>';
    }
    return '';
  }

  function renderFlexMessageHtml(flex) {
    flex = flex || {};
    var b = flex.contents || {};
    var header = (b.header && b.header.contents) || [];
    var title = '';
    var brand = '上達汽車';
    header.forEach(function (c) {
      if (c && c.type === 'text' && c.size === 'lg') title = c.text;
      if (c && c.type === 'text' && c.size === 'xxs') brand = c.text;
    });
    var body = ((b.body && b.body.contents) || []).map(renderFlexRowHtml).join('');
    var btn = '';
    var footerBtn = b.footer && b.footer.contents && b.footer.contents[0];
    if (footerBtn && footerBtn.type === 'button') {
      var color = footerBtn.color || '#D7192A';
      var label = footerBtn.action && footerBtn.action.label;
      btn = '<div class="fx-btn" style="background:' + escapeHtml(color) + '">' + escapeHtml(label) + '</div>';
    }
    return '<article class="fx-card"><header class="fx-head"><div class="fx-brand">' + escapeHtml(brand) + '</div><div class="fx-title">' + escapeHtml(title) + '</div><div class="fx-bar"></div></header><div class="fx-body">' + body + '</div>' + (btn ? '<footer class="fx-foot">' + btn + '</footer>' : '') + '</article>';
  }

  function lineChatPreviewHtml(flexList, opts) {
    opts = opts || {};
    var name = opts.oaName || 'SD上達_業務系統';
    var cards = (flexList || []).map(function (f) {
      return '<div class="ln-msg"><div class="ln-oa">SD</div><div class="ln-bubble">' + renderFlexMessageHtml(f) + '</div></div>';
    }).join('');
    return '<div class="ln-app"><header class="ln-top"><div class="ln-top-name">' + escapeHtml(name) + '</div><div class="ln-top-sub">官方帳號</div></header><div class="ln-thread">' + cards + '</div></div>';
  }

  function replyBadge(rec, hasNote) {
    if (!hasNote) return null;
    var replied = !!(rec && String(rec.managerReply || '').trim());
    return el('span', {
      class: 'badge badge-reply ' + (replied ? 'is-replied' : 'is-pending'),
      text: replied ? '已回覆' : '待回覆'
    });
  }

  function replyThread(rec) {
    var text = String((rec && rec.managerReply) || '').trim();
    if (!text) return null;
    var who = rec.managerReplyBy || '主管';
    var tm = String(rec.managerReplyAt || '');
    var hhmm = shortTime(tm);
    var lab = '主管回覆（' + who + (hhmm ? ' ' + hhmm : '') + '）';
    return el('div', { class: 'reply-thread' },
      el('div', { class: 'reply-thread-lab', text: lab }),
      el('div', { class: 'reply-thread-text', text: text })
    );
  }

  function managerReplySection(rec, opts) {
    opts = opts || {};
    var kind = opts.kind || 'visit';
    var hasNote = opts.hasNote;
    if (hasNote == null) {
      hasNote = kind === 'note' ? !!(rec && String(rec.note || '').trim()) : !!cleanNote(rec);
    }
    var kids = [];
    if (opts.includeNote && hasNote && kind !== 'note') {
      var nb = visitNoteBlock(rec);
      if (nb) kids.push(nb);
    }
    var thread = replyThread(rec);
    if (thread) kids.push(thread);
    if (opts.isMgr && hasNote) {
      var existing = !!(rec && String(rec.managerReply || '').trim());
      if (!opts.open) {
        kids.push(el('button', {
          class: 'btn btn-ghost btn-reply', type: 'button',
          text: existing ? '修改回覆' : '回覆',
          onclick: function (e) { e.preventDefault(); e.stopPropagation(); if (opts.onOpen) opts.onOpen(kind, rec); }
        }));
      } else {
        kids.push(el('div', { class: 'reply-composer' },
          el('textarea', {
            class: 'textarea', id: opts.inputId || ('reply-' + kind),
            maxlength: '2000', placeholder: '輸入要回覆給業務的內容…'
          }, rec.managerReply || ''),
          el('div', { class: 'reply-actions' },
            el('button', { class: 'btn btn-primary', type: 'button', text: '送出回覆', onclick: function (e) { e.preventDefault(); e.stopPropagation(); if (opts.onSubmit) opts.onSubmit(kind, rec); } }),
            el('button', { class: 'btn btn-ghost', type: 'button', text: '取消', onclick: function (e) { e.preventDefault(); e.stopPropagation(); if (opts.onCancel) opts.onCancel(); } })
          )
        ));
      }
    }
    return kids.length ? el('div', { class: 'reply-section' }, kids) : null;
  }

  function visitFlexMessage(rec, isUpdate) {
    rec = rec || {};
    var rows = [
      flexRow('客戶稱呼', rec.customerName),
      flexRow('看車車款', rec.carModel),
      flexRow('車牌', rec.carPlate),
      flexRow('售價', rec.carPrice !== '' && rec.carPrice != null ? rec.carPrice + ' 萬' : ''),
      flexRow('備鑰', rec.spareKey),
      flexRow('客戶來源', sourceDisplay(rec)),
      flexRow('客戶熱度', rec.heat ? heatLabel(rec.heat) : ''),
      flexRow('結果', flagList(rec).join('、')),
      flexRow('追蹤狀態', flagsOf(rec).followStatus),
      flexRow('下次聯絡日', rec.nextContactDate),
      flexRow('備註', clipNote(cleanNote(rec), 200))
    ].filter(Boolean);
    if (!rows.length) {
      rows.push({
        type: 'text',
        text: '回報已送出',
        size: 'sm',
        color: '#FFFFFF',
        wrap: true
      });
    }
    if (rec.visitId) {
      rows.push({ type: 'separator', color: '#333333', margin: 'md' });
      rows.push({
        type: 'text',
        text: '紀錄編號　' + rec.visitId,
        size: 'xxs',
        color: '#888888',
        margin: 'md',
        wrap: true
      });
    }
    var bubble = flexBubble(visitTitle(isUpdate), rows);
    var stockUrl = stockLiffUrl();
    if (stockUrl) {
      bubble.styles.footer = { backgroundColor: '#0A0A0A' };
      bubble.footer = {
        type: 'box', layout: 'vertical', backgroundColor: '#0A0A0A', paddingAll: '12px', paddingTop: '0px',
        contents: [{
          type: 'button', style: 'secondary', height: 'sm', color: '#2A2A2A',
          action: { type: 'uri', label: '🚗 查在庫車', uri: stockUrl }
        }]
      };
    }
    return {
      type: 'flex',
      altText: visitAltText(rec, isUpdate),
      contents: bubble
    };
  }

  function noteAltText(rec) {
    rec = rec || {};
    var preview = clipText(rec.note || '', 40);
    var date = rec.date || todayStr();
    var base = '今日總結已送出：' + date;
    return clipText(preview ? (base + ' ' + preview) : base, 400);
  }

  function notePlainText(rec) {
    rec = rec || {};
    var lines = ['📝 今日總結已送出', '日期：' + (rec.date || todayStr())];
    if (rec.note && String(rec.note).trim()) lines.push(clipText(rec.note, 400));
    return clipRaw(lines.join('\n'), 5000);
  }

  function noteFlexMessage(rec) {
    rec = rec || {};
    var body = [flexRow('日期', rec.date || todayStr())].filter(Boolean);
    var preview = clipText(rec.note || '', 120);
    if (preview) {
      body.push({
        type: 'text',
        text: preview,
        size: 'sm',
        color: '#FFFFFF',
        wrap: true,
        margin: 'md',
        maxLines: 5
      });
    }
    return {
      type: 'flex',
      altText: noteAltText(rec),
      contents: flexBubble('📝 今日總結已送出', body)
    };
  }

  /** v7.5：送出識別碼（同一筆重試沿用同一個，後端用來擋重複新增）。 */
  function newRequestId() {
    var rnd = '';
    try {
      var a = new Uint8Array(9);
      global.crypto.getRandomValues(a);
      for (var i = 0; i < a.length; i++) rnd += ('0' + a[i].toString(16)).slice(-2);
    } catch (e) {
      rnd = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
    }
    return 'r' + Date.now().toString(36) + '-' + rnd.slice(0, 18);
  }

  /** v7.5：這次送出後會在聊天室留紀錄卡嗎？是 → 後端就不再 Push「已收到你的回報」（避免重複確認）。
   *  模擬模式視為會留卡。不確定（例如外部瀏覽器）時回傳 false，後端照舊推播。 */
  function chatReceiptLikely() {
    if (MOCK) return true;
    try {
      var l = global.liff;
      if (!l || typeof l.isInClient !== 'function' || !l.isInClient()) return false;
      if (typeof l.sendMessages !== 'function') return false;
      var c = typeof l.getContext === 'function' ? (l.getContext() || {}) : {};
      return !!CHAT_CTX_OK[c.type || ''];
    } catch (e) { return false; }
  }
  /** 給 createVisit／createBuy／saveDailyNote 的共用欄位 */
  function submitMeta(requestId) {
    var o = { requestId: requestId };
    if (chatReceiptLikely()) o.receipt = 'chat';
    return o;
  }

  function stockLiffUrl() {
    var id = (cfg.liffIds || {}).report;
    return id ? 'https://liff.line.me/' + id + '?view=stock' : '';
  }

  /** 把一張卡片分享給客戶：優先用「分享對象選擇器」，不能用時改送到目前聊天室。 */
  async function shareFlex(flexMsg) {
    if (MOCK) {
      console.info('[SD] mock：shareTargetPicker 原本會分享：');
      console.info(JSON.stringify(flexMsg));
      toast('已分享（模擬）');
      return { shared: 'mock' };
    }
    try { await liffReady; } catch (e) {}
    var liffObj = global.liff;
    if (!liffObj) { toast('請在 LINE 內開啟'); return { skipped: 'no_liff' }; }
    var canPick = false;
    try { canPick = typeof liffObj.isApiAvailable === 'function' && liffObj.isApiAvailable('shareTargetPicker'); } catch (e) {}
    if (canPick) {
      try {
        var res = await liffObj.shareTargetPicker([flexMsg], { isMultiple: true });
        if (res) { toast('已分享'); return { shared: 'picker' }; }
        return { skipped: 'cancel' };
      } catch (err) {
        console.warn('[SD] shareTargetPicker 失敗', err);
        toast('分享失敗（' + String((err && (err.code || err.message)) || '').slice(0, 40) + '）');
        return { skipped: 'picker_error' };
      }
    }
    // 備案：送到目前開啟的聊天室
    var ctx = typeof liffObj.getContext === 'function' ? (liffObj.getContext() || {}) : {};
    if (liffObj.isInClient && liffObj.isInClient() && CHAT_CTX_OK[ctx.type || ''] && typeof liffObj.sendMessages === 'function') {
      try {
        await liffObj.sendMessages([flexMsg]);
        toast('已傳到目前聊天室（分享選擇器未開啟）');
        return { shared: 'chat' };
      } catch (err) {
        console.warn('[SD] sendMessages 失敗', err);
      }
    }
    toast('無法分享：請在 LINE Developers 開啟 Share target picker');
    return { skipped: 'unavailable' };
  }

  function packMessages(flexMsg, plain) {
    return { flex: flexMsg, text: plain };
  }

  async function hasChatWritePermission() {
    var liffObj = global.liff;
    if (!liffObj || !liffObj.permission || typeof liffObj.permission.query !== 'function') {
      return true;
    }
    try {
      var st = await liffObj.permission.query('chat_message.write');
      var state = st && st.state;
      if (state === 'granted') return true;
      if (state === 'prompt' && typeof liffObj.permission.requestAll === 'function') {
        await liffObj.permission.requestAll();
        var again = await liffObj.permission.query('chat_message.write');
        return !!(again && again.state === 'granted');
      }
      return false;
    } catch (err) {
      console.warn('[SD] 權限查詢失敗，改嘗試直接送出', err);
      return true;
    }
  }

  async function postChatRecord(pack) {
    try {
      if (MOCK) {
        console.info('[SD] mock：略過 sendMessages，原本會送出：');
        var mockMsgs = pack && pack.flex ? [pack.flex].concat((pack.extra || []).filter(Boolean)).slice(0, 5) : [pack];
        console.info(JSON.stringify(mockMsgs.length > 1 ? mockMsgs : mockMsgs[0], null, 2));
        global.__sdLastSent = mockMsgs; // 測試用
        return { skipped: 'mock', count: mockMsgs.length };
      }
      try { await liffReady; } catch (e) {}
      var liffObj = global.liff;
      if (!liffObj || typeof liffObj.isInClient !== 'function' || !liffObj.isInClient()) {
        console.info('[SD] 非 LINE 內建瀏覽器，略過 sendMessages');
        return { skipped: 'not_in_client' };
      }
      var ctx = typeof liffObj.getContext === 'function' ? (liffObj.getContext() || {}) : {};
      var typ = ctx.type || '';
      if (!CHAT_CTX_OK[typ]) {
        console.info('[SD] 非聊天室開啟（context=' + typ + '），略過 sendMessages');
        toast('聊天室紀錄未送出（請從聊天室選單開啟）');
        return { skipped: 'bad_context' };
      }
      var granted = await hasChatWritePermission();
      if (!granted) {
        console.warn('[SD] 未授權 chat_message.write，略過 sendMessages');
        toast('聊天室紀錄未送出（未授權傳訊息）');
        return { skipped: 'no_permission' };
      }
      var msgs = [pack.flex].concat((pack.extra || []).filter(Boolean)).slice(0, 5); // LINE 一次最多 5 則
      if (typeof liffObj.sendMessages !== 'function') {
        console.warn('[SD] 此環境不支援 sendMessages');
        return { skipped: 'unsupported' };
      }
      try {
        await liffObj.sendMessages(msgs);
        return { sent: 'flex', count: msgs.length };
      } catch (firstErr) {
        console.warn('[SD] 第一次送出失敗', firstErr);
        // 多則一起送失敗且不是權限問題（例如卡片內容被拒）：只送紀錄卡再試一次
        if (msgs.length > 1 && !/403|permission|forbidden|scope|auth/i.test(String((firstErr && (firstErr.code || firstErr.status)) || '') + ' ' + String((firstErr && firstErr.message) || ''))) {
          try {
            await liffObj.sendMessages([pack.flex]);
            return { sent: 'flex', count: 1, droppedExtra: true };
          } catch (singleErr) {
            console.warn('[SD] 只送紀錄卡也失敗', singleErr);
          }
        }
        // 舊授權沒有 chat_message.write：要求重新授權後再試一次
        try {
          if (liffObj.permission && typeof liffObj.permission.requestAll === 'function') {
            await liffObj.permission.requestAll();
          }
          await liffObj.sendMessages(msgs);
          return { sent: 'flex', count: msgs.length };
        } catch (retryErr) {
          console.warn('[SD] 重新授權後仍失敗', retryErr);
          var code = String((retryErr && (retryErr.code || retryErr.status)) || '');
          var msg = String((retryErr && retryErr.message) || retryErr || '');
          if (/403|permission|forbidden|scope|auth/i.test(code + ' ' + msg)) {
            try { sessionStorage.setItem('sd_relogin', '1'); } catch (e) {}
            if (!global.__sdRelogged && typeof liffObj.logout === 'function') {
              global.__sdRelogged = true;
              toast('需要重新授權，請按「許可」。這筆已存檔，不用重填');
              setTimeout(function () { try { liffObj.logout(); liffObj.login({ redirectUri: location.href }); } catch (e) {} }, 1500);
              return { skipped: 'relogin' };
            }
          }
          toast('聊天室紀錄未送出（' + (code || '') + ' ' + msg.slice(0, 60) + '）');
          return { skipped: 'send_failed', code: code, msg: msg };
        }
      }
    } catch (err) {
      console.warn('[SD] sendMessages 發生錯誤', err);
      try { toast('聊天室紀錄未送出'); } catch (ignore) {}
      return { skipped: 'error' };
    }
  }

  /** overview：{ visits, me, date } → 一起送「今日回報總覽」卡 */
  async function postVisitToChat(rec, isUpdate, overview) {
    var pack = packMessages(visitFlexMessage(rec, isUpdate), visitPlainText(rec, isUpdate));
    if (overview && overview.visits) {
      try { pack.extra = [todayOverviewFlex(overview.visits, overview.me, overview.date, rec && rec.visitId)]; }
      catch (e) { console.warn('[SD] 今日總覽卡建立失敗', e); }
    }
    return postChatRecord(pack);
  }

  /* ---------- 今日回報總覽（只放自己的紀錄；不含任何主管專用欄位） ---------- */
  var OVERVIEW_MAX_ROWS = 15;
  var HEAT_COLOR = { A: '#FF5A66', B: '#F5C15A', C: '#9AA0A6', D: '#6B6B70' };

  function overviewStat(label, value, color) {
    return {
      type: 'box', layout: 'vertical', flex: 1, paddingAll: '8px', cornerRadius: '6px', backgroundColor: '#1A1A1C',
      contents: [
        { type: 'text', text: String(value), size: 'xl', weight: 'bold', color: color || '#FFFFFF', align: 'center' },
        { type: 'text', text: label, size: 'xxs', color: '#999999', align: 'center' }
      ]
    };
  }

  function overviewRow(v, isNew) {
    var heat = String(v.heat || '').trim();
    var time = shortTime(v.createdAt) || '—';
    var mid = [
      { type: 'text', text: clipText(v.customerName || '（未填稱呼）', 14) + (isNew ? '　NEW' : ''), size: 'sm', color: '#FFFFFF', weight: 'bold', wrap: false },
      { type: 'text', text: clipText(v.carModel || '—', 22), size: 'xxs', color: '#AAAAAA', wrap: false }
    ];
    if (cleanNote(v)) {
      mid.push({ type: 'text', text: '📝 有備註', size: 'xxs', color: '#F5C15A', weight: 'bold', margin: 'xs' });
    }
    return {
      type: 'box', layout: 'horizontal', spacing: 'sm', margin: 'md',
      contents: [
        { type: 'text', text: time, size: 'xs', color: isNew ? '#FF5A66' : '#888888', flex: 2, gravity: 'top' },
        {
          type: 'box', layout: 'vertical', flex: 6,
          contents: mid
        },
        {
          type: 'box', layout: 'vertical', flex: 3,
          contents: [
            { type: 'text', text: heat ? heatLabel(heat) : '—', size: 'xs', weight: 'bold', color: HEAT_COLOR[heat] || '#CCCCCC', align: 'end' },
            { type: 'text', text: clipText(resultText(v) || '—', 10), size: 'xxs', color: '#DDDDDD', align: 'end' }
          ]
        }
      ]
    };
  }

  function todayOverviewFlex(visits, me, date, newId) {
    date = date || todayStr();
    var list = (visits || []).filter(function (v) {
      return v && v.visitDate === date && (!me || !me.staffId || v.staffId === me.staffId);
    }).slice().sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
    var heatN = { A: 0, B: 0, C: 0, D: 0 };
    var orders = 0, deals = 0;
    list.forEach(function (v) {
      var h = String(v.heat || '').trim();
      if (h in heatN) heatN[h] += 1;
      var f = flagsOf(v);
      if (f.ordered) orders += 1;
      if (f.dealt) deals += 1;
    });
    var rows = list.slice(0, OVERVIEW_MAX_ROWS).map(function (v) { return overviewRow(v, v.visitId === newId); });
    if (list.length > OVERVIEW_MAX_ROWS) {
      rows.push({ type: 'text', text: '…還有 ' + (list.length - OVERVIEW_MAX_ROWS) + ' 筆', size: 'xs', color: '#999999', margin: 'md', align: 'center' });
    }
    if (!rows.length) rows.push({ type: 'text', text: '今天還沒有看車紀錄。', size: 'sm', color: '#999999', margin: 'md' });
    var body = [
      {
        type: 'box', layout: 'horizontal', spacing: 'sm',
        contents: [overviewStat('今日帶看', list.length), overviewStat('下訂', orders, '#FF5A66'), overviewStat('成交', deals, '#FF5A66')]
      },
      {
        type: 'box', layout: 'horizontal', spacing: 'sm', margin: 'sm',
        contents: ['A', 'B', 'C', 'D'].map(function (k) {
          return {
            type: 'box', layout: 'vertical', flex: 1, paddingAll: '6px', cornerRadius: '6px', backgroundColor: '#141416',
            contents: [
              { type: 'text', text: String(heatN[k]), size: 'md', weight: 'bold', color: HEAT_COLOR[k], align: 'center' },
              { type: 'text', text: heatLabel(k), size: 'xxs', color: '#999999', align: 'center' }
            ]
          };
        })
      },
      { type: 'separator', color: '#333333', margin: 'lg' }
    ].concat(rows);
    var bubble = flexBubble('📋 今日回報總覽', body);
    bubble.size = 'mega';
    bubble.header.contents.splice(2, 0, {
      type: 'text', text: date + (me && me.name ? '　' + me.name : ''), size: 'xs', color: '#AAAAAA', margin: 'sm'
    });
    var todayId = (cfg.liffIds || {}).today;
    if (todayId) {
      bubble.styles.footer = { backgroundColor: '#0A0A0A' };
      bubble.footer = {
        type: 'box', layout: 'vertical', backgroundColor: '#0A0A0A', paddingAll: '12px', paddingTop: '0px',
        contents: [{
          type: 'button', style: 'primary', color: '#D7192A', height: 'sm',
          action: { type: 'uri', label: '開啟今日總結', uri: 'https://liff.line.me/' + todayId }
        }]
      };
    }
    return {
      type: 'flex',
      altText: clipText('今日回報總覽：' + list.length + ' 筆（下訂 ' + orders + '）', 400),
      contents: bubble
    };
  }

  /* ---------- 收車紀錄卡（不放「我們出價」，出價只留在系統裡） ---------- */
  function buyTitle(isUpdate) { return isUpdate ? '✅ 已更新收車' : '✅ 已回報收車'; }
  function buyRows(rec) {
    return [
      ['賣方客人', rec.sellerName],
      ['車款', rec.carModel],
      ['年份', rec.carYear],
      ['里程', rec.mileage !== '' && rec.mileage != null ? rec.mileage + ' 萬公里' : ''],
      ['備鑰', rec.spareKey],
      ['客人開價', rec.askPrice !== '' && rec.askPrice != null ? rec.askPrice + ' 萬' : ''],
      ['客戶來源', sourceDisplay(rec)],
      ['熱度', rec.heat ? heatLabel(rec.heat) : ''],
      ['結果', ['估車'].concat(flagList(rec)).join('、')],
      ['追蹤狀態', flagsOf(rec).followStatus],
      ['下次聯絡日', rec.nextContactDate],
      ['備註', clipNote(cleanNote(rec), 200)]
    ];
  }
  function buyPlainText(rec, isUpdate) {
    rec = rec || {};
    var lines = [buyTitle(isUpdate)];
    buyRows(rec).forEach(function (r) { if (r[1] && String(r[1]).trim()) lines.push(r[0] + '：' + String(r[1]).trim()); });
    if (rec.buyId) lines.push('紀錄編號：' + rec.buyId);
    return clipRaw(lines.join('\n'), 5000);
  }
  function buyFlexMessage(rec, isUpdate) {
    rec = rec || {};
    var rows = buyRows(rec).map(function (r) { return flexRow(r[0], r[1]); }).filter(Boolean);
    if (rec.buyId) {
      rows.push({ type: 'separator', color: '#333333', margin: 'md' });
      rows.push({ type: 'text', text: '紀錄編號　' + rec.buyId, size: 'xxs', color: '#888888', margin: 'md', wrap: true });
    }
    var bits = [rec.sellerName, rec.carModel].filter(function (x) { return x && String(x).trim(); });
    return {
      type: 'flex',
      altText: clipText((isUpdate ? '已更新收車' : '已回報收車') + (bits.length ? '：' + bits.join(' ') : ''), 400),
      contents: flexBubble(buyTitle(isUpdate), rows, '#2D7A34')
    };
  }
  async function postBuyToChat(rec, isUpdate) {
    return postChatRecord(packMessages(buyFlexMessage(rec, isUpdate), buyPlainText(rec, isUpdate)));
  }

  /** 今日總結頁「傳送到聊天室」用的黑紅總覽卡 */
  function todaySummaryShareFlex(data) {
    data = data || {};
    var date = data.date || todayStr();
    var rows = [
      flexRow('日期', date),
      flexRow('檢視範圍', data.scopeLabel),
      flexRow('今日看車', String(data.visitCount || 0) + ' 筆（成交 ' + (data.dealCount || 0) + '）'),
      flexRow('今日收車', String(data.buyCount || 0) + ' 筆'),
      flexRow('客戶備註', String(data.noteCount || 0) + ' 筆'),
      flexRow('工作日誌', String(data.journalCount || 0) + ' 筆')
    ].filter(Boolean);
    if ((data.pendingNotes || 0) + (data.pendingRemarks || 0) > 0) {
      rows.push({
        type: 'text',
        text: '待回覆：日誌' + (data.pendingNotes || 0) + '筆/備註' + (data.pendingRemarks || 0) + '筆',
        size: 'sm',
        weight: 'bold',
        color: '#FF5A66',
        wrap: true,
        margin: 'md'
      });
    }
    var q = data.scope === 'store' ? 'scope=store' : '';
    var uri = typeof todayLiffUrl === 'function' ? todayLiffUrl(q) : (LIFF_TODAY_URL + (q ? '?' + q : ''));
    return {
      type: 'flex',
      altText: clipText('今日總結 ' + date + '：看車 ' + (data.visitCount || 0) + ' 筆', 400),
      contents: flexNotifyBubble('📋 今日總結', rows, '點開查看明細／回覆', uri, '#D7192A')
    };
  }

  /**
   * 主動把一張 Flex 卡送到目前聊天室（今日總結按鈕用）。
   * 優先 liff.sendMessages；沒有權限或不在聊天室時改 shareTargetPicker。
   * 不關視窗、不拋錯，用 toast 說明結果。
   */
  async function sendFlexToChat(flexMsg, opts) {
    opts = opts || {};
    var okToast = opts.successToast || '已傳到聊天室';
    try {
      if (!flexMsg) return { skipped: 'empty' };
      if (MOCK) {
        console.info('[SD] mock：sendFlexToChat 原本會送出：');
        console.info(JSON.stringify(flexMsg, null, 2));
        global.__sdLastSent = [flexMsg];
        toast(okToast);
        return { sent: 'mock' };
      }
      try { await liffReady; } catch (e) {}
      var liffObj = global.liff;
      if (liffObj && typeof liffObj.isInClient === 'function' && liffObj.isInClient() && typeof liffObj.sendMessages === 'function') {
        var ctx = typeof liffObj.getContext === 'function' ? (liffObj.getContext() || {}) : {};
        var typ = ctx.type || '';
        if (CHAT_CTX_OK[typ]) {
          var granted = await hasChatWritePermission();
          if (granted) {
            try {
              await liffObj.sendMessages([flexMsg]);
              toast(okToast);
              return { sent: 'chat' };
            } catch (err) {
              console.warn('[SD] sendMessages 失敗，改試分享選擇器', err);
            }
          } else {
            console.warn('[SD] 未授權 chat_message.write，改試分享選擇器');
          }
        }
      }
      var canPick = false;
      try {
        canPick = !!(liffObj && typeof liffObj.isApiAvailable === 'function' && liffObj.isApiAvailable('shareTargetPicker'));
      } catch (e) {}
      if (canPick) {
        try {
          var res = await liffObj.shareTargetPicker([flexMsg], { isMultiple: true });
          if (res) { toast(okToast); return { sent: 'picker' }; }
          toast('已取消傳送');
          return { skipped: 'cancel' };
        } catch (err) {
          console.warn('[SD] shareTargetPicker 失敗', err);
          toast('卡片未能送出（' + String((err && (err.code || err.message)) || '').slice(0, 40) + '）');
          return { skipped: 'picker_error' };
        }
      }
      if (!liffObj || (typeof liffObj.isInClient === 'function' && !liffObj.isInClient())) {
        toast('請在 LINE 內開啟，才能傳到聊天室');
        return { skipped: 'not_in_client' };
      }
      toast('無法傳到聊天室：請從官方帳號選單開啟今日總結');
      return { skipped: 'unavailable' };
    } catch (err) {
      console.warn('[SD] sendFlexToChat 發生錯誤', err);
      try { toast('卡片未能送出，請稍後再試'); } catch (e) {}
      return { skipped: 'error' };
    }
  }

  async function postDailyNoteToChat(rec) {
    var pack = packMessages(noteFlexMessage(rec), notePlainText(rec));
    return postChatRecord(pack);
  }

  global.SD = {
    WORKBENCH: WB,
    setViewParams: function (p) { viewParams = p ? new URLSearchParams(p) : null; },
    setApiTimeout: function (ms) { API_TIMEOUT_MS = Number(ms) || 0; },
    apiTimeoutMs: function () { return API_TIMEOUT_MS; },
    wbCachePurge: wbCachePurge,
    roleTag: roleTag,
    cacheSub: function () { return CACHE_SUB; },
    pendingJournal: function (n) { return !!(n && String(n.note || '').trim()) && !String((n && n.managerReply) || '').trim(); },
    pendingRemark: function (r) { return !!cleanNote(r) && !String((r && r.managerReply) || '').trim(); },
    apiBatch: apiBatch,
    rawApi: api,
    start: start,
    isManagerRole: isManagerRole,
    canSeeFloor: canSeeFloor,
    el: el,
    svg: svg,
    ICO: ICO,
    topbar: topbar,
    pageHead: pageHead,
    setApp: setApp,
    bootScreen: bootScreen,
    skeleton: skeleton,
    loadingNote: loadingNote,
    swr: swr,
    errorScreen: errorScreen,
    toast: toast,
    todayStr: todayStr,
    monthStr: monthStr,
    shortTime: shortTime,
    nowStr: nowStr,
    ymLabel: ymLabel,
    shiftMonth: shiftMonth,
    pct: pct,
    vsText: vsText,
    isMock: function () { return MOCK; },
    closeWindow: closeWindow,
    postVisitToChat: postVisitToChat,
    postDailyNoteToChat: postDailyNoteToChat,
    todayOverviewFlex: todayOverviewFlex,
    todaySummaryShareFlex: todaySummaryShareFlex,
    sendFlexToChat: sendFlexToChat,
    shareFlex: shareFlex,
    stockLiffUrl: stockLiffUrl,
    newRequestId: newRequestId,
    chatReceiptLikely: chatReceiptLikely,
    submitMeta: submitMeta,
    HEAT_INFO: HEAT_INFO,
    splitSourceNote: splitSourceNote,
    joinSourceNote: joinSourceNote,
    sourceDisplay: sourceDisplay,
    cleanNote: cleanNote,
    visitNoteBlock: visitNoteBlock,
    replyBadge: replyBadge,
    replyThread: replyThread,
    managerReplySection: managerReplySection,
    managerVisitNotifyFlex: managerVisitNotifyFlex,
    managerBuyNotifyFlex: managerBuyNotifyFlex,
    managerDailyNoteNotifyFlex: managerDailyNoteNotifyFlex,
    staffReplyNotifyFlex: staffReplyNotifyFlex,
    renderFlexMessageHtml: renderFlexMessageHtml,
    lineChatPreviewHtml: lineChatPreviewHtml,
    LIFF_TODAY_URL: LIFF_TODAY_URL,
    mapLegacySource: mapLegacySource,
    mergeSourceCounts: mergeSourceCounts,
    heatLabel: heatLabel,
    visitFlexMessage: visitFlexMessage,
    noteFlexMessage: noteFlexMessage,
    buyFlexMessage: buyFlexMessage,
    postBuyToChat: postBuyToChat,
    flagsOf: flagsOf,
    flagList: flagList,
    resultText: resultText,
    legacyResult: legacyResult,
    FOLLOW_STATES: FOLLOW_STATES,
    qp: qp,
    initialKind: initialKind,
    isUpdatingError: isUpdatingError,
    updatingCard: updatingCard,
    kindSwitch: kindSwitch,
    setKindTheme: setKindTheme,
    spareKeyText: spareKeyText
  };
})(window);

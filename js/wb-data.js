/* SD上達_業務系統｜v8 工作台資料層（只在 /app/ 載入；舊頁面不使用）
 * - 開啟時一次合併請求：me＋todaySummary＋listToday＋buyToday＋monthStats（後端 BATCH_READ 已支援）
 * - 讀取請求記在記憶體（同一個請求 90 秒內不重打；進行中的請求共用），切頁不重打
 * - 寫入成功後用回傳的那筆資料直接更新記憶體裡的今日清單／今日統計／本月成績，不再多打 listToday
 * - 快取鍵由 app.js 決定：LINE 使用者＋角色＋資料名 */
(function (global) {
  var SD = global.SD;
  var READ = { me: 1, options: 1, listToday: 1, todaySummary: 1, listDailyNotesRange: 1, listMyShifts: 1, listShiftsByDate: 1, listVisitsRange: 1, listBuysRange: 1, monthStats: 1, inventory: 1, buyToday: 1, buyMonth: 1, locateRecord: 1, listStaffMessages: 1 };
  var NO_BUMP = { sendStaffMessage: 1, markStaffMessagesRead: 1 }; // 主管留言：不影響其他頁，不必讓別頁重畫
  var TTL = { inventory: 300000, options: 600000 };
  var DEFAULT_TTL = 90000;
  var memo = {};      // key → { ts, action, payload, data }
  var inflight = {};  // key → Promise
  var listeners = [];
  var me = null;
  var version = 0;    // 每次寫入成功 +1，工作台用來判斷背景頁要不要用新資料重畫

  function clone(d) { return d == null ? d : JSON.parse(JSON.stringify(d)); }
  function norm(payload) {
    var out = {};
    Object.keys(payload || {}).sort().forEach(function (k) {
      if (k === 'action' || k === 'idToken') return;
      var v = payload[k];
      if (v === '' || v == null) return;
      out[k] = v;
    });
    return out;
  }
  function keyOf(action, payload) { return action + '|' + JSON.stringify(norm(payload)); }
  function ttlOf(action) { return TTL[action] || DEFAULT_TTL; }
  function emit(what) { listeners.slice().forEach(function (fn) { try { fn(what); } catch (e) { console.error(e); } }); }

  function remember(action, payload, data) {
    memo[keyOf(action, payload)] = { ts: Date.now(), action: action, payload: norm(payload), data: data };
  }
  function fresh(action, payload) {
    var m = memo[keyOf(action, payload)];
    return m && Date.now() - m.ts < ttlOf(action) ? m : null;
  }
  /** 只看記憶體，不發請求（首頁用） */
  function peek(action, payload) {
    var m = memo[keyOf(action, payload)];
    return m ? clone(m.data) : null;
  }

  function track(k, p) {
    inflight[k] = p;
    p.then(function () { if (inflight[k] === p) delete inflight[k]; }, function () { if (inflight[k] === p) delete inflight[k]; });
    return p;
  }

  function api(action, payload) {
    payload = payload || {};
    if (READ[action]) {
      var k = keyOf(action, payload);
      var hit = fresh(action, payload);
      if (hit) return Promise.resolve(clone(hit.data));
      if (inflight[k]) return inflight[k].then(clone);
      var p = track(k, SD.rawApi(action, payload).then(function (d) { remember(action, payload, d); return d; }));
      return p.then(clone);
    }
    if (action === 'batch') return batch(payload.calls || []);
    return SD.rawApi(action, payload).then(function (res) {
      if (!NO_BUMP[action]) version++;
      try { afterWrite(action, payload, res); } catch (e) { console.warn('[wb] 局部更新失敗，改為重新讀取', e); memo = {}; }
      emit({ type: 'write', action: action });
      return res;
    });
  }

  /** 合併請求：記憶體有的直接用，進行中的共用，其餘一次送出。回傳陣列（資料或 Error），與 SD.apiBatch 相同。 */
  function batch(calls) {
    var slots = [];
    var miss = [];
    calls.forEach(function (c, i) {
      var payload = Object.assign({}, c); delete payload.action;
      var k = keyOf(c.action, payload);
      var hit = READ[c.action] ? fresh(c.action, payload) : null;
      if (hit) { slots[i] = Promise.resolve(clone(hit.data)); return; }
      if (READ[c.action] && inflight[k]) { slots[i] = inflight[k].then(clone, function (e) { return e; }); return; }
      miss.push({ i: i, c: c, k: k, payload: payload });
    });
    if (miss.length) {
      var all = SD.apiBatch(miss.map(function (m) { return m.c; }));
      miss.forEach(function (m, j) {
        var one = all.then(function (res) {
          var d = res[j];
          if (d instanceof Error) throw d;
          if (READ[m.c.action]) remember(m.c.action, m.payload, d);
          return d;
        });
        if (READ[m.c.action]) track(m.k, one);
        slots[m.i] = one.then(clone, function (e) { return e; });
      });
    }
    return Promise.all(slots);
  }

  /** 開啟時的合併請求。回傳 me 的 Promise（給 SD.start 用）；其餘結果進記憶體與本機快取。 */
  var lastBoot = null;
  function boot(today, month) {
    var calls = [
      { action: 'me' },
      { action: 'todaySummary', date: today },
      { action: 'listToday', date: today },
      { action: 'buyToday', date: today },
      { action: 'monthStats', month: month }
    ];
    var p = batch(calls);
    lastBoot = p.then(function (res) {
      if (!(res[0] instanceof Error)) me = res[0];
      emit({ type: 'boot', errors: res.filter(function (r) { return r instanceof Error; }) });
      return res;
    }, function (err) { emit({ type: 'boot', fatal: err }); throw err; });
    return p.then(function (res) { if (res[0] instanceof Error) throw res[0]; return res[0]; });
  }
  /** 首頁「重試」：重新拿今日／本月（不含 me） */
  function reloadToday(today, month) {
    [['todaySummary', { date: today }], ['listToday', { date: today }], ['buyToday', { date: today }], ['monthStats', { month: month }]].forEach(function (x) {
      delete memo[keyOf(x[0], x[1])];
    });
    var p = batch([
      { action: 'todaySummary', date: today },
      { action: 'listToday', date: today },
      { action: 'buyToday', date: today },
      { action: 'monthStats', month: month }
    ]);
    return p.then(function (res) { emit({ type: 'boot', errors: res.filter(function (r) { return r instanceof Error; }) }); return res; },
      function (err) { emit({ type: 'boot', fatal: err }); throw err; });
  }

  /** 和 SD.swr 相同，但走工作台的記憶體與快取 */
  function swrFor(ctx) {
    return function (name, action, payload, onData) {
      var cached = ctx.cacheGet(name, 3 * 86400 * 1000);
      var hadCache = cached != null;
      if (hadCache) { try { onData(cached, true); } catch (e) { console.error(e); } }
      var p = (typeof action === 'function' ? action() : api(action, payload)).then(function (d) {
        ctx.cacheSet(name, d);
        if (!hadCache || JSON.stringify(d) !== JSON.stringify(cached)) onData(d, false);
        return d;
      });
      return { cached: hadCache, promise: p };
    };
  }

  /* ---------- 寫入後局部更新 ---------- */
  function isMgr() { return !!(me && SD.isManagerRole(me.role)); }
  function flags(r) { return SD.flagsOf(r || {}); }
  function bump(obj, key, d) { if (!obj) return; obj[key] = (Number(obj[key]) || 0) + d; if (obj[key] < 0) obj[key] = 0; }
  function addRec(stats, r, sign, countKey) {
    if (!stats || !r) return;
    var f = flags(r);
    bump(stats, countKey, sign);
    if (f.ordered) bump(stats, 'orderCount', sign);
    if (f.dealt) bump(stats, 'dealCount', sign);
    if (f.cancelled) bump(stats, 'cancelCount', sign);
    if (stats.resultCounts) {
      if (f.ordered) bump(stats.resultCounts, '下訂', sign);
      if (f.dealt) bump(stats.resultCounts, '成交', sign);
      if (f.cancelled) bump(stats.resultCounts, '退訂', sign);
    }
    if (stats.followCounts && f.followStatus) bump(stats.followCounts, f.followStatus, sign);
    if (stats.sourceCounts && r.customerSource) bump(stats.sourceCounts, r.customerSource, sign);
    var n = Number(stats[countKey]) || 0;
    if ('orderRate' in stats) stats.orderRate = n ? Math.round((stats.orderCount || 0) / n * 10000) / 10000 : 0;
    if ('dealRate' in stats) stats.dealRate = n ? Math.round((stats.dealCount || 0) / n * 10000) / 10000 : 0;
    if (stats.vsPrevious && sign) {
      bump2(stats.vsPrevious, countKey === 'appraisalCount' ? 'visitCount' : countKey, sign);
      if (f.ordered) bump2(stats.vsPrevious, 'orderCount', sign);
      if (f.dealt) bump2(stats.vsPrevious, 'dealCount', sign);
      if (f.cancelled) bump2(stats.vsPrevious, 'cancelCount', sign);
    }
    var g = stats.goal;
    if (g && g.set) {
      if (g.visitGoal) g.visitProgress = Math.round(n / g.visitGoal * 10000) / 10000;
      if (g.orderGoal) g.orderProgress = Math.round((stats.orderCount || 0) / g.orderGoal * 10000) / 10000;
      if (g.dealGoal) g.dealProgress = Math.round((stats.dealCount || 0) / g.dealGoal * 10000) / 10000;
    }
  }
  function bump2(obj, key, d) { obj[key] = (Number(obj[key]) || 0) + d; }
  function upsertList(list, rec, idKey, include) {
    var out = (list || []).filter(function (x) { return x[idKey] !== rec[idKey]; });
    if (include) out.unshift(rec);
    return out;
  }
  function findOld(idKey, id, listKeys) {
    var found = null;
    Object.keys(memo).forEach(function (k) {
      if (found) return;
      var d = memo[k].data;
      if (!d) return;
      listKeys.forEach(function (lk) {
        if (found || !Array.isArray(d[lk])) return;
        d[lk].forEach(function (x) { if (!found && x && x[idKey] === id) found = clone(x); });
      });
    });
    return found;
  }
  function scopeOk(payload, staffId) {
    // 業務：後端只回自己的；主管：沒指定 staffId＝全店
    if (payload.staffId) return payload.staffId === staffId;
    if (!isMgr()) return me ? me.staffId === staffId : true;
    return true;
  }
  function dropKeys(action) { Object.keys(memo).forEach(function (k) { if (memo[k].action === action) delete memo[k]; }); }

  function patchVisitOrBuy(isBuy, rec, isCreate) {
    var idKey = isBuy ? 'buyId' : 'visitId';
    var dateKey = isBuy ? 'buyDate' : 'visitDate';
    var listKey = isBuy ? 'records' : 'visits';
    var countKey = isBuy ? 'appraisalCount' : 'visitCount';
    var old = isCreate ? null : findOld(idKey, rec[idKey], isBuy ? ['records', 'followUps'] : ['visits', 'followUps']);
    var unknownOld = !isCreate && !old;
    Object.keys(memo).forEach(function (k) {
      var m = memo[k], p = m.payload, d = m.data;
      if (!d) return;
      var listAction = isBuy ? 'buyToday' : 'listToday';
      if (m.action === listAction || (isBuy && m.action === 'buyToday') || (!isBuy && m.action === 'todaySummary')) {
        var date = p.date;
        if (!date) return;
        var visibleNew = rec[dateKey] === date && scopeOk(p, rec.staffId);
        var visibleOld = !!old && old[dateKey] === date && scopeOk(p, old.staffId);
        if (m.action === listAction) {
          d[listKey] = upsertList(d[listKey], rec, idKey, visibleNew);
          if (visibleNew && Array.isArray(d.unreported)) d.unreported = d.unreported.filter(function (s) { return s.staffId !== rec.staffId; });
        }
        if (m.action === 'todaySummary' || m.action === 'buyToday') {
          if (unknownOld) { delete memo[k]; return; }
          if (visibleOld) addRec(d, old, -1, countKey);
          if (visibleNew) addRec(d, rec, +1, countKey);
          if (Array.isArray(d.followUps)) d.followUps = upsertList(d.followUps, rec, idKey, rec.nextContactDate === date && scopeOk(p, rec.staffId));
          if (visibleNew && Array.isArray(d.unreported)) d.unreported = d.unreported.filter(function (s) { return s.staffId !== rec.staffId; });
        }
        m.ts = Date.now();
        return;
      }
      if (m.action === (isBuy ? 'buyMonth' : 'monthStats')) {
        if (unknownOld) { delete memo[k]; return; }
        var month = p.month || '';
        var inNew = String(rec[dateKey] || '').slice(0, 7) === month;
        var inOld = !!old && String(old[dateKey] || '').slice(0, 7) === month;
        var mk = 'visitCount';
        var apply = function (stats, r, sign) { addRec(stats, r, sign, mk); };
        if (d.scope === 'self') {
          if (d.staffId && d.staffId !== rec.staffId) return;
          if (inOld) apply(d.stats, old, -1);
          if (inNew) apply(d.stats, rec, +1);
        } else {
          if (inOld) { apply(d.stats, old, -1); if (d.storeTotals) apply(d.storeTotals, old, -1); }
          if (inNew) { apply(d.stats, rec, +1); if (d.storeTotals) apply(d.storeTotals, rec, +1); }
          (d.staffTable || []).forEach(function (row) {
            if (inOld && row.staffId === old.staffId) apply(row.stats, old, -1);
            if (inNew && row.staffId === rec.staffId) apply(row.stats, rec, +1);
          });
        }
        m.ts = Date.now();
      }
    });
    dropKeys(isBuy ? 'listBuysRange' : 'listVisitsRange');
  }

  function patchNote(rec) {
    Object.keys(memo).forEach(function (k) {
      var m = memo[k], p = m.payload, d = m.data;
      if (m.action === 'todaySummary' && d && p.date === rec.date) {
        var storeView = isMgr() && !p.staffId;
        if (storeView || scopeOk(p, rec.staffId)) {
          d.dailyNotes = [clone(rec)].concat(d.dailyNotes || []);
          if (!storeView) { d.dailyNote = rec.note; d.dailyNoteMeta = clone(rec); }
          m.ts = Date.now();
        }
      }
    });
    dropKeys('listDailyNotesRange');
  }

  function patchReply(action, payload, res) {
    var at = (res && res.managerReplyAt) || '';
    var by = (res && res.managerReplyBy) || (me && me.name) || '';
    function match(x) {
      if (!x) return false;
      if (action === 'replyVisitNote') return x.visitId === payload.visitId;
      if (action === 'replyBuyNote') return x.buyId === payload.buyId;
      return x.staffId === payload.staffId && x.date === payload.date && (!payload.createdAt || String(x.createdAt || '') === String(payload.createdAt));
    }
    Object.keys(memo).forEach(function (k) {
      var d = memo[k].data;
      if (!d) return;
      ['visits', 'records', 'followUps', 'dailyNotes', 'notes'].forEach(function (lk) {
        (Array.isArray(d[lk]) ? d[lk] : []).forEach(function (x) {
          if (match(x)) { x.managerReply = payload.reply; x.managerReplyBy = by; x.managerReplyAt = at; }
        });
      });
      if (memo[k].action === 'listDailyNotesRange' && action === 'replyDailyNote') delete memo[k]; // 待回覆數要重算
    });
  }

  function afterWrite(action, payload, res) {
    if (res && res.duplicate) { /* 重複送出：既有那筆，仍更新畫面 */ }
    if (action === 'createVisit' || action === 'updateVisit') { if (res && res.visitId) patchVisitOrBuy(false, res, action === 'createVisit' && !res.duplicate); return; }
    if (action === 'createBuy' || action === 'updateBuy') { if (res && res.buyId) patchVisitOrBuy(true, res, action === 'createBuy' && !res.duplicate); return; }
    if (action === 'saveDailyNote') { if (res && res.date) patchNote(res); return; }
    if (action === 'replyVisitNote' || action === 'replyBuyNote' || action === 'replyDailyNote') { patchReply(action, payload, res); return; }
    if (action === 'bind' || action === 'register') return;
    if (NO_BUMP[action]) { dropKeys('listStaffMessages'); return; }
    memo = {}; // 不認得的寫入：全部重新讀
  }

  SD.WbData = {
    api: api,
    batch: batch,
    boot: boot,
    reloadToday: reloadToday,
    peek: peek,
    swrFor: swrFor,
    setMe: function (m) { me = m; },
    onChange: function (fn) { listeners.push(fn); },
    clear: function () { memo = {}; inflight = {}; },
    lastBoot: function () { return lastBoot; },
    version: function () { return version; },
    _memo: function () { return memo; }
  };
})(window);

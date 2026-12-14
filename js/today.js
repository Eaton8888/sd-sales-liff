/* 今日總結 */
(function () {
  var el = SD.el;

  function badge(kind, value) {
    return el('span', { class: 'badge badge-' + kind + '-' + value, text: (kind === 'heat' ? '熱度 ' : '') + value });
  }

  function recOpen(replyOpen, kind, rec) {
    if (!replyOpen) return false;
    if (replyOpen.kind !== kind) return false;
    if (kind === 'visit') return replyOpen.id === rec.visitId;
    if (kind === 'buy') return replyOpen.id === rec.buyId;
    if (kind === 'note') {
      if (replyOpen.id !== rec.staffId || replyOpen.date !== rec.date) return false;
      if (replyOpen.createdAt) return String(replyOpen.createdAt) === String(rec.createdAt || '');
      return true;
    }
    return false;
  }

  function visitCard(v, showStaff, opts) {
    opts = opts || {};
    var hasNote = !!SD.cleanNote(v);
    var focusId = 'focus-visit-' + v.visitId;
    var cls = 'visit' + (opts.highlight ? ' is-focus' : '');
    return el('article', { class: cls, id: focusId, 'data-focus': 'visit:' + v.visitId },
      el('div', { class: 'visit-top' },
        el('div', {},
          el('div', { class: 'visit-id', text: v.visitId + (v.createdAt ? '　' + SD.shortTime(v.createdAt) : '') }),
          el('div', { class: 'visit-name', text: v.customerName || '（未填稱呼）' })
        ),
        hasNote ? SD.replyBadge(v, true) : null
      ),
      el('div', { class: 'visit-meta', text: [showStaff ? v.staffName : '', v.carModel, v.carPlate, SD.spareKeyText(v), v.customerPhone].filter(Boolean).join(' ｜ ') }),
      v.nextContactDate ? el('div', { class: 'visit-meta', text: '下次聯絡：' + v.nextContactDate }) : null,
      el('div', { class: 'visit-tags' },
        v.customerSource ? el('span', { class: 'badge', text: SD.sourceDisplay(v) }) : null,
        v.heat ? badge('heat', v.heat) : null,
        SD.flagList(v).map(function (r) { return badge('result', r); }),
        SD.flagsOf(v).followStatus ? badge('result', SD.flagsOf(v).followStatus) : null
      ),
      SD.managerReplySection(v, {
        kind: 'visit',
        isMgr: opts.isMgr,
        includeNote: true,
        open: recOpen(opts.replyOpen, 'visit', v),
        inputId: 'reply-visit',
        onOpen: opts.onOpen,
        onSubmit: opts.onSubmit,
        onCancel: opts.onCancel
      })
    );
  }

  function journalCard(n, opts) {
    opts = opts || {};
    var has = !!(n && String(n.note || '').trim());
    var focusKey = String(n.staffId || '') + '-' + String(n.createdAt || '').replace(/[\s:]/g, '');
    var focusId = 'focus-note-' + focusKey;
    var cls = 'card note-card' + (opts.highlight ? ' is-focus' : '');
    return el('div', { class: cls, id: focusId, 'data-focus': 'note:' + focusKey },
      el('div', { class: 'note-head' },
        el('div', {},
          el('span', { class: 'note-who', text: n.staffName }),
          el('span', { class: 'note-time', text: SD.shortTime(n.createdAt) })
        ),
        has ? SD.replyBadge(n, true) : null
      ),
      el('div', { class: 'note-text', text: n.note }),
      SD.managerReplySection(n, {
        kind: 'note',
        isMgr: opts.isMgr,
        hasNote: has,
        open: recOpen(opts.replyOpen, 'note', n),
        inputId: 'reply-note',
        onOpen: opts.onOpen,
        onSubmit: opts.onSubmit,
        onCancel: opts.onCancel
      })
    );
  }

  function bars(map) {
    var keys = Object.keys(map || {}).filter(function (k) { return map[k] > 0; });
    var max = 1;
    keys.forEach(function (k) { if (map[k] > max) max = map[k]; });
    if (!keys.length) return el('div', { class: 'empty', text: '尚無資料' });
    return el('div', {}, keys.map(function (k) {
      return el('div', { class: 'bar-row' },
        el('div', { class: 'bar-lab', text: k }),
        el('div', { class: 'bar-track' }, el('div', { class: 'bar-fill', style: { width: (map[k] / max * 100) + '%' } })),
        el('div', { class: 'bar-n', text: String(map[k]) })
      );
    }));
  }

  function addDaysYmd(s, n) {
    var p = String(s || '').split('-');
    var dt = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n));
    return dt.getUTCFullYear() + '-' + ('0' + (dt.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + dt.getUTCDate()).slice(-2);
  }
  function mdLabel(s) {
    var p = String(s || '').split('-');
    if (p.length < 3) return s || '';
    return Number(p[1]) + '/' + Number(p[2]);
  }
  function weekdayLabel(s) {
    var names = ['日', '一', '二', '三', '四', '五', '六'];
    var p = String(s || '').split('-');
    var dt = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
    if (isNaN(dt.getTime())) return '';
    return '週' + names[dt.getUTCDay()];
  }
  function weekBounds(anchor, today) {
    var src = anchor || today;
    var p = String(src).split('-');
    var dt = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
    var monOff = (dt.getUTCDay() + 6) % 7;
    var monday = addDaysYmd(src, -monOff);
    var sunday = addDaysYmd(monday, 6);
    var toDate = sunday > today ? today : sunday;
    if (toDate < monday) toDate = monday;
    return { monday: monday, sunday: sunday, fromDate: monday, toDate: toDate };
  }
  function weekLabel(fromDate, toDate) {
    return mdLabel(fromDate) + '～' + mdLabel(toDate);
  }
  /** v7.5「查一個月」：該月 1 日～月底（不超過今天，listDailyNotesRange 最長 31 天） */
  function monthBoundsOf(anchor, today) {
    var ym = String(anchor || today).slice(0, 7);
    var p = ym.split('-');
    var last = new Date(Date.UTC(Number(p[0]), Number(p[1]), 0)).getUTCDate();
    var end = ym + '-' + ('0' + last).slice(-2);
    var toDate = end > today ? today : end;
    return { monday: ym + '-01', sunday: end, fromDate: ym + '-01', toDate: toDate, month: ym };
  }
  function monthLabelOf(ym) {
    var p = String(ym || '').split('-');
    return p[0] + '年' + Number(p[1]) + '月';
  }

  /** 舊後端（v2）只有 resultCounts：換算成 下訂／成交／退訂 與 追蹤狀態 */
  function countsOf(summary) {
    var rc = summary.resultCounts || {};
    var follow = summary.followCounts;
    if (!follow) {
      follow = {};
      SD.FOLLOW_STATES.forEach(function (k) { if (rc[k]) follow[k] = rc[k]; });
    }
    return {
      order: summary.orderCount != null ? summary.orderCount : (rc['下訂'] || 0),
      deal: summary.dealCount != null ? summary.dealCount : (rc['成交'] || 0),
      cancel: summary.cancelCount != null ? summary.cancelCount : (rc['退訂'] || 0),
      follow: follow
    };
  }

  function stat(label, n) {
    return el('div', { class: 'stat' },
      el('div', { class: 'stat-label', text: label }),
      el('div', { class: 'stat-num', text: String(n || 0) })
    );
  }

  function pendingRemark(rec) {
    return !!SD.cleanNote(rec) && !String((rec && rec.managerReply) || '').trim();
  }
  function hasRemark(rec) {
    return !!SD.cleanNote(rec);
  }
  function pendingJournal(n) {
    return !!(n && String(n.note || '').trim()) && !String((n && n.managerReply) || '').trim();
  }

  function cardPassesFilter(filterMode, rec, kind) {
    if (!filterMode) return true;
    if (kind === 'note') {
      var has = !!(rec && String(rec.note || '').trim());
      if (filterMode === 'notes') return has;
      if (filterMode === 'pending') return pendingJournal(rec);
      return true;
    }
    if (filterMode === 'notes') return hasRemark(rec);
    if (filterMode === 'pending') return pendingRemark(rec);
    return true;
  }

  /** 本頁網址：保留模擬模式等參數，換掉 view（其餘深層連結參數清掉）。 */
  function pageHref(set) {
    var q = new URLSearchParams(location.search);
    ['liff.state', 'view', 'tab', 'date', 'focus', 'id', 'staffId', 'scope', 'range', 'mode'].forEach(function (k) { q.delete(k); });
    Object.keys(set).forEach(function (k) { q.set(k, set[k]); });
    var qs = q.toString();
    return location.pathname + (qs ? '?' + qs : '');
  }

  function shiftEntry() {
    return SD.el('a', { class: 'shift-entry', href: pageHref({ view: 'shift' }) },
      SD.svg(SD.ICO.cal, 'ico'),
      SD.el('span', { text: '我的班表' }),
      SD.svg(SD.ICO.chevR, 'ico')
    );
  }

  /* v8：改成「畫在指定容器」的模組。舊頁面照舊由 SD.start 呼叫；工作台（/app/）用 SD.TodayPage.mount(ctx, opts)，
   * ctx.setApp 會把畫面畫進工作台自己的容器。 */
  async function mountTodayPage(ctx, mopts) {
      mopts = mopts || {};
      var setApp = ctx.setApp || SD.setApp;
      var me = ctx.me;
      // 班表：?view=shift（沿用今日總結的 LIFF，不需另外註冊）
      if (SD.qp('view') === 'shift' && SD.Shift) {
        return SD.Shift.mount(ctx, { back: pageHref({}) });
      }
      var isMgr = SD.isManagerRole(me.role);
      var kind = SD.initialKind();
      var buyData = null;
      var buyInbox = null;
      var buyUpdating = false;
      var scope = isMgr ? 'store' : 'self';
      var filterId = '';
      var filterMode = '';
      var scrollToFeed = false;
      var replyOpen = null;
      var summary = null;
      var visits = [];
      var note = '';
      var saving = false;
      var staffOptions = [];
      var viewDate = SD.qp('date') || ctx.today();
      if (viewDate > ctx.today()) viewDate = ctx.today();
      var deepFocus = SD.qp('focus') || '';
      var deepId = SD.qp('id') || '';
      var deepStaff = SD.qp('staffId') || '';
      var deepApplied = false;
      var deepLocateTried = false; // v7.7：沒帶日期的舊通知卡，只去後端查一次那筆紀錄的日期
      var myMsgs = null;           // v7.7：自己收到的主管留言（近 7 天）
      var myMsgsRequested = false;
      var mgrMsgs = null;          // v7.7：主管端 listStaffMessages 結果（近 30 天＋業務名單）
      var mgrMsgsFor = null;       // 上面那份是對哪個篩選（業務編號或 ''）抓的
      var mgrMsgsLoading = false;
      var composeOpen = false, composeStaff = '', composeText = '', composeSending = false, composeErr = '', composeNotice = '';
      var weekData = null;
      var weekError = null;
      var rangeMode = 'day';
      var pendingNoteReq = null; // v7.5：工作日誌送出識別碼
      var filterOpen = false;    // v8 精簡版：「篩選」面板是否展開
      if (SD.qp('filter') === 'pending' || SD.qp('filter') === 'notes') filterMode = SD.qp('filter');

      if (isMgr && SD.qp('scope') === 'store') { scope = 'store'; filterId = ''; }
      if (isMgr && SD.qp('scope') === 'self') { scope = 'self'; filterId = me.staffId; }
      if (deepFocus === 'buy' || SD.qp('mode') === 'buy') kind = 'buy';
      if (isMgr && (deepFocus === 'visit' || deepFocus === 'note' || deepFocus === 'buy')) {
        scope = SD.qp('scope') === 'self' ? 'self' : 'store';
        if (scope === 'store') filterId = '';
      }
      // v7.7：看車／收車的深層連結一律用「查一天」（舊的週／月模式不能蓋掉它）
      if (isMgr && scope === 'store' && (SD.qp('range') === 'week' || SD.qp('range') === 'month') && kind !== 'buy' && deepFocus !== 'buy' && deepFocus !== 'visit') {
        rangeMode = SD.qp('range');
      }
      if (deepFocus === 'visit' || deepFocus === 'buy' || deepFocus === 'message') rangeMode = 'day';
      if (deepFocus === 'message') { // 主管留言卡：開自己的今日總結，捲到那則留言
        scope = 'self'; filterId = isMgr ? me.staffId : ''; kind = 'sell'; viewDate = ctx.today();
      }
      function isRange() { return rangeMode === 'week' || rangeMode === 'month'; }
      function rangeBounds() {
        return rangeMode === 'month' ? monthBoundsOf(viewDate, ctx.today()) : weekBounds(viewDate, ctx.today());
      }
      function rangeWord() { return rangeMode === 'month' ? '本月' : '本週'; }
      function canComposeOn(date) { return isMgr || date === ctx.today(); } // 業務只能寫當天（後端也擋）

      var loading = false;
      var noteDirty = false;
      var seq = 0;
      function cacheName() {
        if (isRange()) {
          var wr = rangeBounds();
          return (rangeMode === 'month' ? 'monthnotes_' : 'weeknotes_') + wr.fromDate + '_' + wr.toDate + '_' + scope + '_' + (filterId || '');
        }
        return (kind === 'buy' ? 'buytoday_' : 'today_') + viewDate + '_' + scope + '_' + (filterId || '');
      }

      function apply(results) {
        summary = results[0];
        var list = results[1];
        visits = list.visits || [];
        if (results[2] && !(results[2] instanceof Error)) buyInbox = results[2];
        if (isMgr && scope === 'store' && !filterId) {
          var map = {};
          (list.visits || []).forEach(function (v) { map[v.staffId] = v.staffName; });
          (list.unreported || []).forEach(function (s) { map[s.staffId] = s.name; });
          staffOptions = Object.keys(map).sort().map(function (id) { return { staffId: id, name: map[id] }; });
        }
        if (!noteDirty) note = '';
      }

      function applyWeek(data) {
        weekData = data || null;
        weekError = null;
        if (isMgr && scope === 'store' && data && data.staffSummary && !filterId) {
          staffOptions = data.staffSummary.map(function (s) {
            return { staffId: s.staffId, name: s.staffName || s.staffId };
          });
        }
      }

      function syncUrl() {
        if (typeof ctx.setParams === 'function') { // 工作台：寫進 #journal?date=…&range=…
          ctx.setParams({ date: viewDate === ctx.today() ? '' : viewDate, range: isRange() ? rangeMode : '', mode: kind === 'buy' ? 'buy' : '' });
          return;
        }
        try {
          var u = new URL(location.href);
          u.searchParams.set('date', viewDate);
          if (isRange()) u.searchParams.set('range', rangeMode);
          else u.searchParams.delete('range');
          var qs = u.searchParams.toString();
          history.replaceState(null, '', u.pathname + (qs ? '?' + qs : '') + u.hash);
        } catch (e) {}
      }

      function setViewDate(next) {
        var today = ctx.today();
        next = String(next || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return;
        if (next > today) next = today;
        if (next === viewDate) {
          if (isRange()) { syncUrl(); refresh(); }
          return;
        }
        viewDate = next;
        syncUrl();
        refresh();
      }

      function shiftDay(n) {
        setViewDate(addDaysYmd(viewDate, n));
      }

      function shiftWeek(n) {
        var today = ctx.today();
        var cur = weekBounds(viewDate, today);
        var nextMonday = addDaysYmd(cur.monday, n * 7);
        var thisMon = weekBounds(today, today).monday;
        if (nextMonday > thisMon) return;
        setViewDate(nextMonday > today ? today : nextMonday);
      }

      function setRangeMode(mode) {
        if (mode === 'week' || mode === 'month') {
          if (!(isMgr && scope === 'store')) return;
          rangeMode = mode;
          kind = 'sell';
        } else {
          rangeMode = 'day';
        }
        syncUrl();
        refresh();
      }

      function weekErrorText(err) {
        if (!err) return '';
        if (err.code === 'UNKNOWN_ACTION' || /未知的操作/.test(String(err.message || ''))) {
          return '後端尚未更新（請先部署 v7.3 後再查一週）。可改回「查一天」查看單日日誌。';
        }
        return err.message || '無法載入' + rangeWord() + '工作日誌';
      }

      function shiftMonthNav(n) {
        var today = ctx.today();
        var ym = SD.shiftMonth(viewDate.slice(0, 7), n);
        if (ym > today.slice(0, 7)) return;
        setViewDate(ym === today.slice(0, 7) ? today : ym + '-01');
      }

      function dayNavRow() {
        var today = ctx.today();
        return el('div', { class: 'date-nav' },
          el('button', { class: 'btn btn-ghost', type: 'button', text: '前一天', onclick: function () { shiftDay(-1); } }),
          el('input', { class: 'input', type: 'date', value: viewDate, max: today, onchange: function (e) { setViewDate(e.target.value); } }),
          el('button', { class: 'btn btn-ghost', type: 'button', text: '後一天', disabled: viewDate >= today, onclick: function () { shiftDay(1); } })
        );
      }

      function dateNav() {
        if (!(isMgr && scope === 'store')) {
          // v7.5：業務（與主管的「個人」）也可選日期回看自己過去的回報與日誌；後端只回自己的
          var mine = [dayNavRow()];
          if (viewDate !== ctx.today()) {
            mine.push(el('button', { class: 'btn btn-ghost btn-block', type: 'button', style: { margin: '-6px 0 12px' }, text: '回到今天', onclick: function () { setViewDate(ctx.today()); } }));
          }
          return el('div', { class: 'range-panel self-date-nav' }, mine);
        }
        var today = ctx.today();
        var kids = [
          el('div', { class: 'tabs range-switch' },
            el('button', { class: 'tab' + (rangeMode === 'day' ? ' is-on' : ''), type: 'button', text: '查一天', onclick: function () { setRangeMode('day'); } }),
            el('button', { class: 'tab' + (rangeMode === 'week' ? ' is-on' : ''), type: 'button', text: '查一週', onclick: function () { setRangeMode('week'); } }),
            el('button', { class: 'tab' + (rangeMode === 'month' ? ' is-on' : ''), type: 'button', text: '查一個月', onclick: function () { setRangeMode('month'); } })
          )
        ];
        if (rangeMode === 'month') {
          var mb = monthBoundsOf(viewDate, today);
          kids.push(el('div', { class: 'date-nav' },
            el('button', { class: 'btn btn-ghost', type: 'button', text: '上個月', onclick: function () { shiftMonthNav(-1); } }),
            el('div', { class: 'week-range', text: monthLabelOf(mb.month) }),
            el('button', { class: 'btn btn-ghost', type: 'button', text: '下個月', disabled: mb.month >= today.slice(0, 7), onclick: function () { shiftMonthNav(1); } })
          ));
        } else if (rangeMode === 'day') {
          kids.push(el('div', { class: 'date-nav' },
            el('button', { class: 'btn btn-ghost', type: 'button', text: '前一天', onclick: function () { shiftDay(-1); } }),
            el('input', { class: 'input', type: 'date', value: viewDate, max: today, onchange: function (e) { setViewDate(e.target.value); } }),
            el('button', { class: 'btn btn-ghost', type: 'button', text: '後一天', disabled: viewDate >= today, onclick: function () { shiftDay(1); } })
          ));
        } else {
          var wr = weekBounds(viewDate, today);
          var atCur = wr.monday === weekBounds(today, today).monday;
          kids.push(el('div', { class: 'date-nav' },
            el('button', { class: 'btn btn-ghost', type: 'button', text: '上一週', onclick: function () { shiftWeek(-1); } }),
            el('div', { class: 'week-range', text: weekLabel(wr.fromDate, wr.toDate) }),
            el('button', { class: 'btn btn-ghost', type: 'button', text: '下一週', disabled: atCur, onclick: function () { shiftWeek(1); } })
          ));
          kids.push(el('div', { class: 'field' },
            el('label', { class: 'label', text: '選擇日期以切換週' }),
            el('input', { class: 'input', type: 'date', value: viewDate, max: today, onchange: function (e) { setViewDate(e.target.value); } })
          ));
        }
        return el('div', { class: 'range-panel' }, kids);
      }

      /* ---------- v7.7：深層連結定位（舊卡沒帶日期時） ---------- */
      function locateDeepRecord() {
        if (deepLocateTried || (deepFocus !== 'visit' && deepFocus !== 'buy') || !deepId) return;
        deepLocateTried = true;
        ctx.api('locateRecord', { kind: deepFocus, id: deepId }).then(function (r) {
          var d = r && r.date;
          if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d !== viewDate && d <= ctx.today()) {
            rangeMode = 'day';
            kind = deepFocus === 'buy' ? 'buy' : 'sell';
            viewDate = d;
            syncUrl();
            refresh(); // 換到那一天；畫完後 afterRender 會捲到並標出那一筆
          } else {
            deepApplied = true;
            ctx.toast('找不到這筆紀錄，可能已被刪除');
          }
        }, function (err) {
          deepApplied = true;
          ctx.toast(err && err.code === 'UNKNOWN_ACTION' ? '後端尚未更新，請手動選日期找這筆紀錄' : '找不到這筆紀錄');
        });
      }

      /* ---------- v7.7：主管留言（業務端：看自己收到的） ---------- */
      function msgWhen(m) {
        return mdLabel(m.date) + (m.createdAt ? ' ' + SD.shortTime(m.createdAt) : '');
      }
      function loadMyMsgs() {
        if (myMsgsRequested || scope !== 'self') return;
        myMsgsRequested = true;
        var payload = { days: 7 };
        if (isMgr) payload.staffId = me.staffId;
        ctx.api('listStaffMessages', payload).then(function (d) {
          var list = (d && d.messages) || [];
          list.forEach(function (m) { m.isNew = !m.readAt && m.staffId === me.staffId; });
          myMsgs = list;
          renderKeepFocus();
          if (d && d.unreadCount > 0) { // 顯示後標已讀（「新」標籤這次仍保留）
            ctx.api('markStaffMessagesRead', {}).catch(function () {});
          }
        }, function () { myMsgs = null; }); // 舊後端沒有這個 action：安靜略過
      }
      function myMsgSection() {
        if (scope !== 'self' || !myMsgs || !myMsgs.length) return null;
        if (viewDate !== ctx.today() && deepFocus !== 'message') return null;
        return el('div', { class: 'msg-section' },
          el('div', { class: 'section-title' }, el('span', { text: '主管留言' }), el('span', { class: 'count', text: myMsgs.length + ' 則' })),
          myMsgs.map(function (m) {
            return el('div', { class: 'card note-card msg-card' + (isHighlight('message', m) ? ' is-focus' : ''), id: 'focus-message-' + m.messageId, 'data-focus': 'message:' + m.messageId },
              el('div', { class: 'note-head' },
                el('div', {}, el('span', { class: 'note-who', text: (m.byName || '主管') + ' 留言' }), el('span', { class: 'note-time', text: msgWhen(m) })),
                m.isNew ? el('span', { class: 'msg-new', text: '新' }) : null
              ),
              el('div', { class: 'note-text', text: m.text })
            );
          })
        );
      }

      /* ---------- v7.7：主管留言（主管端：全店檢視留言給某位業務） ---------- */
      function ensureMgrMsgs() {
        if (!(isMgr && scope === 'store')) return;
        if (!composeOpen && !filterId) return;
        var key = filterId || '';
        if (mgrMsgsLoading || mgrMsgsFor === key) return;
        mgrMsgsLoading = true;
        var payload = { days: 30 };
        if (filterId) payload.staffId = filterId;
        ctx.api('listStaffMessages', payload).then(function (d) {
          mgrMsgs = d || { messages: [], staffList: [] };
          mgrMsgsFor = key; mgrMsgsLoading = false;
          renderKeepFocus();
        }, function (err) {
          mgrMsgs = { messages: [], staffList: null, error: err };
          mgrMsgsFor = key; mgrMsgsLoading = false;
          renderKeepFocus();
        });
      }
      function msgStaffChoices() {
        if (mgrMsgs && mgrMsgs.staffList) return mgrMsgs.staffList;
        return staffOptions.map(function (o) { return { staffId: o.staffId, name: o.name, bound: true }; });
      }
      function staffNameById(id) {
        var n = '';
        msgStaffChoices().forEach(function (o) { if (o.staffId === id) n = o.name; });
        staffOptions.forEach(function (o) { if (!n && o.staffId === id) n = o.name; });
        return n || id;
      }
      function openCompose() {
        composeOpen = true; composeErr = ''; composeNotice = '';
        if (!composeStaff) composeStaff = filterId || '';
        ensureMgrMsgs();
        renderKeepFocus();
        setTimeout(function () { var t = document.getElementById('msg-text'); if (t && t.focus) try { t.focus({ preventScroll: false }); } catch (e) {} }, 0);
      }
      function closeCompose() { composeOpen = false; composeErr = ''; renderKeepFocus(); }
      async function sendMsg() {
        var sid = composeStaff || filterId;
        var text = (composeText || '').trim();
        if (!sid) { composeErr = '請選擇要留言的業務'; renderKeepFocus(); return; }
        if (!text) { composeErr = '請填寫留言內容'; renderKeepFocus(); return; }
        composeSending = true; composeErr = ''; renderKeepFocus();
        try {
          var res = await ctx.api('sendStaffMessage', { staffId: sid, text: text });
          var who = (res && res.message && res.message.staffName) || staffNameById(sid);
          composeNotice = res && res.pushed ? '✅ 已留言給 ' + who + '，LINE 已通知他' : '✅ 已存檔給 ' + who + '。對方尚未綁定 LINE，已存檔，他打開系統時會看到';
          ctx.toast(res && res.pushed ? '已送出，LINE 已通知' : '對方尚未綁定 LINE，已存檔，他打開系統時會看到');
          composeText = ''; composeOpen = false;
          if (res && res.message && mgrMsgs && (mgrMsgsFor === '' || mgrMsgsFor === sid)) {
            mgrMsgs.messages = [res.message].concat(mgrMsgs.messages || []);
          }
        } catch (err) {
          composeErr = err && err.code === 'UNKNOWN_ACTION' ? '後端尚未更新（請先部署 v7.7）' : ((err && err.message) || '送出失敗，請稍後再試');
        } finally {
          composeSending = false;
          renderKeepFocus();
        }
      }
      function mgrMsgPanel() {
        if (!(isMgr && scope === 'store')) return null;
        var kids = [];
        var choices = msgStaffChoices();
        var target = composeStaff || filterId;
        var targetName = filterId ? staffNameById(filterId) : '';
        if (composeNotice) kids.push(el('p', { class: 'msg-notice', text: composeNotice }));
        if (!composeOpen) {
          kids.push(el('button', { class: 'btn btn-ghost btn-block msg-open', type: 'button', text: filterId ? '💬 留言給 ' + targetName : '💬 留言給業務（不用等他回報）', onclick: openCompose }));
        } else {
          var sel = el('select', { class: 'select', id: 'msg-staff', 'aria-label': '留言對象', onchange: function (e) { composeStaff = e.target.value; renderKeepFocus(); } });
          sel.appendChild(el('option', { value: '', text: '請選擇業務' }));
          choices.forEach(function (o) { sel.appendChild(el('option', { value: o.staffId, text: o.name + '（' + o.staffId + '）' + (o.bound === false ? '　未綁定 LINE' : '') })); });
          sel.value = target || '';
          var unbound = false;
          choices.forEach(function (o) { if (o.staffId === target && o.bound === false) unbound = true; });
          kids.push(el('div', { class: 'card msg-compose' },
            el('div', { class: 'field' }, el('label', { class: 'label', text: '留言給' }), sel),
            el('textarea', { class: 'textarea', id: 'msg-text', maxlength: '2000', placeholder: '想對這位業務說的話…（LINE 會通知他）', oninput: function (e) { composeText = e.target.value; } }, composeText || ''),
            unbound ? el('p', { class: 'check-hint', text: '對方尚未綁定 LINE：留言會存檔，他打開系統時會看到。' }) : null,
            composeErr ? el('div', { class: 'banner', style: { marginTop: '10px' }, text: composeErr }) : null,
            el('div', { class: 'reply-actions' },
              el('button', { class: 'btn btn-primary', type: 'button', id: 'msg-send', disabled: composeSending, text: composeSending ? '送出中…' : '送出留言', onclick: sendMsg }),
              el('button', { class: 'btn btn-ghost', type: 'button', disabled: composeSending, text: '取消', onclick: closeCompose })
            )
          ));
        }
        if (filterId && mgrMsgs && mgrMsgsFor === filterId && (mgrMsgs.messages || []).length) {
          kids.push(el('div', { class: 'section-title' }, el('span', { text: '已留給 ' + targetName + '（近 30 天）' }), el('span', { class: 'count', text: mgrMsgs.messages.length + ' 則' })));
          mgrMsgs.messages.forEach(function (m) {
            kids.push(el('div', { class: 'card note-card msg-card msg-sent' },
              el('div', { class: 'note-head' },
                el('div', {}, el('span', { class: 'note-who', text: m.byName || '主管' }), el('span', { class: 'note-time', text: msgWhen(m) })),
                el('span', { class: 'msg-read' + (m.readAt ? ' is-read' : ''), text: m.readAt ? '已讀' : '未讀' })
              ),
              el('div', { class: 'note-text', text: m.text })
            ));
          });
        }
        return el('div', { class: 'jr-msg' }, kids);
      }

      function replyHandlers() {
        return {
          isMgr: isMgr,
          replyOpen: replyOpen,
          onOpen: function (k, rec) {
            if (k === 'visit') replyOpen = { kind: 'visit', id: rec.visitId };
            else if (k === 'buy') replyOpen = { kind: 'buy', id: rec.buyId };
            else replyOpen = { kind: 'note', id: rec.staffId, date: rec.date, createdAt: rec.createdAt || '' };
            renderKeepFocus();
          },
          onSubmit: submitReply,
          onCancel: function () { replyOpen = null; renderKeepFocus(); }
        };
      }

      async function submitReply(k, rec) {
        var input = document.getElementById('reply-' + k);
        var text = ((input && input.value) || '').trim();
        if (!text) { ctx.toast('請填寫回覆內容'); return; }
        var action = 'replyVisitNote';
        var payload = { reply: text };
        if (k === 'visit') payload.visitId = rec.visitId;
        else if (k === 'buy') { action = 'replyBuyNote'; payload.buyId = rec.buyId; }
        else { action = 'replyDailyNote'; payload.date = rec.date || viewDate; payload.staffId = rec.staffId; payload.createdAt = rec.createdAt || ''; }
        try {
          await ctx.api(action, payload);
          replyOpen = null;
          ctx.toast('已儲存並通知業務');
          await refresh();
        } catch (err) {
          ctx.toast(err.message || '回覆失敗');
        }
      }

      async function fetchData() {
        if (isRange()) {
          var wr = rangeBounds();
          var weekPayload = { fromDate: wr.fromDate, toDate: wr.toDate };
          if (isMgr && scope === 'store' && filterId) weekPayload.staffId = filterId;
          return ctx.api('listDailyNotesRange', weekPayload);
        }
        var payload = { date: viewDate };
        if (isMgr && scope === 'self') payload.staffId = filterId || me.staffId;
        if (isMgr && scope === 'store' && filterId) payload.staffId = filterId;
        if (kind === 'buy') return ctx.api('buyToday', payload);
        var listPayload = { date: viewDate };
        if (payload.staffId) listPayload.staffId = payload.staffId;
        var calls = [Object.assign({ action: 'todaySummary' }, payload), Object.assign({ action: 'listToday' }, listPayload)];
        if (isMgr && scope === 'store' && !filterId) {
          calls.push({ action: 'buyToday', date: viewDate });
        }
        return ctx.batch(calls).then(function (r) {
          if (r[0] instanceof Error) throw r[0];
          if (r[1] instanceof Error) throw r[1];
          return r;
        });
      }

      function journalButtonLabel() {
        return '新增一筆工作日誌';
      }

      async function saveNote() {
        var text = (document.getElementById('daily-note') || {}).value || '';
        text = text.trim();
        var banner = document.getElementById('note-err');
        if (!text) {
          banner.textContent = '請填寫工作日誌。';
          banner.classList.remove('is-hidden');
          return;
        }
        banner.classList.add('is-hidden');
        var btn = document.getElementById('save-note');
        btn.disabled = true;
        btn.textContent = '儲存中…';
        try {
          if (!pendingNoteReq) pendingNoteReq = SD.newRequestId();
          var rec = await ctx.api('saveDailyNote', Object.assign({ date: isRange() ? ctx.today() : viewDate, note: text }, SD.submitMeta(pendingNoteReq)));
          pendingNoteReq = null;
          note = rec.note;
          noteDirty = false;
          ctx.toast('工作日誌已提交');
          note = '';
          if (summary) summary.dailyNote = '';
          try { await SD.postDailyNoteToChat(rec); } catch (chatErr) { console.warn(chatErr); }
          await refresh();
        } catch (err) {
          banner.textContent = err.message || '儲存失敗';
          banner.classList.remove('is-hidden');
        } finally {
          btn.disabled = false;
          btn.textContent = journalButtonLabel();
        }
      }

      function switchKind(k) {
        kind = k;
        if (typeof ctx.setParams === 'function') syncUrl();
        refresh();
        window.scrollTo(0, 0);
      }

      function inboxCounts() {
        if (isRange()) {
          var wnotes = (weekData && weekData.notes) || [];
          return { pendingNotes: weekData && weekData.pendingCount != null ? weekData.pendingCount : wnotes.filter(pendingJournal).length, pendingRemarks: 0, weekOnly: true };
        }
        var notes = (summary && summary.dailyNotes) || [];
        var pendingNotes = notes.filter(pendingJournal).length;
        var pendingVisits = visits.filter(pendingRemark).length;
        var recs = (kind === 'buy' ? (buyData && buyData.records) : (buyInbox && buyInbox.records)) || [];
        var pendingBuys = recs.filter(pendingRemark).length;
        return { pendingNotes: pendingNotes, pendingRemarks: pendingVisits + pendingBuys, weekOnly: false };
      }

      function inboxBar() {
        if (!isMgr || scope !== 'store') return null;
        if (mopts.compact) return null; // 精簡版：待回覆與篩選收進上方「篩選」列
        var c = inboxCounts();
        var sumText = c.weekOnly
          ? ('待回覆：日誌' + c.pendingNotes + '筆')
          : ('待回覆：日誌' + c.pendingNotes + '筆/備註' + c.pendingRemarks + '筆');
        return el('div', { class: 'inbox-bar' },
          el('div', { class: 'inbox-sum', text: sumText }),
          el('div', { class: 'inbox-filters' },
            el('button', { class: 'chip' + (filterMode === '' ? ' is-on' : ''), type: 'button', text: '全部', onclick: function () { setFilter(''); } }),
            el('button', { class: 'chip' + (filterMode === 'notes' ? ' is-on' : ''), type: 'button', text: '只看有備註', onclick: function () { setFilter('notes'); } }),
            el('button', { class: 'chip' + (filterMode === 'pending' ? ' is-on' : ''), type: 'button', text: '只看待回覆', onclick: function () { setFilter('pending'); } })
          )
        );
      }

      function setFilter(mode) {
        filterMode = mode;
        scrollToFeed = (mode === 'notes' || mode === 'pending');
        renderKeepFocus();
      }

      function statsKids(kindName, data, cnt) {
        if (filterMode) return [];
        if (mopts.compact) return compactStats(kindName, data, cnt);
        if (kindName === 'buy') {
          return [
            el('div', { class: 'stats-4' },
              stat('估車', data.appraisalCount), stat('下訂', cnt.order), stat('成交', cnt.deal), stat('退訂', cnt.cancel)),
            el('p', { class: 'check-hint', text: '每一筆收車回報都算一次估車；下訂、成交、退訂另外計算。' }),
            el('div', { class: 'section-title', text: '追蹤狀態' }),
            el('div', { class: 'card' }, bars(cnt.follow)),
            el('div', { class: 'section-title', text: '客戶來源' }),
            el('div', { class: 'card' }, bars(SD.mergeSourceCounts(data.sourceCounts)))
          ];
        }
        return [
          el('div', { class: 'stats-4' },
            stat('帶看', data.visitCount), stat('下訂', cnt.order), stat('成交', cnt.deal), stat('退訂', cnt.cancel)
          ),
          el('p', { class: 'check-hint', text: '每一筆看車回報都算一次帶看；下訂、成交、退訂另外計算。' }),
          el('div', { class: 'section-title', text: '追蹤狀態' }),
          el('div', { class: 'card' }, bars(cnt.follow)),
          el('div', { class: 'section-title', text: '客戶來源' }),
          el('div', { class: 'card' }, bars(SD.mergeSourceCounts(data.sourceCounts)))
        ];
      }

      function journalNotes() {
        var all = (summary && summary.dailyNotes) || [];
        if (!all.length && summary && summary.dailyNoteMeta && String(summary.dailyNoteMeta.note || '').trim()) {
          all = [summary.dailyNoteMeta];
        }
        if (!(isMgr && scope === 'store' && !filterId)) {
          var sid = filterId || me.staffId;
          all = all.filter(function (n) { return n && n.staffId === sid; });
        }
        return { all: all, visible: all.filter(function (n) { return cardPassesFilter(filterMode, n, 'note'); }) };
      }

            function isHighlight(kindName, rec) {
        if (kindName === 'visit') return deepFocus === 'visit' && rec.visitId === deepId;
        if (kindName === 'buy') return deepFocus === 'buy' && rec.buyId === deepId;
        if (kindName === 'message') return deepFocus === 'message' && (!deepId || rec.messageId === deepId);
        if (kindName === 'note') {
          if (deepFocus !== 'note' || rec.staffId !== (deepStaff || rec.staffId)) return false;
          if (deepId) return String(rec.createdAt || '') === String(deepId);
          return true;
        }
        return false;
      }

      function buyCardOpts(b) {
        return Object.assign({ highlight: isHighlight('buy', b) }, replyHandlers());
      }

      function renderBuy(headExtra, showStaff) {
        var kids = headExtra.slice();
        var bar = inboxBar();
        if (bar) kids.push(bar);
        if (buyUpdating) {
          kids.push(SD.updatingCard());
        } else if (!buyData) {
          kids.push(SD.loadingNote('讀取中…'), SD.skeleton(5));
        } else {
          var c = countsOf(buyData);
          if (loading) kids.push(SD.loadingNote('更新中…'));
          var myMsgNodeB = myMsgSection();
          if (myMsgNodeB) kids.push(myMsgNodeB);
          kids = kids.concat(statsKids('buy', buyData, c));
          var fu = (buyData.followUps || []).filter(function (b) { return cardPassesFilter(filterMode, b, 'buy'); });
          var recs = (buyData.records || []).filter(function (b) { return cardPassesFilter(filterMode, b, 'buy'); });
          var feed = [];
          if (fu.length) {
            feed.push(el('div', { class: 'section-title' }, el('span', { text: (viewDate === ctx.today() ? '今日' : mdLabel(viewDate) + ' ') + '待跟進' }), el('span', { class: 'count', text: fu.length + ' 筆' })));
            feed.push(fu.map(function (b) { return SD.buyCard(b, null, showStaff, buyCardOpts(b)); }));
          }
          if (recs.length) {
            feed.push(el('div', { class: 'section-title' }, el('span', { text: '今日收車列表' }), el('span', { class: 'count', text: recs.length + ' 筆' })));
            feed.push(recs.map(function (b) { return SD.buyCard(b, null, showStaff, buyCardOpts(b)); }));
          }
          if (filterMode && !fu.length && !recs.length) {
            feed.push(el('div', { class: 'empty', text: '目前篩選條件下沒有符合的紀錄。' }));
          }
          if (feed.length) kids.push(el('div', { class: 'today-feed' }, feed));
          if (!filterMode) kids.push(el('p', { class: 'hint', style: { marginTop: '16px' }, text: '工作日誌在「賣車」分頁填寫。' }));
        }
        setApp([
          SD.topbar(me),
          SD.pageHead('今日總結', (viewDate === ctx.today() ? 'Today' : viewDate) + '｜收車', SD.ICO.cal),
          el('div', { class: 'wrap' }, kids)
        ]);
      }

      function staffSummaryCard() {
        var list = (weekData && weekData.staffSummary) || [];
        if (!list.length) return el('div', { class: 'empty', text: (rangeMode === 'month' ? '這個月' : '這一週') + '還沒有人填寫工作日誌。' });
        return el('div', { class: 'card staff-sum' },
          el('div', { class: 'inbox-sum', text: '共 ' + (weekData.noteCount || 0) + ' 則，待回覆 ' + (weekData.pendingCount || 0) + ' 則' }),
          list.map(function (s) {
            return el('button', {
              class: 'staff-sum-row' + (filterId === s.staffId ? ' is-on' : ''),
              type: 'button',
              onclick: function () {
                filterId = filterId === s.staffId ? '' : s.staffId;
                refresh();
              }
            },
              el('span', { class: 'staff-sum-name', text: s.staffName || s.staffId }),
              el('span', { class: 'staff-sum-meta', text: s.noteCount + ' 則' + (s.pendingCount ? '｜待回覆 ' + s.pendingCount : '') })
            );
          })
        );
      }

      function weekNotesFeed() {
        var notes = ((weekData && weekData.notes) || []).filter(function (n) {
          return cardPassesFilter(filterMode, n, 'note');
        });
        if (!notes.length) {
          return el('div', { class: 'empty', text: filterMode ? '目前篩選條件下沒有符合的紀錄。' : (rangeMode === 'month' ? '這個月' : '這一週') + '還沒有工作日誌。' });
        }
        var feed = [];
        var last = '';
        var rh = replyHandlers();
        var counts = {};
        notes.forEach(function (n) { counts[n.date] = (counts[n.date] || 0) + 1; });
        notes.forEach(function (n) {
          if (n.date !== last) {
            last = n.date;
            feed.push(el('div', { class: 'section-title' },
              el('span', { text: mdLabel(n.date) + '（' + weekdayLabel(n.date) + '）' }),
              el('span', { class: 'count', text: counts[n.date] + ' 則' })
            ));
          }
          feed.push(journalCard(n, Object.assign({ highlight: isHighlight('note', n) }, rh)));
        });
        return el('div', { class: 'today-feed' }, feed);
      }

      function renderWeek(headExtra) {
        var wr = rangeBounds();
        var kids = headExtra.slice();
        if (loading) kids.push(SD.loadingNote(weekData ? '更新中…' : '讀取中…'));
        if (weekError && !weekData) {
          kids.push(el('div', { class: 'banner', text: weekErrorText(weekError) }));
          kids.push(el('p', { class: 'hint', text: '查一天不受影響，可先改回「查一天」繼續看單日總結。' }));
        } else if (weekError && weekData) {
          kids.push(el('div', { class: 'banner', text: '更新失敗：' + (weekError.message || '請稍後再試') }));
        }
        if (!weekData && !weekError) {
          kids.push(SD.skeleton(5));
        }
        if (weekData) {
          var bar = inboxBar();
          if (bar) kids.push(bar);
          kids.push(el('div', { class: 'section-title', text: rangeWord() + '誰填了日誌' }));
          kids.push(staffSummaryCard());
          if ((weekData.notes || []).length) {
            kids.push(el('div', { class: 'section-title' },
              el('span', { text: rangeWord() + '工作日誌' }),
              el('span', { class: 'count', text: (weekData.noteCount || 0) + ' 則' })
            ));
            kids.push(weekNotesFeed());
          }
          if (wr.toDate === ctx.today() && (!filterId || filterId === me.staffId)) {
            kids.push(el('div', { class: 'section-title', text: '我的每日工作日誌' }));
            kids.push(el('p', { class: 'check-hint', text: '選填，不強制；寫下的是今天的日誌，今天已填過也可以再新增一筆。' }));
            kids.push(el('div', { class: 'card', id: 'daily-note-card' },
              el('textarea', { class: 'textarea', id: 'daily-note', maxlength: '2000', placeholder: '今天的狀況、待跟進重點…（新增一筆）', oninput: function (e) { note = e.target.value; noteDirty = true; } }, note || ''),
              el('div', { class: 'banner is-hidden', id: 'note-err', style: { marginTop: '12px' } }),
              el('button', { class: 'btn btn-primary btn-block', type: 'button', id: 'save-note', style: { marginTop: '12px' }, text: journalButtonLabel(), onclick: saveNote })
            ));
          }
        }
        setApp([
          SD.topbar(me),
          SD.pageHead(rangeMode === 'month' ? '工作日誌（月）' : '工作日誌（週）', rangeMode === 'month' ? monthLabelOf(wr.month) : weekLabel(wr.fromDate, wr.toDate), SD.ICO.cal),
          el('div', { class: 'wrap' }, kids)
        ]);
        afterRender();
      }

      /* ---------- v8 精簡版（工作台用；舊頁面不走這裡） ---------- */
      function segCtl(items, cur, onPick, cls) {
        return el('div', { class: 'seg-ctl' + (cls ? ' ' + cls : ''), role: 'group' }, items.map(function (it) {
          return el('button', { class: 'seg-ctl-item' + (cur === it[0] ? ' is-on' : ''), type: 'button', text: it[1], onclick: function () { if (cur !== it[0]) onPick(it[0]); } });
        }));
      }
      function setScope(v) {
        if (v === 'store') { scope = 'store'; filterId = ''; }
        else { scope = 'self'; filterId = me.staffId; if (isRange()) { rangeMode = 'day'; syncUrl(); } }
        refresh();
      }
      function compactDateNav() {
        var today = ctx.today();
        if (isMgr && scope === 'store' && rangeMode === 'month') {
          var mb = monthBoundsOf(viewDate, today);
          return el('div', { class: 'jr-date' },
            el('button', { class: 'icon-btn', type: 'button', 'aria-label': '上個月', title: '上個月', onclick: function () { shiftMonthNav(-1); } }, SD.svg(SD.ICO.chevL, 'ico')),
            el('div', { class: 'jr-date-label', text: monthLabelOf(mb.month) }),
            el('button', { class: 'icon-btn', type: 'button', 'aria-label': '下個月', title: '下個月', disabled: mb.month >= today.slice(0, 7), onclick: function () { shiftMonthNav(1); } }, SD.svg(SD.ICO.chevR, 'ico'))
          );
        }
        if (isMgr && scope === 'store' && rangeMode === 'week') {
          var wr = weekBounds(viewDate, today);
          var atCur = wr.monday === weekBounds(today, today).monday;
          return el('div', { class: 'jr-date' },
            el('button', { class: 'icon-btn', type: 'button', 'aria-label': '上一週', title: '上一週', onclick: function () { shiftWeek(-1); } }, SD.svg(SD.ICO.chevL, 'ico')),
            el('label', { class: 'jr-date-label' }, el('span', { text: weekLabel(wr.fromDate, wr.toDate) }),
              el('input', { class: 'jr-date-input', type: 'date', value: viewDate, max: today, 'aria-label': '選擇日期以切換週', onchange: function (e) { setViewDate(e.target.value); } })),
            el('button', { class: 'icon-btn', type: 'button', 'aria-label': '下一週', title: '下一週', disabled: atCur, onclick: function () { shiftWeek(1); } }, SD.svg(SD.ICO.chevR, 'ico'))
          );
        }
        var isToday = viewDate === today;
        return el('div', { class: 'jr-date' + (isMgr && scope === 'store' ? '' : ' self-date-nav') },
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': '前一天', title: '前一天', onclick: function () { shiftDay(-1); } }, SD.svg(SD.ICO.chevL, 'ico')),
          el('label', { class: 'jr-date-label' },
            el('span', { text: mdLabel(viewDate) + '（' + weekdayLabel(viewDate).slice(1) + '）' + (isToday ? '　今天' : '') }),
            el('input', { class: 'jr-date-input', type: 'date', value: viewDate, max: today, 'aria-label': '選擇日期', onchange: function (e) { setViewDate(e.target.value); } })),
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': '後一天', title: '後一天', disabled: viewDate >= today, onclick: function () { shiftDay(1); } }, SD.svg(SD.ICO.chevR, 'ico')),
          isToday ? null : el('button', { class: 'jr-today', type: 'button', text: '回到今天', onclick: function () { setViewDate(ctx.today()); } })
        );
      }
      function filterBar() {
        var c = inboxCounts();
        var pendingN = c.pendingNotes + (c.weekOnly ? 0 : c.pendingRemarks);
        var staffName = '';
        staffOptions.forEach(function (o) { if (o.staffId === filterId) staffName = o.name; });
        var active = (filterId ? 1 : 0) + (filterMode ? 1 : 0);
        var sel = el('select', { class: 'select', 'aria-label': '篩選業務', onchange: function (e) { filterId = e.target.value; refresh(); } });
        sel.appendChild(el('option', { value: '', text: '全部業務' }));
        staffOptions.forEach(function (o) { sel.appendChild(el('option', { value: o.staffId, text: o.name + '（' + o.staffId + '）' })); });
        sel.value = filterId;
        var sumText = c.weekOnly ? ('待回覆：日誌' + c.pendingNotes + '筆') : ('待回覆：日誌' + c.pendingNotes + '筆/備註' + c.pendingRemarks + '筆');
        var panel = el('div', { class: 'jr-filter-panel' + (filterOpen ? '' : ' is-hidden') },
          el('div', { class: 'field' }, el('label', { class: 'label', text: '篩選業務' }), sel),
          el('div', { class: 'label', text: '備註／日誌' }),
          el('div', { class: 'inbox-filters' },
            el('button', { class: 'chip' + (filterMode === '' ? ' is-on' : ''), type: 'button', text: '全部', onclick: function () { setFilter(''); } }),
            el('button', { class: 'chip' + (filterMode === 'notes' ? ' is-on' : ''), type: 'button', text: '只看有備註', onclick: function () { setFilter('notes'); } }),
            el('button', { class: 'chip' + (filterMode === 'pending' ? ' is-on' : ''), type: 'button', text: '只看待回覆', onclick: function () { setFilter('pending'); } })
          ),
          el('p', { class: 'check-hint inbox-sum', text: sumText })
        );
        return el('div', { class: 'jr-filter' },
          el('div', { class: 'jr-filter-row' },
            el('button', { class: 'jr-filter-btn' + (active ? ' is-active' : ''), type: 'button', 'aria-expanded': filterOpen ? 'true' : 'false', onclick: function () { filterOpen = !filterOpen; renderKeepFocus(); } },
              SD.svg(SD.ICO.filter || SD.ICO.chevR, 'ico'), el('span', { text: '篩選' + (active ? '（' + active + '）' : '') })),
            el('span', { class: 'jr-filter-desc', text: [staffName || '全部業務', filterMode === 'pending' ? '只看待回覆' : filterMode === 'notes' ? '只看有備註' : ''].filter(Boolean).join('・') }),
            pendingN ? el('button', { class: 'jr-pending' + (filterMode === 'pending' ? ' is-on' : ''), type: 'button', text: '待回覆 ' + pendingN, onclick: function () { setFilter(filterMode === 'pending' ? '' : 'pending'); } }) : null
          ),
          panel
        );
      }
      function compactHead() {
        var kids = [];
        var storeTools = isMgr && scope === 'store';
        if (!(storeTools && isRange())) kids.push(SD.kindSwitch(kind, switchKind));
        if (isMgr) {
          kids.push(el('div', { class: 'jr-toolbar' },
            segCtl([['store', '全店'], ['self', '個人']], scope, setScope, 'jr-scope'),
            storeTools ? segCtl([['day', '查一天'], ['week', '查一週'], ['month', '查一個月']], rangeMode, setRangeMode, 'jr-range range-switch') : null
          ));
        }
        kids.push(compactDateNav());
        if (storeTools) { kids.push(filterBar()); kids.push(mgrMsgPanel()); }
        return kids;
      }
      function compactStats(kindName, data, cnt) {
        var isBuy = kindName === 'buy';
        var nums = [[isBuy ? '估車' : '帶看', isBuy ? data.appraisalCount : data.visitCount], ['下訂', cnt.order], ['成交', cnt.deal], ['退訂', cnt.cancel]];
        return [
          el('div', { class: 'jr-stats' }, nums.map(function (x) {
            return el('div', { class: 'jr-stat' }, el('b', { text: String(x[1] || 0) }), el('span', { text: x[0] }));
          })),
          el('details', { class: 'jr-more' },
            el('summary', { text: '追蹤狀態・客戶來源' }),
            el('p', { class: 'check-hint', text: isBuy ? '每一筆收車回報都算一次估車；下訂、成交、退訂另外計算。' : '每一筆看車回報都算一次帶看；下訂、成交、退訂另外計算。' }),
            el('div', { class: 'section-title', text: '追蹤狀態' }),
            bars(cnt.follow),
            el('div', { class: 'section-title', text: '客戶來源' }),
            bars(SD.mergeSourceCounts(data.sourceCounts))
          )
        ];
      }

      function render() {
        if (mopts.compact) { renderCompact(); return; }
        var showWeekTools = isMgr && scope === 'store';
        var headExtra = [shiftEntry()];
        if (!(showWeekTools && isRange())) {
          headExtra.push(SD.kindSwitch(kind, switchKind));
        }
        if (isMgr) {
          headExtra.push(el('div', { class: 'tabs' },
            el('button', { class: 'tab' + (scope === 'store' ? ' is-on' : ''), type: 'button', text: '全店', onclick: function () { scope = 'store'; filterId = ''; refresh(); } }),
            el('button', { class: 'tab' + (scope === 'self' ? ' is-on' : ''), type: 'button', text: '個人', onclick: function () { scope = 'self'; filterId = me.staffId; if (isRange()) { rangeMode = 'day'; syncUrl(); } refresh(); } })
          ));
          if (scope === 'store') {
            var sel = el('select', { class: 'select', onchange: function (e) { filterId = e.target.value; refresh(); } });
            sel.appendChild(el('option', { value: '', text: '全部業務' }));
            staffOptions.forEach(function (s) {
              sel.appendChild(el('option', { value: s.staffId, text: s.name + '（' + s.staffId + '）' }));
            });
            sel.value = filterId;
            headExtra.push(el('div', { class: 'field' }, el('label', { class: 'label', text: '篩選業務' }), sel));
            headExtra.push(mgrMsgPanel());
            var nav = dateNav();
            if (nav) headExtra.push(nav);
          }
        }

        if (!isMgr) { var selfNav = dateNav(); if (selfNav) headExtra.push(selfNav); }
        else if (scope === 'self') { var selfNav2 = dateNav(); if (selfNav2) headExtra.push(selfNav2); }
        renderBody(headExtra);
      }

      function renderCompact() {
        renderBody(compactHead());
      }

      function renderBody(headExtra) {
        var showWeekTools = isMgr && scope === 'store';
        var showStaff = isMgr && !(scope === 'self' && (filterId === me.staffId || !filterId));
        if (isMgr && scope === 'store' && !filterId) showStaff = true;

        if (showWeekTools && isRange()) { renderWeek(headExtra); return; }

        if (kind === 'buy') { renderBuy(headExtra, showStaff); afterRender(); return; }

        if (!summary) {
          setApp([
            SD.topbar(me),
            SD.pageHead('今日總結', viewDate === ctx.today() ? 'Today' : viewDate, SD.ICO.cal),
            el('div', { class: 'wrap' }, headExtra, SD.loadingNote('讀取中…'), SD.skeleton(5))
          ]);
          return;
        }

        var cnt = countsOf(summary);
        var rh = replyHandlers();
        var kids = headExtra.concat(loading ? [SD.loadingNote('更新中…')] : []);
        var myMsgNode = myMsgSection();
        if (myMsgNode) kids.push(myMsgNode);
        var bar = inboxBar();
        if (bar) kids.push(bar);
        kids = kids.concat(statsKids('visit', summary, cnt));

        var fu = (summary.followUps || []).filter(function (v) { return cardPassesFilter(filterMode, v, 'visit'); });
        var vis = visits.filter(function (v) { return cardPassesFilter(filterMode, v, 'visit'); });
        var jn = journalNotes();
        var feed = [];
        if (jn.all.length && jn.visible.length) {
          feed.push(el('div', { class: 'section-title', text: '每日工作日誌' }));
          jn.visible.forEach(function (n) {
            feed.push(journalCard(n, Object.assign({ highlight: isHighlight('note', n) }, rh)));
          });
        }
        if (fu.length) {
          feed.push(el('div', { class: 'section-title' },
            el('span', { text: (viewDate === ctx.today() ? '今日' : mdLabel(viewDate) + ' ') + '待跟進' }),
            el('span', { class: 'count', text: fu.length + ' 筆' })
          ));
          feed.push(fu.map(function (v) { return visitCard(v, showStaff, Object.assign({ highlight: isHighlight('visit', v) }, rh)); }));
        }
        if (vis.length) {
          feed.push(el('div', { class: 'section-title' },
            el('span', { text: (viewDate === ctx.today() ? '今日' : mdLabel(viewDate) + ' ') + '看車列表' }),
            el('span', { class: 'count', text: vis.length + ' 筆' })
          ));
          feed.push(vis.map(function (v) { return visitCard(v, showStaff, Object.assign({ highlight: isHighlight('visit', v) }, rh)); }));
        }
        if (filterMode && !jn.visible.length && !fu.length && !vis.length) {
          feed.push(el('div', { class: 'empty', text: '目前篩選條件下沒有符合的紀錄。' }));
        }
        if (feed.length) kids.push(el('div', { class: 'today-feed' }, feed));

        if (!canComposeOn(viewDate)) {
          kids.push(el('p', { class: 'check-hint past-hint', text: '你在回看 ' + mdLabel(viewDate) + '（' + weekdayLabel(viewDate) + '）的紀錄，只能看、不能補寫日誌。回到今天就能新增。' }));
        } else if (!isMgr || scope === 'self' || (filterId === me.staffId) || (isMgr && scope === 'store' && !filterId)) {
          /* 主管在全店檢視時仍可寫自己的工作日誌 */
          kids.push(el('div', { class: 'section-title', text: isMgr && scope === 'store' && !filterId ? '我的每日工作日誌' : '每日工作日誌' }));
          kids.push(el('p', { class: 'check-hint', text: '選填，不強制；今天已填過也可以再新增一筆。已送出的日誌在上方列表。' }));
          kids.push(el('div', { class: 'card', id: 'daily-note-card' },
            el('textarea', { class: 'textarea', id: 'daily-note', maxlength: '2000', placeholder: '今天的狀況、待跟進重點…（新增一筆）', oninput: function (e) { note = e.target.value; noteDirty = true; } }, note || ''),
            el('div', { class: 'banner is-hidden', id: 'note-err', style: { marginTop: '12px' } }),
            el('button', { class: 'btn btn-primary btn-block', type: 'button', id: 'save-note', style: { marginTop: '12px' }, text: journalButtonLabel(), onclick: saveNote })
          ));
        }

        setApp([
          SD.topbar(me),
          SD.pageHead(isMgr && scope === 'store' && !filterId ? '今日總結（全店）' : '今日總結', viewDate === ctx.today() ? 'Today' : viewDate, SD.ICO.cal),
          el('div', { class: 'wrap' }, kids)
        ]);
        afterRender();
      }

      function afterRender() {
        if (loading) return;
        if (scrollToFeed) {
          scrollToFeed = false;
          var feed = document.querySelector('.today-feed');
          if (feed) {
            try { feed.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { feed.scrollIntoView(); }
          }
        }
        if (SD.qp('compose') === '1' && !loading) {
          var box = document.getElementById('daily-note-card') || document.getElementById('daily-note');
          if (box) {
            try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { box.scrollIntoView(); }
            var ta = document.getElementById('daily-note');
            if (ta && ta.focus) try { ta.focus(); } catch (e2) {}
          }
        }
        if (deepApplied || !deepFocus) return;
        var sel = '';
        if (deepFocus === 'visit' && deepId) sel = '#focus-visit-' + CSS.escape(deepId);
        else if (deepFocus === 'buy' && deepId) sel = '#focus-buy-' + CSS.escape(deepId);
        else if (deepFocus === 'message') sel = deepId ? '#focus-message-' + CSS.escape(deepId) : '.msg-card';
        else if (deepFocus === 'note') {
          var nk = String(deepStaff || '') + (deepId ? '-' + String(deepId).replace(/[\s:]/g, '') : '');
          sel = nk ? '#focus-note-' + CSS.escape(nk) : '';
        }
        if (!sel) { deepApplied = true; return; }
        var node = document.querySelector(sel);
        if (!node) { locateDeepRecord(); return; }
        deepApplied = true;
        node.classList.add('is-focus');
        try { node.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { node.scrollIntoView(); }
        if (isMgr && !replyOpen && deepFocus !== 'message') {
          if (deepFocus === 'visit') replyOpen = { kind: 'visit', id: deepId };
          else if (deepFocus === 'buy') replyOpen = { kind: 'buy', id: deepId };
          else if (deepFocus === 'note') replyOpen = { kind: 'note', id: deepStaff, date: viewDate };
          if (replyOpen) {
            setTimeout(function () { renderKeepFocus(); }, 0);
          }
        }
      }

      function renderKeepFocus() {
        var ae = document.activeElement;
        var fid = ae && (ae.id === 'daily-note' || ae.id === 'msg-text' || (ae.id && ae.id.indexOf('reply-') === 0)) ? ae.id : '';
        var a = null, b = null, val = '';
        try { if (fid) { a = ae.selectionStart; b = ae.selectionEnd; val = ae.value; } } catch (e) {}
        render();
        if (fid) {
          var n = document.getElementById(fid);
          if (n) {
            try {
              if (val != null && n.value !== val) n.value = val;
              n.focus({ preventScroll: true });
              if (a != null) n.setSelectionRange(a, b);
            } catch (e) {}
          }
        }
      }

      // 先顯示上次的資料（或骨架），背景同時拿最新的再更新畫面
      async function refresh() {
        var my = ++seq;
        loadMyMsgs();
        ensureMgrMsgs();
        var name = cacheName();
        var cached = ctx.cacheGet(name);
        var forKind = kind;
        var forRange = rangeMode;
        if (forRange === 'week' || forRange === 'month') {
          weekError = null;
          if (cached) applyWeek(cached);
          else weekData = null;
          loading = true;
          renderKeepFocus();
          try {
            var weekRes = await fetchData();
            ctx.cacheSet(name, weekRes);
            if (my !== seq) return;
            applyWeek(weekRes);
            loading = false;
            renderKeepFocus();
          } catch (err) {
            if (my !== seq) return;
            loading = false;
            weekError = err;
            renderKeepFocus();
            if (weekData) ctx.toast('更新失敗：' + (err.message || '請稍後再試'));
          }
          return;
        }
        summary = null;
        buyData = null;
        buyUpdating = false;
        if (cached) { if (forKind === 'buy') buyData = cached; else apply(cached); }
        loading = true;
        renderKeepFocus();
        try {
          var results = await fetchData();
          ctx.cacheSet(name, results);
          if (my !== seq) return;
          if (forKind === 'buy') buyData = results; else apply(results);
          loading = false;
          renderKeepFocus();
        } catch (err) {
          if (my !== seq) return;
          loading = false;
          if (forKind === 'buy') {
            if (SD.isUpdatingError(err)) { buyUpdating = true; renderKeepFocus(); return; }
            if (buyData) { renderKeepFocus(); ctx.toast('更新失敗：' + (err.message || '請稍後再試')); }
            else setApp([SD.topbar(me), SD.errorScreen('無法載入今日收車', err.message, refresh)]);
            return;
          }
          if (summary) { renderKeepFocus(); ctx.toast('更新失敗：' + (err.message || '請稍後再試')); }
          else setApp([SD.topbar(me), SD.errorScreen('無法載入今日總結', err.message, refresh)]);
        }
      }

      await refresh();
  }
  SD.TodayPage = { mount: mountTodayPage };
  if (!SD.WORKBENCH) {
    SD.start({
      page: 'today',
      liffId: (window.SD_CONFIG || {}).liffIds.today,
      onReady: function (ctx) { return mountTodayPage(ctx, {}); }
    });
  }
})();

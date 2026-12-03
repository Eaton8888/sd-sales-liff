/* 班表：業務看自己的班（本週／本月），管理員／老闆多一個「全店今天」。
 * 可嵌在 today 頁（?view=shift，沿用今日總結的 LIFF，不需另外註冊），
 * 也可單獨用 shift/index.html 開啟。 */
(function () {
  var el = SD.el;
  var WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];
  var GROUP_ORDER = ['A', 'B', 'C', 'WAIT', 'OFF', 'LEAVE', 'OTHER'];
  var GROUP_SHORT = { A: 'A', B: 'B', C: 'C', WAIT: '待', OFF: '休', LEAVE: '特', OTHER: '？' };
  var GROUP_LABEL = { A: 'A正值班', B: 'B副值班', C: 'C副值班', WAIT: '業務待班', OFF: '休息', LEAVE: '特休', OTHER: '其他' };

  /* ---------- 日期小工具（字串 yyyy-mm-dd，以 UTC 計算避免時區位移） ---------- */
  function utc(s) { var p = String(s).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function fmt(d) { return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
  function addDays(s, n) { var d = utc(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d); }
  function dow(s) { return utc(s).getUTCDay(); }
  function mondayOf(s) { return addDays(s, -((dow(s) + 6) % 7)); }
  function md(s) { var p = s.split('-'); return p[1] + '/' + p[2]; }
  function monthOf(s) { return s.slice(0, 7); }
  function monthBounds(ym) {
    var p = ym.split('-');
    var last = new Date(Date.UTC(+p[0], +p[1], 0)).getUTCDate();
    return { from: ym + '-01', to: ym + '-' + ('0' + last).slice(-2), days: last };
  }
  function groupOfShift(sh) {
    if (sh.group) return sh.group;
    return 'OTHER';
  }
  function isOff(g) { return g === 'OFF' || g === 'LEAVE'; }

  function isUnknownAction(err) { return SD.isUpdatingError(err); }

  function shiftBadge(group, text) {
    return el('span', { class: 'shift-badge sh-' + group, text: text || GROUP_LABEL[group] });
  }

  SD.Shift = {
    /** opts.back：回上一頁的網址（嵌在今日總結頁時用）。 */
    mount: async function (ctx, opts) {
      opts = opts || {};
      var setApp = ctx.setApp || SD.setApp;
      var me = ctx.me;
      var isMgr = SD.isManagerRole(me.role);
      var today = ctx.today();
      var tab = SD.qp('tab');
      if (tab !== 'month' && tab !== 'store') tab = 'week';
      if (tab === 'store' && !isMgr) tab = 'week';
      var weekStart = mondayOf(SD.qp('date') || today);
      var month = monthOf(today);
      var monthSel = today;           // 月曆被點選的日期
      var storeDate = SD.qp('date') || today;
      var seq = 0;
      var loading = false;
      var data = null;                // 目前分頁的資料
      var failure = null;             // { updating, message }

      /* ---------- 取資料（先顯示上次的快取，背景更新） ---------- */
      function request() {
        if (tab === 'store') return { name: 'shift_store_' + storeDate, action: 'listShiftsByDate', payload: { date: storeDate } };
        if (tab === 'month') {
          var b = monthBounds(month);
          return { name: 'shift_my_' + b.from + '_' + b.to, action: 'listMyShifts', payload: { fromDate: b.from, toDate: b.to } };
        }
        return { name: 'shift_my_' + weekStart + '_' + addDays(weekStart, 6), action: 'listMyShifts', payload: { fromDate: weekStart, toDate: addDays(weekStart, 6) } };
      }

      async function refresh() {
        var my = ++seq;
        var rq = request();
        data = ctx.cacheGet(rq.name);
        failure = null;
        loading = true;
        render();
        try {
          var fresh = await ctx.api(rq.action, rq.payload);
          ctx.cacheSet(rq.name, fresh);
          if (my !== seq) return;
          data = fresh;
          loading = false;
          render();
        } catch (err) {
          if (my !== seq) return;
          loading = false;
          if (isUnknownAction(err)) { data = null; failure = { updating: true }; render(); return; }
          if (data) { render(); ctx.toast('更新失敗：' + (err.message || '請稍後再試')); return; }
          failure = { message: err.message || '請稍後再試' };
          render();
        }
      }

      /* ---------- 共用元件 ---------- */
      function tabs() {
        var items = [['week', '本週'], ['month', '本月']];
        if (isMgr) items.push(['store', '全店今天']);
        return el('div', { class: 'tabs' }, items.map(function (it) {
          return el('button', { class: 'tab' + (tab === it[0] ? ' is-on' : ''), type: 'button', text: it[1], onclick: function () {
            if (tab === it[0]) return;
            tab = it[0];
            if (tab === 'store') storeDate = today;
            refresh();
          } });
        }));
      }

      function nav(label, sub, onPrev, onNext) {
        return el('div', { class: 'month-nav shift-nav' },
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': '上一個', onclick: onPrev }, SD.svg(SD.ICO.chevL, 'ico')),
          el('div', { class: 'label' }, el('div', { text: label }), sub ? el('div', { class: 'shift-nav-sub', text: sub }) : null),
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': '下一個', onclick: onNext }, SD.svg(SD.ICO.chevR, 'ico'))
        );
      }

      function emptyCard(msg) { return el('div', { class: 'empty', text: msg }); }

      function byDate(list) {
        var map = {};
        (list || []).forEach(function (s) { (map[s.date] = map[s.date] || []).push(s); });
        return map;
      }

      /* ---------- 本週 ---------- */
      function dayCard(date, rows) {
        var isToday = date === today;
        var allOff = rows.length > 0 && rows.every(function (r) { return isOff(groupOfShift(r)); });
        var body;
        if (!rows.length) {
          body = el('div', { class: 'shift-body' }, el('span', { class: 'shift-none', text: '未排班' }));
        } else {
          body = el('div', { class: 'shift-body' }, rows.map(function (r) {
            var g = groupOfShift(r);
            return el('div', { class: 'shift-line' },
              shiftBadge(g, r.shift || GROUP_LABEL[g]),
              r.time ? el('span', { class: 'shift-time', text: r.time }) : null,
              r.note ? el('div', { class: 'shift-note', text: r.note }) : null
            );
          }));
        }
        return el('div', { class: 'shift-day' + (isToday ? ' is-today' : '') + (allOff || !rows.length ? ' is-off' : '') },
          el('div', { class: 'shift-date' },
            el('div', { class: 'shift-md', text: md(date) }),
            el('div', { class: 'shift-wd', text: '週' + WEEKDAY[dow(date)] })
          ),
          body,
          isToday ? el('span', { class: 'shift-today-pill', text: '今天' }) : null
        );
      }

      function weekView() {
        var end = addDays(weekStart, 6);
        var isCur = weekStart === mondayOf(today);
        var kids = [nav(md(weekStart) + ' – ' + md(end), isCur ? '本週' : weekStart.slice(0, 4) + '年',
          function () { weekStart = addDays(weekStart, -7); refresh(); },
          function () { weekStart = addDays(weekStart, 7); refresh(); })];
        if (loading) kids.push(SD.loadingNote('更新中…'));
        if (data && data.message && !(data.shifts || []).length) { kids.push(emptyCard(data.message)); return kids; }
        var map = byDate(data && data.shifts);
        for (var i = 0; i < 7; i++) {
          var d = addDays(weekStart, i);
          kids.push(dayCard(d, map[d] || []));
        }
        if (!isCur) kids.push(el('button', { class: 'btn btn-ghost btn-block', type: 'button', style: { marginTop: '8px' }, text: '回到本週', onclick: function () { weekStart = mondayOf(today); refresh(); } }));
        return kids;
      }

      /* ---------- 本月 ---------- */
      function monthView() {
        var b = monthBounds(month);
        var kids = [nav(SD.ymLabel(month), month === monthOf(today) ? '本月' : '',
          function () { month = SD.shiftMonth(month, -1); monthSel = month === monthOf(today) ? today : month + '-01'; refresh(); },
          function () { month = SD.shiftMonth(month, 1); monthSel = month === monthOf(today) ? today : month + '-01'; refresh(); })];
        if (loading) kids.push(SD.loadingNote('更新中…'));
        if (data && data.message && !(data.shifts || []).length) { kids.push(emptyCard(data.message)); return kids; }
        var map = byDate(data && data.shifts);

        // 統計
        var counts = {};
        var workDays = 0;
        Object.keys(map).forEach(function (d) {
          var any = false;
          map[d].forEach(function (r) {
            var g = groupOfShift(r);
            counts[g] = (counts[g] || 0) + 1;
            if (!isOff(g)) any = true;
          });
          if (any) workDays++;
        });
        kids.push(el('div', { class: 'shift-sum' },
          el('div', { class: 'shift-sum-main' }, el('span', { class: 'n', text: String(workDays) }), el('span', { text: ' 天上班' })),
          el('div', { class: 'shift-sum-list' }, GROUP_ORDER.filter(function (g) { return counts[g]; }).map(function (g) {
            return el('span', { class: 'shift-sum-item' }, shiftBadge(g, GROUP_SHORT[g] === '？' ? '其他' : GROUP_LABEL[g]), el('b', { text: ' ' + counts[g] }));
          }))
        ));

        // 月曆（週一開頭）
        var grid = el('div', { class: 'shift-cal' });
        ['一', '二', '三', '四', '五', '六', '日'].forEach(function (w) { grid.appendChild(el('div', { class: 'shift-cal-h', text: w })); });
        var lead = (dow(b.from) + 6) % 7;
        for (var i = 0; i < lead; i++) grid.appendChild(el('div', { class: 'shift-cell is-blank' }));
        for (var n = 1; n <= b.days; n++) {
          (function (d) {
            var rows = map[d] || [];
            var g0 = rows.length ? groupOfShift(rows[0]) : '';
            var cls = 'shift-cell' + (d === today ? ' is-today' : '') + (d === monthSel ? ' is-sel' : '') + (g0 ? ' sh-' + g0 : ' is-none');
            grid.appendChild(el('button', { class: cls, type: 'button', 'aria-label': md(d), onclick: function () { monthSel = d; render(); } },
              el('span', { class: 'd', text: String(+d.slice(8)) }),
              el('span', { class: 't', text: rows.length ? GROUP_SHORT[g0] + (rows.length > 1 ? '+' : '') : '' })
            ));
          })(b.from.slice(0, 8) + ('0' + n).slice(-2));
        }
        kids.push(grid);
        kids.push(el('p', { class: 'shift-legend', text: 'A正值班　B副值班　C副值班　待＝業務待班　休＝休息　特＝特休' }));
        kids.push(dayCard(monthSel, map[monthSel] || []));
        return kids;
      }

      /* ---------- 全店（管理員／老闆） ---------- */
      function storeView() {
        var kids = [];
        kids.push(el('div', { class: 'date-nav' },
          el('button', { class: 'btn btn-ghost', type: 'button', text: '前一天', onclick: function () { storeDate = addDays(storeDate, -1); refresh(); } }),
          el('input', { class: 'input', type: 'date', value: storeDate, onchange: function (e) { if (e.target.value) { storeDate = e.target.value; refresh(); } } }),
          el('button', { class: 'btn btn-ghost', type: 'button', text: '後一天', onclick: function () { storeDate = addDays(storeDate, 1); refresh(); } })
        ));
        if (storeDate !== today) kids.push(el('button', { class: 'btn btn-ghost btn-block', type: 'button', style: { marginBottom: '12px' }, text: '回到今天', onclick: function () { storeDate = today; refresh(); } }));
        if (loading) kids.push(SD.loadingNote('更新中…'));
        if (!data) return kids;
        kids.push(el('div', { class: 'shift-store-head' },
          el('div', { class: 'shift-store-date', text: md(data.date) + '（週' + data.weekday + '）' + (data.date === today ? '　今天' : '') }),
          data.total ? el('div', { class: 'shift-store-n', text: '上班 ' + data.workingCount + ' 人' }) : null
        ));
        if (data.message && !data.total) { kids.push(emptyCard(data.message)); return kids; }
        (data.groups || []).forEach(function (g) {
          var key = g.key || 'OTHER';
          if (!g.count) {
            if (key === 'OTHER') return;
            kids.push(el('div', { class: 'shift-group is-empty' },
              el('div', { class: 'shift-group-h' }, shiftBadge(key, g.label), el('span', { class: 'shift-group-n', text: '無' }))
            ));
            return;
          }
          kids.push(el('div', { class: 'shift-group' + (isOff(key) ? ' is-off' : '') },
            el('div', { class: 'shift-group-h' }, shiftBadge(key, g.label), el('span', { class: 'shift-group-n', text: g.count + ' 人' })),
            el('div', { class: 'shift-members' }, g.members.map(function (m) {
              return el('div', { class: 'shift-member' },
                el('span', { class: 'nm', text: m.name }),
                el('span', { class: 'tm', text: m.time || '' }),
                m.note ? el('div', { class: 'shift-note', text: m.note }) : null
              );
            }))
          ));
        });
        return kids;
      }

      /* ---------- 畫面 ---------- */
      function render() {
        document.title = '班表｜SD上達_業務系統';
        var sub = tab === 'store' ? 'Store roster' : 'My shifts';
        var head = SD.pageHead(tab === 'store' ? '全店班表' : '我的班表', sub, SD.ICO.cal);
        var kids = [];
        if (opts.back) kids.push(el('a', { class: 'back-link', href: opts.back, text: '← 回今日總結' }));
        kids.push(tabs());
        if (failure && failure.updating) {
          kids.push(el('div', { class: 'card updating' },
            SD.svg(SD.ICO.alert, 'screen-ico ico'),
            el('h2', { text: '班表功能更新中，請稍後' }),
            el('p', { text: '系統正在更新，更新完成後就能查看班表。其他功能不受影響。' })
          ));
        } else if (failure) {
          kids.push(el('div', { class: 'card shift-fail' },
            el('p', { text: '無法載入班表：' + failure.message }),
            el('button', { class: 'btn btn-primary btn-block', type: 'button', text: '重試', onclick: refresh })
          ));
        } else if (!data && loading) {
          kids.push(SD.loadingNote('讀取中…'), SD.skeleton(5));
        } else if (tab === 'store') {
          kids = kids.concat(storeView());
        } else if (tab === 'month') {
          kids = kids.concat(monthView());
        } else {
          kids = kids.concat(weekView());
        }
        setApp([SD.topbar(me), head, el('div', { class: 'wrap shift-wrap' }, kids)]);
      }

      await refresh();
    }
  };

  /* 單獨開啟 shift/index.html 時自己啟動；嵌在 today 頁時由 today.js 呼叫 mount */
  if (document.documentElement.getAttribute('data-page') === 'shift') {
    var ids = (window.SD_CONFIG || {}).liffIds || {};
    SD.start({
      page: 'shift',
      liffId: ids.shift || ids.today,
      onReady: function (ctx) { return SD.Shift.mount(ctx, {}); }
    });
  }
})();

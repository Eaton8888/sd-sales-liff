/* 本月我的成績 */
(function () {
  var el = SD.el;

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

  function goalBlock(goal, stats, first) {
    if (!goal || !goal.set) {
      return el('div', { class: 'empty', text: '尚未設定目標' });
    }
    var rows = [
      [first || '帶看', stats.visitCount, goal.visitGoal, goal.visitProgress],
      ['下訂', stats.orderCount, goal.orderGoal, goal.orderProgress],
      ['成交', stats.dealCount, goal.dealGoal, goal.dealProgress]
    ];
    return el('div', {}, rows.map(function (r) {
      var cur = r[1] || 0, target = r[2], prog = r[3];
      var has = target != null && target !== 0;
      var pctLab = has ? SD.pct(prog) : '—';
      var width = has ? Math.min(100, (prog || 0) * 100) : 0;
      return el('div', { class: 'goal', style: { marginBottom: '12px' } },
        el('div', { class: 'goal-top' },
          el('span', { text: r[0] }),
          el('span', { class: 'dim', text: cur + ' / ' + (target == null ? '—' : target) + '　' + pctLab })
        ),
        el('div', { class: 'goal-track' }, el('div', { class: 'goal-fill', style: { width: width + '%' } }))
      );
    }));
  }

  function statTriple(stats, first) {
    var vs = stats.vsPrevious || {};
    function one(label, num, d) {
      var t = SD.vsText(d);
      return el('div', { class: 'stat' },
        el('div', { class: 'stat-label', text: label }),
        el('div', { class: 'stat-num', text: String(num || 0) }),
        el('div', { class: 'stat-vs ' + t.cls, text: t.text })
      );
    }
    var cancel = stats.cancelCount != null ? stats.cancelCount : ((stats.resultCounts || {})['退訂'] || 0);
    return el('div', { class: 'stats-4' },
      one(first || '帶看', stats.visitCount, vs.visitCount),
      one('下訂', stats.orderCount, vs.orderCount),
      one('成交', stats.dealCount, vs.dealCount),
      one('退訂', cancel, vs.cancelCount)
    );
  }

  /* v7.5：點進某位業務（或業務看自己）時，列出該月逐筆看車／收車回報 */
  function mdOf(s) { var p = String(s || '').split('-'); return p.length < 3 ? (s || '') : Number(p[1]) + '/' + Number(p[2]); }
  function clip(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function detailRow(r, kind) {
    var isBuy = kind === 'buy';
    var date = isBuy ? r.buyDate : r.visitDate;
    var who = isBuy ? (r.sellerName || '（未填賣方）') : (r.customerName || '（未填稱呼）');
    var car = isBuy ? [r.carModel, r.carYear].filter(Boolean).join(' ') : r.carModel;
    var f = SD.flagsOf(r);
    var tags = SD.flagList(r);
    if (f.followStatus) tags = tags.concat([f.followStatus]);
    var note = SD.cleanNote(r);
    return el('div', { class: 'detail-row' },
      el('div', { class: 'detail-date', text: mdOf(date) }),
      el('div', { class: 'detail-main' },
        el('div', { class: 'detail-who' }, el('span', { text: who }), r.heat ? el('span', { class: 'badge badge-heat-' + r.heat, text: r.heat }) : null),
        el('div', { class: 'detail-meta', text: [car, SD.sourceDisplay(r)].filter(Boolean).join(' ｜ ') }),
        tags.length ? el('div', { class: 'detail-tags' }, tags.map(function (t) { return el('span', { class: 'badge badge-result-' + t, text: t }); })) : null,
        note ? el('div', { class: 'detail-note', text: clip(note, 70) }) : null
      )
    );
  }

  /* v8：改成「畫在指定容器」的模組。舊頁面照舊由 SD.start 呼叫；工作台（/app/）用 SD.MonthPage.mount(ctx, opts)，
   * ctx.setApp 會把畫面畫進工作台自己的容器。 */
  async function mountMonthPage(ctx, mopts) {
      mopts = mopts || {};
      var setApp = ctx.setApp || SD.setApp;
      var me = ctx.me;
      var isMgr = SD.isManagerRole(me.role);
      var kind = SD.initialKind();
      var updating = false;
      function first() { return kind === 'buy' ? '估車' : '帶看'; }
      function title() { return kind === 'buy' ? '本月收車成績' : '本月賣車成績'; }
      function switchKind(k) { kind = k; staffId = ''; viewingName = ''; refresh(); window.scrollTo(0, 0); }
      var month = ctx.month();
      var maxMonth = ctx.month();
      var staffId = '';
      var viewingName = '';
      var data = null;

      var loading = false;
      var seq = 0;
      var detail = null;      // 逐筆明細（listVisitsRange／listBuysRange）
      var detailKey = '';
      var detailErr = null;
      var detailSeq = 0;

      async function loadDetail() {
        if (!data || data.scope !== 'self') return;
        var my = ++detailSeq;
        var forKind = kind;
        var key = (forKind === 'buy' ? 'buyrange_' : 'visitrange_') + month + '_' + (data.staffId || '');
        if (detailKey !== key) { detail = ctx.cacheGet(key); detailKey = key; }
        detailErr = null;
        render();
        var payload = { month: month };
        if (isMgr && data.staffId) payload.staffId = data.staffId;
        try {
          var fresh = await ctx.api(forKind === 'buy' ? 'listBuysRange' : 'listVisitsRange', payload);
          ctx.cacheSet(key, fresh);
          if (my !== detailSeq) return;
          detail = fresh;
          render();
        } catch (err) {
          if (my !== detailSeq) return;
          detailErr = err;
          render();
        }
      }

      function detailSection() {
        var label = kind === 'buy' ? '收車' : '看車';
        var head = el('div', { class: 'section-title' },
          el('span', { text: '逐筆' + label + '回報' }),
          detail && detail.counts ? el('span', { class: 'count', text: detail.counts.count + ' 筆' }) : null
        );
        if (detailErr && !detail) {
          var txt = SD.isUpdatingError(detailErr) ? '逐筆明細需要後端更新（v7.5）後才看得到。' : ('無法載入逐筆明細：' + (detailErr.message || '請稍後再試'));
          return [head, el('div', { class: 'empty', text: txt })];
        }
        if (!detail) return [head, SD.loadingNote('讀取中…')];
        var recs = detail.records || [];
        if (!recs.length) return [head, el('div', { class: 'empty', text: '這個月沒有' + label + '回報。' })];
        return [head, el('div', { class: 'card detail-list' }, recs.map(function (r) { return detailRow(r, kind); }))];
      }

      function prevDisabled() { return false; }
      function nextDisabled() { return month >= maxMonth; }

      function render() {
        document.title = title() + '｜SD上達_業務系統';
        if (updating) {
          setApp([
            SD.topbar(me),
            SD.pageHead(title(), 'My month', SD.ICO.chart),
            el('div', { class: 'wrap' }, SD.kindSwitch(kind, switchKind), SD.updatingCard())
          ]);
          return;
        }
        if (!data) {
          setApp([
            SD.topbar(me),
            SD.pageHead(title(), 'My month', SD.ICO.chart),
            el('div', { class: 'wrap' },
              SD.kindSwitch(kind, switchKind),
              el('div', { class: 'month-nav' }, el('div', { class: 'label', text: SD.ymLabel(month) })),
              SD.loadingNote('讀取中…'), SD.skeleton(5))
          ]);
          return;
        }
        var stats = data.stats || {};
        var goal = data.goal || stats.goal || { set: false };
        var prevM = data.previousMonth;
        var canNext = !nextDisabled();

        var nav = el('div', { class: 'month-nav' },
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': '上一個月', onclick: function () { month = SD.shiftMonth(month, -1); refresh(); } }, SD.svg(SD.ICO.chevL, 'ico')),
          el('div', { class: 'label', text: SD.ymLabel(month) }),
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': '下一個月', disabled: !canNext, onclick: function () { if (month < maxMonth) { month = SD.shiftMonth(month, 1); refresh(); } } }, SD.svg(SD.ICO.chevR, 'ico'))
        );

        var kids = [SD.kindSwitch(kind, switchKind), nav];
        if (loading) kids.push(SD.loadingNote('更新中…'));

        if (isMgr && data.scope === 'self') {
          kids.push(el('button', { class: 'back-link', type: 'button', text: '← 返回全店', onclick: function () { staffId = ''; viewingName = ''; refresh(); } }));
          kids.push(el('p', { class: 'hint', style: { margin: '0 0 12px' }, text: '檢視：' + (data.staffName || viewingName) + '（' + data.staffId + '）' }));
        }

        kids.push(statTriple(stats, first()));
        kids.push(el('p', { class: 'check-hint', style: { margin: '6px 0 10px' }, text: '每一筆回報都算一次' + first() + '；下訂、成交、退訂另外計算，不會扣掉' + first() + '數。' }));
        kids.push(el('div', { class: 'rates' },
          el('div', { class: 'rate' },
            el('div', { class: 'rate-label', text: '成交率' }),
            el('div', { class: 'rate-num', text: SD.pct(stats.dealRate) })
          ),
          el('div', { class: 'rate' },
            el('div', { class: 'rate-label', text: '下訂率' }),
            el('div', { class: 'rate-num', text: SD.pct(stats.orderRate) })
          )
        ));

        kids.push(el('div', { class: 'section-title', text: '目標進度' }));
        kids.push(el('div', { class: 'card' }, goalBlock(goal, stats, first())));

        kids.push(el('div', { class: 'section-title', text: '客戶來源' }));
        kids.push(el('div', { class: 'card' }, bars(SD.mergeSourceCounts(data.sourceCounts || stats.sourceCounts))));

        var prev = data.previous || {};
        kids.push(el('div', { class: 'section-title', text: '對照 ' + SD.ymLabel(prevM) }));
        kids.push(el('div', { class: 'card' },
          el('div', { class: 'visit-meta', text: first() + ' ' + (prev.visitCount || 0) + '　下訂 ' + (prev.orderCount || 0) + '　成交 ' + (prev.dealCount || 0) + '　退訂 ' + (prev.cancelCount || 0) }),
          el('div', { class: 'visit-meta', text: '成交率 ' + SD.pct(prev.dealRate) + '　下訂率 ' + SD.pct(prev.orderRate) })
        ));

        if (data.scope === 'self') {
          kids = kids.concat(detailSection());
        }

        if (isMgr && data.scope === 'store' && data.staffTable) {
          kids.push(el('div', { class: 'section-title', text: '各業務成績' }));
          var rows = data.staffTable.filter(function (row) {
            var n = (row.stats && row.stats.visitCount) || 0;
            if (SD.isManagerRole(row.role) && n === 0) return false;
            return true;
          }).sort(function (a, b) {
            var av = (a.stats && a.stats.visitCount) || 0;
            var bv = (b.stats && b.stats.visitCount) || 0;
            if (av !== bv) return bv - av;
            return String(a.staffId).localeCompare(String(b.staffId), 'zh-Hant');
          });
          var table = el('div', { class: 'card', style: { padding: '6px 8px' } },
            el('div', { class: 'staff-row r7 staff-head' },
              el('span', { text: '姓名' }),
              el('span', { class: 'n', text: first() }),
              el('span', { class: 'n', text: '下訂' }),
              el('span', { class: 'n', text: '成交' }),
              el('span', { class: 'n', text: '退訂' }),
              el('span', { class: 'n', text: '成交率' }),
              el('span', {})
            )
          );
          rows.forEach(function (row) {
            var st = row.stats || {};
            table.appendChild(el('button', { class: 'staff-row r7', type: 'button', onclick: function () {
              staffId = row.staffId;
              viewingName = row.name;
              refresh();
            } },
              el('span', { class: 'name', text: row.name }),
              el('span', { class: 'n', text: String(st.visitCount || 0) }),
              el('span', { class: 'n', text: String(st.orderCount || 0) }),
              el('span', { class: 'n', text: String(st.dealCount || 0) }),
              el('span', { class: 'n', text: String(st.cancelCount || 0) }),
              el('span', { class: 'n', text: SD.pct(st.dealRate) }),
              el('span', { class: 'chev', text: '›' })
            ));
          });
          kids.push(table);
        }

        setApp([
          SD.topbar(me),
          SD.pageHead(title(), 'My month', SD.ICO.chart),
          el('div', { class: 'wrap' }, kids)
        ]);
      }

      // 先顯示上次的資料（或骨架），背景拿最新的再更新畫面
      async function refresh() {
        var my = ++seq;
        var payload = { month: month };
        if (staffId) payload.staffId = staffId;
        var forKind = kind;
        var name = (forKind === 'buy' ? 'buymonth_' : 'month_') + month + '_' + (staffId || '');
        data = ctx.cacheGet(name);
        detail = null; detailKey = ''; detailErr = null; detailSeq++;
        updating = false;
        loading = true;
        render();
        try {
          var fresh = await ctx.api(forKind === 'buy' ? 'buyMonth' : 'monthStats', payload);
          ctx.cacheSet(name, fresh);
          if (my !== seq) return;
          data = fresh;
          loading = false;
          render();
          if (data && data.scope === 'self') loadDetail();
        } catch (err) {
          if (my !== seq) return;
          loading = false;
          if (forKind === 'buy' && SD.isUpdatingError(err)) { updating = true; render(); return; }
          if (data) { render(); ctx.toast('更新失敗：' + (err.message || '請稍後再試')); }
          else setApp([SD.topbar(me), SD.errorScreen('無法載入本月成績', err.message, refresh)]);
        }
      }

      await refresh();
  }
  SD.MonthPage = { mount: mountMonthPage };
  if (!SD.WORKBENCH) {
    SD.start({
      page: 'month',
      liffId: (window.SD_CONFIG || {}).liffIds.month,
      onReady: function (ctx) { return mountMonthPage(ctx, {}); }
    });
  }
})();

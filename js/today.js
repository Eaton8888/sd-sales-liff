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
    if (kind === 'note') return replyOpen.id === rec.staffId && replyOpen.date === rec.date;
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
    var focusId = 'focus-note-' + n.staffId;
    var cls = 'card note-card' + (opts.highlight ? ' is-focus' : '');
    return el('div', { class: cls, id: focusId, 'data-focus': 'note:' + n.staffId },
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

  SD.start({
    page: 'today',
    liffId: (window.SD_CONFIG || {}).liffIds.today,
    onReady: async function (ctx) {
      var me = ctx.me;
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
      var deepFocus = SD.qp('focus') || '';
      var deepId = SD.qp('id') || '';
      var deepStaff = SD.qp('staffId') || '';
      var deepApplied = false;

      if (isMgr && SD.qp('scope') === 'store') { scope = 'store'; filterId = ''; }
      if (isMgr && SD.qp('scope') === 'self') { scope = 'self'; filterId = me.staffId; }
      if (deepFocus === 'buy' || SD.qp('mode') === 'buy') kind = 'buy';
      if (isMgr && (deepFocus === 'visit' || deepFocus === 'note' || deepFocus === 'buy')) {
        scope = SD.qp('scope') === 'self' ? 'self' : 'store';
        if (scope === 'store') filterId = '';
      }

      var loading = false;
      var noteDirty = false;
      var seq = 0;
      function cacheName() { return (kind === 'buy' ? 'buytoday_' : 'today_') + viewDate + '_' + scope + '_' + (filterId || ''); }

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
        if (!noteDirty) {
          if (summary.dailyNote != null) note = summary.dailyNote;
          else if (scope === 'self') note = summary.dailyNote || note;
        }
      }

      function replyHandlers() {
        return {
          isMgr: isMgr,
          replyOpen: replyOpen,
          onOpen: function (k, rec) {
            if (k === 'visit') replyOpen = { kind: 'visit', id: rec.visitId };
            else if (k === 'buy') replyOpen = { kind: 'buy', id: rec.buyId };
            else replyOpen = { kind: 'note', id: rec.staffId, date: rec.date };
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
        else { action = 'replyDailyNote'; payload.date = rec.date || viewDate; payload.staffId = rec.staffId; }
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
        return note ? '更新工作日誌' : '提交今日工作日誌';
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
          var rec = await ctx.api('saveDailyNote', { date: viewDate, note: text });
          note = rec.note;
          noteDirty = false;
          ctx.toast(rec.updated ? '工作日誌已更新' : '工作日誌已提交');
          if (summary) summary.dailyNote = rec.note;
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
        refresh();
        window.scrollTo(0, 0);
      }

      function inboxCounts() {
        var notes = (summary && summary.dailyNotes) || [];
        var pendingNotes = notes.filter(pendingJournal).length;
        var pendingVisits = visits.filter(pendingRemark).length;
        var recs = (kind === 'buy' ? (buyData && buyData.records) : (buyInbox && buyInbox.records)) || [];
        var pendingBuys = recs.filter(pendingRemark).length;
        return { pendingNotes: pendingNotes, pendingRemarks: pendingVisits + pendingBuys };
      }

      function inboxBar() {
        if (!isMgr || scope !== 'store') return null;
        var c = inboxCounts();
        return el('div', { class: 'inbox-bar' },
          el('div', { class: 'inbox-sum', text: '待回覆：日誌' + c.pendingNotes + '筆/備註' + c.pendingRemarks + '筆' }),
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

      var sendingCard = false;

      function scopeLabel() {
        if (isMgr && scope === 'store' && !filterId) return '全店總覽（' + (me.name || me.staffId) + '）';
        if (isMgr && filterId) {
          var found = staffOptions.filter(function (s) { return s.staffId === filterId; })[0];
          if (found && found.name) return found.name;
          if (filterId === me.staffId) return me.name || me.staffId;
          return filterId;
        }
        return me.name || me.staffId;
      }

      function journalList() {
        if (summary && Array.isArray(summary.dailyNotes)) {
          return summary.dailyNotes.filter(function (n) { return n && String(n.note || '').trim(); });
        }
        var meta = summary && summary.dailyNoteMeta;
        if (meta && String(meta.note || '').trim()) return [meta];
        if (summary && String(summary.dailyNote || '').trim()) {
          return [{
            note: summary.dailyNote,
            staffId: me.staffId,
            staffName: me.name,
            managerReply: (meta && meta.managerReply) || ''
          }];
        }
        return [];
      }

      function sharePayload() {
        var visitsList = visits || [];
        var buys = (kind === 'buy' ? (buyData && buyData.records) : (buyInbox && buyInbox.records)) || [];
        var buySum = kind === 'buy' ? buyData : buyInbox;
        var journals = journalList();
        var visitCount = summary && summary.visitCount != null ? summary.visitCount : visitsList.length;
        var dealCount = countsOf(summary || {}).deal;
        var buyCount = buySum && buySum.appraisalCount != null ? buySum.appraisalCount : buys.length;
        return {
          date: viewDate,
          scope: isMgr && scope === 'store' && !filterId ? 'store' : 'self',
          scopeLabel: scopeLabel(),
          visitCount: visitCount,
          dealCount: dealCount,
          buyCount: buyCount,
          noteCount: visitsList.filter(hasRemark).length + buys.filter(hasRemark).length,
          journalCount: journals.length,
          pendingNotes: journals.filter(pendingJournal).length,
          pendingRemarks: visitsList.filter(pendingRemark).length + buys.filter(pendingRemark).length
        };
      }

      function sendCardButton() {
        return el('button', {
          class: 'btn btn-primary btn-block btn-send-card',
          type: 'button',
          id: 'send-today-card',
          onclick: sendTodayCard
        },
          SD.svg(SD.ICO.send, 'ico'),
          el('span', { text: '傳送今日總結卡片至聊天室' })
        );
      }

      async function ensureShareData() {
        var payload = { date: viewDate };
        if (isMgr && scope === 'self') payload.staffId = filterId || me.staffId;
        if (isMgr && scope === 'store' && filterId) payload.staffId = filterId;
        var listPayload = { date: viewDate };
        if (payload.staffId) listPayload.staffId = payload.staffId;
        var needSummary = !summary;
        var needBuy = !(kind === 'buy' ? buyData : buyInbox);
        if (!needSummary && !needBuy) return;
        try {
          var calls = [];
          if (needSummary) {
            calls.push(Object.assign({ action: 'todaySummary' }, payload));
            calls.push(Object.assign({ action: 'listToday' }, listPayload));
          }
          if (needBuy) calls.push(Object.assign({ action: 'buyToday' }, payload));
          var r = await ctx.batch(calls);
          var i = 0;
          if (needSummary) {
            if (r[i] && !(r[i] instanceof Error)) {
              summary = r[i];
              if (r[i + 1] && !(r[i + 1] instanceof Error)) visits = r[i + 1].visits || [];
            }
            i += 2;
          }
          if (needBuy && r[i] && !(r[i] instanceof Error)) {
            if (kind === 'buy') buyData = r[i];
            else buyInbox = r[i];
          }
        } catch (err) {
          console.warn('[SD] 補抓今日總結資料失敗', err);
        }
      }

      async function sendTodayCard() {
        if (sendingCard) return;
        sendingCard = true;
        var btn = document.getElementById('send-today-card');
        if (btn) btn.disabled = true;
        try {
          await ensureShareData();
          var flex = SD.todaySummaryShareFlex(sharePayload());
          await SD.sendFlexToChat(flex, { successToast: '已傳送今日總結卡片到聊天室' });
        } catch (err) {
          console.warn('[SD] 傳送今日總結卡片失敗', err);
          ctx.toast('卡片未能送出，請稍後再試');
        } finally {
          sendingCard = false;
          var again = document.getElementById('send-today-card');
          if (again) again.disabled = false;
        }
      }

      function statsKids(kindName, data, cnt) {
        if (filterMode) return [];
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
        if (!(isMgr && scope === 'store')) return { all: [], visible: [] };
        if (!filterId) {
          var all = (summary && summary.dailyNotes) || [];
          return { all: all, visible: all.filter(function (n) { return cardPassesFilter(filterMode, n, 'note'); }) };
        }
        if (summary && summary.dailyNoteMeta && String(summary.dailyNoteMeta.note || '').trim()) {
          var one = [summary.dailyNoteMeta];
          return { all: one, visible: one.filter(function (n) { return cardPassesFilter(filterMode, n, 'note'); }) };
        }
        return { all: [], visible: [] };
      }

            function isHighlight(kindName, rec) {
        if (kindName === 'visit') return deepFocus === 'visit' && rec.visitId === deepId;
        if (kindName === 'buy') return deepFocus === 'buy' && rec.buyId === deepId;
        if (kindName === 'note') return deepFocus === 'note' && rec.staffId === (deepStaff || rec.staffId);
        return false;
      }

      function buyCardOpts(b) {
        return Object.assign({ highlight: isHighlight('buy', b) }, replyHandlers());
      }

      function renderBuy(headExtra, showStaff) {
        var kids = headExtra.slice();
        var bar = inboxBar();
        if (bar) kids.push(bar);
        if (buyData) kids.push(sendCardButton());
        if (buyUpdating) {
          kids.push(SD.updatingCard());
        } else if (!buyData) {
          kids.push(SD.loadingNote('讀取中…'), SD.skeleton(5));
        } else {
          var c = countsOf(buyData);
          if (loading) kids.push(SD.loadingNote('更新中…'));
          kids = kids.concat(statsKids('buy', buyData, c));
          var fu = (buyData.followUps || []).filter(function (b) { return cardPassesFilter(filterMode, b, 'buy'); });
          var recs = (buyData.records || []).filter(function (b) { return cardPassesFilter(filterMode, b, 'buy'); });
          var feed = [];
          if (fu.length) {
            feed.push(el('div', { class: 'section-title' }, el('span', { text: '今日待跟進' }), el('span', { class: 'count', text: fu.length + ' 筆' })));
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
        SD.setApp([
          SD.topbar(me),
          SD.pageHead('今日總結', 'Today｜收車', SD.ICO.cal),
          el('div', { class: 'wrap' }, kids)
        ]);
      }

      function render() {
        var headExtra = [SD.kindSwitch(kind, switchKind)];
        if (isMgr) {
          headExtra.push(el('div', { class: 'tabs' },
            el('button', { class: 'tab' + (scope === 'store' ? ' is-on' : ''), type: 'button', text: '全店', onclick: function () { scope = 'store'; filterId = ''; refresh(); } }),
            el('button', { class: 'tab' + (scope === 'self' ? ' is-on' : ''), type: 'button', text: '個人', onclick: function () { scope = 'self'; filterId = me.staffId; refresh(); } })
          ));
          if (scope === 'store') {
            var sel = el('select', { class: 'select', onchange: function (e) { filterId = e.target.value; refresh(); } });
            sel.appendChild(el('option', { value: '', text: '全部業務' }));
            staffOptions.forEach(function (s) {
              sel.appendChild(el('option', { value: s.staffId, text: s.name + '（' + s.staffId + '）' }));
            });
            sel.value = filterId;
            headExtra.push(el('div', { class: 'field' }, el('label', { class: 'label', text: '篩選業務' }), sel));
          }
        }

        var showStaff = isMgr && !(scope === 'self' && (filterId === me.staffId || !filterId));
        if (isMgr && scope === 'store' && !filterId) showStaff = true;

        if (kind === 'buy') { renderBuy(headExtra, showStaff); afterRender(); return; }

        if (!summary) {
          SD.setApp([
            SD.topbar(me),
            SD.pageHead('今日總結', 'Today', SD.ICO.cal),
            el('div', { class: 'wrap' }, headExtra, SD.loadingNote('讀取中…'), SD.skeleton(5))
          ]);
          return;
        }

        var cnt = countsOf(summary);
        var rh = replyHandlers();
        var kids = headExtra.concat(loading ? [SD.loadingNote('更新中…')] : []);
        var bar = inboxBar();
        if (bar) kids.push(bar);
        kids.push(sendCardButton());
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
            el('span', { text: '今日待跟進' }),
            el('span', { class: 'count', text: fu.length + ' 筆' })
          ));
          feed.push(fu.map(function (v) { return visitCard(v, showStaff, Object.assign({ highlight: isHighlight('visit', v) }, rh)); }));
        }
        if (vis.length) {
          feed.push(el('div', { class: 'section-title' },
            el('span', { text: '今日看車列表' }),
            el('span', { class: 'count', text: vis.length + ' 筆' })
          ));
          feed.push(vis.map(function (v) { return visitCard(v, showStaff, Object.assign({ highlight: isHighlight('visit', v) }, rh)); }));
        }
        if (filterMode && !jn.visible.length && !fu.length && !vis.length) {
          feed.push(el('div', { class: 'empty', text: '目前篩選條件下沒有符合的紀錄。' }));
        }
        if (feed.length) kids.push(el('div', { class: 'today-feed' }, feed));

        if (!isMgr || scope === 'self' || (filterId === me.staffId) || (isMgr && scope === 'store' && !filterId)) {
          /* 主管在全店檢視時仍可寫自己的工作日誌 */
          var myMeta = summary.dailyNoteMeta;
          if (!myMeta && isMgr && scope === 'store' && summary.dailyNotes) {
            myMeta = (summary.dailyNotes || []).filter(function (n) { return n.staffId === me.staffId; })[0] || null;
          }
          kids.push(el('div', { class: 'section-title', text: isMgr && scope === 'store' && !filterId ? '我的每日工作日誌' : '每日工作日誌' }));
          kids.push(el('p', { class: 'check-hint', text: '選填，不強制' }));
          if (myMeta && String(myMeta.managerReply || '').trim()) {
            kids.push(SD.replyThread(myMeta));
          }
          kids.push(el('div', { class: 'card' },
            el('textarea', { class: 'textarea', id: 'daily-note', maxlength: '2000', placeholder: '今天的狀況、待跟進重點…', oninput: function (e) { note = e.target.value; noteDirty = true; } }, note || ''),
            el('div', { class: 'banner is-hidden', id: 'note-err', style: { marginTop: '12px' } }),
            el('button', { class: 'btn btn-primary btn-block', type: 'button', id: 'save-note', style: { marginTop: '12px' }, text: journalButtonLabel(), onclick: saveNote })
          ));
        }

        SD.setApp([
          SD.topbar(me),
          SD.pageHead(isMgr && scope === 'store' && !filterId ? '今日總結（全店）' : '今日總結', 'Today', SD.ICO.cal),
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
        if (deepApplied || !deepFocus) return;
        var sel = '';
        if (deepFocus === 'visit' && deepId) sel = '#focus-visit-' + CSS.escape(deepId);
        else if (deepFocus === 'buy' && deepId) sel = '#focus-buy-' + CSS.escape(deepId);
        else if (deepFocus === 'note') sel = '#focus-note-' + CSS.escape(deepStaff || '');
        if (!sel) { deepApplied = true; return; }
        var node = document.querySelector(sel);
        if (!node) return;
        deepApplied = true;
        node.classList.add('is-focus');
        try { node.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { node.scrollIntoView(); }
        if (isMgr && !replyOpen) {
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
        var fid = ae && (ae.id === 'daily-note' || (ae.id && ae.id.indexOf('reply-') === 0)) ? ae.id : '';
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
        var name = cacheName();
        var cached = ctx.cacheGet(name);
        summary = null;
        buyData = null;
        buyUpdating = false;
        var forKind = kind;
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
            else SD.setApp([SD.topbar(me), SD.errorScreen('無法載入今日收車', err.message, refresh)]);
            return;
          }
          if (summary) { renderKeepFocus(); ctx.toast('更新失敗：' + (err.message || '請稍後再試')); }
          else SD.setApp([SD.topbar(me), SD.errorScreen('無法載入今日總結', err.message, refresh)]);
        }
      }

      await refresh();
    }
  });
})();

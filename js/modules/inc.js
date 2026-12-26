/**
 * 🚨 案件處置通報 (modules/inc.js)，對應後端 Notice.gs 的 moduleIncident_。
 * 老師填完送出 → 後台直接寄信給主任（概要＝信件主旨），信內自動註明發送人與時間；紀錄留在試算表。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, ask = A.ask;
var st = { people: [], directors: 0, rows: [], seesAll: false, loaded: false, open: {}, pq: '', sel: {} }; // sel：已勾選的協同處理老師，搜尋時不會消失
function C(a, p) { return A.call('inc.' + a, p || {}); }
function pad(n) { return ('0' + n).slice(-2); }
function nowLocal() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
async function reload() { var a = await A.api('inc.people', {}), b = await A.api('inc.list', {}); st.people = a.people || []; st.directors = a.directors || 0; st.rows = b.rows || []; st.seesAll = !!b.seesAll; st.loaded = true; }
function peopleBox() {
  var q = st.pq.trim();
  return st.people.map(function (p) {
    var label = p.Name + (p.Title ? '（' + p.Title + '）' : '') + (p.Class ? ' ' + p.Class : ''), hide = q && label.indexOf(q) < 0;
    return '<label class="chk" style="display:' + (hide ? 'none' : 'inline-flex') + ';gap:4px;margin:3px 10px 3px 0"><input type="checkbox" name="u" value="' + esc(p.UserID) + '"' + (st.sel[p.UserID] ? ' checked' : '') + '> ' + esc(label) + '</label>';
  }).join('') || '<div class="muted">目前沒有其他人員可以選</div>';
}
function pickedTxt() { var L = st.people.filter(function (p) { return st.sel[p.UserID]; }).map(function (p) { return p.Name; }); return L.length ? '已選：' + L.join('、') : '還沒有勾選'; }
function form() {
  return '<form class="card" data-submit="incSend"><h3 style="margin-top:0">🚨 案件處置通報</h3>' +
    '<div class="note" style="margin-bottom:12px">送出後，系統會<b>立刻寄信給主任</b>' + (st.directors ? '（共 ' + st.directors + ' 位）' : '') + '，<b>概要會當成信件主旨</b>，並自動註明發送人與發送時間。' +
    (st.directors ? '' : '<br><b style="color:#c0392b">目前找不到可以收信的主任（需要職稱是「主任」且有填信箱），請洽創建者。</b>') + '</div>' +
    field('概要（信件主旨）', 'Summary', '', { req: true, max: 60, ph: '例如：戶外活動跌倒擦傷', hint: '這一欄會出現在信件主旨，請不要寫幼兒姓名；姓名請寫在下面的「說明」。' }) +
    field('發生時間', 'OccurredAt', nowLocal(), { type: 'datetime-local', req: true, maxn: nowLocal() }) +
    field('說明', 'Detail', '', { type: 'textarea', req: true, hint: '發生經過，最多 2000 字' }) +
    field('當下處置動作', 'Action', '', { type: 'textarea', req: true, hint: '當下做了什麼處理，最多 1000 字' }) +
    '<div class="f"><span>協同處理老師（可多選，沒有就不用選）</span><input type="search" id="incSearch" placeholder="輸入姓名、職稱或班級來篩選" value="' + esc(st.pq) + '" style="margin-bottom:6px">' +
    '<div id="incPicked" class="muted" style="margin-bottom:6px">' + esc(pickedTxt()) + '</div><div id="incPeople" style="max-height:180px;overflow:auto;border:1px solid var(--line,#ddd);border-radius:8px;padding:6px 10px">' + peopleBox() + '</div></div>' +
    field('其他協同人員（選填）', 'PartnerOther', '', { max: 100, ph: '不在上面名單的人，例如：校護、家長' }) +
    field('需追蹤內容（選填）', 'FollowUp', '', { type: 'textarea', hint: '後續要追蹤、聯絡或處理的事，最多 1000 字' }) +
    '<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" type="submit">🚨 送出並寄給主任</button></div></form>';
}
function line(k, v) { return v ? '<div style="margin:4px 0"><span class="muted">' + k + '：</span><span style="white-space:pre-wrap">' + esc(v) + '</span></div>' : ''; }
function item(r) {
  var open = !!st.open[r.IncID];
  return '<div class="card" style="margin:8px 0"><div class="row" style="justify-content:space-between;gap:8px;align-items:flex-start"><div style="min-width:0"><b>' + esc(r.Summary) + '</b>' +
    '<div class="muted">' + esc(r.SentAt) + '　發送人：' + esc(r.SentByName) + '　' + (r.MailOk ? '✉️ 已寄給 ' + esc(r.MailTo) : '<b style="color:#c0392b">⚠️ 郵件沒寄出，請直接向主任報備</b>') + '</div></div>' +
    '<button class="btn ghost sm" data-act="incToggle" data-id="' + esc(r.IncID) + '">' + (open ? '收合' : '看內容') + '</button></div>' +
    (open ? '<div style="margin-top:8px;border-top:1px solid #eee;padding-top:6px">' + line('發生時間', r.OccurredAt) + line('說明', r.Detail) + line('當下處置動作', r.Action) + line('協同處理老師', r.Partners) + line('需追蹤內容', r.FollowUp) + line('通報編號', r.IncID) + '</div>' : '') + '</div>';
}
A.registerModule({
  id: 'inc', name: '案件處置通報', icon: '🚨',
  tabs: function () { return [{ id: 'new', label: '📝 新增通報' }, { id: 'list', label: '📋 通報紀錄' }]; },
  load: async function (tab) { if (tab === 'new') { st.sel = {}; st.pq = ''; } await reload(); },
  render: function (tab) {
    if (!st.loaded) return emptyMsg('載入中…');
    if (tab === 'new') return form();
    return '<div class="muted" style="margin:0 2px 10px">' + (st.seesAll ? '所有人送出的通報都在這裡。' : '這裡是您送出過的通報。') + '</div>' + (st.rows.length ? st.rows.map(item).join('') : emptyMsg('目前還沒有通報紀錄'));
  },
  actions: {
    incToggle: function (el) { st.open[el.dataset.id] = !st.open[el.dataset.id]; A.renderView(); }
  },
  onChange: function (e) { var t = e.target; if (t && t.name === 'u' && t.closest('#incPeople')) { if (t.checked) st.sel[t.value] = true; else delete st.sel[t.value]; var b = document.getElementById('incPicked'); if (b) b.textContent = pickedTxt(); } },
  onInput: function (e) { if (e.target && e.target.id === 'incSearch') { st.pq = e.target.value; var box = document.getElementById('incPeople'); if (box) box.innerHTML = peopleBox(); } },
  submits: {
    incSend: async function (f) {
      var d = formData(f), ids = st.people.map(function (p) { return p.UserID; }).filter(function (id) { return st.sel[id]; });
      var miss = [['Summary', '概要'], ['OccurredAt', '發生時間'], ['Detail', '說明'], ['Action', '當下處置動作']].filter(function (x) { return !String(d[x[0]] || '').trim(); });
      if (miss.length) { A.toast('還沒填寫：' + miss.map(function (x) { return x[1]; }).join('、'), 'err'); var el = f.querySelector('[name=' + miss[0][0] + ']'); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } return; }
      if (!await ask('確定送出嗎？系統會立刻寄信給主任，主旨是「' + d.Summary + '」（請確認沒有幼兒姓名），信裡會註明您的姓名與現在的時間。', '送出')) return;
      var btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try { var r = await C('send', { Summary: d.Summary, OccurredAt: d.OccurredAt, Detail: d.Detail, Action: d.Action, partners: ids, PartnerOther: d.PartnerOther, FollowUp: d.FollowUp }); }
      finally { if (btn) btn.disabled = false; }
      if (!r.mailOk) A.toast(r.message, 'err');
      st.loaded = false; st.pq = ''; st.sel = {}; await reload(); A.go('mod:inc', 'list');
    }
  }
});
})();

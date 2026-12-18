/**
 * 🗓 放假／補班 (modules/hol.js)，對應後端 Duty.gs 的 moduleHoliday_。
 * 放在最上面的選單；只有主任與創建者看得到、能修改。設定一次，課後班與寒暑假兩邊同時生效。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, toast = A.toast;
var WD = ['日', '一', '二', '三', '四', '五', '六'], st = { rows: null };
function C(a, p) { return A.call('hol.' + a, p || {}); }
function can(u) { return !!(u && u.Can && u.Can.indexOf('holidays') >= 0); }
function today() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
function wdName(ds) { return WD[new Date(ds + 'T00:00:00Z').getUTCDay()]; }
async function reload() { st.rows = (await A.api('hol.list')).rows || []; if (A.hol && A.hol.setSchool) A.hol.setSchool(st.rows); }
function view() {
  var rows = st.rows || [];
  var h = '<form class="card" data-submit="holSave"><h3 style="margin-top:0">🗓 新增放假／補班</h3><p class="muted" style="margin-top:0">政府的國定假日（月曆上的紅字）本來就會自動休息。這裡可以另外設定：<b>放假</b>＝學校自己加的休息日（例如彈性放假、停班）；<b>補班</b>＝學校要上班的日子（例如週六補班，或國定假日仍要上班）。設定會蓋過政府的假日資料，<b>課後班與寒暑假的排班表、點名接送、快速排班都會跟著用</b>。</p>' +
    '<div class="grid2">' + field('類型', 'type', '放假', { type: 'select', options: ['放假', '補班'], req: true }) + field('說明（選填）', 'note', '', { placeholder: '例如：補班、校慶補休' }) + '</div>' +
    '<div class="grid2">' + field('開始日期', 'from', today(), { type: 'date', req: true }) + field('結束日期', 'to', today(), { type: 'date', req: true }) + '</div>' +
    '<button class="btn" type="submit">新增</button></form>' +
    '<div class="sectitle">已設定的放假／補班（' + rows.length + ' 天）</div>';
  if (!rows.length) return h + emptyMsg('還沒有設定。');
  return h + '<div class="card scroll"><table class="tbl"><tr><th>日期</th><th>類型</th><th>說明</th><th>設定人</th><th></th></tr>' + rows.map(function (r) {
    return '<tr><td>' + esc(r.Date) + '（' + wdName(r.Date) + '）</td><td>' + (r.Type === '補班' ? '<span class="badge ok">補班（上班）</span>' : '<span class="badge warn">放假</span>') + '</td><td>' + esc(r.Note || '') + '</td><td>' + esc(r.By || '') + '</td><td><button class="btn ghost sm" data-act="holDel" data-d="' + esc(r.Date) + '">取消</button></td></tr>';
  }).join('') + '</table></div>';
}
A.registerModule({
  id: 'hol',
  topNav: [{ tab: 'main', label: '🗓 放假／補班' }],
  topNavIf: can,
  tabs: function () { return [{ id: 'main', label: '🗓 放假／補班' }]; },
  load: async function () { if (!can(A.S.user)) { st.rows = []; return; } await reload(); },
  render: function () { return can(A.S.user) ? view() : emptyMsg('您沒有設定放假／補班的權限（創建者或主任可以在「人員」為您勾選開放）。'); },
  actions: {
    holDel: async function (el) { await C('remove', { dates: [el.dataset.d] }); await reload(); A.renderView(); }
  },
  submits: {
    holSave: async function (f) {
      var d = formData(f); if (d.to < d.from) { toast('結束日期不能早於開始日期'); return; }
      await C('save', { type: d.type, from: d.from, to: d.to, note: d.note }); await reload(); A.renderView();
    }
  }
});
})();

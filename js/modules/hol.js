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
  return A.holUi.page('holSave', 'holDel', rows, today(), wdName);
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
      if (A.holUi.bad(d)) { toast('選「其他假別」時，請填寫假別名稱'); return; } await C('save', { type: d.type, from: d.from, to: d.to, note: d.note, name: d.name }); await reload(); A.renderView();
    }
  }
});
})();

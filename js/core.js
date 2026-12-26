/**
 * 校務平台前端 - 核心 (core.js)
 * 負責：登入／啟用、首頁（功能入口）、個人資料、人員管理、系統管理、共用工具，
 * 以及「模組」的註冊機制。各項功能（例如圖書借閱）是 js/modules/ 底下各自獨立的檔案。
 * 新增功能的方法請看《擴充指南》。
 */
(function () {
'use strict';
var CFG = window.APP_CONFIG || {};
var ROLE = { 0: '創建者', 1: '後台管理員', 2: '使用者', 9: '借閱人（不能登入）' };
var S = { token: null, user: null, settings: { SchoolName: '校務平台', Classes: [] }, modules: [], view: 'home', mod: null, tab: null, lastTab: {},
  users: null, cfg: null, pq: '', peopleF: '', peoplePerm: '' };
var MODS = {};
var $ = function (s, r) { return (r || document).querySelector(s); };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
var isStaff = function () { return S.user && S.user.Role <= 1; }, isAdmin = function () { return S.user && S.user.Role === 0; };
// 功能權限：Can 由後端算好（創建者全部、後台管理員一般功能、使用者看被勾選開放的；職稱不附帶權限）
var PERM_DEFS = [['shifts', '排班管理（快速排班、貼上排班、刪除、指定代課）'], ['roster', '點名名單設定、學生名冊維護'], ['holidays', '放假／補班設定', 0, 1], ['calendar', '行事曆：新增、修改全體與各班活動'], ['records', '簽到紀錄：看全部老師、統計', 1], ['payroll', '薪資計算', 1], ['review', '補打卡核准', 1]];
function canGrantU() { return !!S.user && (S.user.Role === 0 || (S.user.Role === 1 && S.user.Title === '主任')); } // 能勾選授權的人：創建者、主任
function can(k) { return !!(S.user && S.user.Can && S.user.Can.indexOf(k) >= 0); }
function permBox(u) {
  var own = u.Perms || [], h = '';
  PERM_DEFS.forEach(function (d) {
    var imp = !d[2] && !d[3] && u.Role === 1, on = imp || own.indexOf(d[0]) >= 0, lock = imp; // 後台管理員的一般功能是預設有的，不用勾
    h += '<label style="display:flex;gap:8px;align-items:flex-start;margin:4px 0;font-weight:normal"><input type="checkbox" name="Perm_' + d[0] + '" ' + (on ? 'checked ' : '') + (lock ? 'disabled ' : '') + 'style="margin-top:4px"><span>' + esc(d[1]) + (d[2] ? ' <b style="color:#b3261e">（敏感）</b>' : '') + (imp ? ' <span class="muted">— 後台管理員預設有</span>' : '') + '</span></label>';
  });
  return '<div style="margin:6px 0 12px"><div style="font-weight:600;margin-bottom:4px">額外權限</div><div class="row" style="justify-content:space-between;align-items:center"><span class="muted">只有創建者與主任看得到這一區。</span><button type="button" class="btn ghost sm" data-act="permDir">一鍵勾選主任常用權限</button></div><div class="muted" style="margin-bottom:4px">勾選後，這位同仁就能使用該功能（職稱不會自動附帶權限，要用就在這裡勾）。標示「敏感」的項目涉及個人資料與薪資，請只開放給需要的人。</div>' + h + '</div>';
}

// ───────── 與後端溝通 ─────────
// ───────── 讀取快取：看過的畫面再回去時先秒開舊資料，同時在背景向後台要最新的，有變動才更新畫面 ─────────
var READ_RE = /^(library\.(books|mine|events|staffData|history|stockLog)|(asc|vac)\.(overview|schedule|people|records|rollList|rollRoster|dayList)|notice\.list|fb\.(list|file)|circ\.(list|units)|backup\.status|dir\.list|cal\.list|users|getSettings)$/;
var RCACHE = {}, RCACHE_MAX_AGE = 600000, RCACHE_FRESH = 300;
function cacheClear() { RCACHE = {}; }
function api(action, params) {
  if (!READ_RE.test(action)) { cacheClear(); return apiRaw(action, params); }
  var key = S.token + '|' + action + '|' + JSON.stringify(params || {}), hit = RCACHE[key], now = Date.now();
  if (hit && now - hit.t < RCACHE_MAX_AGE) {
    if (now - hit.t > RCACHE_FRESH && !hit.busy) { // 資料有點舊了：背景偷偷要新的
      hit.busy = true; var v0 = S.view + '|' + S.tab;
      apiRaw(action, params).then(function (d) {
        var j = JSON.stringify(d), cur = RCACHE[key]; if (!cur) return;
        var changed = cur.json !== j; RCACHE[key] = { t: Date.now(), json: j };
        if (changed && v0 === S.view + '|' + S.tab && !$('#modal-root').innerHTML && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) refresh();
      }, function () { if (RCACHE[key]) RCACHE[key].busy = false; });
    }
    return Promise.resolve(JSON.parse(hit.json));
  }
  return apiRaw(action, params).then(function (d) { RCACHE[key] = { t: Date.now(), json: JSON.stringify(d) }; return d; });
}
function apiRaw(action, params) {
  var payload = JSON.stringify({ action: action, token: S.token, params: params || {} });
  if (!CFG.API_URL) return Promise.reject(new Error('網頁尚未設定後台網址（js/config.js 的 API_URL）'));
  return fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: payload, redirect: 'follow' })
    .then(function (r) { return r.json(); }, function () { throw new Error('連線失敗，請檢查網路後再試'); })
    .then(function (o) {
      if (o && o.ok) return o.data;
      var e = new Error((o && o.error) || '伺服器回應異常'); e.code = o && o.code; throw e;
    }, function (e) { throw (e instanceof SyntaxError ? new Error('伺服器回應格式錯誤，請稍後再試') : e); });
}
var busyN = 0;
function busy(on) { busyN += on ? 1 : -1; $('#bar').classList.toggle('on', busyN > 0); }
function toast(msg, kind) { var d = document.createElement('div'); if (kind === 'err') d.className = 'err'; d.textContent = msg; $('#toast').appendChild(d); setTimeout(function () { d.remove(); }, kind === 'err' ? 5200 : 3200); }
function call(action, params) {
  busy(true);
  return api(action, params).then(function (d) { if (d && d.message) toast(d.message); return d; }, function (e) {
    if (e.code === 'AUTH') { leaveCurrent('登入已逾時，請重新登入'); }
    else if (e.code !== 'HOLD') toast(e.message, 'err');
    throw e;
  }).then(function (d) { busy(false); return d; }, function (e) { busy(false); throw e; });
}
var modalActs = {};
function openModal(html, acts) { modalActs = acts || {}; $('#modal-root').innerHTML = '<div class="modal-bg" data-bg="1"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>'; var f = $('#modal-root input,#modal-root select'); if (f && !/Mobi/i.test(navigator.userAgent)) f.focus(); }
function closeModal() { $('#modal-root').innerHTML = ''; modalActs = {}; }
function ask(msg, okText) {
  return new Promise(function (res) {
    openModal('<h3>請確認</h3><p>' + esc(msg) + '</p><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-act="mcancel">取消</button><button class="btn" data-act="mok">' + esc(okText || '確定') + '</button></div>',
      { mcancel: function () { closeModal(); res(false); }, mok: function () { closeModal(); res(true); } });
  });
}

// ───────── 共用元件（模組也可使用） ─────────
function field(label, name, val, o) {
  o = o || {}; var req = o.req ? '<em>*</em>' : '', inner;
  if (o.type === 'select') inner = '<select name="' + name + '"' + (o.req ? ' required' : '') + '>' + o.options.map(function (x) { var v = Array.isArray(x) ? x[0] : x, t = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(v) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select>';
  else if (o.type === 'textarea') inner = '<textarea name="' + name + '">' + esc(val) + '</textarea>';
  else inner = '<input name="' + name + '" type="' + (o.type || 'text') + '" value="' + esc(val) + '"' + (o.req ? ' required' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.ac ? ' autocomplete="' + o.ac + '"' : '') + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.inputmode ? ' inputmode="' + o.inputmode + '"' : '') + (o.min !== undefined && o.min !== null ? ' min="' + o.min + '"' : '') + (o.maxn !== undefined && o.maxn !== null ? ' max="' + o.maxn + '"' : '') + '>';
  return '<label class="f"><span>' + esc(label) + req + '</span>' + inner + (o.hint ? '<div class="muted" style="margin-top:3px">' + esc(o.hint) + '</div>' : '') + '</label>';
}
function classSelect(name, val, req) {
  var cls = (S.settings && S.settings.Classes) || [];
  return field('所在班級', name, val || '', { type: 'select', options: [['', req ? '請選擇' : '（無／行政人員）']].concat(cls.map(function (c) { return [c, c]; })) });
}
function formData(form) { var o = {}; new FormData(form).forEach(function (v, k) { o[k] = v; }); return o; }
var LOADING_MSGS = ['我很努力地在跑了............🏃', '小企鵝正搖搖擺擺地送資料來…🐧', '資料正在排隊洗手，馬上就好！🧼', '老師辛苦了，先喝口水，我來跑～💧', '正在翻找書櫃最上面那一層…📚', '小松鼠把資料藏起來了，找一下下🐿️', '請深呼吸三次，資料就到囉～😮‍💨', '正在幫資料戴好小帽子、排好隊…🎒', '放心，我沒有偷懶，只是腿短而已 🐢', '正在跟 Google 小聲說「拜託快一點」…🙏', '把積木一塊一塊疊好中…🧱', '今天也要笑一個喔，資料快好了 😊', '午睡時間還沒到，我再撐一下下 😪', '正在數有幾隻小綿羊…🐑', '比熊正在把資料甩一甩，蓬蓬的毛都飛起來了…🐶', '小花鹿踮著腳尖，輕輕地把資料送來了…🦌', '海豚跳出水面又潛下去了，資料馬上就到～🐬', '正在把資料擦得亮晶晶，咬一口脆脆的…🍎'];
var LOADING_BAG = []; // 洗牌抽籤：18 句全部隨機輪流出現，抽完一輪才重新洗牌（不會連續重複）
function nextLoadingMsg() {
  if (!LOADING_BAG.length) { LOADING_BAG = LOADING_MSGS.slice(); for (var i = LOADING_BAG.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = LOADING_BAG[i]; LOADING_BAG[i] = LOADING_BAG[j]; LOADING_BAG[j] = t; } }
  return LOADING_BAG.pop();
}
function loadingHtml() { var m = nextLoadingMsg(); return '<div class="empty loading" role="status" aria-live="polite"><span class="spin" aria-hidden="true"></span><span>' + esc(m) + '</span></div>'; }
function emptyMsg(t) { return /^載入中/.test(t) ? loadingHtml() : '<div class="empty">' + esc(t) + '</div>'; }
function parseCSV(text) {
  text = text.replace(/^﻿/, ''); var first = text.split(/\r?\n/)[0] || '', delim = first.indexOf('\t') >= 0 ? '\t' : ',';
  var rows = [], row = [], cur = '', q = false;
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
  return rows;
}
function decodeBuf(buf) { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { try { return new TextDecoder('big5').decode(buf); } catch (e2) { return new TextDecoder('utf-8').decode(buf); } } }

// ───────── 模組註冊 ─────────
/* 模組格式：
   App.registerModule({
     id: 'library',                          // 與後端模組代號相同
     tabs: function (user) { return [{ id: 'x', label: '📖 名稱' }]; },
     load: async function (tab) {},          // 進入分頁前先載入資料
     render: function (tab) { return '<html>'; },
     mount: function (tab) {},               // 畫面畫好之後（選用）
     badge: function (tab) { return 0; },    // 分頁上的紅色數字（選用）
     actions: { name: function (el) {} },    // 對應 data-act="name"
     submits: { name: function (form) {} },  // 對應 data-submit="name"
     onInput: function (e) {}, onChange: function (e) {}   // 輸入與選單事件（選用）
   }); */
function registerModule(m) { MODS[m.id] = m; }

// ───────── 多帳號（共用電腦）：最多 4 位老師同時登入，上方選單切換 ─────────
function maxAccts() { var n = Number(S.settings && S.settings.MaxAccounts); return n >= 1 && n <= 10 ? Math.floor(n) : 4; }
function acctList() { try { var a = JSON.parse(store('accts') || '[]'); return Array.isArray(a) ? a.filter(function (x) { return x && x.tok; }) : []; } catch (e) { return []; } }
function acctSave(a) { store('accts', JSON.stringify(a.slice(0, 10))); }
function acctUser(x) { try { return JSON.parse(x.snap || '{}').user || {}; } catch (e) { return {}; } }
function acctPut(tok, snap) { // 記錄／更新這位老師；同一人重複登入只留最新一筆
  var u = null; try { u = JSON.parse(snap).user; } catch (e) {}
  var a = acctList().filter(function (x) { return x.tok !== tok && !(u && acctUser(x).UserID === u.UserID); }); a.unshift({ tok: tok, snap: snap }); acctSave(a);
}
function acctDrop(tok) { acctSave(acctList().filter(function (x) { return x.tok !== tok; })); }
function serverLogout(tok) { if (!tok || String(tok).indexOf('locked:') === 0) return; try { fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'logout', token: tok, params: {} }), keepalive: true }).catch(function () {}); } catch (e) {} }
function reloadNow() { try { sessionStorage.setItem('ngp_nowel', '1'); } catch (e) {} location.reload(); }
// 主任、後台管理員、創建者：換成別人使用時，這台電腦不保留他們的登入憑證（只留名字），要再進入就得重新輸入密碼
function isPriv(u) { return !!u && (u.Role === 0 || u.Role === 1 || u.Title === '主任'); }
function lockPriv(keepTok) {
  acctSave(acctList().map(function (x) {
    var u = acctUser(x); if (x.locked || x.tok === keepTok || !isPriv(u)) return x;
    serverLogout(x.tok); return { tok: 'locked:' + u.UserID, snap: x.snap, locked: true };
  }));
}
function switchTo(x) { lockPriv(x.tok); store('tok', x.tok); store('meSnap', x.snap); reloadNow(); }
function pickAcct(x) { if (x.locked || isPriv(acctUser(x))) askAcctPw(x); else switchTo(x); }
function askAcctPw(x) {
  var u = acctUser(x);
  openModal('<h3>請輸入「' + esc(u.Name) + '」的密碼</h3><p class="muted" style="margin-top:0">主任、後台管理員與創建者的帳號，切換時要輸入密碼。</p><form data-submit="acctPw"><input type="hidden" name="uid" value="' + esc(u.UserID) + '">' +
    (u.LoginName ? '<input type="hidden" name="loginName" value="' + esc(u.LoginName) + '">' : field('帳號', 'loginName', '', { req: true, max: 20, ac: 'username' })) +
    field('密碼', 'password', '', { type: 'password', req: true, ac: 'current-password' }) + '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">進入</button></div></form>', { mclose: closeModal });
  var p = $('#modal-root input[name=password]'); if (p) p.focus();
}
// 目前這位不能再用（登出或逾時）：一律停下來。還有其他人登入就顯示「請選擇使用者」，沒有就回登入頁；不會自動換成別人
function leaveCurrent(msg) {
  var cur = S.token; if (cur) acctDrop(cur);
  _bcQ = []; if (_bcShown) { closeModal(); _bcShown = ''; }
  S.token = null; S.user = null; if (!cur || store('tok') === cur) { store('tok', null); store('meSnap', null); }
  try { sessionStorage.setItem('ngp_pick', '1'); } catch (e) {} // 別的分頁可能正由另一位使用：這一頁仍要停在選擇畫面
  if (msg) store('ngp_msg', msg);
  WELCOMED = false; location.reload();
}
function logoutAll(msg) { acctList().concat(S.token ? [{ tok: S.token }] : []).forEach(function (x) { serverLogout(x.tok); }); store('accts', null); store('tok', null); store('meSnap', null); if (msg) store('ngp_msg', msg); location.reload(); }
function whoHtml() {
  var list = acctList(), me = S.user, items = list.map(function (x) {
    var u = acctUser(x), on = x.tok === S.token;
    return '<button type="button" class="acct-it' + (on ? ' on' : '') + '" data-act="acctSwitch" data-tok="' + esc(x.tok) + '"><span class="ck">' + (on ? '✓' : '') + '</span><span><b>' + esc(u.Name || '') + '</b><small>' + esc([u.Class, ROLE[u.Role]].filter(Boolean).join(' · ')) + '</small></span></button>';
  }).join('');
  var full = list.length >= maxAccts();
  return '<div class="who"><div class="acct"><button type="button" class="btn ghost sm acct-btn" data-act="acctMenu" aria-haspopup="true">' + esc(me.Name) + ' ▾</button>' +
    '<div class="acct-menu" id="acctMenu" hidden><div class="acct-h">目前使用者：<b>' + esc(me.Name) + '</b>（' + esc(ROLE[me.Role]) + '）</div>' + (list.length > 1 ? '<div class="acct-s">點名字可切換使用者</div>' + items : '') +
    (full ? '<div class="acct-s">已有 ' + list.length + ' 位登入（上限 ' + maxAccts() + ' 位），要加入新的請先登出其中一位</div>' : '<button type="button" class="acct-it" data-act="acctAdd"><span class="ck">＋</span><span><b>加入另一位老師登入</b></span></button>') +
    (list.length > 1 ? '<button type="button" class="acct-it" data-act="logoutAll"><span class="ck">⎋</span><span><b>全部登出</b></span></button>' : '') + '</div></div>' +
    '<button class="btn ghost sm" data-act="logout">登出</button></div>';
}
function idleMinutes() { var m = Number((window.APP_CONFIG || {}).IDLE_MINUTES); return m > 0 ? m : 720; }
function idleText() { var m = idleMinutes(); return m % 60 === 0 ? (m / 60) + ' 小時' : m + ' 分鐘'; }
function idleMark() { store('ngp_act', String(Date.now())); }
function idleCheck() {
  if ((!S.token || !S.user) && !acctList().length) return;
  var last = Number(store('ngp_act') || 0);
  if (last && Date.now() - last > idleMinutes() * 60000) logoutAll('已超過 ' + idleText() + '沒有操作，為了保護資料已自動登出，請重新登入。');
}

// ───────── 登入 / 啟用 ─────────
function brandHero() { return '<div class="hero"><div class="logo">📚</div><h1>' + esc(S.settings.SchoolName) + '</h1></div>'; }
function renderLogin(msg) {
  closeModal(); document.title = S.settings.SchoolName;
  $('#app').innerHTML = '<div class="wrap"><div class="login">' + brandHero() + '<form class="card" data-submit="login" autocomplete="on">' +
    (msg ? '<div class="note bad" style="margin-bottom:12px">' + esc(msg) + '</div>' : '') +
    field('帳號', 'loginName', '', { req: true, ac: 'username', max: 20 }) + field('密碼', 'password', '', { type: 'password', req: true, ac: 'current-password' }) +
    '<button class="btn" style="width:100%">登入</button>' + (S.adding ? '<p style="text-align:center;margin:12px 0 0"><button type="button" class="btn ghost" data-act="acctCancel">取消，回到原本的使用者</button></p>' : '') +
    (!S.adding && !S.token && acctList().length ? '<p style="text-align:center;margin:12px 0 0"><button type="button" class="btn ghost" data-act="toPicker">回到選擇使用者</button></p>' : '') +
    '<p style="text-align:center;margin:14px 0 0"><button type="button" class="btn link" data-act="toActivate">第一次使用或忘記密碼？用「啟用碼」設定</button></p></form></div></div>';
}
function renderPicker(msg) {
  closeModal(); document.title = S.settings.SchoolName;
  $('#app').innerHTML = '<div class="wrap"><div class="login">' + brandHero() + '<div class="card"><h3>請選擇使用者</h3>' + (msg ? '<div class="note bad" style="margin-bottom:12px">' + esc(msg) + '</div>' : '') +
    acctList().map(function (x) { var u = acctUser(x); return '<button type="button" class="acct-it" style="border:1.5px solid var(--line);margin-bottom:8px" data-act="acctPick" data-tok="' + esc(x.tok) + '"><span class="ck">' + (isPriv(u) ? '🔒' : '') + '</span><span><b>' + esc(u.Name || '') + '</b><small>' + esc([u.Class, ROLE[u.Role], isPriv(u) ? '需要密碼' : ''].filter(Boolean).join(' · ')) + '</small></span></button>'; }).join('') +
    '<button type="button" class="btn" style="width:100%;margin-top:6px" data-act="pickLogin">用其他帳號登入</button><p style="text-align:center;margin:14px 0 0"><button type="button" class="btn link" data-act="logoutAll">全部登出</button></p></div></div></div>';
}
function renderActivate1() {
  $('#app').innerHTML = '<div class="wrap"><div class="login">' + brandHero() + '<form class="card" data-submit="checkCode"><h3>輸入啟用碼</h3><p class="muted" style="margin-top:0">啟用碼由管理者提供（例如 AB12-CD34）。第一次使用或忘記密碼時，都用它來設定新密碼。</p>' +
    field('啟用碼', 'code', '', { req: true, max: 12, ph: 'XXXX-XXXX' }) + '<button class="btn" style="width:100%">下一步</button><p style="text-align:center;margin:14px 0 0"><button type="button" class="btn link" data-act="toLogin">回登入頁</button></p></form></div></div>';
}
function renderActivate2(info, code) {
  S.settings = info.settings;
  $('#app').innerHTML = '<div class="wrap"><div class="login">' + brandHero() + '<form class="card" data-submit="activate"><input type="hidden" name="code" value="' + esc(code) + '"><h3>設定帳號與密碼</h3>' +
    (info.needLoginName ? field('登入帳號（自己取，之後登入用）', 'loginName', '', { req: true, max: 20, ac: 'username', hint: '3~20 個英文字母、數字、. _ -' }) : '<div class="note" style="margin-bottom:12px">登入帳號：<b>' + esc(info.loginName) + '</b></div>') +
    field('新密碼', 'password', '', { type: 'password', req: true, ac: 'new-password', hint: '至少 8 個字元，需包含英文字母與數字' }) +
    '<div class="sectitle" style="margin-top:6px">基本資料</div>' +
    field('姓名', 'Name', info.Name === '管理者' ? '' : info.Name, { req: true, max: 30, hint: '請填寫本名' }) + field('暱稱（選填）', 'Nick', '', { max: 20 }) + classSelect('Class', info.Class, true) +
    field('聯絡信箱（逾期提醒與通知會寄到這裡）', 'Email', info.Email, { type: 'email', req: true, ac: 'email' }) + field('聯絡電話（選填）', 'Phone', info.Phone, { type: 'tel', inputmode: 'tel' }) +
    '<button class="btn" style="width:100%">完成設定並登入</button></form></div></div>';
}

// ───────── 外框、導覽、首頁 ─────────
function renderShell() {
  document.title = S.settings.SchoolName;
  // 頂部選單排序：① 全部人都能用 → ② 後台管理員以上才能用 → ③ 只有創建者能用；同一層維持原本順序（不論之後新增什麼功能都照這規則）
  var nav = [['home', '🏠 首頁', null, 0], ['profile', '🙂 個人資料', null, 0]];
  (S.modules || []).forEach(function (info) { var m = MODS[info.id]; if (m && m.topNav && (!m.topNavIf || m.topNavIf(S.user))) m.topNav.forEach(function (t) { nav.push(['mod:' + m.id, t.label, t.tab, t.tier !== undefined ? t.tier : (m.topNavIf ? 1 : 0)]); }); }); // 模組可以把分頁直接放在最上面的選單；t.tier 可指定 0/1/2，沒指定時有 topNavIf 的算 1
  Object.keys(MODS).forEach(function (id) { var m = MODS[id]; if (m && m.parent && m.topNav && (S.modules || []).some(function (x) { return x.id === m.parent; }) && (!m.topNavIf || m.topNavIf(S.user))) m.topNav.forEach(function (t) { nav.push(['mod:' + m.id, t.label, t.tab, t.tier !== undefined ? t.tier : 1]); }); }); // 掛在別的功能底下、但放在最上面選單的分頁（父功能有開才顯示）
  if (isStaff()) nav.push(['people', '👥 人員', null, 1]);
  if (isAdmin()) nav.push(['admin', '⚙️ 系統管理', null, 2]);
  nav = nav.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) { return (a.x[3] - b.x[3]) || (a.i - b.i); }).map(function (o) { return o.x; });
  function nb(x) { var on = S.view === x[0] && (!x[2] || S.tab === x[2]); return '<button class="tab' + (on ? ' on' : '') + '" data-nav="' + x[0] + '"' + (x[2] ? ' data-ntab="' + x[2] + '"' : '') + '>' + esc(x[1]) + '</button>'; }
  var sub = '';
  if (S.mod && !S.mod.topNav) {
    var m = S.mod, info = S.modules.filter(function (x) { return x.id === m.id; })[0] || {};
    // 一般功能放第一排；管理功能往下移到第二排，標籤後面註明身分：(主)＝後台管理員／主任，(創)＝只有創建者
    var allT = m.tabs(S.user), tb = function (t) {
      var b = m.badge ? m.badge(t.id) : 0;
      return '<button class="tab' + (t.adm ? ' adm' : '') + (S.tab === t.id ? ' on' : '') + '" data-tab="' + esc(t.id) + '">' + esc(t.label) + (t.adm ? '<span class="atag">(' + esc(t.adm) + ')</span>' : '') + (b ? '<span class="badge">' + b + '</span>' : '') + '</button>';
    }, gen = allT.filter(function (t) { return !t.adm; }), adm = allT.filter(function (t) { return t.adm; });
    sub = '<nav class="tabs sub"><div class="wrap"><span class="modname">' + esc((info.icon || '') + ' ' + (info.name || m.id)) + '</span>' + (allT.length === 1 ? '' : gen.map(tb).join('')) +
      (adm.length ? '<span class="brk"></span><span class="modname admname">⚙️ 管理</span>' + adm.map(tb).join('') : '') + '</div></nav>';
  }
  $('#app').innerHTML = '<header class="top"><div class="wrap"><div class="brand" data-nav="home"><div class="logo">📚</div><span class="t">' + esc(S.settings.SchoolName) + '</span></div>' +
    whoHtml() + '</div></header>' +
    '<nav class="tabs"><div class="wrap">' + nav.map(nb).join('') + '</div></nav>' + sub + '<main><div class="wrap" id="view"></div></main>';
}
function viewHome() {
  var cards = S.modules.filter(function (m) { return MODS[m.id] && !MODS[m.id].topNav; }); // 已放在最上面選單的功能，不再重複出現在首頁卡片
  return '<div class="hello"><h2>👋 ' + esc(S.user.Name) + '，您好！</h2><div class="muted">請選擇要使用的功能</div></div>' +
    (cards.length ? '<div class="mods">' + cards.map(function (m) {
      return '<button class="modcard" data-mod="' + esc(m.id) + '"><div class="ic">' + esc(m.icon) + '</div><div class="nm">' + esc(m.name) + '</div><div class="ds">' + esc(m.desc) + '</div></button>';
    }).join('') + '</div>' : emptyMsg('目前沒有開放給您的功能，請洽管理者'));
}
async function go(view, tab) {
  S.view = view; closeModal();
  if (view.indexOf('mod:') === 0) {
    var m = MODS[view.slice(4)];
    if (!m) { toast('這個功能尚未安裝在網頁上', 'err'); return go('home'); }
    S.mod = m; var tabs = m.tabs(S.user), ids = tabs.map(function (t) { return t.id; });
    S.tab = tab || (ids.indexOf(S.lastTab[m.id]) >= 0 ? S.lastTab[m.id] : ids[0]); S.lastTab[m.id] = S.tab;
  } else { S.mod = null; S.tab = null; }
  renderShell(); $('#view').innerHTML = loadingHtml();
  try { await loadCurrent(); } catch (e) { if (e.code === 'AUTH') return; $('#view').innerHTML = emptyMsg('載入失敗：' + e.message); return; }
  renderShell(); renderView(); window.scrollTo(0, 0);
}
async function loadCurrent() {
  if (S.view === 'people') S.users = (await call('users')).users;
  else if (S.view === 'admin') S.cfg = await call('getSettings');
  else if (S.mod && S.mod.load) await S.mod.load(S.tab);
}
function renderView() {
  var v = $('#view'); if (!v) return; _dirty = false;
  if (S.mod) { v.innerHTML = S.mod.render(S.tab); if (S.mod.mount) S.mod.mount(S.tab); return; }
  var m = { home: viewHome, profile: viewProfile, people: viewPeople, admin: viewAdmin };
  v.innerHTML = m[S.view]();
}
async function refresh() { try { await loadCurrent(); } catch (e) { return; } renderShell(); renderView(); }
// ───────── 登入／開啟頁面時的歡迎視窗：上面是一句精神小語，下面是需要注意的提醒 ─────────
var QUOTES = ['今天也辛苦了，您是孩子心中的大英雄 🦸', '慢慢來，比較快 🐢', '一個微笑，就能照亮一整個教室 😊', '您給的每一份溫柔，孩子都記得 💛', '深呼吸，一切都會順利的 🌿', '小小的陪伴，是孩子最大的安全感 🤗', '您不是一個人，我們一起加油 💪', '孩子的笑聲，是最棒的下班禮物 🎁', '耐心是最美的魔法 ✨', '今天的您，已經做得很棒了 👍', '播下一顆愛的種子，明天就會開花 🌱', '再忙，也別忘了喝口水 💧', '您的用心，孩子都看在眼裡 👀', '每個孩子都是獨一無二的小星星，因為有您而閃亮 ⭐', '把今天的煩惱放下，明天又是新的一天 🌈', '辛苦了！記得好好照顧自己 ☕', '有您在，這裡就是最溫暖的地方 🏡', '一點一滴的付出，都會長成美好的回憶 📖', '笑一笑，今天也要元氣滿滿 🌞', '謝謝您，用愛陪孩子長大 💖'];
var WELCOMED = false, WELCOME_SEQ = 0;
function greet() { var h = new Date().getHours(); return h < 5 ? '夜深了' : h < 12 ? '早安' : h < 18 ? '午安' : '晚安'; }
function digestHtml(d) {
  var rows = [], more = function (t, n) { return t > n ? '<div class="wl-more">還有 ' + (t - n) + ' 項…</div>' : ''; };
  var sect = function (icon, title, items, total, mod, tab) {
    if (!total) return '';
    return '<div class="wl-sec"><div class="wl-h">' + icon + ' ' + esc(title) + '（' + total + '）</div>' + items.map(function (t) { return '<button type="button" class="wl-it" data-act="wgo" data-mod="' + mod + '" data-tab="' + tab + '">' + t + '</button>'; }).join('') + more(total, items.length) + '</div>';
  };
  var h = '';
  h += sect('📕', '逾期還沒還的書', d.overdue.items.map(function (b) { return '《' + esc(b.Title) + '》已逾期 ' + b.Days + ' 天'; }), d.overdue.total, 'library', 'mine');
  var byMod = { asc: [], vac: [] }; d.duty.items.forEach(function (x) { (byMod[x.mod] = byMod[x.mod] || []).push(x); });
  ['asc', 'vac'].forEach(function (m) { var L = byMod[m]; if (L && L.length) h += sect(m === 'asc' ? '🎒' : '☀️', '今天的班還沒簽到', L.map(function (x) { return esc(x.Name + (x.Slot ? ' ' + x.Slot : '')) + '　' + (x.canIn ? '現在可以簽到了' : x.late ? '已超過時間，請「補打卡」' : esc(x.Open) + ' 起可簽到'); }), L.length, m, 'today'); });
  h += sect('📨', '還沒看的傳閱', d.circ.items.map(function (c) { return '「' + esc(c.Title) + '」' + (c.Initiator ? '　' + esc(c.Initiator) + ' 發起' : '') + (c.Deadline ? '　' + (c.Overdue ? '<b class="wl-red">已過期限 ' : '期限 ') + esc(c.Deadline) + (c.Overdue ? '</b>' : '') : ''); }), d.circ.total, 'circ', 'todo');
  h += sect('📣', '還沒看的公告', d.notice.items.map(function (n) { return '「' + esc(n.Title) + '」' + (n.Author ? '　' + esc(n.Author) + ' 發布' : ''); }), d.notice.total, 'notice', 'list');
  if (d.fb && !d.fb.total && S.user && S.user.Role === 0) h += '<div class="wl-sec"><div class="wl-h">🛠️ 還沒處理的通報／建議（0）</div><div class="muted" style="padding:2px 4px">目前沒有新的通報或建議 👍</div></div>';
  if (d.fb) h += sect('🛠️', '還沒處理的通報／建議', d.fb.items.map(function (x) { return esc(x.Kind) + '：' + esc(x.Title); }), d.fb.total, 'fb', 'prog');
  return h;
}
function showWelcome() {
  if (WELCOMED || !S.user || window.__NO_WELCOME__) return; WELCOMED = true; var seq = ++WELCOME_SEQ;
  var q = QUOTES[Math.floor(Math.random() * QUOTES.length)], mark = '<div id="wlbox"></div>';
  openModal('<div class="wl"><div class="wl-hi">' + esc(S.user.Name) + '，' + greet() + '！</div><div class="wl-quote">' + esc(q) + '</div>' + mark +
    '<div class="row" style="justify-content:center;margin-top:16px"><button type="button" class="btn" data-act="mclose">好的，開始今天的工作 ✨</button></div></div>', { mclose: closeModal, wgo: function (el) { go('mod:' + el.dataset.mod, el.dataset.tab); } });
  api('digest').then(function (d) {
    var box = $('#wlbox'); if (seq !== WELCOME_SEQ || !box) return;
    var h = digestHtml(d); box.innerHTML = h ? '<div class="wl-todo"><div class="wl-t">📌 提醒您一下</div>' + h + '</div>' : '';
  }).catch(function () {});
}
async function enter(data) {
  S.token = data.token || S.token; S.user = data.user; S.settings = data.settings; S.modules = data.modules || []; store('tok', S.token); saveSnap(); idleMark();
  await go('home'); showWelcome(); setTimeout(prefetchAll, 1500); _bcQ = []; _bcAt = 0; setTimeout(function () { bcFetch('login'); }, 600);
}
// 進首頁後趁空檔先把各功能最常看的資料抓進快取，點進去就不用等
function prefetchAll() {
  if (!S.token || !S.user) return;
  var list = [], ids = (S.modules || []).map(function (m) { return m.id; });
  if (ids.indexOf('library') >= 0) { if (S.user.Role <= 1) list.push(['library.staffData']); else list.push(['library.books']); list.push(['library.mine']); list.push(['library.events']); }
  ['asc', 'vac'].forEach(function (k) { if (ids.indexOf(k) >= 0) list.push([k + '.overview']); });
  if (ids.indexOf('notice') >= 0) list.push(['notice.list', { limit: 100 }]);
  if (ids.indexOf('circ') >= 0) list.push(['circ.list']);
  ids.forEach(function (id) { var m = MODS[id]; if (m && m.prefetch) { try { list = list.concat(m.prefetch()); } catch (e) {} } });
  var i = 0; (function next() { if (i >= list.length || !S.token) return; var x = list[i++]; api(x[0], x[1]).then(next, next); })();
}

// ───────── 個人資料 ─────────
var FS = [['1', '標準'], ['1.15', '大'], ['1.3', '特大'], ['1.5', '超大']];
function curFs() { var v = 1.15; try { var x = parseFloat(localStorage.getItem('ngp_fs')); if (x >= 1 && x <= 1.6) v = x; } catch (e) {} return v; }
function fsCard() {
  var c = curFs();
  return '<div class="card"><h3>🔠 畫面字體大小</h3><p class="muted" style="margin-top:0">只會改變這支手機（或這台電腦）的顯示，其他人不受影響。</p><div class="row" style="gap:8px;flex-wrap:wrap">' + FS.map(function (x) { return '<button type="button" class="btn' + (Math.abs(parseFloat(x[0]) - c) < 0.01 ? '' : ' ghost') + '" data-act="fsSet" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div><div class="note" style="margin-top:12px">這行字就是目前的大小，看得清楚就好。</div></div>';
}
function viewProfile() {
  var u = S.user;
  return fsCard() + '<form class="card" data-submit="saveProfile"><h3>我的資料</h3><dl class="kv" style="margin:0 0 14px"><dt>登入帳號</dt><dd>' + esc(u.LoginName) + '</dd><dt>身分</dt><dd>' + esc(ROLE[u.Role]) + '</dd>' + (u.Title ? '<dt>職稱</dt><dd>' + esc(u.Title) + '</dd>' : '') + '</dl>' +
    '<div class="grid2">' + field('姓名', 'Name', u.Name, { req: true, max: 30, hint: '請填寫本名' }) + field('暱稱（選填）', 'Nick', u.Nick || '', { max: 20 }) + classSelect('Class', u.Class, false) + field('聯絡信箱', 'Email', u.Email, { type: 'email', req: true, ac: 'email', hint: '逾期提醒與通知會寄到這個信箱' }) + field('聯絡電話（選填）', 'Phone', u.Phone, { type: 'tel', inputmode: 'tel' }) + '</div>' +
    '<button class="btn">儲存</button></form>' +
    '<form class="card" data-submit="changePw"><h3>修改密碼</h3><div class="grid2">' + field('目前的密碼', 'oldPassword', '', { type: 'password', req: true, ac: 'current-password' }) + field('新密碼', 'newPassword', '', { type: 'password', req: true, ac: 'new-password', hint: '至少 8 個字元，需包含英文字母與數字' }) + '</div><button class="btn">更新密碼</button></form>';
}

// ───────── 人員（後台管理員以上） ─────────
function viewPeople() {
  var canDrag = isAdmin() && !S.pq && !S.peopleF && !S.peoplePerm; // 只有創建者、而且沒有搜尋／篩選時才能拖動（要排的是完整名單）
  var sensKeys = PERM_DEFS.filter(function (d) { return d[2]; }).map(function (d) { return d[0]; }), permName = function (k) { var r = ''; PERM_DEFS.forEach(function (d) { if (d[0] === k) r = d[1].split('：')[0]; }); return r; };
  var hasSens = function (u) { return u.Role !== 0 && (u.Perms || []).some(function (k) { return sensKeys.indexOf(k) >= 0; }); };
  var rows = S.users.filter(function (u) { return (!S.peoplePerm || (S.peoplePerm === 'sens' ? hasSens(u) : (u.Role !== 0 && (u.Perms || []).indexOf(S.peoplePerm) >= 0))) && (!S.peopleF || String(u.Role) === S.peopleF) && (!S.pq || [u.Name, u.Class, u.Email, u.LoginName].join(' ').toLowerCase().indexOf(S.pq.toLowerCase()) >= 0); });
  var permSel = canGrantU() ? '<select id="pp" title="只列出被勾選了這些權限的人（創建者本來就有全部權限，不列入）"><option value="">全部權限</option><option value="sens"' + (S.peoplePerm === 'sens' ? ' selected' : '') + '>持有敏感權限的人</option>' + PERM_DEFS.filter(function (d) { return d[2]; }).map(function (d) { return '<option value="' + d[0] + '"' + (S.peoplePerm === d[0] ? ' selected' : '') + '>' + esc(permName(d[0])) + '</option>'; }).join('') + '</select>' : '';
  return '<div class="toolbar" style="grid-template-columns:' + (permSel ? '2fr 1fr 1fr auto' : '2fr 1fr auto') + '"><input id="pq" type="search" placeholder="搜尋姓名、班級、信箱" value="' + esc(S.pq) + '"><select id="pf"><option value="">全部身分</option>' + [0, 1, 2, 9].map(function (r) { return '<option value="' + r + '"' + (S.peopleF === String(r) ? ' selected' : '') + '>' + ROLE[r] + '</option>'; }).join('') + '</select>' + permSel + '<button class="btn" data-act="newUser">＋ 新增</button></div>' +
    '<div class="muted" style="margin:0 2px 10px">共 ' + rows.length + ' 人<span class="pres on" style="margin-left:10px"><i></i>線上 ' + rows.filter(function (u) { return u.Online; }).length + ' 人</span>' + (isAdmin() ? (canDrag ? '<span style="margin-left:10px">⠿ 按住卡片左邊的圖示，上下拖動可以調整順序</span>' : '<span style="margin-left:10px">（清除搜尋與篩選後，才能拖動調整順序）</span>') : '') + '</div>' + (rows.length ? rows.map(function (u) {
      var st = !u.Active ? '<span class="chip st-other">已停用</span>' : u.Paused ? '<span class="chip st-逾期">⏸ 暫停借書</span>' : (u.Role !== 9 && !u.HasPassword ? '<span class="chip st-預約中">' + (u.CodePending ? '待啟用' : '啟用碼過期') + '</span>' : '');
      var meta = [u.Class && '<span>' + esc(u.Class) + '</span>', u.Email && '<span>' + esc(u.Email) + '</span>', u.Phone && '<span>' + esc(u.Phone) + '</span>'].filter(Boolean).join('');
      return '<div class="card" data-uid="' + esc(u.UserID) + '"><div class="loanrow">' + (canDrag ? '<span class="pdrag" title="按住這裡上下拖動，調整順序">⠿</span>' : '') + '<div class="grow"><div style="font-weight:700;font-size:calc(18px*var(--fs,1))">' + esc(u.Name) + (u.Role !== 9 ? '<span class="pres ' + (u.Online ? 'on' : 'off') + '"><i></i>' + (u.Online ? '線上' : '離線') + '</span>' : '') + '</div>' +
        '<div class="meta"><span>' + esc(ROLE[u.Role]) + '</span>' + (u.Title ? '<span>職稱 ' + esc(u.Title) + '</span>' : '') + (u.Nick ? '<span>暱稱 ' + esc(u.Nick) + '</span>' : '') + (u.LoginName ? '<span>帳號 ' + esc(u.LoginName) + '</span>' : '') + (canGrantU() && hasSens(u) ? '<span style="color:#b9770e;font-weight:700">🔑 ' + (u.Perms || []).filter(function (k) { return sensKeys.indexOf(k) >= 0; }).map(permName).join('、') + '</span>' : '') + (u.Note ? '<span>' + esc(u.Note) + '</span>' : '') + '</div>' + (meta ? '<div class="meta">' + meta + '</div>' : '') + '</div>' + st + '</div>' +
        '<div class="row" style="margin-top:10px"><button class="btn ghost sm" data-act="editUser" data-id="' + esc(u.UserID) + '">編輯</button>' +
        (isStaff() && (isAdmin() || u.Role >= 2) && u.Role !== 9 ? '<button class="btn ghost sm" data-act="resetCode" data-id="' + esc(u.UserID) + '">' + (u.HasPassword ? '重設密碼' : '重發啟用碼') + '</button>' : '') + (isAdmin() && u.Role !== 0 && u.UserID !== S.user.UserID ? '<button class="btn ghost sm" style="color:#b3261e" data-act="delUser" data-id="' + esc(u.UserID) + '">🗑 刪除帳號</button>' : '') + '</div></div>';
    }).join('') : emptyMsg('找不到符合的人員'));
}
function userForm(u) {
  var admin = isAdmin(), isNew = !u; u = u || { Role: 2, Active: true };
  if (!isNew && !admin && u.Role <= 1) { toast('沒有權限修改管理人員', 'err'); return; }
  var roleSel = '', titleSel = (admin || canGrantU()) ? field('職稱', 'Title', u.Title || '', { type: 'select', options: [['', '（未設定）']].concat(['主任', '校護', '巡迴輔導老師', '加置人員', '教師', '學助']), hint: '職稱只是標示，不會自動附帶權限。職稱是「主任」的後台管理員，可以替別人勾選額外權限；主任最多 2 位，設為主任的人必須是後台管理員（可和「身分」一起儲存）。創建者與主任可以設定職稱。' }) : '';
  if (isNew && !admin) roleSel = field('身分', 'Role', u.Role, { type: 'select', options: [[2, '使用者（老師、職員，可登入）'], [9, '借閱人（家長、小朋友，不能登入）']] });
  else if (isNew && admin) roleSel = field('身分', 'Role', u.Role, { type: 'select', options: [[2, '使用者（老師、職員，可登入）'], [1, '後台管理員（可登入）'], [9, '借閱人（家長、小朋友，不能登入）']] });
  else if (!isNew && u.Role === 2 && !admin && u.UserID !== S.user.UserID) roleSel = field('身分', 'Role', u.Role, { type: 'select', options: [[2, '使用者'], [1, '後台管理員（可處理借還、續借、管理人員）']] });
  else if (!isNew && admin && u.Role !== 9 && u.UserID !== S.user.UserID) roleSel = field('身分', 'Role', u.Role, { type: 'select', options: [[2, '使用者'], [1, '後台管理員']] });
  var info = isNew ? '<div class="note" style="margin-bottom:12px">建立「使用者」後會產生啟用碼，請交給本人自行設定帳號密碼；「借閱人」（家長、小朋友，不能登入）由後台代為登記，不需要啟用碼。</div>' : '';
  openModal('<h3>' + (isNew ? '新增人員' : '編輯 ' + esc(u.Name)) + '</h3>' + info + '<form data-submit="saveUser"><input type="hidden" name="UserID" value="' + esc(u.UserID || '') + '">' + roleSel +
    '<div class="grid2">' + field('姓名', 'Name', u.Name || '', { req: true, max: 30 }) + classSelect('Class', u.Class, false) + field('聯絡信箱', 'Email', u.Email || '', { type: 'email' }) + field('聯絡電話', 'Phone', u.Phone || '', { type: 'tel' }) + '</div>' + field('備註', 'Note', u.Note || '') + titleSel +
    (u.Role !== 9 && !(u.UserID === S.user.UserID) && canGrantU() ? permBox(u) : '') +
    ((admin || u.Role >= 2) && !isNew && u.UserID !== S.user.UserID ? field('狀態', 'Status', u.Status || '啟用中', { type: 'select', options: ['啟用中', '暫停借書', '停用'] }) + '<div class="muted" style="margin:-6px 0 12px">暫停借書：可以登入、查看、歸還已借的書，但不能再借書、預約或續借，改回「啟用中」即恢復。停用：完全不能登入。</div>' : '') +
    '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">' + (isNew ? '建立' : '儲存') + '</button></div></form>', { mclose: closeModal, permDir: function () { ['holidays', 'records', 'payroll', 'review'].forEach(function (k) { var c = $('#modal-root input[name="Perm_' + k + '"]'); if (c && !c.disabled) c.checked = true; }); toast('已勾選簽到紀錄、薪資計算、補打卡核准、放假／補班，記得按「儲存」'); } });
}
function showCode(name, code, title) {
  openModal('<h3>' + esc(title || '啟用碼') + '</h3><p style="margin:0">請把這組啟用碼交給 <b>' + esc(name) + '</b>。對方開啟網頁，點登入頁下方的「用啟用碼設定」，輸入後自行設定帳號與密碼。</p><div class="code">' + esc(code) + '</div><p class="muted" style="margin:0">7 天內有效，只能使用一次，關閉後就看不到了，請先抄下來。</p><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-act="mclose">我已抄下</button></div>', { mclose: closeModal });
}

// ───────── 系統管理（管理者） ─────────
function viewAdmin() {
  var groups = S.cfg.groups.map(function (g) {
    return '<div class="card"><h3>' + esc(g.name) + '</h3><div class="grid2">' + g.fields.map(function (f) {
      var o = { hint: f.desc };
      if (f.type === 'select') { o.type = 'select'; o.options = f.options; }
      else if (f.type === 'textarea') o.type = 'textarea';
      else if (f.type === 'email') o.type = 'email';
      else if (f.type === 'number') { o.type = 'number'; o.inputmode = 'numeric'; o.min = f.min; o.maxn = f.max; }
      return field(f.label, f.key, f.value, o);
    }).join('') + '</div></div>';
  }).join('');
  return '<form data-submit="saveSettings">' + groups + '<div class="card"><button class="btn">儲存所有設定</button></div></form>' +
    '<div class="card"><h3>📧 寄信與每日檢查</h3><p class="muted" style="margin-top:0">系統每天早上自動檢查（例如逾期提醒）。可先寄測試信確認信箱收得到，或立即手動執行一次檢查（已寄過的不會重複寄）。</p><div class="row"><button class="btn ghost" data-act="testMail">寄測試信給管理者</button><button class="btn ghost" data-act="runDaily">立即執行每日檢查</button></div></div>' +
    '<div class="card"><h3>👥 批次建立人員</h3><p class="muted" style="margin-top:0">貼上或選入人員名單（CSV／Excel 另存的文字檔），第一列為欄位名稱：姓名、班級、身分別（選填）、信箱（選填）、電話（選填）。班級必須先在上方「班級清單」設定好並儲存。建立後會列出每個人的啟用碼，可直接列印。</p>' +
    '<input type="file" id="usrfile" accept=".xlsx,.csv,.txt,.tsv" style="margin-bottom:10px"><textarea id="usrtext" placeholder="或把內容貼在這裡"></textarea><div id="usrprev" class="muted" style="margin:8px 0"></div><button class="btn" data-act="doImportUsers" id="usrbtn" disabled>確認建立</button></div>' +
    '<div class="card"><h3>🧾 操作紀錄</h3><div class="muted" style="margin:-4px 0 8px">誰在什麼時候做了什麼（借還書、改名單、改行事曆、改設定等）。可依人、動作、關鍵字篩選。</div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ghost" data-act="showLog">載入最近 500 筆</button></div><div id="loglist" style="margin-top:10px"></div></div>';
}
var UMAP = { '姓名': 'Name', 'name': 'Name', '班級': 'Class', 'class': 'Class', '身分別': 'Note', '身分': 'Note', '職稱': 'Title', '信箱': 'Email', 'email': 'Email', '電子郵件': 'Email', '電話': 'Phone', 'phone': 'Phone', '權限': 'Role', '層級': 'Role' };
var usrRows = [];
function prepUsers(text) {
  usrRows = []; var prev = $('#usrprev'), btn = $('#usrbtn'); if (!prev) return;
  var rows = parseCSV(text);
  if (rows.length < 2) { prev.textContent = '沒有讀到資料'; btn.disabled = true; return; }
  var map = rows[0].map(function (h) { return UMAP[h.trim().toLowerCase()] || null; });
  if (map.indexOf('Name') < 0) { prev.textContent = '找不到「姓名」欄位，請確認第一列是欄位名稱'; btn.disabled = true; return; }
  usrRows = rows.slice(1).map(function (r) { var o = {}; map.forEach(function (k, i) { if (k) o[k] = (r[i] || '').trim(); }); if (o.Role !== undefined) o.Role = /後台|管理|^1$/.test(o.Role) ? 1 : 2; return o; });
  var blank = usrRows.filter(function (o) { return !o.Name; }).length;
  prev.textContent = '讀到 ' + usrRows.length + ' 列' + (blank ? '（其中 ' + blank + ' 列姓名空白，會略過）' : '') + '：' + usrRows.slice(0, 4).map(function (o) { return o.Name || '(空白)'; }).join('、') + '…';
  btn.disabled = !usrRows.length;
}
function showCodes(created, skipped) {
  var rows = created.map(function (x) { return '<tr><td>' + esc(x.Name) + '</td><td>' + esc(x.Class) + '</td><td>' + esc(x.Note) + '</td><td style="font:700 16px ui-monospace,monospace;letter-spacing:.08em">' + esc(x.code) + '</td></tr>'; }).join('');
  openModal('<h3>已建立 ' + created.length + ' 人，啟用碼如下</h3><p class="muted" style="margin-top:0">7 天內有效、只能用一次。關閉後就看不到了，請先列印、下載或抄下。' + (skipped.length ? '<br>' + esc(skipped.join('；')) : '') + '</p><div class="scroll"><table class="tbl"><tr><th>姓名</th><th>班級</th><th>身分別</th><th>啟用碼</th></tr>' + rows + '</table></div><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" data-act="printCodes">列印</button><button class="btn" data-act="dlCodes">📄 下載啟用碼（Word）</button><button class="btn ghost" data-act="mclose">我已抄下</button></div>',
    { mclose: closeModal, printCodes: function () { window.print(); }, dlCodes: function () {
      if (!window.NGPDocx) { toast('下載功能還沒載入完成，請重新整理後再試', 'err'); return; }
      var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; };
      window.NGPDocx.downloadCodes(created, (S.settings && S.settings.SchoolName) || '', '啟用碼_' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '_' + created.length + '人.docx');
      toast('已下載。檔案內有啟用碼，請妥善保管、用完請銷毀');
    } });
}

// ───────── 事件 ─────────
var LOGD = null, LOGN = 100;
function logFiltered() {
  var a = ($('#lgActor') || {}).value || '', k = (($('#lgQ') || {}).value || '').trim().toLowerCase(), t = ($('#lgAct') || {}).value || '', rl = ($('#lgRole') || {}).value || '';
  return LOGD.filter(function (x) { return (!a || x.Actor === a) && (!rl || (rl === 'sys' ? x.Role === '' : x.Role === rl)) && (!t || x.Action === t) && (!k || (x.Actor + ' ' + x.Action + ' ' + x.Detail).toLowerCase().indexOf(k) >= 0); });
}
function renderLog(full) {
  if (!LOGD) return; var box = $('#loglist');
  if (full) {
    var uniq = function (f) { var m = {}; LOGD.forEach(function (x) { if (x[f]) m[x[f]] = 1; }); return Object.keys(m).sort(); };
    box.innerHTML = '<div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px"><select id="lgRole"><option value="">全部權限</option><option value="0">創建者（系統管理員）</option><option value="1">後台管理員</option><option value="2">使用者（老師、學助）</option><option value="sys">系統／已刪除的帳號</option></select><select id="lgActor"><option value="">全部的人</option>' + uniq('Actor').map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '</select><select id="lgAct"><option value="">全部動作</option>' + uniq('Action').map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '</select><input id="lgQ" placeholder="搜尋關鍵字" style="min-width:160px"></div><div id="lgTbl" class="scroll"></div>';
  }
  var rows = logFiltered(), show = rows.slice(0, LOGN);
  $('#lgTbl').innerHTML = '<div class="muted" style="margin-bottom:6px">符合 ' + rows.length + ' 筆（共載入 ' + LOGD.length + ' 筆）</div>' + (rows.length ? '<table class="tbl"><tr><th>時間</th><th>操作者</th><th>權限</th><th>動作</th><th>內容</th></tr>' + show.map(function (x) { return '<tr><td style="white-space:nowrap">' + esc(x.Time) + '</td><td style="white-space:nowrap">' + esc(x.Actor) + '</td><td style="white-space:nowrap" class="muted">' + (x.Role === '' ? '系統' : esc((ROLE[x.Role] || '') + (x.Title ? '・' + x.Title : ''))) + '</td><td style="white-space:nowrap">' + esc(x.Action) + '</td><td>' + esc(x.Detail) + '</td></tr>'; }).join('') + '</table>' : '<div class="muted">沒有符合的紀錄</div>') + (rows.length > show.length ? '<div style="text-align:center;margin-top:8px"><button class="btn ghost" data-act="logMore">再顯示 100 筆</button></div>' : '');
}
var actions = {
  fsSet: function (el) { var v = parseFloat(el.dataset.v) || 1.15; try { localStorage.setItem('ngp_fs', String(v)); } catch (e) {} document.documentElement.style.setProperty('--fs', v); renderView(); toast('字體大小已更新'); },
  toActivate: renderActivate1, toLogin: function () { renderLogin(); },
  acctCancel: function () { S.adding = false; reloadNow(); },
  acctMenu: function () { var m = $('#acctMenu'); if (m) m.hidden = !m.hidden; },
  acctSwitch: function (el) { var x = acctList().filter(function (a) { return a.tok === el.dataset.tok; })[0]; if (x && x.tok !== S.token) pickAcct(x); else { var m = $('#acctMenu'); if (m) m.hidden = true; } },
  acctPick: function (el) { var x = acctList().filter(function (a) { return a.tok === el.dataset.tok; })[0]; if (x) pickAcct(x); else renderPicker(); },
  pickLogin: function () { renderLogin(); }, toPicker: function () { renderPicker(); },
  acctAdd: function () { S.adding = true; renderLogin(); },
  logoutAll: function () { logoutAll(); },
  logout: async function () { var t = S.token; if (t) serverLogout(t); leaveCurrent(); },
  newUser: function () { userForm(); },
  editUser: function (el) { userForm(S.users.filter(function (u) { return u.UserID === el.dataset.id; })[0]); },
  resetCode: async function (el) {
    var u = S.users.filter(function (x) { return x.UserID === el.dataset.id; })[0];
    if (!await ask('要為「' + u.Name + '」產生新的啟用碼嗎？' + (u.HasPassword ? '對方目前的密碼會立刻失效，需用新啟用碼重新設定。' : ''), '產生啟用碼')) return;
    var r = await call('resetCode', { userId: u.UserID }); showCode(u.Name, r.code, '新的啟用碼'); refresh();
  },
  delUser: async function (el) {
    var u = S.users.filter(function (x) { return x.UserID === el.dataset.id; })[0], p = await call('deleteUser', { userId: u.UserID });
    if (!await ask('確定要永久刪除「' + u.Name + '」的帳號嗎？\n\n' + (p.futureShifts ? '今天起的排班 ' + p.futureShifts + ' 筆會一併移除。\n' : '') + '過去的借閱、簽到、傳閱紀錄會保留，但名字會顯示為「已刪除」。\n刪除後無法復原；如果只是暫時不用，建議改用「停用」。', '永久刪除')) return;
    var r = await call('deleteUser', { userId: u.UserID, apply: true }); toast(r.message); refresh();
  },
  mclose: closeModal,
  testMail: function () { call('testMail'); },
  runDaily: async function () { if (await ask('現在就執行一次每日檢查？（已寄過的不會重複寄）', '執行')) await call('runDaily'); },
  showLog: async function () { LOGD = (await call('getLog', { limit: 500 })).rows; LOGN = 100; renderLog(true); },
  logMore: function () { LOGN += 100; renderLog(); },
  doImportUsers: async function () {
    var btn = $('#usrbtn'); btn.disabled = true;
    try { var r = await call('importUsers', { rows: usrRows }); $('#usrtext').value = ''; $('#usrprev').textContent = ''; usrRows = []; showCodes(r.created, r.skipped); }
    catch (e) { btn.disabled = false; }
  }
};
var submits = {
  login: async function (f) {
    var d = formData(f), r = await call('login', { loginName: d.loginName, password: d.password });
    if (S.adding) { var j = JSON.stringify({ user: r.user, settings: r.settings, modules: r.modules || [] }); acctPut(r.token, j); lockPriv(r.token); store('tok', r.token); store('meSnap', j); reloadNow(); return; }
    await enter(r);
  },
  acctPw: async function (f) { // 不走 call()：密碼打錯時只在這裡提示，不影響目前的使用者
    var d = formData(f), r; busy(true);
    try { r = await api('login', { loginName: d.loginName, password: d.password }); } catch (e) { toast(e.message, 'err'); var p = f.querySelector('[name=password]'); if (p) { p.value = ''; p.focus(); } return; } finally { busy(false); }
    var j = JSON.stringify({ user: r.user, settings: r.settings, modules: r.modules || [] }); acctPut(r.token, j); switchTo({ tok: r.token, snap: j });
  },
  checkCode: async function (f) { var d = formData(f); renderActivate2(await call('checkCode', { code: d.code }), d.code); },
  activate: async function (f) { var r = await call('activate', formData(f)); toast('帳號已設定完成，歡迎使用！'); await enter(r); },
  saveProfile: async function (f) { var r = await call('updateProfile', formData(f)); S.user = r.user; renderShell(); renderView(); },
  changePw: async function (f) { await call('changePassword', formData(f)); f.reset(); },
  saveUser: async function (f) {
    var d = formData(f);
    if (f.querySelector('input[name^="Perm_"]')) { d.Perms = []; PERM_DEFS.forEach(function (p) { var c = f.querySelector('input[name="Perm_' + p[0] + '"]'); if (c && c.checked && !c.disabled) d.Perms.push(p[0]); delete d['Perm_' + p[0]]; }); }
    var r = await call('saveUser', d); closeModal(); await refresh(); if (r.code) showCode(d.Name, r.code, '新帳號的啟用碼');
  },
  saveSettings: async function (f) {
    await call('saveSettings', formData(f)); var m = await api('me'); S.settings = m.settings; S.modules = m.modules; S.cfg = await api('getSettings'); renderShell(); renderView();
  }
};
document.addEventListener('click', function (e) {
  var bg = e.target.closest('[data-bg]'); if (bg && e.target === bg && !modalActs.mok) { closeModal(); return; }
  var mo = e.target.closest('[data-mod]'); if (mo) { go('mod:' + mo.dataset.mod); return; }
  var nv = e.target.closest('[data-nav]'); if (nv) { go(nv.dataset.nav, nv.dataset.ntab); return; }
  var tb = e.target.closest('[data-tab]'); if (tb) { go('mod:' + S.mod.id, tb.dataset.tab); return; }
  var a = e.target.closest('[data-act]'); if (!a) return;
  var name = a.dataset.act, fn = modalActs[name] || (S.mod && S.mod.actions && S.mod.actions[name]) || actions[name];
  if (fn) { var p = fn(a); if (p && p.catch) p.catch(function () {}); }
});
document.addEventListener('submit', function (e) {
  var f = e.target.closest('[data-submit]'); if (!f) return; e.preventDefault();
  var name = f.dataset.submit, fn = (S.mod && S.mod.submits && S.mod.submits[name]) || submits[name];
  if (fn) { var btn = f.querySelector('button:not([type=button])'); if (btn) btn.disabled = true; Promise.resolve(fn(f)).catch(function () {}).then(function () { if (btn && btn.isConnected) btn.disabled = false; }); }
});
document.addEventListener('input', function (e) {
  var id = e.target.id;
  if (id === 'pq') { S.pq = e.target.value; var pos = e.target.selectionStart; renderView(); var n = $('#pq'); n.focus(); n.setSelectionRange(pos, pos); return; }
  if (id === 'usrtext') { prepUsers(e.target.value); return; }
  if (id === 'lgQ') { LOGN = 100; renderLog(); return; }
  if (S.mod && S.mod.onInput) S.mod.onInput(e);
});
document.addEventListener('keydown', function (e) { if (S.mod && S.mod.onKey) S.mod.onKey(e); });
document.addEventListener('change', function (e) {
  var id = e.target.id;
  if (id === 'pf') { S.peopleF = e.target.value; renderView(); return; }
  if (id === 'pp') { S.peoplePerm = e.target.value; renderView(); return; }
  if (id === 'usrfile' && e.target.files[0]) { var fu = new FileReader(); fu.onload = function () { var go = function (t) { $('#usrtext').value = t; prepUsers(t); }; if (window.NGPXlsx && NGPXlsx.isXlsx(fu.result)) NGPXlsx.toText(fu.result).then(go, function (er) { toast(er.message || '讀不了這個 Excel 檔', 'err'); }); else go(decodeBuf(fu.result)); }; fu.readAsArrayBuffer(e.target.files[0]); return; }
  if (e.target.id === 'lgActor' || e.target.id === 'lgAct' || e.target.id === 'lgRole') { LOGN = 100; renderLog(); }
  if (S.mod && S.mod.onChange) S.mod.onChange(e);
});

// ───────── 啟動 ─────────
window.App = { S: S, $: $, esc: esc, api: api, call: call, ask: ask, toast: toast, openModal: openModal, closeModal: closeModal, field: field, classSelect: classSelect, formData: formData,
  emptyMsg: emptyMsg, parseCSV: parseCSV, decodeBuf: decodeBuf, registerModule: registerModule, go: go, refresh: refresh, renderView: renderView, isStaff: isStaff, isAdmin: isAdmin, ROLE: ROLE, store: store, showCode: showCode };
// 為了開頁面時不用等後台：把上次的「身分、設定、功能清單」存在這台電腦，下次先用它畫出首頁，同時在背景向後台確認。
// （只存姓名、身分、功能清單，不含密碼。後台仍會逐項檢查權限，這份只用來先顯示畫面。）
function saveSnap() { var j = JSON.stringify({ user: S.user, settings: S.settings, modules: S.modules }); store('meSnap', j); if (S.token) acctPut(S.token, j); }
// 先「敲一下」後台把它叫醒（Apps Script 閒置後第一次要等幾秒），打開頁面時、以及停留在頁面時每 4 分鐘一次
function pingApi() { try { if (CFG.API_URL && !document.hidden) fetch(CFG.API_URL + '?ping=1', { mode: 'no-cors' }).catch(function () {}); } catch (e) {} }
setInterval(pingApi, 240000); document.addEventListener('visibilitychange', function () { if (!document.hidden) pingApi(); });
// ───────── 自動更新：回到畫面時、以及停留在「今日簽到／點名接送」時每 60 秒，重新讀一次目前這一頁 ─────────
// 只有模組自己宣告 autoRefresh 的分頁才會更新；正在填寫（輸入框有字、選單正在操作）或開著視窗時不更新，避免蓋掉老師正在打的內容
var _dirty = false, _autoBusy = false, _autoAt = 0;
document.addEventListener('input', function (e) { var t = e.target; if (t && t.closest && t.closest('#view') && /^(INPUT|TEXTAREA)$/.test(t.tagName) && !/^(checkbox|radio|button)$/.test(t.type || '')) _dirty = true; }, true);
document.addEventListener('change', function (e) { var t = e.target; if (t && t.closest && !t.closest('form')) _dirty = false; }, true); // 不在表單裡的欄位（例如點名備註）改完就已經存好，不算「還沒存」
async function autoRefresh(why) {
  if (!S.token || !S.user || document.hidden || _autoBusy || !S.mod || !S.mod.autoRefresh) return;
  var cfg = S.mod.autoRefresh, list = why === 'poll' ? cfg.poll : cfg.show; if (!list || list.indexOf(S.tab) < 0) return;
  if (Date.now() - _autoAt < (why === 'poll' ? 45000 : 5000)) return; // 太頻繁就略過，省後台的呼叫次數
  if ($('#modal-root') && $('#modal-root').querySelector('.modal')) return;
  var a = document.activeElement; if (a && a.closest && a.closest('#view') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  if (_dirty) return;
  _autoBusy = true; var y = window.scrollY, mod = S.mod, tab = S.tab;
  try { await mod.load(tab); if (S.mod === mod && S.tab === tab && !_dirty && !($('#modal-root') && $('#modal-root').querySelector('.modal'))) { renderView(); window.scrollTo(0, y); } _autoAt = Date.now(); } catch (e) { /* 失敗就等下一次，不打擾使用者 */ }
  _autoBusy = false;
}
setInterval(function () { autoRefresh('poll'); }, 60000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) autoRefresh('show'); });
// ───────── 📢 廣播通知：創建者發的訊息會直接跳出視窗，按「我知道了」才算讀過 ─────────
// 登入後、回到畫面、以及每 60 秒向後台問一次；有別的視窗（例如歡迎畫面）開著就等它關掉再跳出來
var _bcQ = [], _bcAt = 0, _bcFetching = false, _bcShown = '';
async function bcFetch(why) {
  if (!S.token || !S.user || S.user.Role === 9 || document.hidden || _bcFetching) return;
  if (Date.now() - _bcAt < (why === 'poll' ? 45000 : 5000)) return;
  _bcFetching = true;
  try { var d = await apiRaw('bcPending'); _bcAt = Date.now(); _bcQ = (d && d.items) || []; bcShow(); } catch (e) { /* 失敗就等下一次 */ }
  _bcFetching = false;
}
function bcShow() {
  if (!_bcQ.length || !S.token || !S.user || document.hidden) return;
  var root = $('#modal-root'); if (root && root.querySelector('.modal')) return;
  var m = _bcQ[0]; _bcShown = m.MsgID;
  openModal('<h3>📢 ' + esc(m.Title) + '</h3><div style="white-space:pre-wrap;word-break:break-word;line-height:1.7;margin:8px 0 14px" data-bc="body">' + esc(m.Body) + '</div><div class="muted" style="margin-bottom:10px">發送時間：' + esc(m.At) + (_bcQ.length > 1 ? '　（還有 ' + (_bcQ.length - 1) + ' 則）' : '') + '</div><div class="row" style="justify-content:flex-end"><button class="btn" data-act="bcOk">我知道了</button></div>',
    { mok: true, bcOk: async function () {
      var id = m.MsgID; try { await apiRaw('bcAck', { id: id }); } catch (e) { toast(e.message || '送出失敗，請再按一次', 'err'); return; }
      _bcQ = _bcQ.filter(function (x) { return x.MsgID !== id; }); closeModal(); _bcShown = ''; setTimeout(bcShow, 250);
    } });
}
setInterval(function () { bcFetch('poll'); }, 60000); setInterval(bcShow, 3000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) bcFetch('show'); });
// ───────── 「人員」頁：按住 ⠿ 上下拖動調整順序（滑鼠、手指都可以；只有創建者） ─────────
var _pd = null;
document.addEventListener('pointerdown', function (e) {
  var h = e.target.closest && e.target.closest('.pdrag'); if (!h || !isAdmin()) return;
  var card = h.closest('.card[data-uid]'); if (!card) return; e.preventDefault();
  _pd = { card: card, before: peopleIds() }; card.classList.add('dragging'); try { h.setPointerCapture(e.pointerId); } catch (x) { }
});
function peopleIds() { return [].slice.call(document.querySelectorAll('#view .card[data-uid]')).map(function (c) { return c.dataset.uid; }); }
document.addEventListener('pointermove', function (e) {
  if (!_pd) return; var y = e.clientY, vh = window.innerHeight; if (y < 70) window.scrollBy(0, -14); else if (y > vh - 70) window.scrollBy(0, 14);
  var cards = [].slice.call(document.querySelectorAll('#view .card[data-uid]')).filter(function (c) { return c !== _pd.card; }), next = null;
  for (var i = 0; i < cards.length; i++) { var r = cards[i].getBoundingClientRect(); if (y < r.top + r.height / 2) { next = cards[i]; break; } }
  if (next) { if (_pd.card.nextElementSibling !== next) next.parentNode.insertBefore(_pd.card, next); }
  else if (cards.length) { var last = cards[cards.length - 1]; if (last.nextElementSibling !== _pd.card) last.parentNode.insertBefore(_pd.card, last.nextSibling); }
});
function endDrag() {
  if (!_pd) return; var d = _pd; _pd = null; d.card.classList.remove('dragging');
  var ids = peopleIds(); if (JSON.stringify(ids) === JSON.stringify(d.before)) return;
  call('saveUserOrder', { ids: ids }).then(function () {
    var pos = {}; ids.forEach(function (id, i) { pos[id] = i; }); S.users.sort(function (a, b) { return (pos.hasOwnProperty(a.UserID) ? pos[a.UserID] : 1e5) - (pos.hasOwnProperty(b.UserID) ? pos[b.UserID] : 1e5); }); toast('順序已儲存');
  }).catch(function (err) { toast((err && err.message) || '儲存失敗', 'err'); loadCurrent(); });
}
document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
document.addEventListener('click', function (e) { var m = $('#acctMenu'); if (m && !m.hidden && !e.target.closest('.acct')) m.hidden = true; });
var _lastMark = 0; ['click', 'keydown', 'touchstart', 'scroll', 'mousemove'].forEach(function (ev) { document.addEventListener(ev, function () { var n = Date.now(); if (n - _lastMark > 5000) { _lastMark = n; idleMark(); } }, { passive: true, capture: true }); });
setInterval(idleCheck, 30000); document.addEventListener('visibilitychange', function () { if (!document.hidden) idleCheck(); });
window.addEventListener('load', async function () {
  pingApi();
  var tok = store('tok'), snap = null, pick = false; try { pick = sessionStorage.getItem('ngp_pick') === '1'; sessionStorage.removeItem('ngp_pick'); } catch (e) {}
  if (tok || acctList().length) { var la = Number(store('ngp_act') || 0); if (la && Date.now() - la > idleMinutes() * 60000) { logoutAll('已超過 ' + idleText() + '沒有操作，為了保護資料已自動登出，請重新登入。'); return; } }
  if (pick && acctList().length) tok = null; else if (tok) lockPriv(tok);
  if (tok) { try { snap = JSON.parse(store('meSnap') || 'null'); } catch (e) { snap = null; } }
  if (tok && snap && snap.user && snap.settings) {
    S.token = tok; S.user = snap.user; S.settings = snap.settings; S.modules = snap.modules || [];
    var nw = false; try { nw = sessionStorage.getItem('ngp_nowel') === '1'; sessionStorage.removeItem('ngp_nowel'); } catch (e) {}
    go('home'); if (nw) WELCOMED = true; else showWelcome(); // 先顯示（切換使用者時不再跳歡迎視窗）
    idleMark();
    try {
      var d0 = await api('me'); S.user = d0.user; S.settings = d0.settings; S.modules = d0.modules || []; saveSnap();
      if (S.view === 'home') { renderShell(); renderView(); }
    } catch (e) {
      if (e.code === 'AUTH' || e.code === 'DENY') { leaveCurrent('登入已逾時，請重新登入'); }
    }
    return;
  }
  if (tok) {
    S.token = tok;
    try { var d = await api('me'); S.user = d.user; S.settings = d.settings; S.modules = d.modules || []; saveSnap(); await go('home'); showWelcome(); return; }
    catch (e) { if (acctList().length) { leaveCurrent(); return; } S.token = null; store('tok', null); }
  }
  var m0 = store('ngp_msg') || ''; store('ngp_msg', null); if (acctList().length) { lockPriv(null); renderPicker(m0); } else renderLogin(m0);
});
})();

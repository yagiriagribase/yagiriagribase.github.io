/**
 * 矢切アグリベース お手伝いマッチング（裏側）
 * - データはこのスプレッドシートに保存
 * - お知らせは LINE公式アカウント（Messaging API）から1人ずつに送る
 * - ログインは LINE（LIFF の IDトークンを LINE で検証）
 *
 * スクリプトプロパティ（[プロジェクトの設定]→[スクリプト プロパティ]）
 *   LINE_CHANNEL_ACCESS_TOKEN … Messaging API のチャネルアクセストークン（長期）※本人が入力
 *   LINE_LOGIN_CHANNEL_ID     … LINEログインチャネルのチャネルID（IDトークン検証用）
 *   ADMIN_LINE_IDS            … 事務局に通知するLINEユーザーID（カンマ区切り）
 *   SITE_URL                  … お手伝いページのURL
 *   LINE_MONTHLY_LIMIT        … 月に送れるLINEの数（省略時200。無料プランの上限）
 */

const SHEETS = {
  slots:   {name: '募集',     head: ['ID','団体','日付','開始','終了','作業内容','向いている人','集合場所','持ち物','定員','子ども連れOK','ひとこと','状態','受付コード','お知らせ済み','作成日時','締め切り','雨天時','当日の連絡先','地図URL','お礼']},
  helpers: {name: '手伝う人', head: ['ID','LINEユーザーID','お名前','できること','子ども連れ','登録日','これまでの回数','来なかった回数','メモ（事務局）','写真掲載']},
  entries: {name: '応募',     head: ['ID','募集ID','手伝う人ID','子どもの人数','ひとこと','状態','出欠','応募日時','感想']},
  orgs:    {name: '団体',     head: ['団体名','担当者名','担当者LINEユーザーID','状態','申請メモ','登録日']},
  log:     {name: '記録',     head: ['日時','種類','宛先','内容']}
};
const SKILLS = ['畑の作業','収穫・仕分け','イベントの受付','子どもの見守り','力仕事','写真・発信'];
const DEADLINES = {'d1-18': '前日18時まで', 'd1-12': '前日12時まで', 'd2-18': '2日前18時まで', 'd0': '開始時刻まで'};
const RAIN = ['雨天決行', '小雨決行・大雨は中止', '雨天中止（前日20時までにLINEで連絡）'];
const TZ = 'Asia/Tokyo';

/* ========== 初期設定（最初に1回・列を増やしたときにも実行） ========== */
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.values(SHEETS).forEach(def => {
    let sh = ss.getSheetByName(def.name);
    if (!sh) sh = ss.insertSheet(def.name);
    sh.getRange(1, 1, 1, def.head.length).setValues([def.head]).setFontWeight('bold').setBackground('#e9f2e3');
    sh.setFrozenRows(1);
  });
  const first = ss.getSheetByName('シート1') || ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1) ss.deleteSheet(first);

  const v = (list) => SpreadsheetApp.newDataValidation().requireValueInList(list, true).build();
  const col = (key, name) => ss.getSheetByName(SHEETS[key].name).getRange(2, SHEETS[key].head.indexOf(name) + 1, 999, 1);
  col('slots', '状態').setDataValidation(v(['募集中','中止','終了']));
  col('slots', '子ども連れOK').setDataValidation(v(['はい','いいえ']));
  col('slots', '向いている人').setDataValidation(v(SKILLS));
  col('slots', '締め切り').setDataValidation(v(Object.keys(DEADLINES)));
  col('entries', '状態').setDataValidation(v(['応募','取り消し']));
  col('entries', '出欠').setDataValidation(v(['','来た','来なかった']));
  col('orgs', '状態').setDataValidation(v(['承認','差し戻し']));

  ScriptApp.getProjectTriggers().filter(t => ['nightly','monthlyReport','weeklyBackup'].indexOf(t.getHandlerFunction()) >= 0).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('nightly').timeBased().everyDays(1).atHour(17).inTimezone(TZ).create();
  ScriptApp.newTrigger('monthlyReport').timeBased().onMonthDay(1).atHour(9).inTimezone(TZ).create();
  ScriptApp.newTrigger('weeklyBackup').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).inTimezone(TZ).create();
  clearCache_();
  addLog_('設定', '事務局', '初期設定をしました');
}

/* ========== 共通（読み込みは1回の処理につき1シート1回だけ） ========== */
const MEMO = {};
// このスプレッドシート（お問い合わせフォームのトリガーから動いたときも、必ずこちらに書く）
const HOME_SS_ID = '1BLIpQwiS3yenK2gnVSg9W0bi6Nth-6Y0x72PaJnFkP8';
let HOME_SS_;
function home_() { return HOME_SS_ || (HOME_SS_ = SpreadsheetApp.openById(HOME_SS_ID)); }
function sheet_(key) { return home_().getSheetByName(SHEETS[key].name); }
function rows_(key) {
  if (MEMO[key]) return MEMO[key];
  const sh = sheet_(key), head = SHEETS[key].head, last = sh.getLastRow();
  const vals = last < 2 ? [] : sh.getRange(2, 1, last - 1, head.length).getValues();
  return MEMO[key] = vals.map((r, i) => { const o = {_row: i + 2}; head.forEach((h, j) => o[h] = r[j]); return o; });
}
function touch_(key) { delete MEMO[key]; if (key === 'slots' || key === 'entries' || key === 'orgs') clearCache_(); }
function append_(key, obj) { const head = SHEETS[key].head; sheet_(key).appendRow(head.map(h => obj[h] === undefined ? '' : obj[h])); touch_(key); }
function set_(key, row, col, value) { sheet_(key).getRange(row, SHEETS[key].head.indexOf(col) + 1).setValue(value); touch_(key); }
function newId_(key) { const ids = rows_(key).map(r => Number(r['ID']) || 0); return (ids.length ? Math.max.apply(null, ids) : 0) + 1; }
function ymd_(d) { return Utilities.formatDate(d instanceof Date ? d : new Date(d), TZ, 'yyyy-MM-dd'); }
function hm_(d) { return d instanceof Date ? Utilities.formatDate(d, TZ, 'HH:mm') : String(d); }
function today_() { return ymd_(new Date()); }
function addDays_(ymd, n) { const d = new Date(ymd + 'T00:00:00+09:00'); d.setDate(d.getDate() + n); return ymd_(d); }
function label_(ymd) {
  const d = new Date(ymd + 'T00:00:00+09:00');
  return Utilities.formatDate(d, TZ, 'M月d日') + '（' + '日月火水木金土'[Number(Utilities.formatDate(d, TZ, 'u')) % 7] + '）';
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function addLog_(type, to, text) { append_('log', {'日時': new Date(), '種類': type, '宛先': to, '内容': text}); }
function clearCache_() { CacheService.getScriptCache().remove('slots'); }

// 締め切り（Date）
function deadline_(s) {
  const d = ymd_(s['日付']), code = s['締め切り'] || 'd1-18';
  if (code === 'd0') return new Date(d + 'T' + hm_(s['開始']) + ':00+09:00');
  const m = /^d(\d)-(\d+)$/.exec(code) || [0, 1, 18];
  return new Date(addDays_(d, -Number(m[1])) + 'T' + ('0' + m[2]).slice(-2) + ':00:00+09:00');
}
function mapUrl_(s) { return s['地図URL'] || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('松戸市矢切 ' + s['集合場所'])); }

/* ========== LINE（月の上限を数える） ========== */
// important=true：中止・前日リマインド・一斉連絡など、上限近くでも送るもの
function push_(lineUserId, toName, text, important) {
  const token = prop_('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token || !lineUserId) { addLog_('LINE（未送信）', toName, text); return; }
  const props = PropertiesService.getScriptProperties();
  const key = 'sent-' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const limit = Number(prop_('LINE_MONTHLY_LIMIT')) || 200, sent = Number(props.getProperty(key)) || 0;
  const soft = Math.floor(limit * 0.9);
  if (sent >= limit || (!important && sent >= soft)) { addLog_('LINE（上限のため送らず）', toName, text); return; }
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: {Authorization: 'Bearer ' + token},
    payload: JSON.stringify({to: lineUserId, messages: [{type: 'text', text: text}]})
  });
  const ok = res.getResponseCode() === 200;
  if (ok) props.setProperty(key, String(sent + 1));
  addLog_(ok ? 'LINE' : 'LINE（失敗 ' + res.getResponseCode() + '）', toName, text);
  if (ok && sent + 1 === soft) notifyAdmin_(`【お知らせ】今月のLINEが${soft}通になりました。ここからは中止・前日リマインド・一斉連絡だけを送ります（上限${limit}通）。`, true);
}
function notifyAdmin_(text, important) {
  if (prop_('NOTIFY_GROUP_ID')) { push_(prop_('NOTIFY_GROUP_ID'), '運営グループ', text, important); return; }
  const ids = prop_('ADMIN_LINE_IDS').split(',').map(s => s.trim()).filter(String);
  if (!ids.length) { addLog_('事務局あて', '事務局', text); return; }
  ids.forEach(id => push_(id, '事務局', text, important));
}
function verifyLine_(idToken) {
  const channelId = prop_('LINE_LOGIN_CHANNEL_ID');
  if (!channelId) throw new Error('LINEログインの設定（LINE_LOGIN_CHANNEL_ID）がありません');
  // 同じトークンは有効期限まで検証結果を使い回す（毎回LINEに問い合わせない）
  const cache = CacheService.getScriptCache();
  const ck = 'v-' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(idToken))).slice(0, 40);
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const res = UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', {method: 'post', muteHttpExceptions: true, payload: {id_token: idToken, client_id: channelId}});
  if (res.getResponseCode() !== 200) throw new Error('LINEログインの有効期限が切れました。ページを開き直してください');
  const p = JSON.parse(res.getContentText()), me = {userId: p.sub, name: p.name || ''};
  const ttl = Math.max(60, Math.min(21600, Number(p.exp || 0) - Math.floor(Date.now() / 1000)));
  cache.put(ck, JSON.stringify(me), ttl);
  return me;
}

/* ========== 見た目用の変換 ========== */
function slotView_(s, entries) {
  const ok = entries.filter(e => e['募集ID'] == s['ID'] && e['状態'] === '応募');
  return {
    id: s['ID'], who: s['団体'], date: ymd_(s['日付']), start: hm_(s['開始']), end: hm_(s['終了']),
    title: s['作業内容'], skill: s['向いている人'], place: s['集合場所'], items: s['持ち物'],
    cap: Number(s['定員']) || 1, kids: s['子ども連れOK'] === 'はい', note: s['ひとこと'],
    status: s['状態'], count: ok.length, deadline: deadline_(s).toISOString(),
    deadlineCode: s['締め切り'] || 'd1-18', deadlineLabel: DEADLINES[s['締め切り'] || 'd1-18'],
    rain: s['雨天時'], contact: s['当日の連絡先'], map: mapUrl_(s), mapRaw: s['地図URL'], thanks: s['お礼']
  };
}
function contactOf_(orgName) { return rows_('orgs').find(o => o['団体名'] === orgName && o['状態'] === '承認'); }
function publicSlots_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('slots');
  if (hit) return JSON.parse(hit);
  const entries = rows_('entries'), t = today_();
  const list = rows_('slots').filter(s => s['状態'] !== '終了' && ymd_(s['日付']) >= t)
    .map(s => { const v = slotView_(s, entries); delete v.contact; return v; })
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  cache.put('slots', JSON.stringify(list), 120);
  return list;
}

/* ========== 公開API ========== */
function doGet(e) {
  const action = (e.parameter || {}).action || 'slots';
  if (action === 'slots') return json_({ok: true, slots: publicSlots_(), skills: SKILLS});
  return json_({ok: false, error: 'unknown action'});
}

// POST（本文はJSON文字列）{action, idToken, ...} → 結果と一緒に最新の状態（state）を返す
const READ_ONLY = ['me', 'orgSlots', 'state'];
function doPost(e) {
  let lock = null;
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    // LINE公式アカウントのWebhook：グループに招待されたら、グループIDを「記録」に残すだけ（送り先には事務局が手で設定する）
    if (Array.isArray(req.events)) {
      req.events.forEach(ev => {
        if (ev.type === 'join' && ev.source && ev.source.type === 'group') addLog_('LINEグループ招待', ev.source.groupId, '公式アカウントがグループに招待されました');
        // 運営グループに送られた写真は、ドライブの「矢切アグリベース LINE写真」フォルダに保存する
        if (ev.type === 'message' && ev.message && ev.message.type === 'image' && ev.source && ev.source.groupId && ev.source.groupId === prop_('NOTIFY_GROUP_ID')) savePhoto_(ev);
      });
      return json_({ok: true});
    }
    const me = verifyLine_(req.idToken);
    const fn = API[req.action];
    if (!fn) return json_({ok: false, error: 'unknown action'});
    if (READ_ONLY.indexOf(req.action) < 0) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    const result = fn(me, req) || {};
    if (lock) { lock.releaseLock(); lock = null; }
    return json_(Object.assign({ok: true}, result, {state: state_(me, req.withOrg)}));
  } catch (err) {
    return json_({ok: false, error: String(err.message || err)});
  } finally {
    if (lock) lock.releaseLock();
  }
}
function state_(me, withOrg) {
  const st = {slots: publicSlots_(), me: API.me(me)};
  if (withOrg && st.me.org) st.org = API.orgSlots(me);
  return st;
}

const API = {
  state() { return {}; },

  me(me) {
    const h = rows_('helpers').find(r => r['LINEユーザーID'] === me.userId);
    const org = rows_('orgs').find(o => o['担当者LINEユーザーID'] === me.userId && o['状態'] === '承認');
    if (!h) return {registered: false, lineName: me.name, org: org ? org['団体名'] : null};
    const slots = rows_('slots'), entries = rows_('entries'), t = today_();
    const mine = entries.filter(e => e['手伝う人ID'] == h['ID'] && e['状態'] === '応募').map(e => {
      const s = slots.find(x => x['ID'] == e['募集ID']);
      return s ? Object.assign(slotView_(s, entries), {entryId: e['ID'], attended: e['出欠'], feedback: e['感想']}) : null;
    }).filter(Boolean);
    return {registered: true, name: h['お名前'], visits: Number(h['これまでの回数']) || 0,
      mine: mine.filter(x => x.date >= t), past: mine.filter(x => x.date < t && x.attended === '来た' && !x.feedback).slice(-3),
      org: org ? org['団体名'] : null};
  },

  register(me, req) {
    if (!req.agree) throw new Error('個人情報の取り扱いへの同意が必要です');
    if (rows_('helpers').find(r => r['LINEユーザーID'] === me.userId)) return {done: 'already'};
    const name = String(req.name || me.name).slice(0, 30);
    append_('helpers', {'ID': newId_('helpers'), 'LINEユーザーID': me.userId, 'お名前': name,
      'できること': (req.skills || []).filter(k => SKILLS.indexOf(k) >= 0).join('、'),
      '子ども連れ': req.kids ? 'あり' : '', '登録日': new Date(), 'これまでの回数': 0, '来なかった回数': 0,
      '写真掲載': req.photo ? 'OK' : 'NG'});
    push_(me.userId, name, '登録ありがとうございます！合いそうな募集が出たら、このLINEでお知らせします。');
    return {done: 'registered'};
  },

  apply(me, req) {
    const h = helperOf_(me), entries = rows_('entries');
    const s = rows_('slots').find(x => x['ID'] == req.slotId);
    if (!s || s['状態'] !== '募集中') throw new Error('この募集には応募できません');
    if (new Date() > deadline_(s)) throw new Error('この募集は締め切りました');
    if (entries.find(e => e['募集ID'] == s['ID'] && e['手伝う人ID'] == h['ID'] && e['状態'] === '応募')) return {done: 'already'};
    const n = entries.filter(e => e['募集ID'] == s['ID'] && e['状態'] === '応募').length;
    if (n >= Number(s['定員'])) throw new Error('ちょうど満員になりました');
    const kids = s['子ども連れOK'] === 'はい' ? Math.min(5, Number(req.kids) || 0) : 0;
    append_('entries', {'ID': newId_('entries'), '募集ID': s['ID'], '手伝う人ID': h['ID'], '子どもの人数': kids,
      'ひとこと': String(req.msg || '').slice(0, 100), '状態': '応募', '応募日時': new Date()});
    const v = slotView_(s, rows_('entries')), c = contactOf_(v.who);
    // 応募した本人へはページに表示するだけ（LINEの数を節約）。団体には知らせる
    if (c) {
      push_(c['担当者LINEユーザーID'], c['担当者名'], `【応募】${h['お名前']} さん → ${label_(v.date)} ${v.title}（${v.count}/${v.cap}人${kids ? '・子ども' + kids + '人' : ''}）`);
      if (v.count >= v.cap) push_(c['担当者LINEユーザーID'], c['担当者名'], `【満員】${label_(v.date)} ${v.title} が定員になり、自動で締め切りました`);
    }
    return {done: 'applied'};
  },

  cancel(me, req) {
    const h = helperOf_(me);
    const e = rows_('entries').find(x => x['ID'] == req.entryId && x['手伝う人ID'] == h['ID'] && x['状態'] === '応募');
    if (!e) throw new Error('応募が見つかりません');
    const s = rows_('slots').find(x => x['ID'] == e['募集ID']);
    if (new Date() > deadline_(s)) throw new Error('締め切りを過ぎたので、ページからは取り消せません。' + (s['当日の連絡先'] ? `「${s['当日の連絡先']}」へ直接ご連絡ください` : '団体へ直接ご連絡ください'));
    set_('entries', e._row, '状態', '取り消し');
    const v = slotView_(s, rows_('entries')), c = contactOf_(v.who);
    if (c) push_(c['担当者LINEユーザーID'], c['担当者名'], `【取り消し】${h['お名前']} さんが ${label_(v.date)} ${v.title} を取り消しました（${v.count}/${v.cap}人）`);
    return {done: 'canceled'};
  },

  checkin(me, req) {
    const h = helperOf_(me);
    const s = rows_('slots').find(x => x['ID'] == req.slotId);
    if (!s || String(s['受付コード']) !== String(req.code)) throw new Error('受付コードが違います');
    if (ymd_(s['日付']) !== today_()) throw new Error('受付は当日だけできます');
    const e = rows_('entries').find(x => x['募集ID'] == s['ID'] && x['手伝う人ID'] == h['ID'] && x['状態'] === '応募');
    if (!e) throw new Error('この募集への応募が見つかりません');
    set_('entries', e._row, '出欠', '来た');
    return {done: 'checked-in'};
  },

  feedback(me, req) {
    const h = helperOf_(me);
    const e = rows_('entries').find(x => x['ID'] == req.entryId && x['手伝う人ID'] == h['ID']);
    if (!e) throw new Error('応募が見つかりません');
    const val = ['よかった', 'ふつう', '大変だった'].indexOf(req.value) >= 0 ? req.value : '';
    set_('entries', e._row, '感想', val + (req.text ? '：' + String(req.text).slice(0, 200) : ''));
    return {done: 'saved'};
  },

  orgApply(me, req) {
    const name = String(req.orgName || '').trim().slice(0, 40), person = String(req.person || '').trim().slice(0, 30);
    if (!name || !person) throw new Error('団体名と担当者のお名前を入れてください');
    if (rows_('orgs').find(o => o['担当者LINEユーザーID'] === me.userId && o['団体名'] === name && o['状態'] === '承認')) return {done: 'already'};
    append_('orgs', {'団体名': name, '担当者名': person, '担当者LINEユーザーID': me.userId, '状態': '承認',
      '申請メモ': String(req.note || '').slice(0, 300), '登録日': new Date()});
    push_(me.userId, person, `${name}として登録しました。今日から募集を出せます。`);
    notifyAdmin_(`【新しい団体】${name}の${person}さんが登録しました（承認は不要です）。\n問題があれば、スプレッドシートの「団体」シートで行を選び、メニュー「お手伝いマッチング」→「差し戻す」を押してください。`);
    return {done: 'applied'};
  },

  // ---- ここから団体の担当者だけ ----
  orgSlots(me) {
    const org = orgOf_(me), entries = rows_('entries'), helpers = rows_('helpers');
    const list = rows_('slots').filter(s => s['団体'] === org['団体名']).map(s => {
      const v = slotView_(s, entries);
      v.people = entries.filter(e => e['募集ID'] == s['ID'] && e['状態'] === '応募').map(e => {
        const h = helpers.find(x => x['ID'] == e['手伝う人ID']) || {};
        return {entryId: e['ID'], name: h['お名前'], kids: e['子どもの人数'], msg: e['ひとこと'], attended: e['出欠'],
          visits: Number(h['これまでの回数']) || 0, photo: h['写真掲載'] || '', feedback: e['感想']};
      });
      v.checkinCode = s['受付コード'];
      return v;
    }).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
    return {org: org['団体名'], slots: list, deadlines: DEADLINES, rain: RAIN};
  },

  postSlot(me, req) {
    const org = orgOf_(me);
    const date = String(req.date || ''), title = String(req.title || '').trim(), place = String(req.place || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title || !place) throw new Error('日にち・作業内容・集合場所を入れてください');
    if (date < today_()) throw new Error('今日より後の日にちを選んでください');
    const dup = rows_('slots').find(x => x['団体'] === org['団体名'] && ymd_(x['日付']) === date && hm_(x['開始']) === String(req.start) && x['作業内容'] === title.slice(0, 60) && x['状態'] !== '中止');
    if (dup) return {done: 'already', id: dup['ID']};
    const id = newId_('slots'), map = String(req.map || '').trim();
    append_('slots', {'ID': id, '団体': org['団体名'], '日付': date, '開始': "'" + req.start, '終了': "'" + req.end,
      '作業内容': title.slice(0, 60), '向いている人': SKILLS.indexOf(req.skill) >= 0 ? req.skill : '',
      '集合場所': place.slice(0, 80), '持ち物': String(req.items || '').slice(0, 80), '定員': Math.max(1, Math.min(50, Number(req.cap) || 1)),
      '子ども連れOK': req.kids ? 'はい' : 'いいえ', 'ひとこと': String(req.note || '').slice(0, 200), '状態': '募集中',
      '受付コード': Math.floor(100000 + Math.random() * 900000), '作成日時': new Date(),
      '締め切り': DEADLINES[req.deadline] ? req.deadline : 'd1-18', '雨天時': RAIN.indexOf(req.rain) >= 0 ? req.rain : RAIN[0],
      '当日の連絡先': String(req.contact || '').slice(0, 60), '地図URL': /^https:\/\//.test(map) ? map.slice(0, 300) : '',
      'お礼': String(req.thanks || '').slice(0, 30)});
    return {done: 'posted', id};
  },

  broadcast(me, req) {
    const org = orgOf_(me), s = ownSlot_(org, req.slotId), text = String(req.text || '').trim().slice(0, 500);
    if (!text) throw new Error('連絡の内容を入れてください');
    const people = activePeople_(s);
    people.forEach(p => push_(p.h['LINEユーザーID'], p.h['お名前'], `【${org['団体名']}より】${label_(ymd_(s['日付']))} ${s['作業内容']}\n${text}`, true));
    return {done: 'sent', count: people.length};
  },

  stopSlot(me, req) {
    const org = orgOf_(me), s = ownSlot_(org, req.slotId);
    set_('slots', s._row, '状態', '中止');
    activePeople_(s).forEach(p => push_(p.h['LINEユーザーID'], p.h['お名前'], `【中止のお知らせ】${label_(ymd_(s['日付']))} ${s['作業内容']} は中止になりました。またの募集をお待ちしています。`, true));
    return {done: 'stopped'};
  },

  attend(me, req) {
    const org = orgOf_(me);
    const e = rows_('entries').find(x => x['ID'] == req.entryId);
    if (!e) throw new Error('応募が見つかりません');
    ownSlot_(org, e['募集ID']);
    set_('entries', e._row, '出欠', req.value === '来なかった' ? '来なかった' : '来た');
    return {done: 'saved'};
  }
};

function helperOf_(me) {
  const h = rows_('helpers').find(r => r['LINEユーザーID'] === me.userId);
  if (!h) throw new Error('先に登録してください');
  return h;
}
function orgOf_(me) {
  const o = rows_('orgs').find(r => r['担当者LINEユーザーID'] === me.userId && r['状態'] === '承認');
  if (!o) throw new Error('団体の担当者として登録されていません');
  return o;
}
function ownSlot_(org, slotId) {
  const s = rows_('slots').find(x => x['ID'] == slotId && x['団体'] === org['団体名']);
  if (!s) throw new Error('この団体の募集ではありません');
  return s;
}
function activePeople_(s) {
  const helpers = rows_('helpers');
  return rows_('entries').filter(e => e['募集ID'] == s['ID'] && e['状態'] === '応募')
    .map(e => ({e, h: helpers.find(x => x['ID'] == e['手伝う人ID'])})).filter(p => p.h);
}

/* ========== 毎日夕方の自動処理 ========== */
function nightly() {
  const t = today_(), tmr = addDays_(t, 1), site = prop_('SITE_URL');
  const slots = rows_('slots'), helpers = rows_('helpers'), entries = rows_('entries');
  const peopleOf = s => entries.filter(e => e['募集ID'] == s['ID'] && e['状態'] === '応募')
    .map(e => ({e, h: helpers.find(x => x['ID'] == e['手伝う人ID'])})).filter(p => p.h);

  slots.filter(s => s['状態'] === '募集中').forEach(s => {
    const d = ymd_(s['日付']), v = slotView_(s, entries), people = peopleOf(s), c = contactOf_(v.who);
    // 今日終わった募集：来た人にお礼と感想のお願い、状態を「終了」に
    if (d === t) {
      people.filter(p => p.e['出欠'] === '来た').forEach(p =>
        push_(p.h['LINEユーザーID'], p.h['お名前'], `今日は「${v.title}」ありがとうございました！\nよければ、ひとことだけ感想を教えてください（10秒で終わります）\n${site}?fb=${p.e['ID']}`));
      set_('slots', s._row, '状態', '終了');
    }
    // 前日リマインド
    if (d === tmr) {
      people.forEach(p => push_(p.h['LINEユーザーID'], p.h['お名前'],
        `【明日です】${label_(d)} ${v.start}〜 ${v.title}\n集合：${v.place}\n地図：${v.map}\n持ち物：${v.items || '特になし'}\n雨のとき：${v.rain || '雨天決行'}` +
        (v.contact ? `\n当日の連絡先：${v.contact}` : '') + '\n当日は受付のQRコードを読んでください。', true));
      if (c && people.length) push_(c['担当者LINEユーザーID'], c['担当者名'],
        `【明日の参加者】${v.title}：${people.map(p => p.h['お名前'] + (p.h['写真掲載'] === 'NG' ? '（写真NG）' : '')).join('、')}（${people.length}/${v.cap}人）`, true);
    }
    // 締め切り前で半分も集まっていない：得意な人へ1回だけお知らせ
    if (d > t && d <= addDays_(t, 3) && new Date() < deadline_(s) && !s['お知らせ済み'] && people.length < Math.ceil(v.cap / 2)) {
      const already = people.map(p => p.h['ID']);
      helpers.filter(h => already.indexOf(h['ID']) < 0 && String(h['できること']).indexOf(v.skill) >= 0).forEach(h =>
        push_(h['LINEユーザーID'], h['お名前'], `【人が足りません】${label_(d)} ${v.start}〜 ${v.title}（あと${v.cap - people.length}人）\n${site}`));
      set_('slots', s._row, 'お知らせ済み', new Date());
      if (people.length === 0) notifyAdmin_(`【まだ0人】${label_(d)} ${v.title}（${v.who}）。得意な人にはお知らせ済みです。`);
    }
  });

  // 回数の集計と、来なかった回数が2回以上の人を事務局へ
  const fresh = rows_('entries');
  rows_('helpers').forEach(h => {
    const mine = fresh.filter(e => e['手伝う人ID'] == h['ID'] && e['状態'] === '応募');
    const came = mine.filter(e => e['出欠'] === '来た').length, no = mine.filter(e => e['出欠'] === '来なかった').length;
    if (came !== Number(h['これまでの回数'])) set_('helpers', h._row, 'これまでの回数', came);
    if (no !== Number(h['来なかった回数'])) {
      set_('helpers', h._row, '来なかった回数', no);
      if (no >= 2) notifyAdmin_(`【気になること】${h['お名前']} さんが連絡なしで来なかったことが${no}回あります。一度声をかけてみてください。`);
    }
  });
  clearCache_();
}

/* ========== 月に1回のまとめ（事務局へ） ========== */
function monthlyReport() {
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() - 1, 1), last = new Date(now.getFullYear(), now.getMonth(), 0);
  const from = ymd_(first), to = ymd_(last), ym = Utilities.formatDate(first, TZ, 'yyyy年M月');
  const slots = rows_('slots').filter(s => { const d = ymd_(s['日付']); return d >= from && d <= to; });
  const ids = slots.map(s => String(s['ID']));
  const es = rows_('entries').filter(e => ids.indexOf(String(e['募集ID'])) >= 0 && e['状態'] === '応募');
  const came = es.filter(e => e['出欠'] === '来た'), no = es.filter(e => e['出欠'] === '来なかった');
  const newHelpers = rows_('helpers').filter(h => { const d = h['登録日'] ? ymd_(h['登録日']) : ''; return d >= from && d <= to; });
  const good = es.filter(e => String(e['感想']).indexOf('よかった') === 0).length;
  const sent = PropertiesService.getScriptProperties().getProperty('sent-' + Utilities.formatDate(first, TZ, 'yyyy-MM')) || 0;
  notifyAdmin_(`【${ym}のまとめ】\n募集 ${slots.filter(s => s['状態'] !== '中止').length}件（中止 ${slots.filter(s => s['状態'] === '中止').length}件）\n応募 ${es.length}人 → 来た ${came.length}人／来なかった ${no.length}人\n新しく登録した人 ${newHelpers.length}人\n感想「よかった」${good}件\n送ったLINE ${sent}通`);
}

/* ========== 週に1回、スプレッドシートの控えをとる（最新8つを残す） ========== */
function weeklyBackup() {
  const ss = SpreadsheetApp.getActive(), file = DriveApp.getFileById(ss.getId());
  const it = DriveApp.getFoldersByName('お手伝いマッチング 控え');
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder('お手伝いマッチング 控え');
  file.makeCopy(ss.getName() + ' 控え ' + today_(), folder);
  const files = [];
  const fi = folder.getFiles();
  while (fi.hasNext()) files.push(fi.next());
  files.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(8).forEach(f => f.setTrashed(true));
}

/* ========== 事務局メニュー（スプレッドシートを開くと出る） ========== */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('お手伝いマッチング')
    .addItem('選んだ行を差し戻す（団体・募集）', 'menuSendBack')
    .addItem('選んだ行を削除する', 'menuDelete')
    .addSeparator()
    .addItem('今月送ったLINEの数を見る', 'menuSentCount')
    .addToUi();
}
function selectedRows_() {
  const sh = SpreadsheetApp.getActiveSheet(), rows = [];
  sh.getActiveRangeList().getRanges().forEach(r => {
    for (let i = r.getRow(); i < r.getRow() + r.getNumRows(); i++) if (i > 1 && rows.indexOf(i) < 0) rows.push(i);
  });
  const key = Object.keys(SHEETS).find(k => SHEETS[k].name === sh.getName());
  return {sh, key, rows: rows.sort((a, b) => b - a)};
}
function menuSendBack() {
  const ui = SpreadsheetApp.getUi(), sel = selectedRows_();
  if (sel.key !== 'orgs' && sel.key !== 'slots') { ui.alert('「団体」か「募集」のシートで、行を選んでから押してください'); return; }
  if (!sel.rows.length) { ui.alert('差し戻す行を選んでください'); return; }
  if (ui.alert(`${sel.rows.length}行を差し戻しますか？\n相手にLINEでお知らせが届きます。`, ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const all = rows_(sel.key);
  sel.rows.forEach(r => {
    const o = all.find(x => x._row === r); if (!o) return;
    if (sel.key === 'orgs') {
      set_('orgs', r, '状態', '差し戻し');
      push_(o['担当者LINEユーザーID'], o['担当者名'], `${o['団体名']}の登録について、事務局から確認したいことがあります。追ってご連絡します。`, true);
    } else {
      set_('slots', r, '状態', '中止');
      activePeople_(o).forEach(p => push_(p.h['LINEユーザーID'], p.h['お名前'], `【中止のお知らせ】${label_(ymd_(o['日付']))} ${o['作業内容']} は中止になりました。またの募集をお待ちしています。`, true));
      const c = contactOf_(o['団体']);
      if (c) push_(c['担当者LINEユーザーID'], c['担当者名'], `募集「${o['作業内容']}」${label_(ymd_(o['日付']))} を事務局で取り下げました。詳しくは事務局からご連絡します。`, true);
    }
  });
  ui.alert('差し戻しました');
}
function menuDelete() {
  const ui = SpreadsheetApp.getUi(), sel = selectedRows_();
  if (!sel.key || sel.key === 'log') { ui.alert('「募集」「手伝う人」「応募」「団体」のシートで、行を選んでから押してください'); return; }
  if (!sel.rows.length) { ui.alert('削除する行を選んでください'); return; }
  if (ui.alert(`${sel.rows.length}行を削除しますか？\n元に戻せません（相手にはお知らせしません）。`, ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const all = rows_(sel.key);
  const ids = sel.rows.map(r => (all.find(x => x._row === r) || {})['ID']).filter(x => x !== undefined && x !== '');
  sel.rows.forEach(r => sel.sh.deleteRow(r));
  touch_(sel.key);
  if (sel.key === 'slots' || sel.key === 'helpers') {
    const col = sel.key === 'slots' ? '募集ID' : '手伝う人ID';
    rows_('entries').filter(e => ids.some(id => id == e[col])).map(e => e._row).sort((a, b) => b - a).forEach(r => sheet_('entries').deleteRow(r));
    touch_('entries');
  }
  addLog_('事務局', '事務局', `${SHEETS[sel.key].name}シートから${sel.rows.length}行を削除しました`);
  ui.alert('削除しました');
}
function menuSentCount() {
  const k = 'sent-' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const n = PropertiesService.getScriptProperties().getProperty(k) || 0, limit = Number(prop_('LINE_MONTHLY_LIMIT')) || 200;
  SpreadsheetApp.getUi().alert(`今月送ったLINE：${n}通（上限${limit}通。${Math.floor(limit * 0.9)}通をこえると、中止・前日リマインド・一斉連絡だけ送ります）`);
}

/* ========== 道具 ========== */
function testLine() { notifyAdmin_('【テスト】お手伝いマッチングからLINEが届くかの確認です'); }

/* ========== ふるさと便：お問い合わせフォームの予約を唐澤農園へLINEで知らせる ==========
 * 最初に1回 furusatoSetup を実行（回答シートに送信トリガーを付け、送り先を設定）
 * 送り先はスクリプトプロパティ FURUSATO_LINE_IDS（LINEユーザーID、カンマ区切り）
 */
const INQUIRY_SHEET_ID = '1at55wyh1FTVqWOKX0D_rFkp8kFtIbcz67a6tVYJIXtk'; // 矢切アグリベース お問い合わせ（回答）
function furusatoSetup() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'onInquiry').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onInquiry').forSpreadsheet(INQUIRY_SHEET_ID).onFormSubmit().create();
  if (!prop_('FURUSATO_LINE_IDS')) {
    const h = rows_('helpers').find(x => x['お名前'] === 'けーすけ'); // 唐澤さん
    if (h) PropertiesService.getScriptProperties().setProperty('FURUSATO_LINE_IDS', h['LINEユーザーID']);
  }
  addLog_('設定', '事務局', 'ふるさと便の予約をLINEで知らせる設定をしました（送り先 ' + (prop_('FURUSATO_LINE_IDS') ? 'あり' : 'なし') + '）');
}
function furusatoText_(v) {
  return `【ふるさと便の予約】\nお名前：${v('お名前')}\nメール：${v('メールアドレス')}\n電話：${v('電話番号') || 'なし'}\n内容：${v('お問い合わせ内容')}\n\n2027年1月中旬から順次発送の予約です。価格が決まったら、この方に連絡してください。`;
}
function onInquiry(e) {
  const v = k => String(((e && e.namedValues && e.namedValues[k]) || [''])[0] || '');
  if (!/ふるさと便/.test(v('お問い合わせの種類') + v('お問い合わせ内容'))) {
    // ふるさと便以外のお問い合わせも、事務局のLINEに知らせる
    notifyAdmin_(`【お問い合わせ】${v('お問い合わせの種類')}\nお名前：${v('お名前')}${v('会社名・団体名・店名') ? '（' + v('会社名・団体名・店名') + '）' : ''}\nメール：${v('メールアドレス')}\n電話：${v('電話番号') || 'なし'}\n内容：${v('お問い合わせ内容')}\n\nくわしくは「矢切アグリベース お問い合わせ（回答）」のシートで確認できます。`, true);
    return;
  }
  if (prop_('NOTIFY_GROUP_ID')) { notifyAdmin_(furusatoText_(v), true); return; }
  prop_('FURUSATO_LINE_IDS').split(',').map(s => s.trim()).filter(String)
    .forEach(id => push_(id, '唐澤農園', furusatoText_(v), true));
  notifyAdmin_('（唐澤さんにも届いています）\n' + furusatoText_(v), true); // 事務局にも知らせる
}
/* 届き方の確認（事務局に送る） */
function testFurusato() {
  const d = {'お名前': 'テスト', 'メールアドレス': 'test@example.com', 'お問い合わせ内容': '【テスト】ふるさと便の予約が入ると、唐澤さんにこの形で届きます'};
  notifyAdmin_(furusatoText_(k => d[k] || ''), true);
}

/* ========== ボランティア申し込み：フォームを作り、申し込みをLINEで知らせる ==========
 * 最初に1回 volunteerSetup を実行（フォームと回答シートを作り、送信トリガーを付ける）
 * 送り先：事務局（ADMIN_LINE_IDS）＋ スクリプトプロパティ VOLUNTEER_NAMES の人
 *   （「手伝う人」「団体」シートに登録された名前。登録されたら自動で届くようになる）
 */
function volunteerSetup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('VOLUNTEER_NAMES')) props.setProperty('VOLUNTEER_NAMES', 'けーすけ,おだ');
  let form;
  if (props.getProperty('VOLUNTEER_FORM_ID')) {
    form = FormApp.openById(props.getProperty('VOLUNTEER_FORM_ID'));
  } else {
    form = FormApp.create('矢切アグリベース ボランティア申し込み');
    form.setDescription('矢切の畑とイベントを一緒に支えてくれる方を募集しています。\nやってみたいことと、参加しやすい時間帯を教えてください。お手伝いをお願いしたいことが出てきたら、矢切アグリベースからご連絡します。\n※中学生以下の方は、保護者の方と一緒にお申し込みください。');
    form.setConfirmationMessage('お申し込みありがとうございます！お手伝いをお願いしたいことが出てきたら、矢切アグリベースからメールなどでご連絡します。');
    form.addTextItem().setTitle('お名前').setRequired(true);
    form.addTextItem().setTitle('メールアドレス').setRequired(true)
      .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
    form.addTextItem().setTitle('電話番号').setHelpText('任意。急ぎの連絡が必要なときに使います');
    form.addCheckboxItem().setTitle('やってみたいこと').setHelpText('いくつでも選べます').setRequired(true)
      .setChoiceValues(['イベントの運営（受付・案内・準備や片づけ）', '収穫の手伝い', '企画（イベントや体験のアイデアづくり）', '出荷のお手伝い（袋詰め・箱詰めなど）']).showOtherOption(true);
    form.addCheckboxItem().setTitle('参加しやすい曜日・時間帯').setRequired(true)
      .setChoiceValues(['平日の午前', '平日の午後', '土日祝の午前', '土日祝の午後', 'その都度相談したい']);
    form.addMultipleChoiceItem().setTitle('年代')
      .setChoiceValues(['中学生以下', '高校生', '20代', '30代', '40代', '50代', '60代', '70代以上']);
    form.addTextItem().setTitle('お住まいの地域').setHelpText('例：松戸市矢切、市川市 など');
    form.addParagraphTextItem().setTitle('ひとこと').setHelpText('これまでの経験、得意なこと、気になることなど自由に');
    form.addMultipleChoiceItem().setTitle('何で知りましたか')
      .setChoiceValues(['Webサイト', 'Instagram', 'LINE', '知り合いから', 'イベント・体験に参加して']).showOtherOption(true);
    form.addCheckboxItem().setTitle('個人情報の取り扱い').setRequired(true)
      .setChoiceValues(['お申し込みの内容は、矢切アグリベースのお手伝いのご連絡にだけ使うことに同意します']);
    const ss = SpreadsheetApp.create('矢切アグリベース ボランティア申し込み（回答）');
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    props.setProperty('VOLUNTEER_FORM_ID', form.getId());
    props.setProperty('VOLUNTEER_SHEET_ID', ss.getId());
  }
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'onVolunteer').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onVolunteer').forForm(form).onFormSubmit().create();
  Logger.log('回答用URL: ' + form.getPublishedUrl());
  Logger.log('回答シート: https://docs.google.com/spreadsheets/d/' + props.getProperty('VOLUNTEER_SHEET_ID'));
  addLog_('設定', '事務局', 'ボランティア申し込みフォームを設定しました ' + form.getPublishedUrl());
}
function volunteerIds_() {
  const names = prop_('VOLUNTEER_NAMES').split(',').map(s => s.trim()).filter(String), out = [];
  names.forEach(n => {
    const h = rows_('helpers').find(x => String(x['お名前']).trim() === n && x['LINEユーザーID']);
    const o = rows_('orgs').find(x => String(x['担当者名']).trim() === n && x['担当者LINEユーザーID']);
    const id = h ? h['LINEユーザーID'] : o ? o['担当者LINEユーザーID'] : '';
    if (id) out.push({id, name: n});
  });
  return out;
}
function volunteerText_(v) {
  return `【ボランティア申し込み】\nお名前：${v('お名前')}（${v('年代') || '年代なし'}・${v('お住まいの地域') || '地域なし'}）\nやってみたいこと：${v('やってみたいこと')}\n参加しやすい時間：${v('参加しやすい曜日・時間帯')}\nメール：${v('メールアドレス')}\n電話：${v('電話番号') || 'なし'}\nひとこと：${v('ひとこと') || 'なし'}\n\n「矢切アグリベース ボランティア申し込み（回答）」のシートで一覧を見られます。`;
}
function onVolunteer(e) {
  const nv = {};
  e.response.getItemResponses().forEach(r => { const a = r.getResponse(); nv[r.getItem().getTitle()] = Array.isArray(a) ? a.join('、') : String(a); });
  const text = volunteerText_(k => nv[k] || '');
  if (prop_('NOTIFY_GROUP_ID')) { notifyAdmin_(text, true); return; }
  const admin = prop_('ADMIN_LINE_IDS').split(',').map(s => s.trim()).filter(String);
  volunteerIds_().filter(p => admin.indexOf(p.id) < 0).forEach(p => push_(p.id, p.name, text, true));
  notifyAdmin_(text, true);
}
/* 届き方の確認（事務局に送る） */
function testVolunteer() {
  const d = {'お名前': 'テスト', 'メールアドレス': 'test@example.com', 'やってみたいこと': '収穫の手伝い', '参加しやすい曜日・時間帯': '土日祝の午前'};
  notifyAdmin_('（テスト）\n' + volunteerText_(k => d[k] || ''), true);
  Logger.log('送り先（事務局以外）: ' + volunteerIds_().map(p => p.name).join('、'));
}

/* ========== 運営グループへの通知 ==========
 * 公式アカウント(@194wosjf)を3人のLINEグループに招待すると「記録」に「LINEグループ招待」が残る。
 * そのあと useNotifyGroup を実行すると、事務局あての通知（お問い合わせ・ふるさと便・ボランティア申し込みなど）がそのグループに届くようになる。
 * 個人あてに戻すときは、スクリプトプロパティ NOTIFY_GROUP_ID を消す。
 */
function useNotifyGroup() {
  const g = rows_('log').filter(r => r['種類'] === 'LINEグループ招待').pop();
  if (!g) throw new Error('まだグループへの招待が記録されていません');
  PropertiesService.getScriptProperties().setProperty('NOTIFY_GROUP_ID', String(g['宛先']));
  push_(String(g['宛先']), '運営グループ', '矢切アグリベースです。このグループに、お問い合わせ・ふるさと便の予約・ボランティアの申し込みなどのお知らせが届くようになりました。', true);
  Logger.log('運営グループを設定しました');
}

/* ========== 運営グループの写真をドライブに保存 ==========
 * 保存先：マイドライブの「矢切アグリベース LINE写真」フォルダ（なければ作る。ID はスクリプトプロパティ PHOTO_FOLDER_ID）
 * ファイル名：日付_時刻_送った人.jpg ／ 説明欄にLINEのメッセージID
 * サイトやチラシに使うときは、子どもの顔がはっきり写る写真は保護者の掲載許可があるものだけ
 */
function photoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('矢切アグリベース LINE写真');
  props.setProperty('PHOTO_FOLDER_ID', f.getId());
  return f;
}
function savePhoto_(ev) {
  try {
    if (ev.message.contentProvider && ev.message.contentProvider.type !== 'line') return;
    const token = prop_('LINE_CHANNEL_ACCESS_TOKEN'), headers = {Authorization: 'Bearer ' + token};
    const res = UrlFetchApp.fetch('https://api-data.line.me/v2/bot/message/' + ev.message.id + '/content', {headers, muteHttpExceptions: true});
    if (res.getResponseCode() !== 200) { addLog_('写真（保存失敗 ' + res.getResponseCode() + '）', '運営グループ', ev.message.id); return; }
    let who = '';
    try {
      const p = UrlFetchApp.fetch('https://api.line.me/v2/bot/group/' + ev.source.groupId + '/member/' + ev.source.userId, {headers, muteHttpExceptions: true});
      if (p.getResponseCode() === 200) who = JSON.parse(p.getContentText()).displayName || '';
    } catch (e) {}
    const blob = res.getBlob();
    const ext = /png/.test(blob.getContentType()) ? 'png' : 'jpg';
    const name = Utilities.formatDate(new Date(ev.timestamp || Date.now()), TZ, 'yyyy-MM-dd_HHmmss') + (who ? '_' + who.replace(/[\\/:*?"<>|]/g, '') : '') + '.' + ext;
    const file = photoFolder_().createFile(blob.setName(name));
    file.setDescription('LINE運営グループ message ' + ev.message.id);
    addLog_('写真を保存', who || '運営グループ', name);
  } catch (e) {
    addLog_('写真（保存失敗）', '運営グループ', String(e && e.message || e));
  }
}
function photoSetup() { Logger.log('写真フォルダ: ' + photoFolder_().getUrl()); }

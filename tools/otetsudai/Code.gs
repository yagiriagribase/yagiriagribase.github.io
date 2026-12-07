/**
 * 矢切アグリベース お手伝いマッチング（裏側）
 * - データはこのスプレッドシートに保存
 * - お知らせは LINE公式アカウント（Messaging API）から1人ずつに送る
 * - ログインは LINE（LIFF の IDトークンを LINE で検証）
 *
 * スクリプトプロパティ（[プロジェクトの設定]→[スクリプト プロパティ]に本人が入力）
 *   LINE_CHANNEL_ACCESS_TOKEN … Messaging API のチャネルアクセストークン（長期）
 *   LINE_LOGIN_CHANNEL_ID     … LINEログインチャネルのチャネルID（IDトークン検証用）
 *   ADMIN_LINE_IDS            … 事務局に通知するLINEユーザーID（カンマ区切り。空でも動く）
 *   SITE_URL                  … お手伝いページのURL（例 https://yagiriagribase.github.io/help.html）
 * どれも未設定なら「テストモード」：LINEには送らず「記録」シートに書くだけ。
 */

const SHEETS = {
  slots:   {name: '募集',       head: ['ID','団体','日付','開始','終了','作業内容','向いている人','集合場所','持ち物','定員','子ども連れOK','ひとこと','状態','受付コード','お知らせ済み','作成日時']},
  helpers: {name: '手伝う人',   head: ['ID','LINEユーザーID','お名前','できること','子ども連れ','登録日','これまでの回数','来なかった回数','メモ（事務局）']},
  entries: {name: '応募',       head: ['ID','募集ID','手伝う人ID','子どもの人数','ひとこと','状態','出欠','応募日時']},
  orgs:    {name: '団体',       head: ['団体名','担当者名','担当者LINEユーザーID','状態','申請メモ','登録日']},
  log:     {name: '記録',       head: ['日時','種類','宛先','内容']}
};
const SKILLS = ['畑の作業','収穫・仕分け','イベントの受付','子どもの見守り','力仕事','写真・発信'];
const TZ = 'Asia/Tokyo';

/* ========== 初期設定（最初に1回だけ実行） ========== */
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
  const slots = ss.getSheetByName(SHEETS.slots.name);
  slots.getRange('M2:M').setDataValidation(v(['募集中','中止','終了']));
  slots.getRange('K2:K').setDataValidation(v(['はい','いいえ']));
  slots.getRange('G2:G').setDataValidation(v(SKILLS));
  ss.getSheetByName(SHEETS.entries.name).getRange('F2:F').setDataValidation(v(['応募','取り消し']));
  ss.getSheetByName(SHEETS.entries.name).getRange('G2:G').setDataValidation(v(['','来た','来なかった']));
  ss.getSheetByName(SHEETS.orgs.name).getRange('D2:D').setDataValidation(v(['承認','差し戻し']));

  // 毎日17時台に自動処理
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'nightly').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('nightly').timeBased().everyDays(1).atHour(17).inTimezone(TZ).create();

  addLog_('設定', '事務局', '初期設定が終わりました');
}

/* ========== 共通 ========== */
function sheet_(key) { return SpreadsheetApp.getActive().getSheetByName(SHEETS[key].name); }
function rows_(key) {
  const sh = sheet_(key), head = SHEETS[key].head;
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, head.length).getValues().map((r, i) => {
    const o = {_row: i + 2};
    head.forEach((h, j) => o[h] = r[j]);
    return o;
  });
}
function append_(key, obj) {
  const head = SHEETS[key].head;
  sheet_(key).appendRow(head.map(h => obj[h] === undefined ? '' : obj[h]));
}
function set_(key, row, col, value) {
  sheet_(key).getRange(row, SHEETS[key].head.indexOf(col) + 1).setValue(value);
}
function newId_(key) {
  const ids = rows_(key).map(r => Number(r['ID']) || 0);
  return (ids.length ? Math.max.apply(null, ids) : 0) + 1;
}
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

/* ========== LINE ========== */
function push_(lineUserId, toName, text) {
  const token = prop_('LINE_CHANNEL_ACCESS_TOKEN');
  addLog_(token ? 'LINE' : 'LINE（テスト・未送信）', toName, text);
  if (!token || !lineUserId) return;
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: {Authorization: 'Bearer ' + token},
    payload: JSON.stringify({to: lineUserId, messages: [{type: 'text', text: text}]})
  });
}
function notifyAdmin_(text) {
  const ids = prop_('ADMIN_LINE_IDS').split(',').map(s => s.trim()).filter(String);
  if (!ids.length) { addLog_('事務局あて', '事務局', text); return; }
  ids.forEach(id => push_(id, '事務局', text));
}
function verifyLine_(idToken) {
  const channelId = prop_('LINE_LOGIN_CHANNEL_ID');
  // テストモード：LINEログイン未設定のあいだだけ「test:名前」でログインできる
  if (!channelId) {
    const m = /^test:(.{1,20})$/.exec(String(idToken || ''));
    if (!m) throw new Error('テストモードです。テスト用の名前でログインしてください');
    return {userId: 'test-' + m[1], name: m[1]};
  }
  const res = UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'post', muteHttpExceptions: true, payload: {id_token: idToken, client_id: channelId}
  });
  if (res.getResponseCode() !== 200) throw new Error('LINEログインを確認できませんでした');
  const p = JSON.parse(res.getContentText());
  return {userId: p.sub, name: p.name || ''};
}

/* ========== 見た目用の変換 ========== */
function slotView_(s, entries) {
  const ok = entries.filter(e => e['募集ID'] == s['ID'] && e['状態'] === '応募');
  return {
    id: s['ID'], who: s['団体'], date: ymd_(s['日付']), start: hm_(s['開始']), end: hm_(s['終了']),
    title: s['作業内容'], skill: s['向いている人'], place: s['集合場所'], items: s['持ち物'],
    cap: Number(s['定員']) || 1, kids: s['子ども連れOK'] === 'はい', note: s['ひとこと'],
    status: s['状態'], count: ok.length
  };
}
function contactOf_(orgName) { return rows_('orgs').find(o => o['団体名'] === orgName && o['状態'] === '承認'); }

/* ========== 公開API ========== */
// GET ?action=slots …… 募集一覧（名前などの個人情報は返さない）
function doGet(e) {
  const action = (e.parameter || {}).action || 'slots';
  if (action === 'slots') {
    const entries = rows_('entries'), t = today_();
    const list = rows_('slots').filter(s => s['状態'] !== '終了' && ymd_(s['日付']) >= t)
      .map(s => slotView_(s, entries)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    return json_({ok: true, slots: list, skills: SKILLS});
  }
  return json_({ok: false, error: 'unknown action'});
}

// POST（本文はJSON文字列）…… {action, idToken, ...}
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    const me = verifyLine_(req.idToken);
    const fn = API[req.action];
    if (!fn) return json_({ok: false, error: 'unknown action'});
    return json_(Object.assign({ok: true}, fn(me, req)));
  } catch (err) {
    return json_({ok: false, error: String(err.message || err)});
  } finally {
    lock.releaseLock();
  }
}

const API = {
  // 自分の情報と予定
  me(me) {
    const h = rows_('helpers').find(r => r['LINEユーザーID'] === me.userId);
    const org = rows_('orgs').find(o => o['担当者LINEユーザーID'] === me.userId && o['状態'] === '承認');
    if (!h) return {registered: false, lineName: me.name, org: org ? org['団体名'] : null};
    const slots = rows_('slots'), entries = rows_('entries');
    const mine = entries.filter(e => e['手伝う人ID'] == h['ID'] && e['状態'] === '応募').map(e => {
      const s = slots.find(x => x['ID'] == e['募集ID']);
      return s ? Object.assign(slotView_(s, entries), {entryId: e['ID'], attended: e['出欠']}) : null;
    }).filter(Boolean).filter(x => x.date >= today_());
    return {registered: true, name: h['お名前'], visits: Number(h['これまでの回数']) || 0, mine, org: org ? org['団体名'] : null};
  },

  // 手伝う人の登録
  register(me, req) {
    if (!req.agree) throw new Error('個人情報の取り扱いへの同意が必要です');
    if (rows_('helpers').find(r => r['LINEユーザーID'] === me.userId)) return {done: 'already'};
    const name = String(req.name || me.name).slice(0, 30);
    append_('helpers', {'ID': newId_('helpers'), 'LINEユーザーID': me.userId, 'お名前': name,
      'できること': (req.skills || []).filter(k => SKILLS.indexOf(k) >= 0).join('、'),
      '子ども連れ': req.kids ? 'あり' : '', '登録日': new Date(), 'これまでの回数': 0, '来なかった回数': 0});
    push_(me.userId, name, '登録ありがとうございます！合いそうな募集が出たら、このLINEでお知らせします。');
    return {done: 'registered'};
  },

  // 応募
  apply(me, req) {
    const h = helperOf_(me);
    const entries = rows_('entries');
    const s = rows_('slots').find(x => x['ID'] == req.slotId);
    if (!s || s['状態'] !== '募集中' || ymd_(s['日付']) < today_()) throw new Error('この募集には応募できません');
    if (entries.find(e => e['募集ID'] == s['ID'] && e['手伝う人ID'] == h['ID'] && e['状態'] === '応募')) return {done: 'already'};
    const n = entries.filter(e => e['募集ID'] == s['ID'] && e['状態'] === '応募').length;
    if (n >= Number(s['定員'])) throw new Error('ちょうど満員になりました');
    const kids = s['子ども連れOK'] === 'はい' ? Math.min(5, Number(req.kids) || 0) : 0;
    append_('entries', {'ID': newId_('entries'), '募集ID': s['ID'], '手伝う人ID': h['ID'], '子どもの人数': kids,
      'ひとこと': String(req.msg || '').slice(0, 100), '状態': '応募', '応募日時': new Date()});
    const v = slotView_(s, rows_('entries'));
    push_(me.userId, h['お名前'], `応募を受け付けました。\n${label_(v.date)} ${v.start}〜 ${v.title}\n集合：${v.place}\n前日にもう一度お知らせします。`);
    const c = contactOf_(v.who);
    if (c) {
      push_(c['担当者LINEユーザーID'], c['担当者名'], `【応募】${h['お名前']} さん → ${label_(v.date)} ${v.title}（${v.count}/${v.cap}人${kids ? '・子ども' + kids + '人' : ''}）`);
      if (v.count >= v.cap) push_(c['担当者LINEユーザーID'], c['担当者名'], `【満員】${label_(v.date)} ${v.title} が定員になり、自動で締め切りました`);
    }
    return {done: 'applied'};
  },

  // 応募の取り消し
  cancel(me, req) {
    const h = helperOf_(me);
    const e = rows_('entries').find(x => x['ID'] == req.entryId && x['手伝う人ID'] == h['ID'] && x['状態'] === '応募');
    if (!e) throw new Error('応募が見つかりません');
    set_('entries', e._row, '状態', '取り消し');
    const s = rows_('slots').find(x => x['ID'] == e['募集ID']);
    const v = slotView_(s, rows_('entries')), c = contactOf_(v.who);
    if (c) push_(c['担当者LINEユーザーID'], c['担当者名'], `【取り消し】${h['お名前']} さんが ${label_(v.date)} ${v.title} を取り消しました（${v.count}/${v.cap}人）`);
    return {done: 'canceled'};
  },

  // 当日の受付（QRコード）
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

  // 団体の登録申請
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
        return {entryId: e['ID'], name: h['お名前'], kids: e['子どもの人数'], msg: e['ひとこと'], attended: e['出欠'], visits: Number(h['これまでの回数']) || 0};
      });
      v.checkinCode = s['受付コード'];
      return v;
    }).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
    return {org: org['団体名'], slots: list};
  },

  postSlot(me, req) {
    const org = orgOf_(me);
    const date = String(req.date || ''), title = String(req.title || '').trim(), place = String(req.place || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title || !place) throw new Error('日にち・作業内容・集合場所を入れてください');
    if (date < today_()) throw new Error('今日より後の日にちを選んでください');
    // 二度押し対策：同じ団体・日付・開始時刻・作業内容の募集がもうあれば、新しく作らない
    const dup = rows_('slots').find(x => x['団体'] === org['団体名'] && ymd_(x['日付']) === date && hm_(x['開始']) === String(req.start) && x['作業内容'] === title.slice(0, 60) && x['状態'] !== '中止');
    if (dup) return {done: 'already', id: dup['ID']};
    const id = newId_('slots');
    append_('slots', {'ID': id, '団体': org['団体名'], '日付': date, '開始': "'" + req.start, '終了': "'" + req.end,
      '作業内容': title.slice(0, 60), '向いている人': SKILLS.indexOf(req.skill) >= 0 ? req.skill : '',
      '集合場所': place.slice(0, 80), '持ち物': String(req.items || '').slice(0, 80), '定員': Math.max(1, Math.min(50, Number(req.cap) || 1)),
      '子ども連れOK': req.kids ? 'はい' : 'いいえ', 'ひとこと': String(req.note || '').slice(0, 200), '状態': '募集中',
      '受付コード': Math.floor(100000 + Math.random() * 900000), '作成日時': new Date()});
    push_(me.userId, org['担当者名'], `募集「${title}」${label_(date)} を公開しました。応募が来たらお知らせします。`);
    return {done: 'posted', id};
  },

  broadcast(me, req) {
    const org = orgOf_(me), s = ownSlot_(org, req.slotId), text = String(req.text || '').trim().slice(0, 500);
    if (!text) throw new Error('連絡の内容を入れてください');
    const people = activePeople_(s);
    people.forEach(p => push_(p.h['LINEユーザーID'], p.h['お名前'], `【${org['団体名']}より】${label_(ymd_(s['日付']))} ${s['作業内容']}\n${text}`));
    return {done: 'sent', count: people.length};
  },

  stopSlot(me, req) {
    const org = orgOf_(me), s = ownSlot_(org, req.slotId);
    set_('slots', s._row, '状態', '中止');
    activePeople_(s).forEach(p => push_(p.h['LINEユーザーID'], p.h['お名前'], `【中止のお知らせ】${label_(ymd_(s['日付']))} ${s['作業内容']} は中止になりました。またの募集をお待ちしています。`));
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
  if (!o) throw new Error('団体の担当者として承認されていません');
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
  const t = today_(), tmr = addDays_(t, 1);
  const slots = rows_('slots'), helpers = rows_('helpers'), entries = rows_('entries');
  const peopleOf = s => entries.filter(e => e['募集ID'] == s['ID'] && e['状態'] === '応募')
    .map(e => ({e, h: helpers.find(x => x['ID'] == e['手伝う人ID'])})).filter(p => p.h);

  slots.filter(s => s['状態'] === '募集中').forEach(s => {
    const d = ymd_(s['日付']), v = slotView_(s, entries), people = peopleOf(s), c = contactOf_(v.who);

    // 今日終わった募集：来た人にお礼、状態を「終了」に
    if (d === t) {
      people.filter(p => p.e['出欠'] === '来た').forEach(p =>
        push_(p.h['LINEユーザーID'], p.h['お名前'], `今日は「${v.title}」ありがとうございました！次の募集もサイトに出ています。\n${prop_('SITE_URL')}`));
      set_('slots', s._row, '状態', '終了');
    }
    // 前日リマインド
    if (d === tmr) {
      people.forEach(p => push_(p.h['LINEユーザーID'], p.h['お名前'],
        `【明日です】${label_(d)} ${v.start}〜 ${v.title}\n集合：${v.place}\n持ち物：${v.items || '特になし'}\n当日は受付のQRコードを読んでください。`));
      if (c && people.length) push_(c['担当者LINEユーザーID'], c['担当者名'],
        `【明日の参加者】${v.title}：${people.map(p => p.h['お名前']).join('、')}（${people.length}/${v.cap}人）`);
    }
    // 3日以内で半分も集まっていない：得意な人へお知らせ（1回だけ）
    if (d > t && d <= addDays_(t, 3) && !s['お知らせ済み'] && people.length < Math.ceil(v.cap / 2)) {
      const already = people.map(p => p.h['ID']);
      helpers.filter(h => already.indexOf(h['ID']) < 0 && String(h['できること']).indexOf(v.skill) >= 0).forEach(h =>
        push_(h['LINEユーザーID'], h['お名前'], `【人が足りません】${label_(d)} ${v.start}〜 ${v.title}（あと${v.cap - people.length}人）\n${prop_('SITE_URL')}`));
      set_('slots', s._row, 'お知らせ済み', new Date());
      if (people.length === 0) notifyAdmin_(`【まだ0人】${label_(d)} ${v.title}（${v.who}）。得意な人にはお知らせ済みです。`);
    }
  });

  // 回数の集計と、来なかった回数が2回以上の人を事務局へ
  const fresh = rows_('entries');
  rows_('helpers').forEach(h => {
    const mine = fresh.filter(e => e['手伝う人ID'] == h['ID'] && e['状態'] === '応募');
    const came = mine.filter(e => e['出欠'] === '来た').length, no = mine.filter(e => e['出欠'] === '来なかった').length;
    set_('helpers', h._row, 'これまでの回数', came);
    if (no !== Number(h['来なかった回数'])) {
      set_('helpers', h._row, '来なかった回数', no);
      if (no >= 2) notifyAdmin_(`【気になること】${h['お名前']} さんが連絡なしで来なかったことが${no}回あります。一度声をかけてみてください。`);
    }
  });
}

/* ========== テスト用データ（テストモードのときに1回だけ実行） ========== */
function seedTest() {
  if (prop_('LINE_LOGIN_CHANNEL_ID')) throw new Error('本番設定が入っているので実行しません');
  const t = today_();
  [['唐澤農園','唐澤（テスト）'],['まつどSDGsノウエン','小田倉（テスト）'],['矢切アグリベース（イベント）','事務局（テスト）']].forEach(o =>
    append_('orgs', {'団体名': o[0], '担当者名': o[1], '担当者LINEユーザーID': 'test-' + o[1], '状態': '承認', '申請メモ': 'テスト用', '登録日': new Date()}));
  [[2,'唐澤農園','09:00','11:00','ねぎの収穫と皮むき','収穫・仕分け','唐澤農園の作業小屋前','軍手、長靴',4,'はい','はじめての方も大歓迎（テスト）'],
   [9,'唐澤農園','13:00','15:00','出荷前の束ね・箱詰め','収穫・仕分け','唐澤農園の作業小屋','軍手、エプロン',3,'いいえ','座ってできる作業です（テスト）'],
   [13,'矢切アグリベース（イベント）','08:30','12:30','畑イベントの受付と片付け','イベントの受付','まつどSDGsノウエンの畑','動きやすい服',5,'はい','（テスト）']].forEach(r =>
    append_('slots', {'ID': newId_('slots'), '団体': r[1], '日付': addDays_(t, r[0]), '開始': "'" + r[2], '終了': "'" + r[3], '作業内容': r[4],
      '向いている人': r[5], '集合場所': r[6], '持ち物': r[7], '定員': r[8], '子ども連れOK': r[9], 'ひとこと': r[10], '状態': '募集中',
      '受付コード': Math.floor(100000 + Math.random() * 900000), '作成日時': new Date()}));
  addLog_('設定', '事務局', 'テスト用の団体と募集を入れました');
}

/* LINEの送信テスト（事務局あてに1通） */
function testLine() {
  notifyAdmin_('【テスト】お手伝いマッチングからLINEが届くかの確認です');
}

/* 本番前の片付け：全シートのデータ行を消して見出しだけにする（実行は手動で1回） */
function clearAllData() {
  Object.keys(SHEETS).forEach(k => {
    const sh = sheet_(k), last = sh.getLastRow();
    if (last > 1) sh.deleteRows(2, last - 1);
  });
  addLog_('設定', '事務局', 'テストのデータを消して、本番用にしました');
}

/* ========== 事務局メニュー（スプレッドシートを開くと出る） ========== */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('お手伝いマッチング')
    .addItem('選んだ行を差し戻す（団体・募集）', 'menuSendBack')
    .addItem('選んだ行を削除する', 'menuDelete')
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
// 団体：状態を「差し戻し」にする（募集を出せなくなる）／募集：中止にして応募者へ連絡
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
      push_(o['担当者LINEユーザーID'], o['担当者名'], `${o['団体名']}の登録について、事務局から確認したいことがあります。追ってご連絡します。`);
    } else {
      set_('slots', r, '状態', '中止');
      activePeople_(o).forEach(p => push_(p.h['LINEユーザーID'], p.h['お名前'], `【中止のお知らせ】${label_(ymd_(o['日付']))} ${o['作業内容']} は中止になりました。またの募集をお待ちしています。`));
      const c = contactOf_(o['団体']);
      if (c) push_(c['担当者LINEユーザーID'], c['担当者名'], `募集「${o['作業内容']}」${label_(ymd_(o['日付']))} を事務局で取り下げました。詳しくは事務局からご連絡します。`);
    }
  });
  ui.alert('差し戻しました');
}
// 選んだ行を削除（募集を消すときは、その募集への応募も消す）
function menuDelete() {
  const ui = SpreadsheetApp.getUi(), sel = selectedRows_();
  if (!sel.key || sel.key === 'log') { ui.alert('「募集」「手伝う人」「応募」「団体」のシートで、行を選んでから押してください'); return; }
  if (!sel.rows.length) { ui.alert('削除する行を選んでください'); return; }
  if (ui.alert(`${sel.rows.length}行を削除しますか？\n元に戻せません（相手にはお知らせしません）。`, ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const all = rows_(sel.key);
  const ids = sel.rows.map(r => (all.find(x => x._row === r) || {})['ID']).filter(x => x !== undefined && x !== '');
  sel.rows.forEach(r => sel.sh.deleteRow(r));
  if (sel.key === 'slots' || sel.key === 'helpers') {
    const col = sel.key === 'slots' ? '募集ID' : '手伝う人ID';
    rows_('entries').filter(e => ids.some(id => id == e[col])).map(e => e._row).sort((a, b) => b - a).forEach(r => sheet_('entries').deleteRow(r));
  }
  addLog_('事務局', '事務局', `${SHEETS[sel.key].name}シートから${sel.rows.length}行を削除しました`);
  ui.alert('削除しました');
}

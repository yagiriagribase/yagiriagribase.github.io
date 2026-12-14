/**
 * 唐澤農園の矢切ねぎ 産地直送便 受付（下書き・未デプロイ）
 * 予約フォーム → 予約番号 → 料金表で金額計算 → Stripeのお支払いページ → 入金を自動反映 → 期限切れ通知
 *
 * スクリプトプロパティ（鍵はご本人が設定画面で入れる。コードやサイトには書かない）
 *   STRIPE_SECRET_KEY  … Stripeのシークレットキー（テスト中は sk_test_…）
 *   NOTIFY_GROUP_ID / LINE_TOKEN … 運営グループへの通知（お手伝いマッチングと同じもの）
 *   WEBAPP_URL         … このスクリプトをウェブアプリにしたURL
 */
var CONF = {
  PRICE_PER_BOX: 4000,          // 1箱（約7kg・30本ほど）
  STOCK: 50,                    // 先着の箱数
  PAY_DAYS: 7,                  // お支払い期限（日）
  PREFIX: 'N',                  // 予約番号の頭文字（N001, N002…）
  ITEM_NAME: '矢切ねぎ 1箱（約7kg・30本ほど）',
  SITE: 'https://yagiriagribase.github.io/furusato.html'
};
var SH = { ORDERS: '予約', RATES: '料金表', LOG: '記録' };
var COLS = ['予約番号','受付日時','お名前','メール','電話','郵便番号','都道府県','住所','お届け先のお名前','箱数','用途',
            '商品代','送料','合計','状態','お支払い期限','入金日時','支払い方法','StripeセッションID','発送日','メモ'];
// 状態: 入金待ち → 入金済み → 発送済み ／ 期限切れ・キャンセル

/* ===== 準備：シートと予約フォームを作る（最初に1回だけ実行） ===== */
function setup() {
  var ss = SpreadsheetApp.getActive();
  var o = ss.getSheetByName(SH.ORDERS) || ss.insertSheet(SH.ORDERS);
  if (o.getLastRow() === 0) o.appendRow(COLS);
  var r = ss.getSheetByName(SH.RATES) || ss.insertSheet(SH.RATES);
  if (r.getLastRow() === 0) {
    r.appendRow(['都道府県','地域','1箱目の送料','2箱目からの送料（1箱あたり）']);
    REGIONS.forEach(function (x) { r.appendRow([x[0], x[1], '', '']); }); // 送料は唐澤農園の宅配便の料金で埋める
  }
  if (!ss.getSheetByName(SH.LOG)) ss.insertSheet(SH.LOG).appendRow(['日時','内容']);
}

function setupForm() {
  var f = FormApp.create('唐澤農園の矢切ねぎ 産地直送便 予約');
  f.setDescription('ご予約のあと、予約番号と送料込みの金額、お支払いページのリンクをメールでお送りします。');
  f.setCollectEmail(true);
  f.addTextItem().setTitle('お名前').setRequired(true);
  f.addTextItem().setTitle('電話番号').setRequired(true);
  f.addMultipleChoiceItem().setTitle('ご自宅用ですか、贈り物ですか').setChoiceValues(['ご自宅用','贈り物']).setRequired(true);
  f.addTextItem().setTitle('お届け先のお名前（贈り物の場合）');
  f.addTextItem().setTitle('お届け先の郵便番号').setRequired(true);
  f.addListItem().setTitle('お届け先の都道府県').setChoiceValues(REGIONS.map(function (x) { return x[0]; })).setRequired(true);
  f.addTextItem().setTitle('お届け先の住所（市区町村から）').setRequired(true);
  f.addListItem().setTitle('箱数').setChoiceValues(['1','2','3','4','5']).setRequired(true);
  f.addCheckboxItem().setTitle('確認').setChoiceValues(['キャンセル・返品について、特定商取引法に基づく表記、個人情報の取り扱いを確認しました']).setRequired(true);
  f.setDestination(FormApp.DestinationType.SPREADSHEET, SpreadsheetApp.getActive().getId());
  ScriptApp.newTrigger('onOrder').forSpreadsheet(SpreadsheetApp.getActive()).onFormSubmit().create();
  ScriptApp.newTrigger('checkExpired').timeBased().everyHours(6).create();
  log_('予約フォームを作成: ' + f.getPublishedUrl());
}

/* ===== 金額の計算（料金表から） ===== */
function calcPrice(pref, boxes) {
  boxes = Number(boxes);
  var rows = sheet_(SH.RATES).getDataRange().getValues().slice(1);
  var row = rows.filter(function (x) { return x[0] === pref; })[0];
  if (!row || row[2] === '' ) throw new Error('料金表に送料がありません: ' + pref);
  var first = Number(row[2]), more = Number(row[3] === '' ? row[2] : row[3]);
  var goods = CONF.PRICE_PER_BOX * boxes;
  var ship = first + more * (boxes - 1);
  return { goods: goods, ship: ship, total: goods + ship, region: row[1] };
}

/* ===== 予約が入ったとき ===== */
function onOrder(e) {
  var v = e.namedValues, get = function (k) { return (v[k] || [''])[0]; };
  var boxes = Number(get('箱数'));
  if (reservedBoxes_() + boxes > CONF.STOCK) { // 先着数を超えたら受け付けない
    mail_(get('メールアドレス'), '【産地直送便】ご予約ありがとうございます（定数に達しました）',
      '申し訳ありません。今季の受付は予定数に達しました。');
    notify_('産地直送便：定数超えの予約がありました（' + get('お名前') + '様）');
    return;
  }
  var pref = get('お届け先の都道府県'), p = calcPrice(pref, boxes);
  var no = nextNo_(), due = new Date(Date.now() + CONF.PAY_DAYS * 864e5);
  sheet_(SH.ORDERS).appendRow([no, new Date(), get('お名前'), get('メールアドレス'), get('電話番号'), get('お届け先の郵便番号'),
    pref, get('お届け先の住所（市区町村から）'), get('お届け先のお名前（贈り物の場合）'), boxes, get('ご自宅用ですか、贈り物ですか'),
    p.goods, p.ship, p.total, '入金待ち', due, '', '', '', '', '']);
  var payUrl = prop_('WEBAPP_URL') + '?pay=' + encodeURIComponent(no);
  mail_(get('メールアドレス'), '【産地直送便】ご予約ありがとうございます（予約番号 ' + no + '）',
    get('お名前') + '様\n\nご予約を受け付けました。\n\n予約番号：' + no +
    '\n内容：' + CONF.ITEM_NAME + ' × ' + boxes + '箱\n商品代：' + yen_(p.goods) + '\n送料（' + pref + '）：' + yen_(p.ship) +
    '\n合計：' + yen_(p.total) + '\nお支払い期限：' + fmt_(due) +
    '\n\n▼お支払いはこちら（カード・コンビニ払い・銀行振込）\n' + payUrl +
    '\n\nお支払いが確認できると、あらためてメールでお知らせします。\n1月中旬から、予約の順に唐澤農園の畑から発送します。\n\nキャンセル・返品について：' + CONF.SITE + '#cancel\n\n唐澤農園／矢切アグリベース');
  notify_('産地直送便：新しい予約 ' + no + '（' + get('お名前') + '様・' + boxes + '箱・' + pref + '・' + yen_(p.total) + '）');
}

/* ===== お支払いページ（ウェブアプリ）：リンクを開くたびに新しいStripeのページを作って移動 ===== */
function doGet(e) {
  var no = e && e.parameter && e.parameter.pay;
  var r = findOrder_(no);
  if (!r) return html_('予約番号が見つかりません。お問い合わせフォームからご連絡ください。');
  var o = r.obj;
  if (o['状態'] === '入金済み' || o['状態'] === '発送済み') return html_('お支払いはすでに完了しています。ありがとうございます。');
  if (o['状態'] !== '入金待ち') return html_('このご予約は、お支払い期限を過ぎたかキャンセルになっています。');
  var s = stripe_('checkout/sessions', {
    'mode': 'payment',
    'customer_email': o['メール'],
    'line_items[0][price_data][currency]': 'jpy',
    'line_items[0][price_data][unit_amount]': o['合計'],
    'line_items[0][price_data][product_data][name]': CONF.ITEM_NAME + ' ×' + o['箱数'] + '箱（送料込み・' + o['都道府県'] + '）',
    'line_items[0][quantity]': 1,
    'payment_method_types[0]': 'card',
    'payment_method_types[1]': 'konbini',
    'metadata[order_no]': no,
    'success_url': CONF.SITE + '?paid=1',
    'cancel_url': CONF.SITE
    // 銀行振込（customer_balance）はStripe側の設定後に追加する
  });
  sheet_(SH.ORDERS).getRange(r.row, COLS.indexOf('StripeセッションID') + 1).setValue(s.id);
  return HtmlService.createHtmlOutput('<p>お支払いページへ移動します…</p><script>window.top.location.href=' + JSON.stringify(s.url) + ';</script>');
}

/* ===== Stripeからのお知らせ（Webhook）=====
 * Apps Script では署名ヘッダーが読めないため、届いたイベントIDでStripeに問い合わせ直して本物か確認する */
function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.object !== 'event' || !body.id) return text_('ignored');
    var ev = stripeGet_('events/' + body.id); // ここで本物か確認
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].indexOf(ev.type) < 0) return text_('ok');
    var s = ev.data.object;
    if (s.payment_status !== 'paid') return text_('ok'); // コンビニ・振込は支払い完了の通知を待つ
    markPaid_(s.metadata.order_no, (s.payment_method_types || []).join(','));
  } catch (err) { log_('Webhookエラー: ' + err); }
  return text_('ok');
}

function markPaid_(no, method) {
  var r = findOrder_(no); if (!r || r.obj['状態'] === '入金済み') return;
  var sh = sheet_(SH.ORDERS);
  sh.getRange(r.row, COLS.indexOf('状態') + 1).setValue('入金済み');
  sh.getRange(r.row, COLS.indexOf('入金日時') + 1).setValue(new Date());
  sh.getRange(r.row, COLS.indexOf('支払い方法') + 1).setValue(method);
  mail_(r.obj['メール'], '【産地直送便】お支払いを確認しました（予約番号 ' + no + '）',
    r.obj['お名前'] + '様\n\nお支払いを確認しました。ありがとうございます。\n1月中旬から、予約の順に発送します。発送のときにもお知らせします。\n\n唐澤農園／矢切アグリベース');
  notify_('産地直送便：入金済み ' + no + '（' + r.obj['お名前'] + '様・' + yen_(r.obj['合計']) + '）');
}

/* ===== 期限切れの確認（6時間ごと） ===== */
function checkExpired() {
  var sh = sheet_(SH.ORDERS), v = sh.getDataRange().getValues(), now = new Date();
  for (var i = 1; i < v.length; i++) {
    var st = v[i][COLS.indexOf('状態')], due = v[i][COLS.indexOf('お支払い期限')];
    if (st === '入金待ち' && due && new Date(due) < now) {
      sh.getRange(i + 1, COLS.indexOf('状態') + 1).setValue('期限切れ');
      notify_('産地直送便：お支払い期限切れ ' + v[i][0] + '（' + v[i][2] + '様）。キャンセル扱いにしました');
    }
  }
}

/* ===== 小さな道具 ===== */
function sheet_(n) { return SpreadsheetApp.getActive().getSheetByName(n); }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function yen_(n) { return Number(n).toLocaleString('ja-JP') + '円'; }
function fmt_(d) { return Utilities.formatDate(new Date(d), 'Asia/Tokyo', 'yyyy年M月d日'); }
function text_(t) { return ContentService.createTextOutput(t); }
function html_(t) { return HtmlService.createHtmlOutput('<p style="font-family:sans-serif">' + t + '</p>'); }
function log_(t) { var l = sheet_(SH.LOG); if (l) l.appendRow([new Date(), t]); }
function mail_(to, subj, body) { if (to) MailApp.sendEmail({ to: to, subject: subj, body: body, name: '唐澤農園の矢切ねぎ 産地直送便' }); }
function nextNo_() {
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var n = Number(prop_('LAST_NO') || 0) + 1;
    PropertiesService.getScriptProperties().setProperty('LAST_NO', String(n));
    return CONF.PREFIX + ('00' + n).slice(-3);
  } finally { lock.releaseLock(); }
}
function reservedBoxes_() {
  var v = sheet_(SH.ORDERS).getDataRange().getValues().slice(1);
  return v.filter(function (x) { return ['入金待ち','入金済み','発送済み'].indexOf(x[COLS.indexOf('状態')]) >= 0; })
          .reduce(function (s, x) { return s + Number(x[COLS.indexOf('箱数')]); }, 0);
}
function findOrder_(no) {
  if (!no) return null;
  var v = sheet_(SH.ORDERS).getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (v[i][0] === no) {
    var obj = {}; COLS.forEach(function (c, j) { obj[c] = v[i][j]; });
    return { row: i + 1, obj: obj };
  }
  return null;
}
function stripe_(path, params) {
  var res = UrlFetchApp.fetch('https://api.stripe.com/v1/' + path, {
    method: 'post', payload: params, muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('STRIPE_SECRET_KEY') } });
  var j = JSON.parse(res.getContentText()); if (j.error) throw new Error(j.error.message); return j;
}
function stripeGet_(path) {
  var res = UrlFetchApp.fetch('https://api.stripe.com/v1/' + path, { muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('STRIPE_SECRET_KEY') } });
  var j = JSON.parse(res.getContentText()); if (j.error) throw new Error(j.error.message); return j;
}
function notify_(msg) { // 運営グループのLINEへ（お手伝いマッチングと同じ公式アカウント）
  var gid = prop_('NOTIFY_GROUP_ID'), tok = prop_('LINE_TOKEN'); if (!gid || !tok) { log_('通知: ' + msg); return; }
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', { method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + tok }, payload: JSON.stringify({ to: gid, messages: [{ type: 'text', text: msg }] }), muteHttpExceptions: true });
  log_('通知: ' + msg);
}

/* 都道府県と地域（送料は「料金表」シートで入力） */
var REGIONS = [
 ['北海道','北海道'],['青森県','北東北'],['岩手県','北東北'],['秋田県','北東北'],['宮城県','南東北'],['山形県','南東北'],['福島県','南東北'],
 ['茨城県','関東'],['栃木県','関東'],['群馬県','関東'],['埼玉県','関東'],['千葉県','関東'],['東京都','関東'],['神奈川県','関東'],['山梨県','関東'],
 ['新潟県','信越'],['長野県','信越'],['富山県','北陸'],['石川県','北陸'],['福井県','北陸'],
 ['岐阜県','中部'],['静岡県','中部'],['愛知県','中部'],['三重県','中部'],
 ['滋賀県','関西'],['京都府','関西'],['大阪府','関西'],['兵庫県','関西'],['奈良県','関西'],['和歌山県','関西'],
 ['鳥取県','中国'],['島根県','中国'],['岡山県','中国'],['広島県','中国'],['山口県','中国'],
 ['徳島県','四国'],['香川県','四国'],['愛媛県','四国'],['高知県','四国'],
 ['福岡県','九州'],['佐賀県','九州'],['長崎県','九州'],['熊本県','九州'],['大分県','九州'],['宮崎県','九州'],['鹿児島県','九州'],
 ['沖縄県','沖縄']
];

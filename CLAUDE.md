# CLAUDE.md — 矢切アグリベース サイト更新ルール

> このリポジトリは公開されています。連絡先・内部の方針・裏側の設定（Apps Script・LINE・スプレッドシートなど）は、
> claude.ai のプロジェクト「sdgz農園」のドキュメント `claude/yagiri-site-internal.md` にあります。
> **更新の前に必ずそちらも読むこと。** メールアドレスや内部の事情は、このファイルにもサイトにも書かない。

## このサイトについて
- まつどSDGsノウエンと地域の仲間（唐澤農園・矢切幼稚園ほか）が取り組む「矢切アグリベース」の公式サイト
- 読み手は体験に参加した人・参加を考えている人・応援したい人
- GitHub Pages で公開（`main` ブランチの root を配信）。`_config.yml` の `exclude` に入れたファイル（このファイルなど）はサイトに出ない
- index.html の `<meta name="google-site-verification" …>` は Search Console の所有権確認用。**消さない**
- 全ページの `<head>` 直後に Google アナリティクス（G-M7K8WHDRVB）のタグがある。**新しいページにも必ず入れる**

## 構成（CSSは全ページ共通の `css/site.css`）
- `index.html`（トップ）：hero → first → more → seasons → day → news → events → support → contact
- `about.html`、`partners.html` と `partners/<slug>.html`、`taiken.html`、`furusato.html`、各レポートページ
- `otetsudai/`（お手伝い募集。noindex・sitemap に入れない）、`otetsudai-test/`（旧URLの転送。消さない）
- 各セクションの `id` は変えない。新しいページを足したら `sitemap.xml` にも追加

## よくある更新
- **お知らせ**：`<ul class="news">` の一番上に `<li><time>2026.12</time><span>…</span></li>`。5件程度を目安に古いものを消す
- **イベント**：`<section id="events">` 内の `<article class="event">` をコピー。開催日が近い順、終わったものは消す
- **季節のお知らせ**：トップのヒーロー内 `.hero-season`（2026-12-26〜 矢切ねぎ 産地直送便の予約）。予約が終わったら（2月ごろ）コメントごと消す。産地直送便の予約ボタンは専用のGoogleフォームにつながっている
- **人物の言葉**：本人が言っていない言葉は絶対に作らない
- **写真**：`images/` に長辺1000px（hero は1400px）・JPEG品質72程度。`alt` は内容がわかる日本語。子どもの顔がはっきり写る写真は保護者の掲載許可があるものだけ
- 更新したら `sitemap.xml` の `<lastmod>` を当日にする

# CLAUDE.md — 矢切アグリベース サイト更新ルール

## このサイトについて
- まつどSDGsノウエンと地域の仲間（唐澤農園・矢切幼稚園ほか）が取り組む「矢切アグリベース」の公式サイト
- 読み手は **体験に参加した人・参加を考えている人・応援したい人**。コンテスト向けの数字や事業計画（法人化・収益・輸出など）は載せない
- 主役は唐澤さん（唐澤農園）・小田倉さん（まつどSDGsノウエン／矢切幼稚園）・矢切幼稚園の園長先生。大河内個人は前に出さない
- GitHub Pages で公開（ビルド不要。`main` ブランチの root をそのまま配信）
- SEO目標：「矢切アグリベース」で検索してこのサイトが出ること
- index.html の `<meta name="google-site-verification" …>` は Google Search Console の所有権確認用。**消さない**
- 全ページの `<head>` 直後に Google アナリティクス（測定ID G-M7K8WHDRVB、yagiri.agribase@gmail.com 管理）のタグがある。**新しいページを作るときも必ず入れる**

## 構成（ページごとに分けている。CSSは全ページ共通の `css/site.css`）
- `index.html`（トップ）：hero → first（はじめての方へ・行ける場所）→ more（「とは」「仲間たち」への入口）→ seasons（畑の一年）→ day（体験の日の流れ・FAQ）→ news → events → support（関わり方）→ contact
- `about.html`（矢切アグリベースとは）：story（想い・人）→ mvv（ビジョン・ミッション・バリュー）→ logo（ロゴにこめた想い）→ history（はじまり）→ vision（ビジコンで発表した構想。価格・収益などの数字は載せない）→ future（やってみたいこと）→ media（紹介されました）
- `partners.html`（仲間たち一覧）と `partners/<slug>.html`（7団体の紹介）。団体の発信・活動報告資料にある事実だけを書く。個人の事情（不登校の経験など）や連絡先メールは載せない。防災スキルラボは情報が少ないため個別ページなし
- `taiken.html`（親子の農業体験。SEOの受け皿：「松戸 農業体験 親子」など。トップの「畑の一年」からリンク。日程はInstagram @matsudo_sdgs、申し込みはLINE公式と案内を分けている。体験レポートを足したらここの一覧にも追加）
- `furusato.html`（矢切ねぎ ふるさと便。いまは予約受付だけ。受付は問い合わせフォームの種類「矢切ねぎ ふるさと便（予約）」。送信されると Apps Script「お手伝いマッチング」の onInquiry が唐澤さん（スクリプトプロパティ FURUSATO_LINE_IDS）にLINE（@194wosjf）で知らせ、事務局（ADMIN_LINE_IDS＝大河内）にも同じ内容が届く。発送・入金は唐澤農園がすべて行う。お届けは2027年1月中旬から順次発送（確定）。価格・送料は唐澤さんと相談中で、確定するまで載せない）
- `camp-report.html`（防災キャンプのレポート）、`bizcon.html`（ビジコン優勝のお知らせ）。お知らせ欄からリンク
- 各セクションの `id` は変えない。メニュー（header の nav）は全ページで同じ項目にそろえる（下層ページは `./#first` のようにトップへのリンク）
- 新しいページを足したら `sitemap.xml` にも追加

## ロゴ（暫定版）
- 案E2「空いている席」（ねぎのテントを人の輪が囲み、点線の席がひとつ空いている）。点は「人」で団体数とは無関係
- `images/logo.svg`（フルカラー）、`images/favicon.svg`（緑の丸アイコン。ヘッダーにも同じ形をインラインSVGで使用）、`images/logo-512.png`（構造化データ用）、`favicon.ico`・`images/favicon-*.png`・`images/apple-touch-icon.png`
- 正式版が決まったら、これらとヘッダーのインラインSVG（全ページ）を差し替える

## お手伝いマッチング（2026-12-08 公開）
- `otetsudai/index.html`（お手伝い募集）と `otetsudai/privacy.html`（個人情報の取り扱い）。トップの support「一緒に畑に立つ」とお知らせからリンク。検索には出さない（noindex・sitemap.xml に入れない）
- `otetsudai-test/` は旧URL。新しい場所へ転送するだけのページ（消さない。古いリンクやLINEの文面に残っているため）
- 案内するURLは LINEアプリで開ける https://liff.line.me/2013046305-yQyiXdCZ がおすすめ（自動でログイン）
- 裏側：yagiri.agribase@gmail.com のスプレッドシート「矢切アグリベース お手伝いマッチング」に紐づく Apps Script「お手伝いマッチング」（ウェブアプリ）。コードの控えは `otetsudai-draft` ブランチの `tools/otetsudai/Code.gs`
- LINEログインチャネル 2013046305・LIFF 2013046305-yQyiXdCZ（エンドポイント https://yagiriagribase.github.io/otetsudai/）、お知らせは LINE公式 @194wosjf から
- 裏側は Apps Script を直したら「デプロイを管理」→ 鉛筆 →「新バージョン」で反映（URLは変わらない）。列を足したら `setup` を実行
- 使い方のスライド：「お手伝い募集 つかいかた」（Claudeのスライド）

## よくある更新
- **お知らせ**：`<ul class="news">` の一番上に `<li><time>2026.12</time><span>…</span></li>` を追加。5件程度を目安に古いものを消す
- **イベント**：`<section id="events">` 内の `<article class="event">` をコピーして追加。開催日が近い順に並べ、終わったものは消す。タグは `準備中` / `受付中`（`class="tag open"`）
- **人物の言葉**：`.voice` の中、`<!-- ★ … -->` の位置に `<q>本人の言葉</q>` を入れる。**本人が言っていない言葉は絶対に作らない**
- **写真**：`images/` に入れ、長辺1000px（hero は1400px）・JPEG品質72程度に圧縮。`alt` に内容がわかる日本語。子どもの顔がはっきり写る写真は保護者の掲載許可があるものだけ
- 更新したら `sitemap.xml` の `<lastmod>` を当日にする

## 未確定（★コメントの場所）
- Facebook URL（未定のためリンクを外している。★コメントの位置に戻す）
- 唐澤農園の自販機の時間・売っているもの（場所はGoogleマップ「唐澤農園（矢切ネギ販売所）」にリンク済み）
- （確定）まつどSDGsノウエンのInstagramは @matsudo_sdgs

## リンク
- お問い合わせフォーム（お店・企業・団体・取材・定期便の先行登録用）：https://docs.google.com/forms/d/e/1FAIpQLSe3F4j6ebZjQGjA3lvvcDqtlTzSx-YSS5rk-8Sqhhig7IE3Tw/viewform
  - フォーム・回答シート・Apps Script「矢切アグリベース 問い合わせ対応」は yagiri.agribase@gmail.com の持ち物（shohei.okochi@atomica.jp は編集者）。送信されると yagiri.agribase@gmail.com にメールが届き、LINEグループにも通知
  - さらに Apps Script「お手伝いマッチング」の onInquiry（回答シートの送信トリガー）が、すべてのお問い合わせを事務局（大河内）のLINE（@194wosjf）に知らせる。ふるさと便は唐澤さんにも届く
- 個人で体験に参加したい人はLINE公式、それ以外はフォーム、と窓口を分けている
- LINE公式：https://line.me/R/ti/p/@195vovou
- 仲間のInstagram：@yakiri_kindergarten / @asobipark_yakirino / @yakiri_kosodatecafe / @bosai_skill_lab（防災スキルラボ） / @fryoji55（矢切PACE）、松本巨志建築設計事務所 matsumotooshi.com

## 表現ルール
- 行政との連携は、決まっていないものを「連携済み」と書かない
- 定期便の価格・開始時期は確定するまで載せない（「準備中」）
- 堆肥は「近隣の競馬場の堆肥」と表記
- 団体の代表交代の経緯や個人の事情には触れない

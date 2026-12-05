# CLAUDE.md — 矢切アグリベース サイト更新ルール

## このサイトについて
- まつどSDGsノウエンと地域の仲間（唐澤農園・矢切幼稚園ほか）が取り組む「矢切アグリベース」の公式サイト
- 読み手は **体験に参加した人・参加を考えている人・応援したい人**。コンテスト向けの数字や事業計画（法人化・収益・輸出など）は載せない
- 主役は唐澤さん（唐澤農園）・小田倉さん（まつどSDGsノウエン／矢切幼稚園）・矢切幼稚園の園長先生。大河内個人は前に出さない
- GitHub Pages で公開（ビルド不要。`main` ブランチの root をそのまま配信）
- SEO目標：「矢切アグリベース」で検索してこのサイトが出ること
- index.html の `<meta name="google-site-verification" …>` は Google Search Console の所有権確認用。**消さない**

## 構成（index.html 1ファイル。CSSも同じファイル）
hero → first（はじめての方へ・行ける場所）→ story（想い・人）→ history（はじまり）→ seasons（畑の一年）→ gallery → day（体験の日の流れ・FAQ）→ news → events → support（関わり方）→ future（やってみたいこと）→ partners（仲間）→ contact
- 各セクションの `id` は変えない
- 別ページ：`camp-report.html`（防災キャンプのレポート）、`bizcon.html`（ビジコン優勝のお知らせ）。お知らせ欄からリンク。新しいページを足したら `sitemap.xml` にも追加
- 仲間の団体ページ：`partners/<slug>.html`（7団体）。直すときは各HTMLを直接編集する。団体の発信・活動報告資料にある事実だけを書く。個人の事情（不登校の経験など）や連絡先メールは載せない。防災スキルラボは情報が少ないため個別ページなし

## よくある更新
- **お知らせ**：`<ul class="news">` の一番上に `<li><time>2026.12</time><span>…</span></li>` を追加。5件程度を目安に古いものを消す
- **イベント**：`<section id="events">` 内の `<article class="event">` をコピーして追加。開催日が近い順に並べ、終わったものは消す。タグは `準備中` / `受付中`（`class="tag open"`）
- **人物の言葉**：`.voice` の中、`<!-- ★ … -->` の位置に `<q>本人の言葉</q>` を入れる。**本人が言っていない言葉は絶対に作らない**
- **写真**：`images/` に入れ、長辺1000px（hero は1400px）・JPEG品質72程度に圧縮。`alt` に内容がわかる日本語。子どもの顔がはっきり写る写真は保護者の掲載許可があるものだけ
- 更新したら `sitemap.xml` の `<lastmod>` を当日にする

## 未確定（★コメントの場所）
- Facebook URL（未定のためリンクを外している。★コメントの位置に戻す）
- Googleフォーム2つ（未作成。今は問い合わせボタンをすべてLINE公式へ向けている。フォームができたら ★コメントの href を差し替え、FAQの文言も戻す）
- 唐澤農園の自販機の時間・売っているもの（場所はGoogleマップ「唐澤農園（矢切ネギ販売所）」にリンク済み）
- （確定）まつどSDGsノウエンのInstagramは @matsudo_sdgs

## リンク
- LINE公式：https://line.me/R/ti/p/@195vovou
- 仲間のInstagram：@yakiri_kindergarten / @asobipark_yakirino / @yakiri_kosodatecafe / @bosai_skill_lab（防災スキルラボ） / @fryoji55（矢切PACE）、松本巨志建築設計事務所 matsumotooshi.com

## 表現ルール
- 行政との連携は、決まっていないものを「連携済み」と書かない
- 定期便の価格・開始時期は確定するまで載せない（「準備中」）
- 堆肥は「近隣の競馬場の堆肥」と表記
- 団体の代表交代の経緯や個人の事情には触れない

# 矢切アグリベース 公式サイト

まつどSDGsノウエンの取り組み「矢切アグリベース」のWebサイトです。
GitHub Pages で無料公開し、Claude Code で更新します。

## ファイル構成

```
index.html     … サイト本体（デザインもこの1ファイルに入っています）
images/        … ロゴ・SNSシェア画像・写真
robots.txt     … 検索エンジン向け設定
sitemap.xml    … 検索エンジン向けのページ一覧
CLAUDE.md      … Claude Code への更新ルール
```

## はじめての公開手順（1回だけ）

1. GitHub にログインし、右上「＋」→「New repository」
   - Repository name: `yagiri-agribase`
   - Public を選択 → Create repository
2. このフォルダの中身をアップロード（「uploading an existing file」からドラッグ＆ドロップでもOK）
3. リポジトリの「Settings」→「Pages」
   - Source: `Deploy from a branch` / Branch: `main` ・ `/ (root)` → Save
4. 1〜2分後に `https://（GitHubユーザー名）.github.io/yagiri-agribase/` で公開されます
5. ファイル内の 公開URLは https://yagiriagribase.github.io/yagiriagribase/ （リポジトリ名を変えたら index.html / robots.txt / sitemap.xml のURLも直す）

## 差し替えが必要な箇所（`★` マークのコメント）

| 場所 | 内容 |
|---|---|
| `REPLACE_VOICE_FORM` | ご要望フォーム（Googleフォーム）のURL |
| `REPLACE_ORDER_FORM` | 野菜の購入・定期便フォームのURL |
| `REPLACE_CONTACT_FORM` | その他お問い合わせフォームのURL |
| `instagram.com/REPLACE` | InstagramのURL |
| `YOUR-GITHUB-NAME` | GitHubユーザー名（index.html / robots.txt / sitemap.xml） |

### フォームについて
GitHub Pages はフォーム送信を受け取れないため、**Googleフォーム（無料・件数無制限）**で受け付けます。
回答はGoogleスプレッドシートに自動で溜まり、新着メール通知も設定できます。

## 「矢切アグリベース」で検索に出すために

1. **Google Search Console** に登録（無料）
   https://search.google.com/search-console → 「URLプレフィックス」にサイトURLを入力
   → 所有権の確認（HTMLタグ方式なら、表示された `<meta>` タグを index.html の `<head>` に追加）
   → 「サイトマップ」に `sitemap.xml` を送信
2. **リンクを張る**：Instagramのプロフィール、CAMPFIREのページ、関係団体のサイトからこのURLへ
3. **更新を続ける**：イベント情報を定期的に更新すると評価されやすくなります

※ 表示されるまで数日〜数週間かかります。

## Claude Code での更新例

```
イベントに「12/14 矢切ねぎ収穫体験 10:00〜12:00 参加費1,500円」を追加して
ヒーローの下に畑の写真 images/field.jpg を入れて
取り組みに「矢切の渡し」のカードを追加して
```

更新後は `git add . && git commit -m "イベント追加" && git push` で公開されます
（Claude Codeに「コミットしてpushして」と頼めばOK）。

# ANIME CAST NOW（voice-search-app）

今期アニメの声優を名前で検索し、出演作と配信先（VOD）を一覧できるサイト。本番は https://animecastnow.com 。
想定ユーザーはスマホからのアクセス。VOD のアフィリエイトで収益化している。運用は無料の範囲で行う。

## 作業の進め方

- コードの修正を頼まれたら、ブランチを切って PR を作り、main にマージして本番に反映するところまで進めてよい。
  - main に入ると Cloudflare（Workers Builds: animecastnow）が自動で本番に公開する。
  - マージ後は、そのコミットのチェック「Workers Builds: animecastnow」が success になるまで確認する。
- コミットの名義は `keita6321 <keita6321@users.noreply.github.com>`。
- 返事・コミットメッセージ・PR の説明・コード内のコメントは日本語で書く。

## 守ること

- **トークンや認証情報を自分で入力・貼り付けしない。**
  - `ANNICT_TOKEN` は GitHub のシークレットにあり、オーナーが入力したもの。コードや Git にも書かない。
- **ドメインや ASP などの支払い・契約・申請はオーナーが行う。** 必要なら手順を案内する。
- **サイトに事実と違うことを書かない。**
  - 例：計測していないのに「よく見られている」と書かない（今は「注目の声優」）。
  - 料金・無料期間は公式で確かめてから書き、確認した日付を添える。
- アフィリエイトリンクには `rel="sponsored noopener"` を付ける。広告を含むページには「当ページのリンクには広告が含まれています。」を出す。
- 他社のロゴや画像を勝手に使わない。
  - 作品のキービジュアル（公式サイトの画像）も使わない。2026-11-20 から表示していたが、もしもアフィリエイトの審査で「掲載許可が不明な画像」として登録を削除された（2026-11-25）。作品の見た目は自前のタイトルプレート（`scripts/plate.mjs`、ジャンルの色・柄・書体・線画アイコン。作品ごとのジャンルは `data/work_style.json`）で出す。`tests/test_no_external_images.py` が外部の画像を検出する。
  - 使えるのは、広告主や ASP がアフィリエイト用に配っている素材だけ（使う前に規約を確かめる）。

## よく使うコマンド

```bash
npm run build:pages                                  # data.json などから va/ work/ next/ ranking/ vod/ past/ などを生成
python3 -m unittest discover -s tests -t .           # テスト
python3 build_data_from_sources.py --refresh --season 2026-autumn             # 今期のデータを取り直す（ANNICT_TOKEN が必要）
python3 build_data_from_sources.py --refresh --preview --season 2027-winter   # 来期（data-next.json）
python3 discover_vod_candidates.py --auto            # 公式サイトから配信先を補う（vod_overrides.csv）
python3 past_works.py --max-minutes 60               # 声優の主な過去作（AniList。data/past-works.json）
python3 scripts/indexnow.py --dry-run                 # IndexNow（Bing など）に送る URL の確認（実際の送信は GitHub Actions から）
python3 scripts/og_images.py                         # 声優ごとの X 用画像（og/va/<ID>.jpg。日本語フォント Noto Sans CJK が必要）
npm run posts -- --start YYYY-MM-DD --days 1 --message today.md        # X 投稿の下書き（その日の1件）
```

生成物（va/ work/ next/ ranking/ vod/ past/ og/ season/ sitemap.xml featured.json）とアーカイブ（data/archive/）はコミットする。
データやテンプレートを変えたら、必ず `npm run build:pages` を実行してからコミットする。

## 構成

- `index.html`：トップ兼 SPA。声優ページ（/va/0001/）のテンプレートでもある。
  - デザインは全ページ共通のステッカー風（2027-01〜。クリーム色の背景、黒枠、ずれた影）。強弱を守る：トップでいちばん強いのは検索窓（太い枠＋影）、次が見出しと作品カード。影と原色の面はそれ以外に増やさない。トップ（`#s1`）と声優の詳細（`#s2`）は index.html、ほかのページは `assets/pop.css`（`scripts/articles.mjs` の `popHead` が読み込む）。X 用画像は `scripts/og_style.py`（書体は `scripts/fonts/`）。色を変えるときは3か所を揃える。
  - トップの見出しや特集の文言を変えたら、`scripts/generate-pages.mjs` の `TOP_HEADING_TEXT` に文字を足す（見出しの書体は使う文字だけ読み込むため）。ほかのページの見出しは自動で拾う。
  - `PARTNER_SERVICES` が提携サービス、`PARTNER_OFFERS` が無料体験の文言。
- `scripts/generate-pages.mjs`：静的ページの生成。トップの「〇年〇アニメ」の表記も data.json のシーズンに合わせて書き換える。
- `scripts/articles.mjs`：作品ページ、ランキング、/vod/ 比較表（`VOD_PLANS`）、/next/、シーズンのまとめ（/season/<シーズン>/、放送中も終了後も同じ URL）。
- `scripts/x-tools.mjs`：X 運用ツール（/tools/x/、noindex・計測なし）。引用ポストの文面と、週のデータポストの文面・画像（canvas）を作る。
- `scripts/og_images.py`：声優ごとの X 用画像（名前・今期の出演作品数・出演作）。声優ページの og:image / twitter:image に使う。自動更新でも作り直す。
- `scripts/og_features.py`：特集ページ（/top5/・/ranking/・/costar/・/sequel/・/season/）の X 用画像を og/feature/ に作る。文字と色だけで、中身はページと同じデータから取る。自動更新でも作り直す（`build:pages` より先に動かす）。TOP5 の画像は順位を全部見せる（隠す案は 2027-01-02 に取りやめ）。/vod/・/next/・/next/ranking/（2027-01-02 オーナー判断）と作品ページは共通の画像。
- `scripts/build-public.sh`：Cloudflare に出すファイルを dist/ にコピーする。新しいディレクトリやファイルを公開するときはここに追加する。
- データ
  - `data.json`：今期。
  - `data-next.json`：来期。
  - `data/registry/people.json`：声優 ID の台帳。URL を固定するためのもので、ID は変えない。
  - `data/work_notes.json`：作品紹介（中身は Claude の下書き）。サイトには出していない（2026-11-26 に紹介文、2026-12-01 にキャッチコピーとタグも外した。`scripts/articles.mjs` の `SHOW_AI_NOTES`）。U-NEXT の審査への回答で「AI の下書きは取り下げた」と伝えているので、戻すときは運営者が確かめたものだけにする。
  - `data/owner_notes.json`：作品ページの「運営者のひとこと」。運営者（ゆすら）本人の回答をもとに、言い回しだけ整えたもの。内容を足さない・作らない。公開前に本人が確認する。ひとことがある作品は、トップの注目作品で先に並ぶ。
  - `data/past-works.json`：声優の主な過去作。作品ページのキャストに「主な出演」として1つ出す。
  - `data/prev-seasons.json`：続編の「前のシーズンから見るなら」。Prime Video の作品ページで、前のシーズンがプライム会員なら追加料金なしで見られると確かめたものだけ載せる（日付つき）。
  - `data/top5.json`：運営者の「勝手に○アニメ期待度TOP5」（/top5/。X からの着地用、2027-01-02〜）。順位とひとことは運営者本人の言葉だけ（言い回しだけ短く整える）。上位5作品だけ順位を付け、残りは順位なしで畳む。PV や画像は載せない（オーナー判断）。`season` が今期と違うあいだは作り直さず、前のページを残してサイトマップから外す。
  - `data/main-cast.json`：作品ページのキャストで先頭に出す主役級の役名（続編などで新しい役が先に登録されている作品用）。説明文の「役名：声優名」3人にも使う。
  - `data/archive/<シーズン>.json`：今期のデータの控え。ページ生成のたびに上書きし、シーズンが変わったあとは、終わったシーズンのまとめ（/season/<シーズン>/）と作品ページをここから作る（「今期」「配信中」を使わず、時点を明記した書き方になる）。終わったシーズンのページは残すが、noindex にしてサイトマップから外す（2026-12-30 オーナー判断）。
  - `data/next-cast-log.json`：来期の新キャストの記録。
  - `data/next-ranking-history.json`：来期の出演本数ランキングの週ごとの控え（ページ生成のたびに、データの更新日が新しければ1件足す。直近8件）。/next/ranking/ の「○月○日更新」「今週の動き」「↑○位から」「+○作品」は、5日以上前のいちばん新しい控えと比べて出す。
  - `data/work_style.json`：作品ごとのジャンル（タイトルプレートの色・柄・書体を決める）。指定がない作品は紺の標準カード。タグ（tags）は今は出していない。
  - トップの注目作品（featured.json）：`data/top5.json` が今期のものなら、そこに載せた作品（TOP5とほかの作品）だけを同じ順で出す（2027-01-03 オーナー判断）。今期のものがないときは次の選び方に戻る：配信先がある作品（`data/ended.json` の作品は除く）から20作品。運営者が今見ている作品（`data/featured_pick.json` の順）を先頭に、次に運営者のひとことがある作品、次に提携サービスで見られる作品、次にキャストの多い作品。カードに出すのは、作品名・シーズン・キャスト2人・配信先と、ひとことがある作品の「ひとことあり」だけ（2027-01-03〜。ジャンル名は出していない。featured.json の quote は未使用）。
  - `data/ended.json`：放送が終わった作品（最終回の日付と確かめた日つき）。トップの注目作品から外す。今期のデータには前のクールから続く作品も入るので、終わったら足す。
  - X 投稿の下書き（1日1件）：毎日 12:17 に `.github/workflows/daily-post.yml` がその日の声優を選んで `x-posts` ブランチの `post-history.json` に記録し、毎晩21時前の定期タスク（Claude、2026-12-31〜）が最新のデータから文面を作って（`scripts/generate-posts.mjs --message`）オーナーに通知する。先の日の分は作り置きしない。予約投稿は使わない。投稿はオーナーが自分でする（X はサイトの自動操作を禁じている）。
    - 本文は、定期タスクの Claude が毎晩その日の材料（`--facts`）から書く。切り口は日替わり。`--body` で文字数・URL・タグを確かめ、だめなら `buildIntro` の固定の型に戻す（2026-12-31 オーナー判断：毎日同じ型だとテンプレに見えるため）。日曜の週の投稿は固定の型のまま。
    - 書くのは材料にある事実だけ。「調べるのが面倒なので」のような毎日同じ前置き、感想や体験、問いかけは入れない。放送前は「出演予定」、始まったら「出演中」と書き分ける。リプ欄の URL は毎回付ける（1投稿に1つ。文は日替わり。2026-12-31 オーナー判断。それまでは日曜の週の投稿だけ）。
    - 作品数には配信のない作品も入れる（声優ページの「今期の出演作品」と同じ数。静的な HTML 側の一覧は配信のある作品だけ）。`start_date` は先行配信も含めた「いちばん早く見られる日」なので、投稿では「放送日」と書かず「開始日」と書く。
    - タグは、声優名・作品の公式タグ（Annict の登録。推測で作らない）・#アニメ好きと繋がりたい。
  - `data/sitemap-state.json`：サイトマップの lastmod 用。ページごとの中身のハッシュと更新日（中身が変わったページだけ日付を進める）。
  - `data/news.json`：トップの「お知らせ」（先頭の1件だけ出る。`season` を書くと、そのシーズンが今期のあいだだけ出る。新しい特集などを作ったら1行足す）。
  - `vod_overrides.csv`：配信先の手動修正。`starts_at`（任意）は、配信が放送より遅く始まるときの開始日。`data.json` の `vod_links` の `start_date` になり、その日まで「配信予定」と出す。
  - `vod_providers.py`：サービスごとのリンク先。提携先はアフィリエイトリンク。
- `assets/analytics.js`：GA4 のイベント。
  - `vod_click` / `feature_click` / `special_click` / `share_native_click` / `costar_click` / `cast_click` / `ranking_click` / `list_open` / `x_follow_click` / `news_click` など。
  - 新しいイベントは `clickParams` に追加する。

## 方針B（2026-12-02 から、2027-03-31 に判断）

- X を主役に、サイトはデータ置き場にする。2026-11 のコアアップデート後に検索の表示がほぼ 0 になったため。
- X の投稿は本文にURLを入れず、URLは自分のポストへの返信（リプ欄）に貼る。新キャスト速報・ランキング画像など、X の中で完結する投稿を中心にする（/tools/x/ が下書きを作る）。
- 今期（配信あり）＋来期の出演作が合わせて1作品以下の声優ページは noindex にし、サイトマップから外す（`scripts/generate-pages.mjs` の `isThinActor`）。ページ自体は残す。
- 作品ページは、運営者のひとことがある作品だけ検索に出す（2026-12-13〜。`scripts/articles.mjs` の `indexed`）。ほかは noindex でサイトマップからも外す。ページ自体は残す。ひとことを足せば自動で検索に出る。
- 冬アニメのページ（/next/ など）に運営者のひとことを足していく（本人の言葉だけ）。
- オーナーの時間：平日は夜30分、土日は夜2時間。作業はこの範囲に収まるように組む。
- 判断：3月末に、日本からの月間セッション100以上 または afb の成果1件。

## アクセスのまとめ（.github/workflows/analytics.yml）

- 毎朝 7:23 JST に GA4 と Search Console の数字を取って、`analytics` ブランチの `reports/latest.md`（まとめ）と `reports/YYYY-MM-DD.json`（数字そのもの）に残す。main には入れない。
- 読むとき：`gh api repos/keita6321/voice-search-app/contents/reports/latest.md?ref=analytics --jq .content | base64 -d`
- 認証はシークレット `GA_SA_KEY`（Google Cloud のプロジェクト animecastnow のサービスアカウント ga-reader の JSON。GA4 は閲覧者、Search Console は制限付き）。オーナーが登録した。
- 自分たちのアクセスは除外済み（オーナーのスマホ・PC、内蔵ブラウザで `?ga_optout=1`、2026-11-21〜22）。
- サイトを変えたら `docs/experiments.md`（実験の記録）に1行足す（何を・どの数字で・いつ判断するか）。判断日が来たら、オーナーに頼まれた振り返りのときに確かめる（週1の自動の振り返りは作っていない）。

## IndexNow（.github/workflows/indexnow.yml）

- Bing Webmaster Tools に登録済み（2026-11-20、Search Console から取り込み）。
- 鍵はリポジトリ直下の `<32桁の16進>.txt`（サイトに公開して使うもので、秘密情報ではない）。
- main の sitemap.xml が変わると、その日に更新したページ（lastmod が今日）を送る。データ更新のワークフローも最後に送る。
- 全ページを送り直すときは Actions タブで「IndexNow 送信」を all=true で動かす。

## 自動更新（.github/workflows/data-refresh.yml）

- 毎週月曜 5:17 JST に動く。
- 今期・来期の取り直し → 配信先の補完 → 過去作 → テスト → 声優ごとの X 用画像 → ページ生成 → 安全チェック → main に push → IndexNow の順に進む。
- 安全チェックで作品数・声優数が 7 割未満に減っていたら止まる。通れば main に push する。
- レポートは `data/refresh-日時` ブランチに残る。
- 手動で動かすときは Actions タブの Run workflow で、`auto_apply` / `force_registry` / `past_minutes` を指定する。
- シーズンの切り替わりで止まったら、内容を確認してから `force_registry` と `auto_apply` を付けて再実行する。

## 提携の状況（2026-12-01 時点）

- **ABEMA**：A8 で提携中だが、サイトのボタンには使っていない（2026-11-17〜）。A8 は広告コードの文言変更や「リンク部分のみの使用」を禁止していて、ABEMA の案件には商品リンクがないため。/vod/ の比較表と、声優ページの「まとめて見られる配信サービス」の枠（ABEMA で見られる作品があるとき、文字リンクで小さく）に、発行されたコードを改変せずに貼っている（`scripts/articles.mjs` の `RAW_AD_CODES` と `index.html` の `ABEMA_AD_CODE`。`rel` も発行されたまま。ボタン風の見た目にはしない）。2026-11-20 から様子見中：GA4 の vod_click（page_type: va_detail_abema）と、Prime のクリックが減っていないかを見て、続けるか決める。
- **A8 全般**：テキスト原稿の文言を変えたり、URL だけ抜き出したりしない。自分の文言や作品ページへのリンクを使えるのは「商品リンク」がある案件だけ。
  - A8 サポートの回答（2026-11-20）：広告素材は改変せずに使うのが前提。独自ボタンなどオリジナルの広告素材は不可。テキストの文言変更は「自由テキスト」と書かれた原稿のみ可。属性（rel など）の追加は自己責任で可（動作の保証なし）。→ ABEMA をボタンに戻すことはできない。
- **Amazon Prime Video**：afb で提携中（「自由テキスト」原稿＝自分の文言で使える原稿。リンク先は Prime Video のトップ、2026-11-17）。クリック時に `assets/analytics.js` が `&id1=<page_type>` を付け、afb の管理画面の「キーワード」で置き場所ごとの成果がわかる。無料体験があるので、作品数が同数なら ABEMA より優先する。
- **DMM TV**：afb で提携（2026-12-01）。「自由テキスト」原稿（ID:471067）を使い、リンク先は DMM TV のトップ。14日間無料・月額550円（2026-12-01 に運営者が公式サイトで確認）。「商品リンク」で作品ページに直接飛ばせるが、リンクコードは1件ずつ afb で作る必要がある（URL から組み立てられない。CSV で一括作成はできる）。作品ページの URL は tv.dmm.com/vod/…?season=… の形で作れる（旧ドメイン www.dmm.com/pr/premium/-/dmmtvseason/ は 2026年2月に移行済みで使わない）。
- **Hulu**：afb で提携（2026-12-01）。「自由テキスト」原稿を使い、リンク先は Hulu のトップ。無料体験はない（2023-08-30 終了）ので、ボタンは「Huluで見る」。月額1,320円（2026年10月改定、2026-12-01 に運営者が公式サイトで確認）。商品リンクを作るときは、作品ページの URL に afb の管理画面にある計測用パラメーター（?cmp=10096&utm_…&waad=…）を付けてから作る。
- **商品リンク（作品ページに直接飛ばす）**：DMM TV・Hulu とも、afb で成果が1件ついたら始める（2026-12-02 オーナー判断）。範囲は、運営者のひとことがある作品とトップの注目作品のうち、その作品で見られるもの（10〜20件）。手順：オーナーが作品ページの URL を拾う → Claude が CSV を作る → オーナーが afb で一括作成 → Claude が作品ごとのリンクとして組み込む。
- **提携サービスの優先順**：`PARTNER_SERVICES` の順（Prime Video → DMM TV → Hulu。無料体験が長い・あるものを先に）。作品ページでは、その作品で見られる提携サービスをこの順に出す。
- **サイト URL の変更**：afb は承認済み（2026-11-17）。A8 は申請中。
- **もしもアフィリエイト**：2026-11-25 にメディア登録を削除された（理由：情報の列挙だけで運営者の考察・体験がない、掲載許可が不明な画像）。リンクは一度も貼っていなかったので影響なし。VOD の案件は afb・A8 で足りるため、再申請はしない（2026-11-26 オーナー判断）。

## 環境についてのメモ

- サンドボックスやクラウドの環境からは Annict / AniList に届かないことがある。その場合はワークフローを手動で動かしてデータを取る。
- Claude なしでの運用手順は README の冒頭にある。

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { headingFontHref, iconSvg, plateOf, plateStyle, splitTitle } from './plate.mjs';
// データ（data.json）から、クールごとに作り直す記事ページを生成する。
// generate-pages.mjs から呼ばれる。見た目は about/index.html と揃える。

const PROVIDER_LABEL = { 'Amazon Prime Video': 'Prime Video' };
const label = provider => PROVIDER_LABEL[provider] ?? provider;

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const toPageId = actorId => String(actorId).replace(/^va/, '');

// about/index.html から、共通のスタイルと計測スクリプトを取り出す
function shellParts(aboutHtml) {
  const style = aboutHtml.slice(aboutHtml.indexOf('<style>') + 7, aboutHtml.indexOf('</style>'));
  const scripts = aboutHtml.slice(aboutHtml.indexOf('<script>'), aboutHtml.indexOf('</body>'));
  return { style, scripts };
}

const EXTRA_STYLE = `
.site-logo img{display:block;height:28px;width:auto}
/* ヘッダー：ロゴと X のフォロー（全ページ共通。最初の画面に入るように） */
.site-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 8px}.site-head .site-logo{display:block;min-width:0}
.head-follow{flex:none;padding:6px 12px;border-radius:999px;background:#111;color:#fff;font-size:12px;font-weight:900;text-decoration:none;box-shadow:0 0 0 3px rgba(17,17,17,.1);white-space:nowrap}
@media(max-width:400px){.site-logo img{height:24px}}
/* 特集ページ（slim）：見出しと説明文を小さく、本題を最初の画面に */
.slim h1{margin:6px 0 6px;font-size:22px;line-height:1.4}.slim .h1-sub{margin:-2px 0 6px;color:#4d4630;font-size:12px;font-weight:700}
.slim .lead{margin:0 0 10px;color:#4d4630;font-size:13px;line-height:1.65}.slim>.note{font-size:11.5px;line-height:1.6}
.slim h2{margin-top:22px}
main.slim{padding-top:18px}.slim [hidden]{display:none!important}.slim .rk.top>li{padding:11px 14px}.slim .rk.top .rk-no{font-size:26px}.slim .rk.top .rk-name{font-size:18px}.slim .rk.top{gap:7px}
/* ランキング：上位の出演作は2行まで、4位以降は畳む、次に見るページへの大きめリンク */
.rk.top .rk-works{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.rk-more{grid-column:2/4;color:#4d4630;font-size:11.5px}
.rk-rest{margin:10px 0 0;border:1px solid #141414;border-radius:13px;background:#fff}.rk-rest>summary{padding:11px 14px;font-weight:800}.rk-rest>.rk{margin:0;padding:0 8px 8px}
.go-card{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:0 10px;margin:10px 0 0;padding:10px 14px;border:1.5px solid #141414;border-radius:13px;background:#fff;color:#141414;text-decoration:none}
.go-card small{grid-column:1;color:#141414;font-size:11px;font-weight:800}.go-card b{grid-column:1;font-size:15px;line-height:1.4}.go-card i{grid-column:2;grid-row:1/3;font-style:normal;font-weight:900;color:#141414}
.go-card.yellow{background:#ffd93b;border-color:#ffd93b}.go-card.yellow small,.go-card.yellow i{color:#141414}
.slim .wk{margin:4px 0 10px;padding:8px 12px}.slim .wk .upd{margin:0}.slim .wk .upd-d{padding:3px 9px;font-size:12px}.slim .wk-t{margin-top:5px!important;font-size:12.5px}.slim .wk-t .wk-h{margin-right:6px;font-size:12px}
/* /next/：絞り込み・月へのジャンプ・横1列の声優 */
.find{display:flex;align-items:center;gap:8px;height:44px;margin:8px 0 0;padding:0 14px;border:1.5px solid #141414;border-radius:999px;background:#fff}.find svg{width:17px;height:17px;flex:none;fill:none;stroke:#141414;stroke-width:2.4;stroke-linecap:round}.find input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;font-size:15px}
.busy-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:18px}.busy-h h2{margin:0}.busy-h a{flex:none;font-size:13px;font-weight:800}.busy-h .note{margin:0;font-size:11.5px}
.chips-va.row{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin-right:-24px;padding-right:24px}.chips-va.row::-webkit-scrollbar{display:none}.chips-va.row a{flex:none}
.month-jump{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:8px 0 0}.month-jump::-webkit-scrollbar{display:none}.month-jump button{flex:none;padding:5px 12px;border:1px solid #141414;border-radius:999px;background:#fff;color:#141414;font:inherit;font-size:12px;font-weight:800;cursor:pointer}.month-jump button[aria-pressed=true]{background:#141414;color:#fff}.month-jump button[aria-pressed=true]::before{content:'✓ '}
.slim .month{margin-top:16px;scroll-margin-top:12px}
.slim .newcast{margin:6px 0 4px;padding:11px 14px}.slim .newcast h2{font-size:15px}.slim .newcast h2 small{margin-left:8px;font-size:11px;font-weight:700;opacity:.75}
.slim .newcast-top{gap:4px}.slim .newcast-top li{display:flex;align-items:baseline;gap:6px;min-width:0;white-space:nowrap}.slim .newcast-top li a{flex:none}.slim .newcast-top li span{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:11px;opacity:.7}
.slim .newcast details{margin-top:6px}.slim .newcast summary{color:#fff;font-size:11.5px;font-weight:700;opacity:.85}
/* /sequel/：上段に続編、下段の緑の枠に「その前に見ておく」 */
.slim .seq>li{padding:0;overflow:hidden}.slim .seq-head{padding:12px 14px;grid-template-columns:72px minmax(0,1fr)}.slim .seq-head .mini-plate{width:72px}
.slim .seq-when{display:inline-flex;align-items:center;gap:4px;color:#141414;font-size:11.5px;font-weight:800}.slim .seq-when .countdown{margin:0;background:#e0457b;color:#fff}
.slim .seq-title{font-size:15px}.slim .seq-cast{margin:2px 0 0;color:#4d4630;font-size:12px;line-height:1.55}.slim .seq-cast a{color:#141414;font-weight:700;text-decoration:none}
.slim .seq-prev{display:flex;flex-direction:column;gap:3px;margin:0;padding:11px 14px 13px;border-radius:0;background:#86e5ad;border-top:1px solid #141414;font-size:12.5px;color:#141414}
.slim .seq-prev small{color:#141414;font-size:11px;font-weight:800}.slim .seq-prev b{color:#141414;font-size:17px;line-height:1.4}
.slim .seq .seq-cta{align-self:flex-start;margin-top:6px;padding:7px 14px;border:0;background:#141414;color:#fff;font-size:13px;font-weight:800}
table{width:100%;border-collapse:collapse;margin:16px 0;font-size:15px}
th,td{padding:8px 6px;border-bottom:1px solid #141414;text-align:left;vertical-align:top}
th{color:#4d4630;font-size:13px;font-weight:700}
td.num{white-space:nowrap;font-weight:700;text-align:right}
.rank{width:3.2em;white-space:nowrap;color:#141414;font-weight:800}
.works{color:#4d4630;font-size:13px;line-height:1.6}
.lead{font-size:17px}
.note{color:#4d4630;font-size:13px}
.bar{display:block;height:8px;margin-top:4px;border-radius:4px;background:#141414}
.bar i{display:block;height:100%;border-radius:4px;background:#141414}
details{margin:6px 0 0}summary{cursor:pointer;color:#141414;font-size:14px}
.cta{display:inline-block;margin-top:6px;padding:6px 14px;border:1px solid #141414;border-radius:999px;background:#fff3b0;color:#141414;font-size:14px;font-weight:700;text-decoration:none}
h3{margin:20px 0 6px;font-size:16px}
table.compare tr.partner td{background:#fff3b0}.pr{font-size:10px;color:#141414}.cta.wide{display:block;text-align:center;margin:2px 0 4px;padding:10px 14px;background:#141414;border-color:#141414;color:#fff;font-weight:800}
.end-cta{margin:28px 0 8px;padding:14px 16px;border-radius:14px;background:#fff3b0;border:1px solid #141414}.end-cta p{margin:0 0 8px}.end-cta p:first-child{font-weight:700;font-size:15px}
.related{margin-top:40px;padding-top:16px;border-top:1px solid #141414}
.date{white-space:nowrap;font-weight:700}
.countdown{display:inline-block;margin-left:4px;padding:0 7px;border-radius:999px;background:#fff3b0;color:#141414;font-size:12px;font-weight:700;white-space:nowrap}
.countdown:empty{display:none}
.top-cta{margin:8px 0 4px}
.raw-ad{padding:4px 2px}.raw-ad a{font-weight:800;font-size:15px}
.costar{margin:22px 0 8px}.costar h2{margin-bottom:2px}
.costar-list{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:8px}
.costar-list a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;align-items:center;padding:11px 14px;border:1px solid #141414;border-radius:13px;background:#fff;color:inherit;text-decoration:none}
.costar-list a:hover{border-color:#141414}
.costar-title{font-weight:800;font-size:15px;line-height:1.4;color:#141414}
.costar-who{grid-column:1;color:#4d4630;font-size:12px}
.costar-n{grid-column:2;grid-row:1/3;padding:3px 10px;border-radius:999px;background:#141414;color:#fff;font-size:12px;font-weight:800;white-space:nowrap}
.costar details{margin-top:8px}
.cast-list{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px}
.cast-list a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:1px 10px;align-items:center;padding:10px 14px;border:1px solid #141414;border-radius:13px;background:#fff;color:inherit;text-decoration:none}
.cast-list a:hover{border-color:#141414}
.cast-name{font-weight:800;font-size:16px;line-height:1.35;color:#141414}
.cast-role{grid-column:1;color:#4d4630;font-size:12px}
.cast-n{grid-column:2;grid-row:1/4;color:#141414;font-size:12px;font-weight:800;white-space:nowrap}
.cast-rep{grid-column:1;color:#4d4630;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cast details{margin-top:8px}
.rk{list-style:none;margin:12px 0;padding:0;display:grid;gap:8px}
.rk>li{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 12px;align-items:center;padding:11px 14px;border:1px solid #141414;border-radius:14px;background:#fff}
.rk>li:hover{border-color:#141414}
.rk-no{grid-row:1/3;min-width:2.4em;text-align:center;font-size:18px;font-weight:900;color:#141414;line-height:1}.rk-no small{font-size:11px;margin-left:1px}
.rk-name{font-size:16px;font-weight:900;color:#141414;line-height:1.35;text-decoration:none}.rk-name::after{content:"";position:absolute;inset:0;border-radius:14px}
.rk-works{grid-column:2/4;margin-top:2px;color:#4d4630;font-size:12px;line-height:1.7}.rk-works a{position:relative;z-index:1;color:#141414;text-decoration:none;border-bottom:1px solid #141414}
.rk-n{grid-column:3;grid-row:1;justify-self:end;padding:4px 10px;border-radius:999px;background:#fff3b0;color:#141414;font-size:13px;font-weight:800;white-space:nowrap}
.rk-no{grid-row:1/4}.rk-mv{grid-column:2/4;display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:2px}
.mv{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:#fff3b0;color:#4d4630;font-size:11px;font-weight:700;line-height:1.5}.mv.up{background:#fff3b0;color:#c8285f;font-weight:800}.mv-n{color:#c8285f;font-size:11px;font-weight:800}
.upd{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0 12px}.upd-d{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;background:#141414;color:#fff;font-size:13px;font-weight:800}.upd-d svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round}.upd-s{color:#4d4630;font-size:12px;font-weight:700}
.wk{margin:0 0 14px;padding:12px 14px;border:1px solid #141414;border-radius:12px;background:#fff}.wk p{margin:0}.wk-h{color:#c8285f;font-size:12px;font-weight:900}.wk-n{margin-top:4px!important;font-size:14px;font-weight:800}.wk-t{margin-top:4px!important;color:#4d4630;font-size:13px;line-height:1.6}.wk-t b{color:#c8285f}
.rk.top>li{padding:16px;border-width:2px}.rk.top .rk-no{font-size:30px}.rk.top .rk-name{font-size:20px}.rk.top .rk-n{background:#141414;color:#fff;font-size:14px}
.rk .r1{border-color:#ffd93b;background:#fff3b0}.rk .r1 .rk-no{color:#4d4630}
.rk .r2{border-color:#c4c8d0;background:#fff3b0}.rk .r2 .rk-no{color:#4d4630}
.rk .r3{border-color:#ddb08a;background:#fff3b0}.rk .r3 .rk-no{color:#4d4630}
.month{margin:22px 0 6px;font-size:15px;font-weight:900;color:#141414}
.sched{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.sched>li{display:grid;grid-template-columns:62px minmax(0,1fr);gap:12px;padding:12px 14px;border:1px solid #141414;border-radius:14px;background:#fff}
.sched.season-list>li{display:block}
.sched-date{text-align:center;font-weight:900;color:#141414;font-size:15px;line-height:1.25}.sched-date small{display:block;font-size:11px;color:#141414;font-weight:700}.sched-date .countdown{display:block;margin-top:4px;font-size:10px;color:#4d4630;font-weight:700}
.sched-title{display:block;font-weight:800;font-size:15px;line-height:1.4;color:#141414;text-decoration:none}
.sched>li{grid-template-columns:96px minmax(0,1fr);align-items:start}
.genre-chip{display:flex;width:fit-content;align-items:center;gap:3px;margin:5px 0 2px;padding:1px 8px;border:1px solid currentColor;border-radius:999px;background:#fff;font-size:11px;font-weight:800;line-height:1.6;vertical-align:top}.genre-chip svg{width:12px;height:12px}.genre-chip.seq-genre{margin:0 0 4px}.mini-plate{box-sizing:border-box;position:relative;display:flex;flex-direction:column;justify-content:flex-end;flex:none;width:96px;aspect-ratio:4/3;padding:5px 6px;border-radius:10px;overflow:hidden;color:#fff;text-decoration:none}.mini-plate .mini-ic{position:absolute;right:-6px;bottom:-8px;width:52px;height:52px;opacity:.18}.mini-plate i{position:relative;font-style:normal;font-size:9.5px;font-weight:700;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mini-plate b{position:relative;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;font-size:12px;line-height:1.25;font-weight:800;font-synthesis:none}
.sched-day{display:inline-block;margin-bottom:3px;padding:1px 8px;border-radius:999px;background:#fff3b0;color:#141414;font-size:11px;font-weight:800}.sched-day .countdown{display:inline;margin-left:4px;font-size:11px;color:#141414}
.sched-catch{margin-top:3px;font-size:12px;color:#141414;font-weight:700}
.newcast{margin:18px 0 10px;padding:14px 16px;border-radius:14px;background:#141414;color:#fff}.newcast h2{margin:0 0 4px;font-size:17px;color:#fff}.newcast>p{margin:0 0 10px;font-size:12px;opacity:.8}
.newcast-top{list-style:none;margin:0;padding:0;display:grid;gap:8px}.newcast-top a{color:#fff;text-decoration:none;font-size:13px}.newcast-top b{color:#ffd93b}.newcast-top span{display:block;font-size:11px;opacity:.75}
.newcast details{margin-top:10px}.newcast summary{color:#ffd93b;font-weight:800;font-size:13px;cursor:pointer}.newcast details h3{color:#fff;font-size:13px}.newcast details li,.newcast details a{color:#fff;font-size:12px}
.sched-cast{margin-top:3px;font-size:12.5px;color:#4d4630;line-height:1.6}.sched-cast a{color:#141414;font-weight:700;text-decoration:none;border-bottom:1px solid #141414}
.sched-chip{display:inline-block;margin-top:6px;padding:2px 9px;border-radius:999px;background:#ffd93b;color:#141414;font-size:11px;font-weight:800;text-decoration:none}
.chips-va{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px}.chips-va a{display:inline-flex;align-items:baseline;gap:5px;padding:7px 12px;border:1px solid #141414;border-radius:999px;background:#fff;color:#141414;font-weight:800;font-size:14px;text-decoration:none}.chips-va a em{font-style:normal;font-size:11px;color:#141414}
.pair{list-style:none;margin:12px 0;padding:0;display:grid;gap:10px}
.pair>li{padding:14px 16px;border:1px solid #141414;border-radius:14px;background:#fff}
.pair.top>li:first-child{border:2px solid #ffd93b;background:#fff3b0}
.pair-h{display:flex;align-items:center;justify-content:space-between;gap:10px}
.pair-names{font-size:17px;font-weight:900;color:#141414;line-height:1.4}.pair-names a{color:#141414;text-decoration:none;border-bottom:2px solid #141414}.pair-names i{font-style:normal;color:#141414;margin:0 6px}
.pair-n{flex:none;padding:4px 10px;border-radius:999px;background:#141414;color:#fff;font-size:13px;font-weight:800;white-space:nowrap}
.pair-works{margin:8px 0 0;padding:0;list-style:none;font-size:13px;line-height:1.7}.pair-works li::before{content:"・";color:#141414}.pair-works a{color:#141414;font-weight:700}.pair-works span{display:block;margin-left:1em;color:#4d4630;font-size:12px;line-height:1.5}
.seq{list-style:none;margin:12px 0;padding:0;display:grid;gap:12px}
.seq>li{padding:14px 16px;border:1px solid #141414;border-radius:14px;background:#fff}
.genre-chip{display:flex;width:fit-content;align-items:center;gap:3px;margin:5px 0 2px;padding:1px 8px;border:1px solid currentColor;border-radius:999px;background:#fff;font-size:11px;font-weight:800;line-height:1.6;vertical-align:top}.genre-chip svg{width:12px;height:12px}.genre-chip.seq-genre{margin:0 0 4px}.mini-plate{box-sizing:border-box;position:relative;display:flex;flex-direction:column;justify-content:flex-end;flex:none;width:96px;aspect-ratio:4/3;padding:5px 6px;border-radius:10px;overflow:hidden;color:#fff;text-decoration:none}.mini-plate .mini-ic{position:absolute;right:-6px;bottom:-8px;width:52px;height:52px;opacity:.18}.mini-plate i{position:relative;font-style:normal;font-size:9.5px;font-weight:700;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mini-plate b{position:relative;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;font-size:12px;line-height:1.25;font-weight:800;font-synthesis:none}
.seq-head{display:grid;grid-template-columns:96px minmax(0,1fr);gap:12px;align-items:center}.seq-head .note{margin:4px 0 0}
.seq-title{font-size:16px;font-weight:900;line-height:1.45}.seq-title a{color:#141414;text-decoration:none}
.seq-prev{margin:8px 0 4px;padding:8px 12px;border-radius:10px;background:#fff3b0;font-size:13px;line-height:1.6}.seq-prev b{color:#141414}
.seq .cta{margin-top:6px}
.cta:has(.cta-main){border-radius:14px;padding:8px 16px}.cta .cta-main{display:block}.cta .cta-sub{display:block;margin-top:1px;font-size:12px;font-weight:600;opacity:.85}
.follow-x{display:flex;align-items:center;gap:12px;margin:26px 0 8px;padding:14px 16px;border-radius:14px;background:#111;color:#fff}.follow-x p{flex:1;margin:0;min-width:0;line-height:1.4}.follow-x b{display:block;font-size:14px}.follow-x span{font-size:11px;opacity:.7}.follow-x a{flex:none;padding:8px 14px;border-radius:999px;background:#fff;color:#111;font-size:13px;font-weight:900;text-decoration:none}
.prev{margin:22px 0 8px;padding:14px 16px;border:1px solid #141414;border-radius:14px;background:#fff3b0}.prev h2{margin:0 0 6px}.prev p{margin:6px 0}
details.notes summary{margin-top:2px}
`;

// ステッカー風デザイン（assets/pop.css）と書体。見出しの書体は、そのページの見出しと順位の文字だけ読み込む。
// pop.css は中身が変わったら取り直せるように、URL に中身のハッシュを付ける
const popCssHash = createHash('sha1').update(readFileSync(new URL('../assets/pop.css', import.meta.url))).digest('hex').slice(0, 8);
export function popHead(html) {
  const text = [...html.matchAll(/<(h[12])\b[^>]*>([\s\S]*?)<\/\1>|class="month"[^>]*>([\s\S]*?)</g)].map(m => (m[2] ?? m[3]).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')).join('') + '0123456789位';
  return `<!--pop--><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@500;800&amp;display=swap"><link rel="stylesheet" href="${esc(headingFontHref(text))}"><link rel="stylesheet" href="/assets/pop.css?v=${popCssHash}"><!--/pop-->`;
}

// X のフォローへの導線（X から来た人の着地ページの最後に置く）
function followBox(path) {
  const pageType = path.split('/')[1] || 'home';
  return `<aside class="follow-x"><p><b>新しいキャスト情報は X でも発信しています</b><span>@animecastnow</span></p><a href="https://x.com/animecastnow" target="_blank" rel="noopener" data-ga-event="x_follow_click" data-ga-page-type="${esc(pageType)}" aria-label="X（@animecastnow）をフォロー">＋ フォロー</a></aside>`;
}

// 特集ページごとの X 用画像（og/feature/、scripts/og_features.py が作る）。ないページは共通の画像のまま。
// 中身が変わったら X などが取り直せるように、URL に中身のハッシュを付ける
function featureOg(path) {
  const name = path.startsWith('/season/') ? 'season' : path.replace(/^\/|\/$/g, '').replace('/', '-');
  try {
    const hash = createHash('sha1').update(readFileSync(new URL(`../og/feature/${name}.jpg`, import.meta.url))).digest('hex').slice(0, 8);
    return `/og/feature/${name}.jpg?v=${hash}`;
  } catch {
    return null;
  }
}

function page({ origin, ogImage, archived = false, aboutHtml, path, title, description, body, slim = false, hero = '', mainClass = '', noindex = false, extraScript = '', jsonLd = null, data = null, seasonLabel = '' }) {
  const { style, scripts } = shellParts(aboutHtml);
  const url = `${origin}${path}`;
  const feature = archived ? null : featureOg(path);
  const shareImage = feature ? `${origin}${feature}` : ogImage;
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#ffe98a">
<title>${esc(title)}｜ANIME CAST NOW</title>
${noindex ? '<meta name="robots" content="noindex">\n' : ''}<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="article">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="ANIME CAST NOW">
<meta property="og:image" content="${shareImage}">${feature ? '\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">' : ''}
<meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="48x48" href="/assets/favicon-48.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n` : ''}<style>${style}${EXTRA_STYLE}</style>
${popHead(hero + body)}
</head>
<body>
<main${slim || mainClass ? ` class="${[slim && 'slim', mainClass].filter(Boolean).join(' ')}"` : ''}>
${hero ? '<section class="page-hero">\n' : ''}<header class="site-head"><a class="site-logo" href="/"><img src="/assets/logo.svg" alt="ANIME CAST NOW トップへ" width="780" height="100"></a><a class="head-follow" href="https://x.com/animecastnow" target="_blank" rel="noopener" data-ga-event="x_follow_click" data-ga-page-type="${esc((path.split('/')[1] || 'home') + '_head')}" aria-label="X（@animecastnow）をフォロー">＋ Xでフォロー</a></header>
<p class="note">当ページのリンクには広告が含まれています。</p>
${hero ? `${hero}\n</section>\n` : ''}${body}
${followBox(path)}
<div class="related">
<p><strong>関連ページ</strong></p>
<ul>
<li><a href="/">声優名で今期の出演作を検索する</a></li>
<li><a href="/ranking/">今期の出演本数ランキング</a></li>
<li><a href="/vod/">配信サービス別の作品数</a></li>
<li><a href="/work/">今期の作品一覧（配信はどこ？）</a></li>
<li><a href="/next/">来期アニメの放送日とキャスト</a></li>
<li><a href="/costar/">今期よく共演している声優コンビ</a></li>
<li><a href="/sequel/">続編アニメの前に見ておきたい作品</a></li>
${data?.season && seasonLabel ? `<li><a href="/season/${esc(data.season)}/">${esc(seasonLabel)} 声優・キャストまとめ</a></li>` : ''}
<li><a href="/about/">このサイトと運営者について</a></li>
</ul>
<p class="note">本ページのリンクにはアフィリエイトを含みます。配信状況は各サービスでご確認ください。</p>
</div>
</main>
${extraScript}${scripts}</body>
</html>
`;
}

// 同点は同じ順位にする（1, 2, 2, 4 …）
function rankRows(items, value) {
  let previous = null;
  let rank = 0;
  return items.map((item, index) => {
    const v = value(item);
    if (v !== previous) rank = index + 1;
    previous = v;
    return { rank, item };
  });
}

// ctx.upcoming が true のときは来期版（/next/ranking/）。キャストが発表されている作品だけで数える
export function rankingPage(ctx) {
  const { data, seasonLabel } = ctx;
  const upcoming = Boolean(ctx.upcoming);
  const actors = data.voice_actors
    .map(actor => ({ actor, count: new Set(actor.roles.map(role => role.work_id)).size }))
    .sort((a, b) => b.count - a.count || a.actor.reading.localeCompare(b.actor.reading, 'ja'));
  const total = actors.length;
  const multi = actors.filter(a => a.count >= 2).length;
  const three = actors.filter(a => a.count >= 3).length;
  const average = total ? (actors.reduce((sum, a) => sum + a.count, 0) / total).toFixed(2) : '0';
  const threshold = upcoming ? 3 : 5;
  const ranked = rankRows(actors.filter(a => a.count >= threshold), a => a.count);
  const top = ranked[0]?.item;
  const workTitle = id => data.works[id]?.title ?? '';
  // 先週からの変化（来期のみ。ctx.history = { date, current, prev }）
  const hist = upcoming ? ctx.history : null;
  const prev = hist?.prev;
  const prevRank = new Map();
  if (prev) {
    const rows = Object.entries(prev.counts).sort((a, b) => b[1] - a[1]);
    let last = null, r = 0;
    rows.forEach(([id, n], i) => { if (n !== last) r = i + 1; last = n; prevRank.set(id, r); });
  }
  const md = d => { const [y, m, dd] = d.split('-').map(Number); return `${m}月${dd}日（${'日月火水木金土'[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]}）`; };
  const mdShort = d => { const [, m, dd] = d.split('-').map(Number); return `${m}/${dd}`; };
  const moveHtml = actor => {
    if (!prev) return '';
    const id = actor.actor_id, now = new Set(actor.roles.map(r => r.work_id)).size, rank = ranked.find(r => r.item.actor === actor)?.rank;
    const pr = prevRank.get(id), pn = prev.counts[id] ?? 0;
    const rk = !pr ? '<span class="mv up">NEW</span>' : pr > rank ? `<span class="mv up">↑ ${pr}位から</span>` : pr < rank ? `<span class="mv">↓ ${pr}位から</span>` : '<span class="mv">→ 変わらず</span>';
    return `<span class="rk-mv">${rk}${now > pn ? `<span class="mv-n">+${now - pn}作品</span>` : ''}</span>`;
  };

  const card = ({ rank, item: { actor, count } }, index) => {
    // 1〜3位は4作品、4位以降は3作品まで出す（長い作品名でカードが伸びすぎないように）
    const SHOWN_WORKS = rank <= 3 ? 4 : 3;
    const seen = new Set();
    const ids = actor.roles.filter(role => !seen.has(role.work_id) && seen.add(role.work_id)).map(role => role.work_id);
    const links = ids.slice(0, SHOWN_WORKS).map(id => `<a href="/work/${esc(id)}/" data-ga-event="ranking_click" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-position="${index + 1}" data-ga-page-type="${upcoming ? 'next_ranking_work' : 'ranking_work'}">${esc(workTitle(id))}</a>`);
    // 名前のリンクはカード全体に広げる（作品名のリンクだけは作品ページへ）
    return `<li class="r${rank}"><span class="rk-no">${rank}<small>位</small></span><a class="rk-name" href="/va/${toPageId(actor.actor_id)}/" data-ga-event="ranking_click" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-position="${index + 1}" data-ga-page-type="${upcoming ? 'next_ranking' : 'ranking'}">${esc(actor.name)}</a>${moveHtml(actor)}<span class="rk-works">${links.join('、')}</span>${ids.length > SHOWN_WORKS ? `<span class="rk-more">ほか${ids.length - SHOWN_WORKS}作品</span>` : ''}<span class="rk-n">${count}作品 ›</span></li>`;
  };
  const topRows = ranked.filter(r => r.rank <= 3);
  const restRows = ranked.filter(r => r.rank > 3);

  const title = `${seasonLabel}の声優 出演本数ランキング`;
  const description = upcoming
    ? `${seasonLabel}のテレビアニメに出演が決まっている声優${total}名を、出演作品数で集計したランキングです。${top ? `いま1位は${top.actor.name}さん（${top.count}作品）。` : ''}出演作と役名、放送日も確認できます。`
    : `${seasonLabel}のテレビアニメに出演している声優${total}名を、出演作品数で集計したランキングです。${top ? `1位は${top.actor.name}さん（${top.count}作品）。` : ''}出演作と役名、配信サービスも確認できます。`;
  // 今週の動き：新しく発表されたキャストの数と、トップ10の中で3つ以上順位が上がった人を、上の順位から2人まで
  let weekly = '';
  if (hist) {
    const risers = prev ? ranked.map(r => ({ r, pr: prevRank.get(r.item.actor.actor_id) })).filter(x => x.r.rank <= 10 && x.pr && x.pr - x.r.rank >= 3).sort((a, b) => a.r.rank - b.r.rank || (b.pr - b.r.rank) - (a.pr - a.r.rank)).slice(0, 2) : [];
    const added = prev ? hist.current.roles - prev.roles : 0;
    // 更新日と今週の動きを1つの小さな枠にまとめる（ランキングを最初の画面に入れるため）
    weekly = `<div class="wk"><p class="upd"><span class="upd-d"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"/></svg>${md(hist.date)}更新</span><span class="upd-s">毎週月曜に更新</span></p>`
      + (prev && (added > 0 || risers.length) ? `<p class="wk-t"><b class="wk-h">今週の動き（${mdShort(prev.date)}→${mdShort(hist.date)}）</b>${added > 0 ? `新キャスト${added}件。` : ''}${risers.length ? `${risers.map(({ r, pr }) => `${esc(r.item.actor.name)}さん（${pr}位→<b>${r.rank}位</b>）`).join('と')}が上がりました。` : ''}</p>` : '') + '</div>';
  }
  const body = `<h1>${esc(title)}</h1>
${weekly}<p class="lead">${upcoming
    ? 'キャストが発表されている作品で、出演作品数を数えました。発表が続くので、順位は変わることがあります。'
    : `今期いちばん多くの作品に出ている声優は？ ${esc(seasonLabel)}の出演作品数で並べました。`}</p>
<ol class="rk top">
${topRows.map((r, i) => card(r, i)).join('\n')}
</ol>
${restRows.length ? `<details class="rk-rest"><summary>${restRows[0].rank}位以降を見る（${restRows.length}人・${threshold}作品以上）</summary>
<ol class="rk">
${restRows.map((r, i) => card(r, topRows.length + i)).join('\n')}
</ol></details>` : ''}
${!upcoming && ctx.nextLabel && ctx.nextHasCast ? `<a class="go-card yellow" href="/next/ranking/" data-ga-event="special_click" data-ga-target="next_ranking" data-ga-page-type="ranking"><small>次のクールは？</small><b>${esc(ctx.nextLabel)}のランキングを見る</b><i aria-hidden="true">→</i></a>` : ''}${upcoming ? `<a class="go-card" href="/next/" data-ga-event="special_click" data-ga-target="next" data-ga-page-type="next_ranking"><small>出演作の放送日は？</small><b>${esc(seasonLabel)}の初回放送日とキャスト一覧へ</b><i aria-hidden="true">→</i></a>` : ''}

<h2>集計について</h2>
<p class="note">掲載している${esc(seasonLabel)}のテレビアニメ${Object.keys(data.works).length}作品${upcoming ? '（キャスト発表前の作品を含む）' : ''}のキャストから、声優ごとの出演作品数を数えました。掲載している声優は${total}名で、2作品以上に出ているのは${multi}名（${total ? Math.round((multi / total) * 100) : 0}%）、3作品以上は${three}名、1人あたりの平均は${average}作品です。同じ作品で複数の役を演じている場合は1作品として数えています。</p>
<p class="note">作品とキャストの情報は、アニメ作品データベース「Annict」のAPIをもとにしています（最終更新：${esc(data.updated_at.slice(0, 10))}）。放送開始後にキャストが追加される作品もあるため、数は変わることがあります。</p>`;
  return page({ ...ctx, path: upcoming ? '/next/ranking/' : '/ranking/', title, description, body, slim: true, noindex: !total });
}

// 少ないサービス数で、どれだけの作品をカバーできるか（貪欲法）
function coverage(worksWithVod) {
  const remaining = new Set(worksWithVod.map(([id]) => id));
  const byProvider = new Map();
  for (const [id, work] of worksWithVod) {
    for (const link of work.vod_links) {
      if (!byProvider.has(link.provider)) byProvider.set(link.provider, new Set());
      byProvider.get(link.provider).add(id);
    }
  }
  const steps = [];
  const total = remaining.size;
  while (remaining.size && steps.length < 4) {
    let best = null;
    let bestGain = 0;
    for (const [provider, ids] of byProvider) {
      const gain = [...ids].filter(id => remaining.has(id)).length;
      if (gain > bestGain) [best, bestGain] = [provider, gain];
    }
    if (!best) break;
    for (const id of byProvider.get(best)) remaining.delete(id);
    steps.push({ provider: best, covered: total - remaining.size });
  }
  return { steps, total };
}

// 各サービスの料金と無料体験（公式のヘルプ・案内ページで確認した値だけ。確認できない項目は null）。確認日と出典も残す
// Prime Video など：2026年11月、DMM TV の無料期間と Hulu：2026年12月1日に確認
const VOD_PLANS_CHECKED = '2026年11〜12月';
const VOD_PLANS = {
  'Amazon Prime Video': { price: '600円', trial: '初回30日間', source: 'https://selectra.jp/streaming/amazon-prime' },
  'dアニメストア': { price: '660円', trial: '初回31日間※', source: 'https://animestore.docomo.ne.jp/animestore/CF/help_qa_charge' },
  'U-NEXT': { price: '2,189円', trial: '31日間', source: 'https://help.unext.jp/guide/detail/types-of-service-plan' },
  'DMM TV': { price: '550円', trial: '初回14日間', source: 'https://tv.dmm.com/vod/' },  // 公式サイトで運営者が確認（2026-12-01）
  'Hulu': { price: '1,320円', trial: 'なし', source: 'https://www.hulu.jp/' },  // 公式サイトで運営者が確認（2026-12-01）
  'ABEMA': { price: '680円〜※', trial: 'なし', source: 'https://www.cinematoday.jp/ent/?p=41980' },
};

// A8 で発行されたコードを、1文字も変えずにそのまま貼るもの（A8 は文言の変更やリンク部分だけの使用を禁止しているため）。
// 書き換えたくなったら、A8 で原稿を取り直して丸ごと差し替える。
const RAW_AD_CODES = {
  'ABEMA': `<a href="https://px.a8.net/svt/ejp?a8mat=4BEPPX+6IKT4I+4EKC+60OXE" rel="nofollow">オリジナルコンテンツ数No1！【ABEMAプレミアム】</a>
<img border="0" width="1" height="1" src="https://www12.a8.net/0.gif?a8mat=4BEPPX+6IKT4I+4EKC+60OXE" alt="">`,
};

function compareTable(providers, partnerLinks) {
  const rows = providers.map(([provider, ids]) => {
    const plan = VOD_PLANS[provider];
    const partner = partnerLinks[provider];
    const cell = value => (value ? esc(value) : '<span class="note">—</span>');
    const raw = !partner ? RAW_AD_CODES[provider] : null;
    const row = `<tr${partner || raw ? ' class="partner"' : ''}><td><strong>${esc(label(provider))}</strong>${partner || raw ? '<br><span class="pr">PR</span>' : ''}</td><td class="num">${ids.length}作品</td><td>${cell(plan?.price)}</td><td>${cell(plan?.trial)}</td></tr>`;
    const cta = partner
      ? `<tr class="partner"><td colspan="4"><a class="cta wide" href="${esc(partner)}" target="_blank" rel="sponsored noopener" data-ga-event="vod_click" data-ga-provider="${esc(provider)}" data-ga-page-type="vod_compare" data-ga-position="0">${esc(ctaText(provider))} ↗</a>${PARTNER_NOTES[provider] ? `<br><span class="note">${esc(PARTNER_NOTES[provider])}</span>` : ''}</td></tr>`
      : raw
        ? `<tr class="partner"><td colspan="4"><div class="raw-ad" data-ga-event="vod_click" data-ga-provider="${esc(provider)}" data-ga-page-type="vod_compare" data-ga-position="0">${raw}</div></td></tr>`
        : '';
    return row + cta;
  }).join('\n');
  const sources = Object.entries(VOD_PLANS).map(([provider, plan]) => `<a href="${esc(plan.source)}" target="_blank" rel="noopener">${esc(label(provider))}</a>`).join('、');
  return `<h2>今期アニメを多く見られる配信サービス</h2>
<p>今期の作品数と、月額料金・無料体験をまとめました。月額は税込で、ブラウザから登録した場合の料金です（アプリから登録すると高くなるサービスがあります）。</p>
<table class="compare">
<thead><tr><th>サービス</th><th>今期の作品</th><th>月額</th><th>無料体験</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
<p class="note">料金と無料体験は${VOD_PLANS_CHECKED}時点で各社の案内を確認したものです（${sources}）。「—」は、こちらでまだ確認できていない項目です（各社の公式サイトで確認してください）。dアニメストアの31日間はキャンペーン中の期間で、通常は7日間です。ABEMAの680円は広告つきプランの料金で、広告なしのプランは1,180円です（公式サイトで確認してください）。無料期間が終わると自動で有料になります。リンクは提携しているサービスだけに付けています。</p>`;
}

export function vodPage(ctx) {
  const { data, seasonLabel, partnerLinks } = ctx;
  const works = Object.entries(data.works);
  const withVod = works.filter(([, work]) => work.vod_links?.length);
  const counts = new Map();
  for (const [id, work] of withVod) {
    for (const link of work.vod_links) {
      if (!counts.has(link.provider)) counts.set(link.provider, []);
      counts.get(link.provider).push(id);
    }
  }
  const providers = [...counts.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const max = providers[0]?.[1].length ?? 1;
  const ranked = rankRows(providers, ([, ids]) => ids.length);
  const { steps, total } = coverage(withVod);

  const rows = ranked.map(({ rank, item: [provider, ids] }) => {
    const titles = ids.map(id => ({ id, title: data.works[id].title })).sort((a, b) => a.title.localeCompare(b.title, 'ja'));
    const partner = partnerLinks[provider];
    const cta = partner
      ? `<a class="cta" href="${esc(partner)}" target="_blank" rel="sponsored noopener" data-ga-event="vod_click" data-ga-provider="${esc(provider)}" data-ga-page-type="vod_article" data-ga-position="${rank}">${esc(ctaText(provider))} ↗</a>`
      : '';
    return `<tr><td class="rank">${rank}位</td><td><strong>${esc(label(provider))}</strong><span class="bar"><i style="width:${Math.round((ids.length / max) * 100)}%"></i></span>
<details><summary>配信作品を見る（${ids.length}作品）</summary><div class="works">${titles.map(t => `<a href="/work/${esc(t.id)}/">${esc(t.title)}</a>`).join('、')}</div></details>${cta}</td><td class="num">${ids.length}作品<br><span class="note">${Math.round((ids.length / withVod.length) * 100)}%</span></td></tr>`;
  }).join('\n');

  const coverageText = steps.map((step, index) => {
    const names = steps.slice(0, index + 1).map(s => label(s.provider)).join('＋');
    return `<li>${esc(names)}：${step.covered}作品（${Math.round((step.covered / total) * 100)}%）</li>`;
  }).join('\n');

  const leader = providers[0];
  const title = `${seasonLabel} 配信サービス別の作品数`;
  const description = `${seasonLabel}のテレビアニメが、どの動画配信サービスで何作品見られるかを集計しました。${leader ? `最も多いのは${label(leader[0])}（${leader[1].length}作品）。` : ''}少ないサービス数でどこまでカバーできるかも紹介します。`;
  const body = `<h1>${esc(title)}</h1>
<p class="lead">今期のアニメをまとめて見るなら、どの配信サービスがよいのか。ANIME CAST NOW に掲載している${esc(seasonLabel)}のテレビアニメのうち、配信先が確認できた${withVod.length}作品について、サービスごとの作品数を集計しました。</p>

${compareTable(providers, partnerLinks)}

<h2>サービス別の配信作品数</h2>
<p class="note">割合は、配信先が確認できた${withVod.length}作品に対する比率です。見放題・レンタルの区別や、配信開始日は各サービスでご確認ください。</p>
<table>
<thead><tr><th>順位</th><th>配信サービス</th><th>作品数</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>

<h2>少ないサービス数で、どこまで見られる？</h2>
<p>作品数の多いサービスから順に組み合わせたときに、今期の作品をどこまでカバーできるかを計算しました。</p>
<ul>
${coverageText}
</ul>
<p>1つのサービスですべての作品を見ることはできませんが、2〜3サービスを組み合わせると、今期の作品の多くをカバーできます。気になる声優の出演作がどのサービスにあるかは、<a href="/">声優名で検索</a>すると作品ごとに確認できます。</p>

<h2>集計について</h2>
<p class="note">配信先の情報は、Annictの作品情報、各作品の公式サイト、配信サービスの公式ラインナップなどを運営者が確認したものです（最終更新：${esc(data.updated_at.slice(0, 10))}）。配信状況は各サービスの都合で変わることがあります。</p>`;
  return page({ ...ctx, path: '/vod/', title, description, body });
}

// 作品ごとの「配信はどこ？」ページ
// 主役級の手動指定（data/main-cast.json）
let MAIN_CAST = {};
try {
  MAIN_CAST = JSON.parse(readFileSync(new URL('../data/main-cast.json', import.meta.url), 'utf8')).works ?? {};
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
// 説明文用：「役名：声優名」を先頭から n 人
const castPairs = (cast, n) => cast.slice(0, n).map(({ actor, roles }) => `${roles[0]}：${actor.name}`).join('、');
// 説明文の頭：「〇〇」の声優は、役名：声優名…ほか○名。（キャスト未発表なら、その旨）
const castLead = (title, cast) => cast.length ? `「${title}」の声優は、${castPairs(cast, 3)}${cast.length > 3 ? `ほか${cast.length}名` : ''}。` : `「${title}」のキャストは未発表です。`;

// 作品の小さなタイトルプレート（/next/・/sequel/ の作品カードの左）。他社の画像は使わず、ジャンルの色・柄・アイコンと作品名で見せる
function miniPlate(title, href, text = splitTitle(title).main) {
  const p = plateOf(title);
  return `<a class="mini-plate" href="${esc(href)}" tabindex="-1" aria-hidden="true" style="${plateStyle(p)}">${iconSvg(p.icon, 'mini-ic')}<b style="font-family:${esc(p.font)}">${esc(text)}</b></a>`;
}

// ジャンル名の小さなラベル（/next/・/sequel/ で日付や作品名の横に出す）。作品名と混ざらないよう、カードの外に枠線つきで置く
function genreChip(title, cls = '') {
  const p = plateOf(title);
  if (p.key === 'none') return '';
  return `<span class="genre-chip${cls}" style="background:${p.color}">${iconSvg(p.icon, '')}${esc(p.short)}</span>`;
}

// 運営者（ゆすら）のひとこと。本人の回答をもとにしたもの（data/owner_notes.json）。AI の下書きの作品紹介とは分けて置く
let OWNER_NOTES = {};
try { OWNER_NOTES = JSON.parse(readFileSync(new URL('../data/owner_notes.json', import.meta.url), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
export const ownerNoteOf = title => (title !== '_about' && OWNER_NOTES[title]?.comment ? OWNER_NOTES[title] : null);
function ownerSection(title) {
  const n = ownerNoteOf(title);
  if (!n) return '';
  const [y, m, d] = String(n.date).split('-').map(Number);
  return `<section class="owner-note" aria-labelledby="owner-h"><h2 id="owner-h">運営者のひとこと${n.before ? '（放送前）' : ''}</h2>
<p class="owner-meta"><b>ゆすら</b>（<a href="/about/#owner">運営者について</a>）・${esc(n.watched)}（${y}年${m}月${d}日時点）</p>
<p>${esc(n.comment)}</p>
${n.recommend ? `<p class="owner-rec"><b>こんな人におすすめ</b>${esc(n.recommend)}</p>` : ''}</section>`;
}

export function castOf(data) {
  const byWork = new Map();
  for (const actor of data.voice_actors) {
    for (const role of actor.roles) {
      if (!byWork.has(role.work_id)) byWork.set(role.work_id, []);
      const list = byWork.get(role.work_id);
      const same = list.find(x => x.actor.actor_id === actor.actor_id);
      if (same) same.roles.push(role.character_name);
      else list.push({ actor, roles: [role.character_name] });
    }
  }
  // 登録順（character_id の末尾の連番）に並べる。多くの作品ではこれが公式のクレジット順。
  // 続編などで新しい役が先に登録されている作品は、data/main-cast.json に書いた主役級を先頭にする
  const order = actor => Math.min(...actor.roles.map(r => Number(String(r.character_id ?? '').split('-').pop()) || Infinity));
  for (const [workId, list] of byWork) {
    const main = MAIN_CAST[data.works?.[workId]?.title] ?? [];
    const rank = c => {
      const roles = c.actor.roles.filter(r => r.work_id === workId);
      const hit = Math.min(...roles.map(r => { const i = main.findIndex(name => String(r.character_name).startsWith(name)); return i < 0 ? Infinity : i; }));
      return hit < Infinity ? hit - 1000 : order({ roles });
    };
    list.sort((a, b) => rank(a) - rank(b));
  }
  return byWork;
}

// 提携サービスの無料体験など。index.html の PARTNER_NOTES と同じ内容にする
const PARTNER_OFFERS = {
  'Amazon Prime Video': { cta: '30日間無料で試す', note: '※Amazonプライム会員の初回のみ。無料期間が終わると月額600円（2026年11月時点。条件は公式サイトで確認してください）' },
  'DMM TV': { cta: '14日間無料で試す', note: '※DMMプレミアムに初めて登録する場合のみ。無料期間が終わると月額550円（2026年12月時点。条件は公式サイトで確認してください）' },
  // 無料体験がないので cta は null（ボタンは「Huluで見る」）
  'Hulu': { cta: null, note: '※Huluに無料体験はありません。登録した日から月額1,320円（2026年12月時点。条件は公式サイトで確認してください）' },
};
const PARTNER_NOTES = Object.fromEntries(Object.entries(PARTNER_OFFERS).map(([k, v]) => [k, v.note]));
const ctaText = provider => (PARTNER_OFFERS[provider]?.cta ? `${label(provider)}を${PARTNER_OFFERS[provider].cta}` : `${label(provider)}で見る`);
// 作品ごとのボタン：「この作品は○○で配信中」＋「30日間無料で試す」（見放題かレンタルかはデータでわからないので、無料で見られるとは書かない）
// 放送が始まっていない作品（upcoming）は「配信予定」と書く
const workCtaHtml = (provider, upcoming = false) => (PARTNER_OFFERS[provider]
  ? `<span class="cta-main">この作品は${esc(label(provider))}で配信${upcoming ? '予定' : '中'}</span><span class="cta-sub">${esc(PARTNER_OFFERS[provider].cta || `${label(provider)}で見る`)} ↗</span>`
  : `${esc(ctaText(provider))} ↗`);

// 作品紹介（data/work_notes.json）。中身は Claude の下書きで、運営者が確かめていないため、いまは出さない
// （2026-11-26 オーナー判断。ASP の審査で「運営者自身の考察・体験がない」と指摘されたため）。
// 作品の説明は「運営者のひとこと」（data/owner_notes.json）を使う。短いキャッチコピー（catch）だけは使い続ける
const SHOW_AI_NOTES = false;
function notesSection(note, title) {
  if (!note || !SHOW_AI_NOTES) return '';
  const hosts = (note.sources ?? []).map(url => {
    try { return `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(new URL(url).hostname)}</a>`; } catch { return ''; }
  }).filter(Boolean);
  return `<h2>「${esc(title)}」はどんな作品？</h2>
<details class="notes"><summary>あらすじ・見どころを読む</summary>
<p>${esc(note.intro)}</p>
${note.broadcast ? `<p class="note">${esc(note.broadcast)}</p>` : ''}
${note.points?.length ? `<h3>見どころ</h3>
<ul>
${note.points.map(point => `<li>${esc(point)}</li>`).join('\n')}
</ul>` : ''}
${note.before ? `<h3>前作は見ておくべき？</h3>
<p>${esc(note.before)}</p>` : ''}
${note.staff ? `<p class="note">${esc(note.staff)}</p>` : ''}
${hosts.length ? `<p class="note">参考：${hosts.join('、')}</p>` : ''}
</details>`;
}

// 「この作品の声優が、ほかに出ている作品」。作品ページの最初の画面に出す（共演人数の多い順、5件＋残りはたたむ）
// キャスト（声優ページへの入口）。最初の CAST_SHOWN 人を出し、残りは畳む
const CAST_SHOWN = 8;
// 作品名を比べるための正規化（空白・記号を除く）
const normTitle = t => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[\s・:：!！?？、。「」『』()（）\-－〜~]/g, '');
// 同じシリーズか（先頭の6文字が同じなら同じシリーズとみなす）
function sameSeries(a, b) {
  const x = normTitle(a), y = normTitle(b);
  const n = Math.min(6, x.length, y.length);
  return n > 0 && x.slice(0, n) === y.slice(0, n);
}
// 声優の主な過去作から1つ（この作品と同じシリーズは除く）
function repWork(past, actorId, title) {
  return (past?.(actorId) ?? []).find(w => w.character && !sameSeries(w.title, title)) ?? null;
}

function castHtml({ id, title, cast, countOf, note, pageType, past, countPrefix = '今期' }) {
  if (!cast.length) return '';
  const item = ({ actor, roles }, index) => {
    const count = countOf(actor);
    const rep = repWork(past, actor.actor_id, title);
    return `<li><a href="/va/${toPageId(actor.actor_id)}/" data-ga-event="cast_click" data-ga-work-id="${esc(id)}" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-position="${index + 1}" data-ga-page-type="${esc(pageType)}"><span class="cast-name">${esc(actor.name)}</span><span class="cast-role">${esc(roles.join('／'))}${/ナレーション$/.test(roles.at(-1) ?? '') ? '' : ' 役'}</span>${rep ? `<span class="cast-rep">主な出演：${esc(rep.character)}（${esc(rep.title)}）</span>` : ''}<span class="cast-n">${count ? `${countPrefix}${count}作品 ›` : '›'}</span></a></li>`;
  };
  return `<section class="cast" aria-labelledby="cast-h">
<h2 id="cast-h">キャスト（${cast.length}名）</h2>
<p class="note">${esc(note)}</p>
<ul class="cast-list">
${cast.slice(0, CAST_SHOWN).map((c, i) => item(c, i)).join('\n')}
</ul>
${cast.length > CAST_SHOWN ? `<details><summary>ほか${cast.length - CAST_SHOWN}名を見る</summary>
<ul class="cast-list">
${cast.slice(CAST_SHOWN).map((c, i) => item(c, i + CAST_SHOWN)).join('\n')}
</ul>
</details>` : ''}
</section>`;
}

function costarHtml({ id, title, related, works, heading, what, pageType }) {
  if (!related.length) return '';
  const item = ([wid, actors], index) =>
    `<li><a href="/work/${esc(wid)}/" data-ga-event="costar_click" data-ga-work-id="${esc(id)}" data-ga-target-work-id="${esc(wid)}" data-ga-position="${index + 1}" data-ga-page-type="${esc(pageType)}"><span class="costar-title">${esc(works[wid].title)}</span><span class="costar-who">${esc([...actors].slice(0, 3).join('、'))}${actors.size > 3 ? ` ほか${actors.size - 3}名` : ''}</span><span class="costar-n">${actors.size}人</span></a></li>`;
  return `<section class="costar" aria-labelledby="costar-h">
<h2 id="costar-h">${esc(heading)}</h2>
<p class="note">「${esc(title)}」の声優が出演する${esc(what)}です。共演している人数が多い順。</p>
<ol class="costar-list">
${related.slice(0, 5).map((r, i) => item(r, i)).join('\n')}
</ol>
${related.length > 5 ? `<details><summary>ほか${related.length - 5}作品を見る</summary>
<ol class="costar-list">
${related.slice(5).map((r, i) => item(r, i + 5)).join('\n')}
</ol>
</details>` : ''}
</section>`;
}

// 続編の作品で「前のシーズンから見るなら」を出す（data/prev-seasons.json。配信を確かめた日付つき）
function prevSection({ ctx, id, work, pageType }) {
  const entry = ctx.prevSeasons?.[work.title];
  const url = entry && ctx.partnerLinks?.[entry.provider];
  if (!url) return '';
  const note = PARTNER_NOTES[entry.provider];
  return `<section class="prev" aria-labelledby="prev-h">
<h2 id="prev-h">前のシーズンから見るなら</h2>
<p>「${esc(entry.series)}」の${esc(entry.label)}は、${esc(label(entry.provider))}でプライム会員なら追加料金なしで見られます（${esc(entry.checked)}時点）。</p>
${SHOW_AI_NOTES && ctx.notes?.[work.title]?.before ? `<p class="note">${esc(ctx.notes[work.title].before)}</p>` : ''}
<p><a class="cta" href="${esc(url)}" target="_blank" rel="sponsored noopener" data-ga-event="vod_click" data-ga-provider="${esc(entry.provider)}" data-ga-work-id="${esc(id)}" data-ga-work-title="${esc(work.title)}" data-ga-page-type="${esc(pageType)}" data-ga-position="1">${esc(ctaText(entry.provider))} ↗</a></p>
${note ? `<p class="note">${esc(note)}</p>` : ''}
</section>`;
}

// 作品ページの構造化データ（作品・キャスト・パンくず）
function workJsonLd({ origin, id, work, cast, listName, listPath }) {
  const url = `${origin}/work/${id}/`;
  const series = {
    '@type': 'TVSeries',
    name: work.title,
    url,
    inLanguage: 'ja',
    ...(work.start_date ? { startDate: work.start_date } : {}),
    ...(work.official_url ? { sameAs: [work.official_url] } : {}),
    actor: cast.map(({ actor }) => ({ '@type': 'Person', name: actor.name, url: `${origin}/va/${toPageId(actor.actor_id)}/` })),
  };
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ANIME CAST NOW', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: listName, item: `${origin}${listPath}` },
      { '@type': 'ListItem', position: 3, name: work.title, item: url },
    ],
  };
  return { '@context': 'https://schema.org', '@graph': [series, breadcrumb] };
}

// シーズンの始まりの月（放送開始の目安。終わったシーズンのページで「2026年10月から放送」と書く）
const SEASON_START = { winter: 1, spring: 4, summer: 7, autumn: 10 };
export const seasonStartText = season => { const [y, n] = String(season).split('-'); return SEASON_START[n] ? `${y}年${SEASON_START[n]}月から放送` : ''; };

// ctx.archived が true のときは、放送が終わったシーズンのまとめとして作る（「今期」「配信中」を使わず、時点を明記する）
// ctx.skip に入っている作品は作らない（今期・来期のデータにある作品は、そちらで作る）
export function workPages(ctx) {
  const { data, seasonLabel, partnerServices } = ctx;
  const archived = Boolean(ctx.archived);
  const notes = ctx.notes ?? {};
  const byWork = castOf(data);
  const asOf = data.updated_at.slice(0, 10);
  return Object.entries(data.works).filter(([id]) => !ctx.skip?.has(id)).map(([id, work]) => {
    const cast = byWork.get(id) ?? [];
    const vods = work.vod_links ?? [];
    // 提携サービスは partnerServices の順（Prime Video → DMM TV → Hulu。無料体験があるものを先に）
    const partners = vods.filter(v => partnerServices.includes(v.provider)).sort((a, b) => partnerServices.indexOf(a.provider) - partnerServices.indexOf(b.provider));
    const others = vods.filter(v => !partnerServices.includes(v.provider));
    const names = vods.map(v => label(v.provider));
    // 今期のデータでも、まだ放送が始まっていない作品（ページを作った日で判断する）
    const upcoming = !archived && notStarted(work);
    // 放送より遅く配信が始まるサービス（vod_links の start_date）は、その日まで「配信予定」と書く
    const pending = v => !archived && notStarted({ start_date: v.start_date ?? work.start_date });
    const started = vods.filter(v => !pending(v));
    const waiting = vods.filter(pending);
    const mixed = !upcoming && waiting.length > 0;
    const shortNames = list => (list.length > 3 ? `${list.slice(0, 3).map(v => label(v.provider)).join('、')}など${list.length}サービス` : list.map(v => label(v.provider)).join('、'));
    // 「AとBで配信中、CとDで配信予定」（始まったものと、これからのものを分ける）
    const mixedText = [started.length ? `${shortNames(started)}で配信中` : '', waiting.length ? `${shortNames(waiting)}で配信予定` : ''].filter(Boolean).join('、');

    // この作品の声優が、今期ほかに出ている作品（共演の多い順）
    const shared = new Map();
    for (const { actor } of cast) {
      for (const role of actor.roles) {
        if (role.work_id === id) continue;
        if (!shared.has(role.work_id)) shared.set(role.work_id, new Set());
        shared.get(role.work_id).add(actor.name);
      }
    }
    const related = [...shared.entries()]
      .sort((a, b) => b[1].size - a[1].size || data.works[a[0]].title.localeCompare(data.works[b[0]].title, 'ja'))
      .slice(0, 10);

    const serviceText = esc(names.length > 3 ? `${names.slice(0, 3).join('、')}など${names.length}サービス` : names.join('、'));
    const lead = archived
      ? `${esc(seasonLabel)}（${esc(seasonStartText(data.season))}）の作品です。${vods.length ? `${serviceText}で配信されていました（${esc(asOf)}時点）。今の配信状況は各サービスで確認してください。` : ''}`
      : vods.length
        ? upcoming
          ? `${esc(startLabel(work.start_date))}放送開始。${serviceText}で配信予定です（${esc(asOf)}時点）。`
          : mixed
            ? `${esc(mixedText)}です（${esc(asOf)}時点）。`
            : `${serviceText}で配信中です（${esc(asOf)}時点）。`
        : `「${esc(work.title)}」の配信サービスは、まだ確認できていません（${esc(asOf)}時点）。配信が決まり次第、このページに追加します。`;
    const buttons = partners.map((v, index) =>
      `<a class="cta" href="${esc(v.url)}" target="_blank" rel="sponsored noopener" data-ga-event="vod_click" data-ga-provider="${esc(v.provider)}" data-ga-work-id="${esc(id)}" data-ga-work-title="${esc(work.title)}" data-ga-page-type="work" data-ga-position="${index + 1}">${archived ? `${esc(ctaText(v.provider))} ↗` : workCtaHtml(v.provider, pending(v))}</a>`).join(' ');
    const endButtons = partners.map((v, index) =>
      `<a class="cta" href="${esc(v.url)}" target="_blank" rel="sponsored noopener" data-ga-event="vod_click" data-ga-provider="${esc(v.provider)}" data-ga-work-id="${esc(id)}" data-ga-work-title="${esc(work.title)}" data-ga-page-type="work_end" data-ga-position="${index + 1}">${archived ? `${esc(ctaText(v.provider))} ↗` : workCtaHtml(v.provider, pending(v))}</a>`).join(' ');
    const notesFor = partners.map(v => PARTNER_NOTES[v.provider]).filter(Boolean);
    const vodSection = vods.length
      ? `<h2>${archived ? `配信していたサービス（${esc(asOf)}時点）` : upcoming || (mixed && !started.length) ? '配信予定のサービス' : mixed ? '配信中・配信予定のサービス' : '配信しているサービス'}</h2>
<p>${esc(names.join('、'))}</p>
${others.length && partners.length ? `<p class="note">リンクは提携しているサービスだけに付けています。</p>` : ''}
<p class="note">見放題・レンタルの区別や配信開始日は、各サービスでご確認ください。</p>`
      : '';
    const castSection = castHtml({ id, title: work.title, past: ctx.past, cast, countOf: actor => new Set(actor.roles.map(r => r.work_id)).size, note: archived ? '名前を押すと、その声優の最新の出演作と配信先を見られます。' : '名前を押すと、その声優の今期の出演作と配信先をまとめて見られます。', pageType: 'work', countPrefix: archived ? `${seasonLabel.replace(/アニメ$/, '')} ` : '今期' });
    const costarSection = costarHtml({ id, title: work.title, related, works: data.works, heading: archived ? `このキャストが、${seasonLabel}でほかに出ていた作品` : 'このキャストが、今期ほかに出ている作品', what: `${seasonLabel}`, pageType: 'work' });

    const body = `<h1>「${esc(work.title)}」の声優・キャスト${archived ? `（${esc(seasonLabel)}）` : 'と配信先'}</h1>
<p class="lead">${lead}</p>
${buttons ? `<p class="top-cta">${buttons}</p>
${notesFor.map(note => `<p class="note">${esc(note)}</p>`).join('\n')}` : ''}
${castSection}
${ownerSection(work.title)}
${costarSection}
${prevSection({ ctx, id, work, pageType: 'work_prev' })}
${vodSection}
${notesSection(notes[work.title], work.title)}
${work.official_url ? `<p><a href="${esc(work.official_url)}" target="_blank" rel="noopener" data-ga-event="official_site_click" data-ga-work-id="${esc(id)}" data-ga-work-title="${esc(work.title)}">公式サイト ↗</a></p>` : ''}
${endButtons ? `<div class="end-cta"><p>「${esc(work.title)}」を見るなら</p>
<p>${endButtons}</p>
${notesFor.map(note => `<p class="note">${esc(note)}</p>`).join('\n')}</div>` : ''}
<h2>このページについて</h2>
<p class="note">作品とキャストはアニメ作品データベース「Annict」のAPI、配信先はAnnictの作品情報・公式サイト・配信サービスの公式ラインナップなどをもとにしています（最終更新：${esc(asOf)}）。配信状況は変わることがあります。</p>`;
    const description = archived
      ? `${castLead(work.title, cast).replace('」の', `」（${seasonLabel}）の`)}${seasonStartText(data.season)}。キャストが出ていた${seasonLabel}のほかの作品もまとめています。`
      : vods.length
        ? `${castLead(work.title, cast)}${mixed ? mixedText : `${names.slice(0, 3).join('、')}${names.length > 3 ? `など${names.length}サービス` : ''}で配信${upcoming ? '予定' : '中'}`}。キャストが出ている${seasonLabel}のほかの作品もまとめています。`
        : `${castLead(work.title, cast)}キャストが出ている${seasonLabel}のほかの作品もまとめています。配信サービスは確認中です。`;
    // 検索に出すのは運営者のひとことがある作品だけ（2026-12-13〜）。ほかの作品ページは大手の配信まとめに勝てず、
    // 検索ではほぼ押されていなかった（直近4週間で表示346・クリック2）。ページ自体は残し、サイト内と X からは見られる
    // 放送が終わったシーズンの作品ページは、残すが検索には出さない（2026-12-30 オーナー判断）
    // 来期ページのときに検索に出ていた作品が、切り替わりで消えないよう、配信先が未確認でもキャストがあれば出す
    const indexed = !archived && (vods.length > 0 || cast.length > 0) && !!ownerNoteOf(work.title);
    const html = page({ ...ctx, path: `/work/${id}/`, title: archived ? `「${work.title}」声優・キャスト一覧（${seasonLabel}）` : `「${work.title}」声優・キャスト一覧と配信先`, description, body, noindex: !indexed, jsonLd: workJsonLd({ origin: ctx.origin, id, work, cast, listName: archived ? `${seasonLabel} 声優・キャストまとめ` : `${seasonLabel} 作品一覧`, listPath: archived ? `/season/${data.season}/` : '/work/' }) });
    return { id, html, indexed };
  });
}

export function workIndexPage(ctx) {
  const { data, seasonLabel } = ctx;
  const byWork = castOf(data);
  const works = Object.entries(data.works).sort((a, b) => a[1].title.localeCompare(b[1].title, 'ja'));
  const rows = works.map(([id, work]) => {
    const vods = (work.vod_links ?? []).map(v => label(v.provider));
    return `<tr><td><a href="/work/${esc(id)}/">${esc(work.title)}</a><div class="works">${vods.length ? esc(vods.join('・')) : '配信確認中'}</div></td><td class="num">${(byWork.get(id) ?? []).length}名</td></tr>`;
  }).join('\n');
  const withVod = works.filter(([, w]) => w.vod_links?.length).length;
  const title = `${seasonLabel} 作品一覧：配信はどこで見られる？`;
  const body = `<h1>${esc(title)}</h1>
<p class="lead">${esc(seasonLabel)}のテレビアニメ${works.length}作品の、配信サービスとキャストの一覧です。配信先が確認できているのは${withVod}作品です。作品名を押すと、配信サービスとキャスト、同じ声優が出ているほかの作品を確認できます。</p>
<table>
<thead><tr><th>作品・配信サービス</th><th>キャスト</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`;
  const description = `${seasonLabel}のテレビアニメ${works.length}作品が、どの配信サービスで見られるかの一覧。キャストと、同じ声優が出ている作品も確認できます。`;
  return page({ ...ctx, path: '/work/', title, description, body });
}

// ---- 来期（data-next.json）のページ ----

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

// '2027-01-08' → '1月8日（金）'。不正な値は null
export function startLabel(date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日（${weekday}）`;
}

// まだ放送が始まっていない作品か（日本時間の今日と比べる。放送日が未登録なら false）
export function notStarted(work, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })) {
  return Boolean(startLabel(work.start_date)) && work.start_date > today;
}

// 放送開始までの日数（ブラウザーで計算する）。data-start に放送開始日を入れた要素に表示する
const COUNTDOWN_SCRIPT = `<script>
document.querySelectorAll('[data-start]').forEach(el => {
  const days = Math.ceil((Date.parse(el.dataset.start + 'T00:00:00+09:00') - Date.now()) / 864e5);
  el.textContent = days > 1 ? 'あと' + days + '日' : days === 1 ? 'あす放送開始' : days === 0 ? 'きょう放送開始' : '放送中';
});
</script>
`;
const countdown = date => (startLabel(date) ? `<span class="countdown" data-start="${esc(date)}"></span>` : '');
// /next/ の絞り込み。放送月のボタン（押した月だけ表示、選んだボタンは塗りつぶし）と、作品名・声優名・読みの検索を組み合わせる
const FIND_SCRIPT = `<script>
(() => {
  const input = document.getElementById('find'); if (!input) return;
  const norm = t => t.normalize('NFKC').toLowerCase().replace(/[\\u30a1-\\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/\\s+/g, '');
  const items = [...document.querySelectorAll('.sched>li[data-q]')].map(li => [li, norm(li.dataset.q), li.closest('.sched').dataset.m]);
  const chips = [...document.querySelectorAll('.month-jump button')];
  let month = '', t;
  const apply = () => {
    const q = norm(input.value); let hit = 0;
    for (const [li, text, m] of items) { const on = (!month || m === month) && (!q || text.includes(q)); li.hidden = !on; if (on) hit++; }
    document.querySelectorAll('.sched').forEach(ul => { const h = ul.previousElementSibling; const any = [...ul.children].some(li => !li.hidden); ul.hidden = !any; if (h?.classList.contains('month')) h.hidden = !any; });
    chips.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === month)));
    document.getElementById('find-none').hidden = hit > 0;
  };
  const pick = m => { month = m; apply(); history.replaceState(null, '', m ? '#' + m : location.pathname); };
  chips.forEach(b => b.addEventListener('click', () => pick(b.dataset.m === month ? '' : b.dataset.m)));
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 150); });
  const h = location.hash.slice(1);
  if (chips.some(b => b.dataset.m === h && h)) { month = h; apply(); }
})();
</script>
`;

// 放送日順（未定は最後、同日はタイトル順）
function byStart([, a], [, b]) {
  return (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999') || a.title.localeCompare(b.title, 'ja');
}

// 今期のデータ（data.json）の声優ごとの出演作品数
function currentCounts(data) {
  const counts = new Map();
  // サイトに載せている（配信先のある）作品だけ数える
  for (const actor of data?.voice_actors ?? []) {
    const count = new Set(actor.roles.filter(r => data.works[r.work_id]?.vod_links?.length).map(r => r.work_id)).size;
    if (count) counts.set(actor.actor_id, count);
  }
  return counts;
}

// skipIds: 今期の作品と同じIDの作品（同じタイトル）は、今期のページを優先して作らない
export function nextWorkPages(ctx, next, skipIds = new Set()) {
  const nextLabel = ctx.seasonLabelOf(next.season);
  const byWork = castOf(next);
  const counts = currentCounts(ctx.data);
  const asOf = next.updated_at.slice(0, 10);
  return Object.entries(next.works).filter(([id]) => !skipIds.has(id)).map(([id, work]) => {
    const cast = byWork.get(id) ?? [];
    const date = startLabel(work.start_date);
    const year = work.start_date?.slice(0, 4);
    const shared = new Map();
    for (const { actor } of cast) {
      for (const role of actor.roles) {
        if (role.work_id === id) continue;
        if (!shared.has(role.work_id)) shared.set(role.work_id, new Set());
        shared.get(role.work_id).add(actor.name);
      }
    }
    const related = [...shared.entries()]
      .sort((a, b) => b[1].size - a[1].size || next.works[a[0]].title.localeCompare(next.works[b[0]].title, 'ja'))
      .slice(0, 10);
    const lead = date
      ? `「${esc(work.title)}」は、${esc(year)}年${esc(date)}から放送開始予定です。${countdown(work.start_date)}`
      : `「${esc(work.title)}」は${esc(nextLabel)}として放送予定です。放送日はまだ確認できていません。`;
    const castSection = castHtml({ id, title: work.title, past: ctx.past, cast, countOf: actor => counts.get(actor.actor_id), note: `名前を押すと、その声優の今期（${ctx.seasonLabel}）の出演作と来期の出演予定をまとめて見られます。`, pageType: 'next_work' });
    const costarSection = costarHtml({ id, title: work.title, related, works: next.works, heading: 'このキャストが、来期ほかに出る作品', what: `${nextLabel}`, pageType: 'next_work' });
    const body = `<h1>「${esc(work.title)}」の声優・キャストと放送日（${esc(nextLabel)}）</h1>
<p class="lead">${lead}</p>
${castSection}
${ownerSection(work.title)}
${costarSection}
${prevSection({ ctx, id, work, pageType: 'next_work_prev' })}
<h2>配信</h2>
<p>配信サービスは発表待ちです。発表され次第、このページに追加します。</p>
${notesSection(ctx.notes?.[work.title], work.title)}
${work.official_url ? `<p><a href="${esc(work.official_url)}" target="_blank" rel="noopener" data-ga-event="official_site_click" data-ga-work-id="${esc(id)}" data-ga-work-title="${esc(work.title)}">公式サイト ↗</a></p>` : ''}
<p><a href="/next/">${esc(nextLabel)}の放送日一覧へ</a></p>
<h2>このページについて</h2>
<p class="note">作品・キャスト・放送日はアニメ作品データベース「Annict」のAPIなどをもとにしています（最終更新：${esc(asOf)}）。放送前の情報のため、変更されることがあります。</p>`;
    const description = `${castLead(`${work.title}`, cast).replace('」の', `」（${nextLabel}）の`)}${date ? `${date}放送開始` : '放送日は未定'}です。同じ声優が来期に出るほかの作品もまとめています。`;
    // 検索に出すのは、キャストが発表済みで運営者のひとことがある作品だけ（2026-12-13〜。今期の作品ページと同じ考え方）
    const indexed = cast.length > 0 && !!ownerNoteOf(work.title);
    const html = page({ ...ctx, path: `/work/${id}/`, title: `「${work.title}」声優・キャスト一覧と放送日（${nextLabel}）`, description, body, noindex: !indexed, extraScript: COUNTDOWN_SCRIPT, jsonLd: workJsonLd({ origin: ctx.origin, id, work, cast, listName: `${nextLabel} 放送日とキャスト`, listPath: '/next/' }) });
    return { id, html, indexed };
  });
}

// 最近発表されたキャスト（data/next-cast-log.json。毎週の更新で増えた分）
// 最近加わったキャスト。直近の更新分を目立つ枠で（有名な声優＝今期・来期の出演が多い順に3人）、残りと過去14日分は「すべて見る」で開く
function newCastSection(next, castLog, data, days = 14) {
  if (!castLog?.entries?.length || castLog.season !== next.season) return '';
  const latest = castLog.entries.reduce((max, e) => (e.date > max ? e.date : max), '');
  const from = new Date(Date.parse(latest) - days * 864e5).toISOString().slice(0, 10);
  const recent = castLog.entries.filter(e => e.date > from && next.works[e.work_id]);
  if (!recent.length) return '';
  const workCount = new Map();
  for (const d of [data, next]) for (const a of d?.voice_actors ?? []) workCount.set(a.actor_id, (workCount.get(a.actor_id) ?? 0) + new Set(a.roles.map(r => r.work_id)).size);
  const newest = recent.filter(e => e.date === latest);
  const seen = new Set();
  const picks = [...newest].sort((a, b) => (workCount.get(b.actor_id) ?? 0) - (workCount.get(a.actor_id) ?? 0))
    .filter(e => !seen.has(e.actor_id) && seen.add(e.actor_id)).slice(0, 3);
  const [, lm, ld] = latest.split('-').map(Number);
  const byDate = new Map();
  for (const e of recent) {
    if (!byDate.has(e.date)) byDate.set(e.date, new Map());
    const works = byDate.get(e.date);
    if (!works.has(e.work_id)) works.set(e.work_id, []);
    works.get(e.work_id).push(e);
  }
  const blocks = [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, works]) => {
    const [, m, d] = date.split('-').map(Number);
    const items = [...works.entries()].map(([workId, entries]) =>
      `<li><a href="/work/${esc(workId)}/">${esc(next.works[workId].title)}</a>：${entries.slice(0, 8).map(e => `${esc(e.character)}（<a href="/va/${toPageId(e.actor_id)}/">${esc(e.name)}</a>）`).join('、')}${entries.length > 8 ? ` ほか${entries.length - 8}名` : ''}</li>`).join('\n');
    return `<h3>${m}月${d}日の更新で追加</h3>\n<ul>\n${items}\n</ul>`;
  }).join('\n');
  return `<section class="newcast" aria-labelledby="newcast-h">
<h2 id="newcast-h">新しく加わったキャスト<small>${lm}/${ld}更新・${newest.length}人</small></h2>
<ul class="newcast-top">
${picks.map((e, i) => `<li><a href="/va/${toPageId(e.actor_id)}/" data-ga-event="cast_click" data-ga-work-id="${esc(e.work_id)}" data-ga-actor-id="${esc(e.actor_id)}" data-ga-position="${i + 1}" data-ga-page-type="next_newcast"><b>${esc(e.name)}</b>　${esc(e.character)}${/ナレーション$/.test(e.character) ? '' : ' 役'}</a><span>${esc(next.works[e.work_id].title)}</span></li>`).join('\n')}
</ul>
<details><summary>すべて見る（直近${days}日分）</summary>
${blocks}
</details>
</section>`;
}

export function nextIndexPage(ctx, next, castLog = null) {
  if (!next) {
    return page({ ...ctx, path: '/next/', title: '来期アニメの放送日とキャスト', noindex: true,
      description: '来期のアニメの放送日とキャストは、発表され次第このページにまとめます。',
      body: '<h1>来期アニメの放送日とキャスト</h1>\n<p class="lead">来期のアニメの情報は準備中です。キャストが発表され次第、このページにまとめます。</p>' });
  }
  const nextLabel = ctx.seasonLabelOf(next.season);
  const byWork = castOf(next);
  const works = Object.entries(next.works).sort(byStart);
  // シーズンの変わり目に「冬アニメを見に来た人」が迷わないよう、一番上に今期への案内を置く
  const toCurrent = ctx.data?.season ? `<a class="go-card yellow to-cur" href="/season/${esc(ctx.data.season)}/" data-ga-event="special_click" data-ga-target="current_season" data-ga-page-type="next"><small>今期のアニメはこちら</small><b>${esc(ctx.seasonLabel)}の放送日とキャストを見る</b><i aria-hidden="true">→</i></a>` : '';
  const dated = works.filter(([, w]) => startLabel(w.start_date)).length;
  // 来期の出演が多い声優（声優ページへの入口）
  const busy = next.voice_actors
    .map(actor => ({ actor, n: new Set(actor.roles.map(r => r.work_id)).size }))
    .filter(x => x.n >= 2)
    .sort((x, y) => y.n - x.n || x.actor.reading.localeCompare(y.actor.reading, 'ja'))
    .slice(0, 8);
  const busyHtml = busy.length ? `<div class="busy-h"><h2>来期の出演が多い声優</h2><a href="/next/ranking/" data-ga-event="special_click" data-ga-target="next_ranking" data-ga-page-type="next">ランキング →</a></div>
<div class="chips-va row">${busy.map(({ actor, n }, i) => `<a href="/va/${toPageId(actor.actor_id)}/" data-ga-event="ranking_click" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-position="${i + 1}" data-ga-page-type="next_busy">${esc(actor.name)}<em>${n}作品</em></a>`).join('')}</div>` : '';
  const item = ([id, work]) => {
    const cast = byWork.get(id) ?? [];
    const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(work.start_date ?? '');
    const date = startLabel(work.start_date);
    const prev = ctx.prevSeasons?.[work.title] && ctx.partnerLinks?.[ctx.prevSeasons[work.title].provider];
    const names = cast.slice(0, 4).map(({ actor }, i) => `<a href="/va/${toPageId(actor.actor_id)}/" data-ga-event="cast_click" data-ga-work-id="${esc(id)}" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-position="${i + 1}" data-ga-page-type="next_index">${esc(actor.name)}</a>`);
    // タイトルプレート（ジャンルの色・柄と作品名）。AI の下書きのキャッチコピーは出さない（2026-12-01）
    const thumb = miniPlate(work.title, `/work/${id}/`);
    // 絞り込み用：作品名と全キャストの名前・読み
    const q = [work.title, ...cast.map(({ actor }) => `${actor.name} ${actor.reading ?? ''}`)].join(' ');
    return `<li data-q="${esc(q)}">${thumb}<div><span class="sched-day">${date ? `${Number(match[1])}/${Number(match[2])}${esc(date.slice(-3))}${countdown(work.start_date)}` : '放送日未定'}</span>${genreChip(work.title)}<a class="sched-title" href="/work/${esc(id)}/">${esc(work.title)}</a><div class="sched-cast">${cast.length ? `${names.join('、')}${cast.length > 4 ? ` ほか${cast.length - 4}名` : ''}` : 'キャスト未発表'}</div>${prev ? `<a class="sched-chip" href="/work/${esc(id)}/#prev-h">前のシーズンはPrime Videoで</a>` : ''}</div></li>`;
  };
  const groups = new Map();
  for (const entry of works) {
    const m = /^\d{4}-(\d{2})/.exec(entry[1].start_date ?? '');
    const key = m && startLabel(entry[1].start_date) ? `${Number(m[1])}月から放送` : '放送日未定';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  const monthId = key => (/^(\d+)月/.exec(key)?.[1] ? `m${/^(\d+)月/.exec(key)[1]}` : 'mtbd');
  const jump = `<div class="month-jump" role="group" aria-label="放送月で絞り込み"><button type="button" data-m="" aria-pressed="true">すべて（${works.length}）</button>${[...groups.entries()].map(([key, list]) => `<button type="button" data-m="${monthId(key)}" aria-pressed="false">${esc(key.replace('から放送', '').replace('放送日', ''))}（${list.length}）</button>`).join('')}</div>`;
  const schedule = [...groups.entries()].map(([key, list]) => `<h3 class="month" id="${monthId(key)}">${esc(key)}（${list.length}作品）</h3>
<ul class="sched" data-m="${monthId(key)}">
${list.map(item).join('\n')}
</ul>`).join('\n');
  const title = `${nextLabel} 声優・キャスト一覧と放送日`;
  const first = works.find(([, w]) => startLabel(w.start_date));
  const body = `${toCurrent}
<h1>${esc(title)}</h1>
<p class="lead">${works.length ? `${works.length}作品を初回放送日の順に。声優の名前を押すと、その声優の出演作を見られます。` : `${esc(nextLabel)}の情報は準備中です。発表され次第、このページにまとめます。`}</p>
${newCastSection(next, castLog, ctx.data)}
${busyHtml}
<div class="busy-h" id="list-h"><h2>初回放送日の一覧</h2><span class="note">${dated}作品の放送日が確定</span></div>
<label class="find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="find" type="search" placeholder="作品名・声優名で絞り込み" autocomplete="off" enterkeyhint="search" aria-label="作品名・声優名で絞り込み"></label>
${jump}
<p class="note" id="find-none" hidden>見つかりませんでした。ひらがなや、名前の一部でも探せます。</p>
${schedule}
<p class="note">放送日が確認できているのは${dated}作品です。放送前の情報のため、変更されることがあります（最終更新：${esc(next.updated_at.slice(0, 10))}）。声優名での検索は<a href="/">トップ</a>から。</p>`;
  const description = `${nextLabel}の${works.length}作品を放送開始日の順にまとめた一覧。${first ? `最初の放送は${startLabel(first[1].start_date)}の「${first[1].title}」。` : ''}キャストと、声優ごとの来期の出演予定も確認できます。`;
  return page({ ...ctx, path: '/next/', title, description, body, slim: true, noindex: !works.length, extraScript: COUNTDOWN_SCRIPT + FIND_SCRIPT });
}

// ---- 特集：今期よく共演している声優コンビ ----
export function costarPairsPage(ctx) {
  const { data, seasonLabel } = ctx;
  const MIN = 3;
  const SHOWN = 5; // 最初に見せる組数（残りは畳む）
  // 作品ごとに、声優と役名
  const byWork = new Map();
  for (const actor of data.voice_actors) {
    for (const role of actor.roles) {
      if (!byWork.has(role.work_id)) byWork.set(role.work_id, new Map());
      const cast = byWork.get(role.work_id);
      if (!cast.has(actor.actor_id)) cast.set(actor.actor_id, { actor, roles: [] });
      cast.get(actor.actor_id).roles.push(role.character_name);
    }
  }
  const pairs = new Map();
  for (const [workId, cast] of byWork) {
    const ids = [...cast.keys()].sort();
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}|${ids[j]}`;
        if (!pairs.has(key)) pairs.set(key, { a: cast.get(ids[i]).actor, b: cast.get(ids[j]).actor, works: [] });
        pairs.get(key).works.push({ workId, ra: cast.get(ids[i]).roles, rb: cast.get(ids[j]).roles });
      }
    }
  }
  const list = [...pairs.values()].filter(p => p.works.length >= MIN)
    .sort((x, y) => y.works.length - x.works.length || x.a.reading.localeCompare(y.a.reading, 'ja') || x.b.reading.localeCompare(y.b.reading, 'ja'));
  const actorLink = (actor, index, side) => `<a href="/va/${toPageId(actor.actor_id)}/" data-ga-event="ranking_click" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-position="${index + 1}" data-ga-page-type="costar_pair_${side}">${esc(actor.name)}</a>`;
  const card = (p, index) => `<li><div class="pair-h"><span class="pair-names">${actorLink(p.a, index, 'a')}<i>×</i>${actorLink(p.b, index, 'b')}</span><span class="pair-n">${p.works.length}作品で共演</span></div>
<ul class="pair-works">${p.works.map(w => `<li><a href="/work/${esc(w.workId)}/">${esc(data.works[w.workId]?.title ?? '')}</a> <span>${esc(p.a.name)}：${esc(w.ra.join('／'))}、${esc(p.b.name)}：${esc(w.rb.join('／'))}</span></li>`).join('')}</ul></li>`;
  const most = list[0];
  const title = `${seasonLabel} よく共演している声優コンビ`;
  const description = `${seasonLabel}のテレビアニメで、${MIN}作品以上で共演している声優の組み合わせ${list.length}組をまとめました。${most ? `最多は${most.a.name}さんと${most.b.name}さんの${most.works.length}作品。` : ''}共演作と役名も確認できます。`;
  const body = `<h1>${esc(title)}</h1>
<p class="lead">${MIN}作品以上で共演している${list.length}組を、共演の多い順に並べました。名前を押すとその声優の出演作へ。</p>
${list.length ? `<ol class="pair top">
${list.slice(0, SHOWN).map(card).join('\n')}
</ol>
${list.length > SHOWN ? `<details><summary>6位以降の${list.length - SHOWN}組を見る</summary>
<ol class="pair" start="${SHOWN + 1}">
${list.slice(SHOWN).map((p, i) => card(p, i + SHOWN)).join('\n')}
</ol>
</details>` : ''}` : '<p>今期はまだ、3作品以上で共演している組み合わせがありません。</p>'}
<h2>集計について</h2>
<p class="note">掲載している${esc(seasonLabel)}のテレビアニメ${Object.keys(data.works).length}作品のキャストから、同じ作品に出ている声優の組み合わせを数えました（劇場版などもデータにあれば含みます）。役名はアニメ作品データベース「Annict」の登録にもとづきます（最終更新：${esc(data.updated_at.slice(0, 10))}）。放送開始後にキャストが追加される作品もあるため、数は変わることがあります。</p>`;
  return page({ ...ctx, path: '/costar/', title, description, body, slim: true });
}

// ---- 特集：続編ガイド（前のシーズンを見られる場所）----
export function sequelGuidePage(ctx, next) {
  const { data, seasonLabel } = ctx;
  const nextLabel = next ? ctx.seasonLabelOf(next.season) : '';
  const idOf = new Map();
  for (const [id, w] of Object.entries(next?.works ?? {})) idOf.set(w.title, { id, work: w, when: 'next' });
  for (const [id, w] of Object.entries(data.works)) idOf.set(w.title, { id, work: w, when: 'current' });
  const items = Object.entries(ctx.prevSeasons ?? {})
    .map(([title, entry]) => ({ title, entry, ...(idOf.get(title) ?? {}) }))
    .filter(x => x.id && ctx.partnerLinks?.[x.entry.provider]);
  // 出演している主な声優（「この人が出ているなら前の期も見てみよう」のきっかけに）
  const castCur = castOf(data), castNext = next ? castOf(next) : new Map();
  // カード：上段に「いつから・あと何日」と続編の作品名・主なキャスト、下段（緑の枠）に「その前に見ておく」シーズンと見られる場所
  const card = (x, index) => {
    const url = ctx.partnerLinks[x.entry.provider];
    const before = SHOW_AI_NOTES ? ctx.notes?.[x.title]?.before : null;
    const date = startLabel(x.work.start_date);
    const cast = ((x.when === 'next' ? castNext : castCur).get(x.id) ?? []).slice(0, 3);
    const when = date && (x.when === 'next' || notStarted(x.work)) ? `<span class="seq-when">${esc(date)}から放送${countdown(x.work.start_date)}</span>` : '<span class="seq-when">放送中</span>';
    return `<li><div class="seq-head">${miniPlate(x.title, `/work/${x.id}/`, x.entry.series)}<div>${when}<div class="seq-title"><a href="/work/${esc(x.id)}/">${esc(x.title)}</a></div>
${cast.length ? `<p class="seq-cast">出演：${cast.map(({ actor, roles }) => `<a href="/va/${toPageId(actor.actor_id)}/" data-ga-event="cast_click" data-ga-work-id="${esc(x.id)}" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-page-type="sequel_guide">${esc(actor.name)}</a>（${esc(roles[0])}）`).join('、')}</p>` : ''}</div></div>
<div class="seq-prev"><small>その前に見ておく</small><b>${esc(x.entry.series)}の${esc(x.entry.label)}</b><span>${esc(label(x.entry.provider))}なら、プライム会員は追加料金なしで見られます（${esc(x.entry.checked)}時点）</span>
${before ? `<span>${esc(before)}</span>` : ''}<a class="cta seq-cta" href="${esc(url)}" target="_blank" rel="sponsored noopener" data-ga-event="vod_click" data-ga-provider="${esc(x.entry.provider)}" data-ga-work-id="${esc(x.id)}" data-ga-work-title="${esc(x.title)}" data-ga-page-type="sequel_guide" data-ga-position="${index + 1}">${esc(ctaText(x.entry.provider))} ↗</a></div></li>`;
  };
  const current = items.filter(x => x.when === 'current').sort((a, b) => a.title.localeCompare(b.title, 'ja'));
  const upcoming = items.filter(x => x.when === 'next').sort((a, b) => (a.work.start_date ?? '9999').localeCompare(b.work.start_date ?? '9999') || a.title.localeCompare(b.title, 'ja'));
  const providers = [...new Set(items.map(x => x.entry.provider))];
  const note = providers.map(p => PARTNER_NOTES[p]).filter(Boolean);
  const title = `続編アニメの前に見ておきたい作品と見られる場所（${seasonLabel}${nextLabel ? `・${nextLabel}` : ''}）`;
  const description = `${seasonLabel}${nextLabel ? `と${nextLabel}` : ''}の続編アニメ${items.length}作品について、前に見ておきたいシーズンと、追加料金なしで見られる配信サービスをまとめました。`;
  let n = 0;
  const body = `<h1>続編アニメの前に見ておきたい作品</h1>
<p class="h1-sub">${esc(seasonLabel)}${nextLabel ? `・${esc(nextLabel)}` : ''}</p>
<p class="lead">2期・3期から見る前に。続編${items.length}作品の「前のシーズン」と、見られる場所をまとめました。</p>
${note.map(t => `<p class="note">${esc(t)}</p>`).join('\n')}
${upcoming.length ? `<h2>${esc(nextLabel)}の続編</h2>
<ol class="seq">
${upcoming.map(x => card(x, n++)).join('\n')}
</ol>` : ''}
${current.length ? `<h2>${esc(seasonLabel)}の続編</h2>
<ol class="seq">
${current.map(x => card(x, n++)).join('\n')}
</ol>` : ''}
<h2>このページについて</h2>
<p class="note">前のシーズンが、各サービスの作品ページで追加料金なしで見られる（第1話だけ・数話だけのお試しではない）ことを確かめた作品だけを載せています。確かめた日付は各作品に書いています。配信状況は変わることがあるので、最新の情報は各サービスで確認してください。</p>`;
  return page({ ...ctx, path: '/sequel/', title, description, body, slim: true, extraScript: COUNTDOWN_SCRIPT });
}

// ---- 運営者の期待度TOP5（/top5/）----
// 順位とひとことは data/top5.json（運営者本人の言葉）。上位5作品だけ順位を付け、残りは順位なしで畳む
const TOP5_STYLE = `<style>
main.t5{padding-top:0}
.page-hero{margin:0 -24px;padding:16px 24px 20px;background:#141414;color:#fff}.page-hero .note{margin:0;color:#fff;font-size:12px}
.t5 .page-hero h1{margin:8px 0 0;font-size:28px;font-weight:900;line-height:1.3}.t5 .page-hero h1 b{display:block;color:#ffd93b;font-size:54px;line-height:1.1}
.t5 .page-hero p:last-child{margin:6px 0 0;font-size:14px;line-height:1.7}
.t5-list{list-style:none;margin:0;padding:0}.t5-list>li{padding:18px 0 14px;border-bottom:2px solid #141414}
.t5-h{display:flex;align-items:baseline;gap:10px}.t5-no{flex:none;color:#141414;font-size:40px;font-weight:900;line-height:1}.t5-no small{font-size:16px}
.t5 .t5-h h2{flex:1;min-width:0;margin:0;font-size:23px;font-weight:900;line-height:1.35}.t5-h h2 a{color:#141414;text-decoration:none}
.t5-va{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:9px 0}.t5-va a{padding:7px 12px;border-radius:12px;background:#fff3b0;color:#141414;line-height:1.4;text-decoration:none}.t5-va small{display:block;color:#4d4630;font-size:12px}.t5-va b{font-size:15px}
.t5-say{margin:0 0 9px;font-size:15px;line-height:1.7}.t5-say b,.t5-more li p b{color:#141414}
.t5-go{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;color:#4d4630;font-size:13px}.t5-go a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;background:#141414;color:#fff;font-weight:900;text-decoration:none}
.t5-more{margin:22px 0 16px}.t5-more>summary{display:flex;align-items:center;justify-content:space-between;min-height:60px;padding:0 18px;border-radius:14px;background:#141414;color:#fff;font-size:16px;font-weight:900;list-style:none}.t5-more>summary::-webkit-details-marker{display:none}.t5-more>summary::after{content:'＋';font-size:20px}.t5-more[open]>summary::after{content:'−'}
.t5-more ul{list-style:none;margin:0;padding:0}.t5-more li{padding:6px 0 14px;border-bottom:1px solid #141414}.t5-more li a{display:block;padding:10px 0 4px;color:#141414;font-size:15px;font-weight:800;line-height:1.5;text-decoration:none}.t5-more li p{margin:0;font-size:14px;line-height:1.7}
.t5 a:focus-visible,.t5 summary:focus-visible{outline:3px solid #ffd93b;outline-offset:2px}
</style>`;
export function top5Page(ctx, top5) {
  const { data, partnerLinks, partnerServices } = ctx;
  const byWork = castOf(data);
  const idOf = new Map(Object.entries(data.works).map(([id, w]) => [w.title, id]));
  const find = item => {
    const id = idOf.get(item.title);
    if (!id) throw new Error(`data/top5.json の作品名が data.json にありません: ${item.title}`);
    return { ...item, id, name: item.name ?? item.title, work: data.works[id] };
  };
  const short = date => { const [, m, d] = date.split('-').map(Number); return `${m}月${d}日から`; };
  const say = text => `<b>ゆすら</b>「${esc(text)}」`;
  const ranking = top5.ranking.map(find);
  const others = top5.others.map(find);
  const card = (x, i) => {
    const cast = (byWork.get(x.id) ?? []);
    // 役名は、完全一致を先に、なければ「サンラク／陽務楽郎」のような別名つきを探す（「黒木」で「黒木の妹」を拾わないように）
    const pickRole = role => cast.flatMap(c => c.roles.map(r => ({ actor: c.actor, role: String(r) }))).find(c => c.role === role || c.role.split('／')[0] === role);
    const shown = x.cast.map(pickRole).filter(Boolean);
    const provider = partnerServices.find(p => partnerLinks[p] && x.work.vod_links.some(v => v.provider === p));
    const vod = provider && x.work.vod_links.find(v => v.provider === provider);
    // 配信が放送より遅く始まるサービスは、ボタンに開始日を書く
    const late = vod?.start_date && vod.start_date !== x.work.start_date ? `（${short(vod.start_date)}）` : '';
    return `<li><div class="t5-h"><span class="t5-no">${i + 1}<small>位</small></span><h2><a href="/work/${esc(x.id)}/" data-ga-event="feature_click" data-ga-work-id="${esc(x.id)}" data-ga-work-title="${esc(x.title)}" data-ga-position="${i + 1}" data-ga-page-type="top5">${esc(x.name)} ›</a></h2></div>
<div class="t5-va">${shown.map(({ actor, role }) => `<a href="/va/${toPageId(actor.actor_id)}/" data-ga-event="cast_click" data-ga-work-id="${esc(x.id)}" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-page-type="top5"><small>${esc(String(role).split('／')[0])}</small><b>${esc(actor.name)} ›</b></a>`).join('')}</div>
<p class="t5-say">${say(x.comment)}</p>
<div class="t5-go">${vod ? `<a href="${esc(partnerLinks[provider])}" target="_blank" rel="sponsored noopener" data-ga-event="vod_click" data-ga-provider="${esc(provider)}" data-ga-work-id="${esc(x.id)}" data-ga-work-title="${esc(x.title)}" data-ga-page-type="top5" data-ga-position="${i + 1}">${esc(label(provider))}で見る${late}</a>` : ''}${x.work.start_date ? `<span>${short(x.work.start_date)}</span>` : ''}</div></li>`;
  };
  const title = `勝手に${top5.label}期待度TOP5（${ctx.seasonLabel}）`;
  const description = `運営者ゆすらが選んだ、${ctx.seasonLabel}の期待度TOP5。まずは1話を見てみたい${ranking.length + others.length}作品を、ひとことと声優つきで紹介します。`;
  const hero = `<h1>勝手に${esc(top5.label)}期待度<b>TOP5</b></h1>
<p>運営者ゆすらの個人的な順位です。推しの声優から、ほかの出演作も探せます。</p>`;
  const body = `${TOP5_STYLE}<ol class="t5-list">
${ranking.map(card).join('\n')}
</ol>
<details class="t5-more"><summary>ほかの${others.length}作品も見る</summary>
<h2>その他、気になる作品</h2>
<ul>
${others.map((x, i) => `<li><a href="/work/${esc(x.id)}/" data-ga-event="feature_click" data-ga-work-id="${esc(x.id)}" data-ga-work-title="${esc(x.title)}" data-ga-position="${ranking.length + i + 1}" data-ga-page-type="top5">${esc(x.name)} ›</a><p>${say(x.comment)}</p></li>`).join('\n')}
</ul></details>
<p class="note">順位とひとことは、${esc(top5.date)}時点の運営者の感想です。日付は、先行配信も含めていちばん早く見られる日です。</p>`;
  return page({ ...ctx, path: '/top5/', title, description, hero, body, slim: true, mainClass: 't5' });
}

// ---- シーズンのまとめ（/season/<シーズン>/）----
// 放送中も終わったあとも同じ URL で残す。「今期」などの時間で変わる言い方は使わない。
export function seasonPage(ctx) {
  const { data, seasonLabel } = ctx;
  const archived = Boolean(ctx.archived);
  const byWork = castOf(data);
  const asOf = data.updated_at.slice(0, 10);
  // 今期は初回放送日の順（来期ページから引き継ぐ見方）、終わったシーズンは作品名の順
  const works = Object.entries(data.works).sort(archived ? (a, b) => a[1].title.localeCompare(b[1].title, 'ja') : byStart);
  const counts = data.voice_actors
    .map(actor => ({ actor, n: new Set(actor.roles.map(r => r.work_id)).size }))
    .filter(x => x.n > 0)
    .sort((a, b) => b.n - a.n || a.actor.reading.localeCompare(b.actor.reading, 'ja'));
  const top = counts.slice(0, 10);
  const workItem = ([id, work]) => {
    const cast = byWork.get(id) ?? [];
    const date = archived ? null : startLabel(work.start_date);
    return `<li>${date ? `<span class="sched-day">${esc(date)}${countdown(work.start_date)}</span>` : ''}<a class="sched-title" href="/work/${esc(id)}/">${esc(work.title)}</a><div class="sched-cast">${cast.length ? `${esc(castPairs(cast, 3))}${cast.length > 3 ? ` ほか${cast.length - 3}名` : ''}` : 'キャスト未発表'}</div></li>`;
  };
  const title = archived ? `${seasonLabel} 声優・キャストまとめ（全${works.length}作品）` : `${seasonLabel} 放送日と声優・キャスト一覧（全${works.length}作品）`;
  const description = `${seasonLabel}（${seasonStartText(data.season)}）のテレビアニメ${works.length}作品の声優・キャストをまとめました。${top[0] ? `出演作がいちばん多かったのは${top[0].actor.name}さん（${top[0].n}作品）。` : ''}`;
  const body = `<h1>${esc(title)}</h1>
<p class="lead">${esc(seasonLabel)}（${esc(seasonStartText(data.season))}）のテレビアニメ${works.length}作品の主な声優・キャストをまとめました。作品名を押すと、全キャストと配信先${archived ? `（${esc(asOf)}時点）` : ''}を見られます。</p>
<h2>出演作の多い声優</h2>
<div class="chips-va">${top.map(({ actor, n }, i) => `<a href="/va/${toPageId(actor.actor_id)}/" data-ga-event="ranking_click" data-ga-actor-id="${esc(actor.actor_id)}" data-ga-position="${i + 1}" data-ga-page-type="season">${esc(actor.name)}<em>${n}作品</em></a>`).join('')}</div>
<h2>作品とキャスト（${works.length}作品）</h2>
<ul class="sched season-list">
${works.map(workItem).join('\n')}
</ul>
<h2>このページについて</h2>
<p class="note">作品とキャストはアニメ作品データベース「Annict」のAPIをもとにしています（${archived ? '最終確認' : '最終更新'}：${esc(asOf)}）。キャストは主な3名を、データの登録順（主役級を先にしたもの）で載せています。</p>`;
  // 終わったシーズンのまとめは、残すが検索には出さない（2026-12-30 オーナー判断）
  return page({ ...ctx, path: `/season/${data.season}/`, title, description, body, noindex: archived, extraScript: archived ? '' : COUNTDOWN_SCRIPT });
}

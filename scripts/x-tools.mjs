// X 運用ツール（/tools/x/）。オーナー専用のページで、検索には出さず、GA4 でも計測しない。
// - 引用ポストの文面メーカー：公式ポストの作品と声優を選ぶと、一言目＋役名入りの本文＋リンクができる
// - 週のデータポスト：サイトのデータから文面と画像（canvas）を作る
// 画像はブラウザーで描くので、ビルドにブラウザーやフォントは要らない。

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 声優ページと同じ数え方：配信先のある作品だけ数える
function vodWorkIds(data, actor) {
  return [...new Set(actor.roles.filter(r => data.works[r.work_id]?.vod_links?.length).map(r => r.work_id))];
}

export function xToolsPayload({ data, next, castLog, seasonLabel, nextLabel, past, ownerNoteOf }) {
  // 作品の一覧（今期＋来期）。文面メーカーで「どの作品の公式ポストか」を選ぶのに使う
  const W = [];
  const widx = new Map();
  const addWork = (id, work, isNext) => {
    if (widx.has(id)) return;
    widx.set(id, W.length);
    // o: 運営者のひとことがある作品（＝運営者が見ている・見る予定の作品。返信する相手を探す対象）
    W.push({ id, t: work.title, x: isNext ? 1 : 0, v: work.vod_links?.length ? 1 : 0, ...(ownerNoteOf?.(work.title) ? { o: 1 } : {}) });
  };
  for (const [id, work] of Object.entries(data.works)) addWork(id, work, false);
  for (const [id, work] of Object.entries(next?.works ?? {})) addWork(id, work, true);

  // 声優：今期の出演作数（声優ページと同じ数え方）、役（作品の番号と役名）、来期の役、主な過去作
  const actors = new Map();
  const ensure = actor => {
    if (!actors.has(actor.actor_id)) {
      actors.set(actor.actor_id, {
        id: actor.actor_id.slice(2), name: actor.name, reading: actor.reading ?? '', n: 0, r: [], next: [],
        p: (past?.(actor.actor_id) ?? []).slice(0, 3).map(w => [w.title, w.character || '']),
      });
    }
    return actors.get(actor.actor_id);
  };
  for (const actor of data.voice_actors) {
    const entry = ensure(actor);
    entry.n = vodWorkIds(data, actor).length;
    for (const role of actor.roles) if (widx.has(role.work_id)) entry.r.push([widx.get(role.work_id), role.character_name]);
  }
  for (const actor of next?.voice_actors ?? []) {
    const entry = ensure(actor);
    for (const role of actor.roles) {
      const work = next.works[role.work_id];
      if (!work) continue;
      entry.next.push({ t: work.title, c: role.character_name, w: role.work_id });
      entry.r.push([widx.get(role.work_id), role.character_name]);
    }
  }
  // 来期の役は作品ごとに1つにまとめる（1作品で複数の役があっても「来期N作品」を正しく数えるため）
  for (const a of actors.values()) {
    const by = new Map();
    for (const x of a.next) { if (by.has(x.w)) by.get(x.w).c += '、' + x.c; else by.set(x.w, { ...x }); }
    a.next = [...by.values()];
  }
  const counts = new Map([...actors].map(([key, a]) => [key, a.n]));

  // 来期の作品ごとに、キャストの今期の出演作数（キャストの今期の出演が多い作品から）
  const nextWorks = Object.entries(next?.works ?? {}).map(([id, work]) => {
    const cast = [];
    for (const actor of next.voice_actors) {
      for (const role of actor.roles) {
        if (role.work_id === id) cast.push({ name: actor.name, c: role.character_name, n: counts.get(actor.actor_id) ?? 0 });
      }
    }
    cast.sort((a, b) => b.n - a.n);
    return { id, t: work.title, d: work.start_date ?? null, cast, sum: cast.reduce((s, x) => s + x.n, 0) };
  });
  const castWorks = nextWorks.filter(w => w.cast.filter(x => x.n > 0).length >= 2).sort((a, b) => b.sum - a.sum).slice(0, 8)
    .map(({ id, t, cast }) => ({ id, t, cast: cast.filter(x => x.n > 0).slice(0, 6) }));
  const nextAll = nextWorks.map(({ id, t, d }) => ({ id, t, d })).sort((a, b) => (a.d || '9').localeCompare(b.d || '9') || a.t.localeCompare(b.t, 'ja'));
  const schedule = nextWorks.filter(w => w.d).sort((a, b) => a.d.localeCompare(b.d) || a.t.localeCompare(b.t, 'ja')).map(({ id, t, d }) => ({ id, t, d }));

  // 同数は同順位（1, 2, 2, 2, 5…）。10人目で切り、同数の残りがいることはカードに書く
  const ranked = [...actors.values()].filter(a => a.n > 0).sort((a, b) => b.n - a.n || a.reading.localeCompare(b.reading, 'ja'));
  const top = ranked.slice(0, 10).map(({ id, name, n }) => ({ id, name, n, rank: 1 + ranked.filter(x => x.n > n).length }));

  const newCast = castLog?.season === next?.season ? (castLog?.entries ?? []).filter(e => next.works[e.work_id])
    .map(e => ({ date: e.date, w: e.work_id, t: next.works[e.work_id].title, c: e.character, name: e.name, id: e.actor_id.slice(2) })) : [];

  return {
    seasonLabel, nextLabel, updated: data.updated_at?.slice(0, 10),
    W, actors: [...actors.values()], top, castWorks, schedule, nextAll, newCast,
  };
}

export function xToolsPage(ctx) {
  const payload = JSON.stringify(xToolsPayload(ctx)).replace(/</g, '\\u003c');
  const origin = ctx.origin;
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>X 運用ツール｜ANIME CAST NOW</title>
<link rel="icon" type="image/png" sizes="48x48" href="/assets/favicon-48.png">
<style>
:root{--navy:#141414;--ac:#141414;--bg:#ffd93b;--ln:#141414;--sub:#4d4630}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--navy);font-family:system-ui,-apple-system,'Hiragino Sans','Noto Sans JP',sans-serif;line-height:1.6}
main{max-width:720px;margin:0 auto;padding:16px 16px 60px}
h1{font-size:20px;margin:8px 0 2px}h2{font-size:17px;margin:28px 0 6px;padding-top:14px;border-top:2px solid var(--ln)}h3{font-size:15px;margin:18px 0 6px}
.sub{color:var(--sub);font-size:13px;margin:0 0 8px}
.box{background:#fff;border:1px solid var(--ln);border-radius:14px;padding:14px;margin:10px 0}
input[type=search],input[type=url],input[type=text],textarea{width:100%;font:inherit;font-size:16px;border:1.5px solid #141414;border-radius:10px;padding:10px 12px;background:#fff;color:inherit}
textarea{min-height:170px;resize:vertical;line-height:1.55}
label{display:block;font-size:13px;font-weight:700;margin:12px 0 4px}
button,.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border:0;border-radius:999px;background:var(--ac);color:#fff;font:inherit;font-weight:800;font-size:14px;text-decoration:none;cursor:pointer}
button.ghost,.btn.ghost{background:#ff8fc0;color:#141414}
.row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{min-height:36px;padding:0 12px;border-radius:999px;border:1px solid #141414;background:#fff;color:#141414;font-weight:700;font-size:13px}
.chip small{margin-left:4px;font-weight:600;color:var(--sub)}
.chip.on{background:var(--ac);color:#fff;border-color:var(--ac)}.chip.on small{color:#fff}
.count{font-size:12px;color:var(--sub)}.count.over{color:#b3261e;font-weight:800}
.picked{font-weight:800;font-size:16px}
.hint{font-size:12px;color:var(--sub);margin:4px 0 0}
canvas{width:100%;height:auto;border-radius:10px;display:block;margin-top:10px;background:var(--navy)}
.empty{color:var(--sub);font-size:14px}
ol.steps{padding-left:20px;font-size:14px;margin:6px 0}
.tabs{position:fixed;bottom:0;left:0;right:0;z-index:10;display:flex;gap:2px;overflow-x:auto;background:#fff;border-top:1px solid var(--ln);box-shadow:0 -2px 10px rgba(29,42,68,.08);padding-left:8px;padding-right:8px;scrollbar-width:none;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.tabs::-webkit-scrollbar{display:none}
.tabs button{flex:1 0 auto;min-height:46px;padding:0 10px;border-radius:0;background:none;color:var(--sub);font-size:13px;font-weight:700;border-top:3px solid transparent}
.tabs button.on{color:var(--navy);border-top-color:var(--ac)}
body{padding-bottom:90px}
main{padding-top:10px}
details.more{margin-top:18px;border-top:1px solid var(--ln);padding-top:10px}details.more summary{font-weight:800;font-size:14px;cursor:pointer}
.nug{display:flex;gap:8px;align-items:flex-start;background:#fff;border:1px solid var(--ln);border-radius:12px;padding:10px 12px;margin-top:8px;font-size:14px}
.nug span{flex:1}.nug button{min-height:34px;padding:0 12px;font-size:12px}
</style>
</head>
<body>
<nav class="tabs" id="tabs" aria-label="用途">
<button type="button" data-tab="quote">引用</button>
<button type="button" data-tab="reply">返信</button>
<button type="button" data-tab="cast">新キャスト</button>
<button type="button" data-tab="weekly">週データ</button>
<button type="button" data-tab="follow">フォロー</button>
<button type="button" data-tab="guide">手順</button>
</nav>
<main>

<section data-panel="quote">
<label for="q" style="margin-top:4px">作品名・声優名で探す（ひらがなでも可）</label>
<input id="q" type="search" placeholder="例：氷の城壁、すぎた" autocomplete="off">
<div class="chips" id="results" style="margin-top:8px"></div>
<p class="sub" style="margin-top:10px">今日の狙い目（来期の出演あり・今期の出演が多い人）</p>
<div class="chips" id="picks"></div>

<div class="box" id="composer" hidden>
<p class="picked" id="picked"></p>
<p class="sub" id="pickedInfo"></p>
<div id="workBox" hidden><label>どの作品の公式ポスト？</label><div class="chips" id="works"></div></div>
<div id="castBox" hidden><label>この作品のキャスト</label><div class="chips" id="cast"></div></div>
<label for="opener">一言目（公式ポストの話題に合わせて書き換える）</label>
<div class="chips" id="openers"></div>
<input id="opener" type="text" placeholder="例：新しいPV、期待しかない…！" style="margin-top:8px">
<label>本文</label>
<div class="chips" id="variants"></div>
<textarea id="text" style="margin-top:8px"></textarea>
<label for="tags">ハッシュタグ</label>
<input id="tags" type="text" placeholder="例：#氷の城壁">
<label for="quote">公式ポストの URL（貼ると引用ポストになります）</label>
<input id="quote" type="url" placeholder="https://x.com/…/status/…">
<p class="count" id="count"></p>
<div class="row"><a class="btn" id="intent" href="#" target="_blank" rel="noopener">X で開く</a><button class="ghost" id="copy" type="button">本文をコピー</button></div>
<label for="reply">リプ欄に貼る文（投稿後、自分のポストに返信して貼る）</label>
<textarea id="reply" style="min-height:90px"></textarea>
<div class="row"><button class="ghost" id="copyReply" type="button">リプ欄の文をコピー</button></div>
<p class="hint">本文にURLは入れない／1つの公式ポストに引用は1回まで／セリフの話者は決めつけない</p>
</div>
</section>

<section data-panel="reply" hidden>
<label for="rq" style="margin-top:4px">返信に入れる小ネタ（声優名・作品名で探す）</label>
<input id="rq" type="search" placeholder="例：ゆうきあおい、薬屋" autocomplete="off">
<div class="chips" id="rresults" style="margin-top:8px"></div>
<div id="rnuggets"></div>
<p class="hint">相手の感想に乗る一言を先に。小ネタは1つだけ。URLは入れない。同じ文のコピペはしない。</p>
<details class="more" open><summary>リストにためるファンを探す</summary>
<p class="sub">「繋がりたい」タグで自己紹介している人を、最新順で探します。よさそうな人を X の非公開リスト（例：声優ファン）に入れておき、毎日はリストのタイムラインから返信します。リストに入れても相手には通知されません。</p>
<div class="row" id="fanTags"></div>
<p class="sub" style="margin-top:12px">タグ＋作品・推しで絞る（好みが近い人）</p>
<div class="row" id="fanWorks"></div>
<p class="hint">返事をくれた人はフォロー。リストに入れるのは1日20〜30人まで。</p>
</details>
<details class="more"><summary>返信する相手を探す（見ている作品の感想）</summary>
<p class="sub">X の検索が最新順で開きます。いいね2〜299件・リンクなし・返信ではない投稿だけに絞っています。</p>
<div id="finder"></div>
</details>
</section>

<section data-panel="cast" hidden>
<div class="row" id="castSearch" style="margin-top:4px"></div>
<p class="hint">X で発表を見つけたら、下の下書きと同じ形で書けば OK（データの更新は毎週月曜）。</p>
<p class="sub" style="margin-top:14px">データからの下書き（直近14日・新しい順）</p>
<div id="news"></div>
</section>

<section data-panel="weekly" hidden>
<p class="sub" style="margin-top:4px">画像を保存し、本文をコピーして投稿。URLは投稿後にリプ欄へ。</p>
<div id="cards"></div>
</section>

<section data-panel="follow" hidden>
<p class="sub" style="margin-top:4px">放送日順。「公式を探す」でアカウント検索が開きます。1日20件くらいずつフォロー。</p>
<div id="officials"></div>
</section>

<section data-panel="guide" hidden>
<p class="sub" style="margin-top:4px">データは毎週月曜に更新（最終更新：<span id="updated"></span>）。自分専用のページです。</p>
<div class="box">
<h3 style="margin-top:4px">リプ欄の URL に目印を付ける</h3>
<p class="sub">自分で書いたポストのリプ欄に貼る URL 用。目印を付けると、アクセスのまとめの「X の投稿から」に、どのポストから来たかが出ます。</p>
<label for="tagUrl">サイトの URL</label>
<input id="tagUrl" type="url" placeholder="https://animecastnow.com/next/" autocomplete="off">
<label for="tagName">ポストの名前（半角英数。空なら日付だけ）</label>
<input id="tagName" type="text" placeholder="search" autocomplete="off">
<textarea id="tagOut" readonly style="min-height:60px"></textarea>
<div class="row"><button class="ghost" id="tagCopy" type="button">目印つき URL をコピー</button></div>
</div>
<div class="box">
<h3 style="margin-top:4px">平日の夜（30分）</h3>
<ol class="steps">
<li>新キャスト速報を1件（10分）</li>
<li>引用ポストを1件（10分）。URLはリプ欄</li>
<li>通知への返信・ファンの感想への返信（10分）</li>
</ol>
<h3>土日の夜（2時間）</h3>
<ol class="steps">
<li>週のデータポストを投稿、平日分の速報を予約（30分）</li>
<li>来期の作品の「運営者のひとこと」を Claude に渡す（60分）</li>
<li>伸びた投稿の型を Claude に伝える（30分）</li>
</ol>
</div>
</section>
</main>
<script id="payload" type="application/json">${payload}</script>
<script>
(() => {
const P = JSON.parse(document.getElementById('payload').textContent);
const ORIGIN = ${JSON.stringify(origin)};
const $ = s => document.querySelector(s);
// utm_content には「引用した作品のID_文面の種類_日付」を入れ、どの引用ポストから人が来たかを GA4 で見分けられるようにする
const ymd = () => { const d = new Date(); return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };
const utm = (path, campaign, content) => ORIGIN + path + '?utm_source=x&utm_medium=social&utm_campaign=' + campaign + (content ? '&utm_content=' + encodeURIComponent(content + '_' + ymd()) : '');
$('#updated').textContent = P.updated || '';
// リプ欄の URL に目印（utm_campaign=reply、utm_content=ポストの名前_日付）を付ける
(() => {
  const make = () => {
    const raw = $('#tagUrl').value.trim(); if (!raw) { $('#tagOut').value = ''; return; }
    let u; try { u = new URL(raw, ORIGIN); } catch { $('#tagOut').value = 'URL の形が正しくありません'; return; }
    const name = $('#tagName').value.trim().replace(/[^\\w-]+/g, '');
    u.searchParams.set('utm_source', 'x'); u.searchParams.set('utm_medium', 'social'); u.searchParams.set('utm_campaign', 'reply');
    u.searchParams.set('utm_content', (name ? name + '_' : '') + ymd());
    $('#tagOut').value = u.toString();
  };
  $('#tagUrl').addEventListener('input', make); $('#tagName').addEventListener('input', make);
  $('#tagCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#tagOut').value); } catch { $('#tagOut').select(); document.execCommand('copy'); } $('#tagCopy').textContent = 'コピーしました'; setTimeout(() => { $('#tagCopy').textContent = '目印つき URL をコピー'; }, 1500); };
})();

// ---- X の文字数（URL は 23、全角は 2 として数える。上限 280） ----
function weight(text) {
  let w = 0;
  const urlRe = /https?:\\/\\/\\S+/g;
  const rest = text.replace(urlRe, () => { w += 23; return ''; });
  for (const ch of rest) {
    const c = ch.codePointAt(0);
    w += (c <= 0x10FF || (c >= 0x2000 && c <= 0x200D) || (c >= 0x2010 && c <= 0x201F) || (c >= 0x2032 && c <= 0x2037)) ? 1 : 2;
  }
  return w;
}

// ---- 引用ポストの文面 ----
// このスレッドで決めた型：一言目で公式ポストの話題に乗る → 「◯◯役の△△さん」＋今期の作品数 or 代表作 → リンク
const ST = { actor: null, work: null };
const roleOf = (a, wi) => { const r = a.r.find(x => x[0] === wi); return r ? r[1] : ''; };
const shortTitle = t => t
  .replace(/[\\s　]*(第[0-9０-９]+期.*|第[0-9０-９]+クール.*|[0-9]+(st|nd|rd|th) season.*|Season ?[0-9]+.*)$/i, '')
  .replace(/[\\s　]*[〜～].*$/, '').trim() || t;
// 文面に入れる短い作品名：長い作品名は最初の空白の手前まで（「進撃の巨人 The Final Season」→「進撃の巨人」）
const brief = t => { const s = shortTitle(t); const head = s.split(/[\\s　]/)[0].replace(/^(.{4,}?[！!]).*$/, '$1'); return s.length > 12 && head.length >= 4 ? head : s; };
const tagOf = t => '#' + shortTitle(t).split(/[、,!！?？]/)[0].replace(/[\\s　・!！?？:：「」『』、。,.\\-－'"]/g, '');
const othersOf = (a, exceptWi) => [...new Set(a.r.filter(x => x[0] !== exceptWi && !P.W[x[0]].x && P.W[x[0]].v).map(x => brief(P.W[x[0]].t)))];
// 代表作：今期・来期の作品と同じシリーズは除く
const famousOf = a => { const mine = new Set(a.r.map(x => brief(P.W[x[0]].t))); return a.p.filter(([t]) => !mine.has(brief(t))); };
const workIndex = id => P.W.findIndex(w => w.id === id);

function openers() {
  const a = ST.actor, role = a && ST.work != null ? roleOf(a, ST.work) : '';
  const list = [];
  if (a && role) list.push(['キャスト発表', role + '役は' + a.name + 'さん！']);
  list.push(['放送回の告知', '第◯話、今週も目が離せない…']);
  list.push(['場面・セリフ', '「◯◯」の一言、刺さる…']);
  list.push(['PV・ビジュアル', '新しいPV、期待しかない…！']);
  list.push(['誕生日', (role || '◯◯') + '、お誕生日おめでとう🎉']);
  list.push(['Blu-ray・グッズ', '発売おめでとうございます🎉']);
  return list;
}
function bodies() {
  const a = ST.actor, wi = ST.work, w = wi != null ? P.W[wi] : null, out = [];
  // 一言目に名前が入っているときは、本文で「〇〇役の△△さんは」を繰り返さない
  const named = a && $('#opener').value.includes(a.name);
  if (a) {
    const tag = (w ? w.id : 'none') + '_' + 'va' + a.id;
    const url = kind => utm('/va/' + a.id + '/', 'quote', tag + '_' + kind);
    const role = w ? roleOf(a, wi) : '';
    const who = role ? role + '役の' + a.name + 'さん' : a.name + 'さん';
    const others = othersOf(a, wi);
    // [ラベル, 本文（URLなし）, リプ欄に貼る文（URLあり）]。URLを本文に入れると X で届きにくいので、リプ欄に分ける（2026-12-02）
    if (a.n > 0) {
      const list = others.length ? '\\n' + others.slice(0, 2).join('、') + (others.length > 2 ? ' ほか' : '') : '';
      out.push(['今期の出演作', (named ? '今期は' : who + 'は、今期') + a.n + '作品に出演中🎙' + list, a.name + 'さんの出演作と配信先はこちら👇\\n' + url('now')]);
    }
    const famous = famousOf(a);
    if (famous.length) {
      const fam = famous.slice(0, 3).map(([t, c]) => (c ? c.split('、')[0] + '（' + brief(t) + '）' : brief(t))).join('、');
      out.push(['代表作から', (named ? '代表作は、' : who + 'といえば、') + fam + '🎙', a.name + 'さんの今期の出演作と代表作はこちら👇\\n' + url('famous')]);
    }
    const nx = a.next.find(x => !w || x.w !== w.id);
    if (nx) {
      out.push(['来期の出演', a.name + 'さん、来期は「' + brief(nx.t) + '」の' + nx.c + '役！'
        + (a.next.length > 1 ? '\\n来期はこれで' + a.next.length + '作品' : '') + (a.n > 0 ? '\\n今期も' + a.n + '作品に出演中です' : ''),
        a.name + 'さんの来期の出演予定と今期の出演作はこちら📺\\n' + url('next')]);
    }
  }
  if (w) {
    const wurl = utm('/work/' + w.id + '/', 'quote', w.id + '_work');
    if (!w.x && w.v) out.push(['作品ページ（配信）', '「' + brief(w.t) + '」は配信でも見られます📺\\n見逃した回も追いつけます', 'キャストと配信先、キャストが今期ほかに出ている作品はこちら👇\\n' + wurl]);
    if (w.x) out.push(['作品ページ（来期）', '「' + brief(w.t) + '」のキャスト、今期はほかに何に出てる？🎙', '放送日とキャストの一覧はこちら👇\\n' + wurl]);
  }
  return out;
}
function chipBtn(box, label, small, on, fn) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (on ? ' on' : '');
  b.append(label);
  if (small) { const s = document.createElement('small'); s.textContent = small; b.append(s); }
  b.onclick = fn; box.appendChild(b); return b;
}
function render(scroll) {
  chosen = 0;
  const a = ST.actor, w = ST.work != null ? P.W[ST.work] : null;
  $('#composer').hidden = false;
  $('#picked').textContent = [w ? brief(w.t) + (w.x ? '（来期）' : '') : '', a ? a.name : ''].filter(Boolean).join(' × ');
  $('#pickedInfo').textContent = a ? '今期 ' + a.n + '作品' + (a.next.length ? '／来期：' + a.next.map(x => brief(x.t) + '（' + x.c + '）').join('、') : '') : '作品ページの文面か、キャストを選んで声優ページの文面を作れます';
  const worksBox = $('#works'); worksBox.innerHTML = '';
  $('#workBox').hidden = !a;
  if (a) a.r.forEach(([wi, c]) => chipBtn(worksBox, brief(P.W[wi].t), (P.W[wi].x ? '来期・' : '') + c, wi === ST.work, () => { ST.work = wi; render(); }));
  const castBox = $('#cast'); castBox.innerHTML = '';
  $('#castBox').hidden = !w;
  if (w) P.actors.filter(x => x.r.some(r => r[0] === ST.work)).sort((x, y) => y.n - x.n)
    .forEach(x => chipBtn(castBox, x.name, roleOf(x, ST.work) + '・今期' + x.n, x === a, () => { ST.actor = x; render(); }));
  const ob = $('#openers'); ob.innerHTML = '';
  openers().forEach(([l, t]) => chipBtn(ob, l, '', false, () => { $('#opener').value = t; $('#opener').focus(); renderVariants(); }));
  renderVariants();
  let saved = '';
  if (w) { try { saved = localStorage.getItem('acn_tag_' + w.id) || ''; } catch {} }
  $('#tags').value = w ? (saved || tagOf(w.t)) : '';
  update();
  if (scroll) $('#composer').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// 本文の候補を作り直す（選んでいた候補はそのまま選ぶ）
let chosen = 0;
function renderVariants() {
  const vs = bodies(), vb = $('#variants'); vb.innerHTML = '';
  if (chosen >= vs.length) chosen = 0;
  vs.forEach(([l, t, r], i) => chipBtn(vb, l, '', i === chosen, () => { chosen = i; $('#text').value = t; $('#reply').value = r || ''; [...vb.children].forEach((c, k) => c.classList.toggle('on', k === i)); update(); }));
  $('#text').value = vs[chosen] ? vs[chosen][1] : '';
  $('#reply').value = vs[chosen] ? vs[chosen][2] || '' : '';
  update();
}
function fullText() {
  return [$('#opener').value.trim(), $('#text').value.trim(), $('#tags').value.trim()].filter(Boolean).join('\\n');
}
function update() {
  const text = fullText();
  const quote = $('#quote').value.trim();
  const w = weight(text + (quote ? '\\n' + quote : ''));
  const c = $('#count'); c.textContent = '文字数の目安：' + w + ' / 280'; c.className = 'count' + (w > 280 ? ' over' : '');
  $('#intent').href = 'https://x.com/intent/post?text=' + encodeURIComponent(text + (quote ? '\\n' + quote : ''));
}
['#opener', '#text', '#quote'].forEach(s => $(s).addEventListener('input', update));
$('#tags').addEventListener('input', () => {
  if (ST.work != null) { try { localStorage.setItem('acn_tag_' + P.W[ST.work].id, $('#tags').value.trim()); } catch {} }
  update();
});
$('#copy').onclick = async () => {
  try { await navigator.clipboard.writeText(fullText()); $('#copy').textContent = 'コピーしました'; }
  catch { $('#text').select(); document.execCommand('copy'); $('#copy').textContent = 'コピーしました'; }
  setTimeout(() => { $('#copy').textContent = '本文をコピー'; }, 1500);
};
$('#copyReply').onclick = async () => {
  try { await navigator.clipboard.writeText($('#reply').value); } catch { $('#reply').select(); document.execCommand('copy'); }
  $('#copyReply').textContent = 'コピーしました'; setTimeout(() => { $('#copyReply').textContent = 'リプ欄の文をコピー'; }, 1500);
};
// 今日の狙い目（日替わりで5人）。選ぶと、その人の来期の作品が「公式ポストの作品」に入る
const strong = P.actors.filter(a => a.next.length && a.n >= 5);
const pool = (strong.length >= 10 ? strong : P.actors.filter(a => a.next.length && a.n >= 3)).sort((a, b) => b.n - a.n || a.reading.localeCompare(b.reading, 'ja'));
const day = Math.floor((Date.now() + 9 * 3600e3) / 864e5);
const picks = pool.length ? Array.from({ length: Math.min(5, pool.length) }, (_, i) => pool[(day * 5 + i) % pool.length]) : [];
picks.forEach(a => chipBtn($('#picks'), a.name, brief(a.next[0].t) + '・今期' + a.n, false, () => { ST.actor = a; ST.work = workIndex(a.next[0].w); render(true); }));
if (!picks.length) $('#picks').innerHTML = '<p class="empty">来期の出演が決まっている声優がまだいません。</p>';
const kata = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const norm = s => kata((s || '').normalize('NFKC').replace(/[\\s・]/g, '').toLowerCase());
$('#q').addEventListener('input', () => {
  const q = norm($('#q').value); const box = $('#results'); box.innerHTML = '';
  if (!q) return;
  P.W.map((w, i) => [w, i]).filter(([w]) => norm(w.t).includes(q)).slice(0, 6)
    .forEach(([w, i]) => chipBtn(box, shortTitle(w.t), w.x ? '来期の作品' : '作品', false, () => { ST.work = i; ST.actor = null; render(true); }));
  P.actors.filter(a => norm(a.name).includes(q) || norm(a.reading).includes(q)).sort((a, b) => b.n - a.n).slice(0, 8)
    .forEach(a => chipBtn(box, a.name, '声優・今期' + a.n, false, () => { ST.actor = a; ST.work = null; render(true); }));
});

// ---- タブ（最後に開いたタブを覚える。#reply などで直接開ける） ----
(() => {
  const tabs = [...document.querySelectorAll('#tabs button')];
  const show = name => {
    if (!document.querySelector('[data-panel="' + name + '"]')) name = 'quote';
    tabs.forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== name; });
    try { localStorage.setItem('acn_xtab', name); } catch {}
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    window.scrollTo(0, 0);
  };
  tabs.forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
  let first = location.hash.slice(1);
  if (!first) { try { first = localStorage.getItem('acn_xtab') || ''; } catch {} }
  show(first || 'quote');
})();

// ---- ファンに返信：小ネタ（URLなし・1文） ----
(() => {
  const box = $('#rresults'), out = $('#rnuggets');
  const copyBtn = text => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.textContent = 'コピー';
    b.onclick = async () => { try { await navigator.clipboard.writeText(text); } catch {} b.textContent = 'コピー済'; setTimeout(() => { b.textContent = 'コピー'; }, 1500); }; return b; };
  const nug = text => { const d = document.createElement('div'); d.className = 'nug'; const sp = document.createElement('span'); sp.textContent = text; d.append(sp, copyBtn(text)); out.appendChild(d); };
  const season = (P.nextLabel.match(/(春|夏|秋|冬)/) || ['来期'])[0];
  const showActor = a => {
    out.innerHTML = '';
    const h = document.createElement('p'); h.className = 'picked'; h.style.marginTop = '12px'; h.textContent = a.name + 'さん'; out.appendChild(h);
    const cur = [...new Set(a.r.filter(([i]) => P.W[i] && !P.W[i].x).map(([i]) => shortTitle(P.W[i].t)))];
    if (a.n > 0) nug(a.name + 'さん、今期は' + cur.slice(0, 2).map(t => '『' + t + '』').join('') + (a.n > 2 ? 'など' + a.n + '作品' : '') + 'にも出てるんですよね');
    if (a.next.length) nug(season + 'は『' + shortTitle(a.next[0].t) + '』の' + a.next[0].c + '役も決まってて楽しみです' + (a.next.length > 1 ? '（' + season + 'は' + a.next.length + '作品）' : ''));
    const f = famousOf(a)[0]; if (f) nug(f[1] ? '『' + shortTitle(f[0]) + '』の' + f[1].split('、')[0] + 'の声の方ですよね' : '『' + shortTitle(f[0]) + '』にも出ていた方ですよね');
    if (!out.querySelector('.nug')) out.insertAdjacentHTML('beforeend', '<p class="empty">使える小ネタがありません。</p>');
  };
  const showWork = i => {
    out.innerHTML = '';
    const w = P.W[i];
    const h = document.createElement('p'); h.className = 'picked'; h.style.marginTop = '12px'; h.textContent = shortTitle(w.t) + '（キャストを選ぶ）'; out.appendChild(h);
    const c = document.createElement('div'); c.className = 'chips'; out.appendChild(c);
    P.actors.filter(a => a.r.some(([j]) => j === i)).sort((a, b) => b.n - a.n).slice(0, 12)
      .forEach(a => chipBtn(c, (a.r.find(([j]) => j === i) || [])[1] || a.name, a.name, false, () => showActor(a)));
  };
  $('#rq').addEventListener('input', () => {
    const q = norm($('#rq').value); box.innerHTML = '';
    if (!q) return;
    P.W.map((w, i) => [w, i]).filter(([w]) => norm(w.t).includes(q)).slice(0, 5)
      .forEach(([w, i]) => chipBtn(box, shortTitle(w.t), w.x ? '来期' : '作品', false, () => showWork(i)));
    P.actors.filter(a => norm(a.name).includes(q) || norm(a.reading).includes(q)).sort((a, b) => b.n - a.n).slice(0, 8)
      .forEach(a => chipBtn(box, a.name, '今期' + a.n, false, () => showActor(a)));
  });
})();

// ---- リストにためるファンを探す（「繋がりたい」タグ。作品・推しで絞る） ----
(() => {
  const search = q => 'https://x.com/search?q=' + encodeURIComponent(q) + '&f=live';
  const TAGS = '(#声優好きさんと繋がりたい OR #アニメ好きさんと繋がりたい OR #アニメ好きと繋がりたい OR #声優オタクさんと繋がりたい OR #アニオタさんと繋がりたい)';
  const btn = (box, label, q, ghost) => { const a = document.createElement('a'); a.className = 'btn' + (ghost ? ' ghost' : ''); a.href = search(q); a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; a.style.minHeight = '38px'; box.appendChild(a); };
  const t = $('#fanTags');
  btn(t, 'タグ全部（最新）', TAGS + ' -filter:replies lang:ja');
  btn(t, '#声優好きさんと繋がりたい', '#声優好きさんと繋がりたい -filter:replies', true);
  const w = $('#fanWorks');
  // 運営者の推し（/about/ に書いているもの）と、ひとことがある作品
  ['沢城みゆき', '東山奈央'].forEach(n => btn(w, n, TAGS + ' ' + n + ' -filter:replies', true));
  P.W.filter(x => x.o).forEach(x => btn(w, brief(x.t).slice(0, 14), TAGS + ' "' + brief(x.t) + '" -filter:replies', true));
})();

// ---- 返信する相手を探す（X の検索リンク）。ハッシュタグは文面メーカーで直したものを使う ----
(() => {
  const box = $('#finder');
  const list = P.W.map((w, i) => [w, i]).filter(([w]) => w.o).sort((a, b) => a[0].x - b[0].x); // 放送中の作品から（感想がいま流れている）
  if (!list.length) { box.innerHTML = '<p class="empty">運営者のひとことがある作品がまだありません。</p>'; return; }
  const search = q => 'https://x.com/search?q=' + encodeURIComponent(q) + '&f=live';
  const base = ' -filter:links -filter:replies lang:ja';
  list.forEach(([w]) => {
    let tag = ''; try { tag = localStorage.getItem('acn_tag_' + w.id) || ''; } catch {}
    tag = (tag.split(/\\s+/)[0] || tagOf(w.t));
    const b = document.createElement('div'); b.className = 'box';
    const h = document.createElement('h3'); h.style.marginTop = '0'; h.textContent = shortTitle(w.t) + (w.x ? '（来期・放送前）' : '（放送中）'); b.appendChild(h);
    const row = document.createElement('div'); row.className = 'row'; row.style.marginTop = '4px';
    const link = (label, q, ghost) => { const a = document.createElement('a'); a.className = 'btn' + (ghost ? ' ghost' : ''); a.href = search(q); a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; row.appendChild(a); };
    link('感想を探す（' + tag + '）', tag + ' min_faves:2 -min_faves:300' + base);
    link('タグなしで探す', '"' + brief(w.t) + '"' + ' min_faves:2 -min_faves:300' + base, true);
    b.appendChild(row);
    box.appendChild(b);
  });
})();

// ---- X でキャスト発表を探す／冬アニメの公式アカウント ----
(() => {
  const search = (q, f) => 'https://x.com/search?q=' + encodeURIComponent(q) + '&f=' + (f || 'live');
  const jst = n => new Date(Date.now() + 9 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
  const words = '(追加キャスト OR 新キャスト OR キャスト解禁 OR キャスト決定 OR 出演決定 OR キャスト情報)';
  const season = (P.nextLabel.match(/(春|夏|秋|冬)/) || ['冬'])[0];
  const when = '(TVアニメ OR ' + season + 'アニメ OR 1月 OR 放送開始)';
  const box = $('#castSearch');
  const btn = (label, href, ghost) => { const a = document.createElement('a'); a.className = 'btn' + (ghost ? ' ghost' : ''); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; return a; };
  box.append(
    btn('公式っぽい発表だけ（今日・昨日）', search(words + ' ' + when + ' min_faves:50 -filter:replies lang:ja since:' + jst(1))),
    btn('すべて（今日）', search(words + ' ' + when + ' -filter:replies lang:ja since:' + jst(0)), true));
  const of = $('#officials');
  const md = d => { const [, m, dd] = d.split('-').map(Number); return m + '/' + dd + '〜'; };
  P.nextAll.forEach(w => {
    const row = document.createElement('div'); row.className = 'row'; row.style.cssText = 'margin-top:6px;padding:8px 0;border-bottom:1px solid var(--ln)';
    const name = document.createElement('div'); name.style.cssText = 'flex:1 1 100%;font-weight:700;font-size:14px';
    name.textContent = shortTitle(w.t) + '　'; const sm = document.createElement('small'); sm.style.cssText = 'color:var(--sub);font-weight:600'; sm.textContent = w.d ? md(w.d) : '放送日未定'; name.appendChild(sm);
    const a1 = btn('公式を探す', search(shortTitle(w.t).slice(0, 20) + ' 公式', 'user')); a1.style.minHeight = '36px';
    const a2 = btn('キャスト発表', search('"' + brief(w.t) + '" (キャスト OR 出演) -filter:replies lang:ja'), true); a2.style.minHeight = '36px';
    row.append(name, a1, a2); of.appendChild(row);
  });
})();

// ---- 新キャスト速報（直近14日、作品ごと、新しい順）。URLなしの本文と、リプ欄に貼る文 ----
(() => {
  const box = $('#news');
  if (!P.newCast.length) { box.innerHTML = '<p class="empty">直近の新キャストはありません。</p>'; return; }
  const byId = new Map(P.actors.map(a => [a.id, a]));
  const start = new Map(P.schedule.map(s => [s.id, s.d]));
  const latest = P.newCast.reduce((m, e) => e.date > m ? e.date : m, '');
  const from = new Date(Date.parse(latest) - 14 * 864e5).toISOString().slice(0, 10);
  const groups = new Map();
  for (const e of P.newCast.filter(e => e.date > from)) {
    if (!groups.has(e.w)) groups.set(e.w, { w: e.w, t: e.t, date: e.date, list: [] });
    const g = groups.get(e.w); if (e.date > g.date) g.date = e.date; g.list.push(e);
  }
  const season = (P.nextLabel.match(/(春|夏|秋|冬)アニメ/) || [''])[0];
  const md = d => { const [, m, dd] = d.split('-').map(Number); return m + '/' + dd; };
  [...groups.values()].sort((a, b) => b.date.localeCompare(a.date) || b.list.length - a.list.length).slice(0, 8).forEach(g => {
    // 来期の出演が多い人から並べる（「冬は計N作品」がいちばんのフックになる）
    const rows = g.list.map(e => ({ e, a: byId.get(e.id) })).sort((x, y) => (y.a?.next.length || 0) - (x.a?.next.length || 0) || (y.a?.n || 0) - (x.a?.n || 0));
    const lines = rows.slice(0, 5).map(({ e, a }) => '・' + (e.c ? e.c + '：' : '') + e.name + (a && a.next.length >= 2 ? '（' + (season ? season[0] : '来期') + 'は計' + a.next.length + '作品）' : ''));
    const d = start.get(g.w);
    const text = '【' + (season || '来期') + 'の新キャスト🎙】\\n「' + brief(g.t) + '」' + (d ? '（' + md(d) + '〜）' : '') + '\\n' + lines.join('\\n') + (rows.length > 5 ? '\\nほか' + (rows.length - 5) + '名' : '') + '\\n' + tagOf(g.t) + (season ? ' #' + season : '');
    const reply = 'キャストと放送日の一覧はこちら👇\\n' + utm('/work/' + g.w + '/', 'castnews', g.w);
    const b = document.createElement('div'); b.className = 'box';
    const h = document.createElement('h3'); h.textContent = brief(g.t) + '（' + md(g.date) + ' 判明・' + g.list.length + '名）'; b.appendChild(h);
    const ta = document.createElement('textarea'); ta.value = text; ta.style.minHeight = '150px'; b.appendChild(ta);
    const cnt = document.createElement('p'); cnt.className = 'count'; b.appendChild(cnt);
    const lab = document.createElement('label'); lab.textContent = 'リプ欄に貼る文'; b.appendChild(lab);
    const rta = document.createElement('textarea'); rta.value = reply; rta.style.minHeight = '80px'; b.appendChild(rta);
    const row = document.createElement('div'); row.className = 'row';
    const open = document.createElement('a'); open.className = 'btn'; open.target = '_blank'; open.rel = 'noopener'; open.textContent = 'X で開く';
    const copyR = document.createElement('button'); copyR.type = 'button'; copyR.className = 'ghost'; copyR.textContent = 'リプ欄の文をコピー';
    copyR.onclick = async () => { try { await navigator.clipboard.writeText(rta.value); } catch { rta.select(); document.execCommand('copy'); } copyR.textContent = 'コピーしました'; setTimeout(() => { copyR.textContent = 'リプ欄の文をコピー'; }, 1500); };
    const sync = () => { const w = weight(ta.value); cnt.textContent = '文字数の目安：' + w + ' / 280'; cnt.className = 'count' + (w > 280 ? ' over' : ''); open.href = 'https://x.com/intent/post?text=' + encodeURIComponent(ta.value); };
    ta.addEventListener('input', sync); sync();
    row.append(open, copyR); b.appendChild(row);
    box.appendChild(b);
  });
})();

// ---- 週のデータポスト（文面＋画像） ----
const FONT = "'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP','Yu Gothic',sans-serif";
function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text; while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
function drawCard(canvas, { kicker, title, rows, foot }) {
  const W = 1200, H = 675; canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const INK = '#141414';
  // 黒枠と、ずれた影のついた箱（サイトのステッカー風デザインと揃える）
  const box = (x, y, w, h, r, fill, line, shadow) => {
    const path = (dx) => { ctx.beginPath(); ctx.roundRect(x + dx, y + dx, w, h, r); };
    if (shadow) { ctx.fillStyle = INK; path(shadow); ctx.fill(); }
    ctx.fillStyle = fill; path(0); ctx.fill(); ctx.lineWidth = line; ctx.strokeStyle = INK; ctx.stroke();
  };
  ctx.fillStyle = '#ffd93b'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  ctx.font = '800 26px ' + FONT; const kw = ctx.measureText(kicker).width;
  box(48, 34, kw + 36, 46, 12, '#ff8fc0', 4, 5); ctx.fillStyle = INK; ctx.fillText(kicker, 66, 66);
  ctx.font = '900 46px ' + FONT; ctx.fillText(fit(ctx, title, W - 104), 48, 140);
  const top = 168, rowH = Math.min(46, Math.floor((H - top - 82) / Math.max(rows.length, 1)));
  box(48, top, W - 104, rowH * Math.max(rows.length, 1) + 12, 20, '#ffffff', 5, 7);
  rows.forEach((r, i) => {
    const y = top + 6 + i * rowH + rowH * 0.7;
    if (i) { ctx.fillStyle = INK; ctx.fillRect(50, top + 6 + i * rowH - 1, W - 108, 2); }
    ctx.fillStyle = INK; ctx.font = '900 ' + Math.round(rowH * 0.56) + 'px ' + FONT;
    ctx.fillText(r.lead, 72, y);
    ctx.font = '800 ' + Math.round(rowH * 0.56) + 'px ' + FONT;
    const rightW = r.right ? ctx.measureText(r.right).width : 0;
    ctx.fillText(fit(ctx, r.main, W - 72 - 150 - rightW - 100), 72 + 150, y);
    if (r.right) { ctx.textAlign = 'right'; ctx.fillText(r.right, W - 80, y); ctx.textAlign = 'left'; }
  });
  ctx.fillStyle = INK; ctx.font = '700 22px ' + FONT; ctx.fillText(foot, 50, H - 28);
  ctx.textAlign = 'right'; ctx.font = '900 24px ' + FONT; ctx.fillText('ANIME CAST NOW', W - 56, H - 28); ctx.textAlign = 'left';
}
// 本文から「案内の1行＋URL」を抜き出して、リプ欄に貼る文に分ける（URLは本文に入れない）
function splitUrl(text) {
  const L = text.split('\\n'), i = L.findIndex(l => /^https?:\\/\\//.test(l));
  if (i < 0) return [text, ''];
  const from = i > 0 && /👇$/.test(L[i - 1]) ? i - 1 : i;
  const reply = L.slice(from, i + 1).join('\\n');
  const body = L.slice(0, from).concat(L.slice(i + 1)).join('\\n').replace(/\\n{2,}/g, '\\n');
  return [body, reply];
}
function addCard({ name, text: raw, card }) {
  const [text, reply] = splitUrl(raw);
  const box = document.createElement('div'); box.className = 'box';
  const h = document.createElement('h3'); h.textContent = name; box.appendChild(h);
  const ta = document.createElement('textarea'); ta.value = text; box.appendChild(ta);
  const canvas = document.createElement('canvas'); box.appendChild(canvas);
  drawCard(canvas, card);
  let rta = null;
  if (reply) {
    const lab = document.createElement('label'); lab.textContent = 'リプ欄に貼る文'; box.appendChild(lab);
    rta = document.createElement('textarea'); rta.value = reply; rta.style.minHeight = '80px'; box.appendChild(rta);
  }
  const row = document.createElement('div'); row.className = 'row';
  const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'ghost'; copy.textContent = '文面をコピー';
  copy.onclick = async () => { try { await navigator.clipboard.writeText(ta.value); copy.textContent = 'コピーしました'; } catch { ta.select(); document.execCommand('copy'); copy.textContent = 'コピーしました'; } setTimeout(() => { copy.textContent = '文面をコピー'; }, 1500); };
  const save = document.createElement('button'); save.type = 'button'; save.className = 'ghost'; save.textContent = '画像を保存';
  const fileName = 'animecastnow-' + name.replace(/[^\\w\\u3040-\\u30ff\\u4e00-\\u9fff]+/g, '-') + '.png';
  save.onclick = () => canvas.toBlob(blob => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
  row.append(copy, save);
  if (rta) {
    const copyR = document.createElement('button'); copyR.type = 'button'; copyR.className = 'ghost'; copyR.textContent = 'リプ欄の文をコピー';
    copyR.onclick = async () => { try { await navigator.clipboard.writeText(rta.value); } catch { rta.select(); document.execCommand('copy'); } copyR.textContent = 'コピーしました'; setTimeout(() => { copyR.textContent = 'リプ欄の文をコピー'; }, 1500); };
    row.append(copyR);
  }
  if (navigator.canShare) {
    const share = document.createElement('button'); share.type = 'button'; share.textContent = '共有（X に送る）';
    share.onclick = () => canvas.toBlob(async blob => {
      const file = new File([blob], fileName, { type: 'image/png' });
      const data = { files: [file], text: ta.value };
      if (navigator.canShare(data)) { try { await navigator.share(data); } catch {} } else { save.click(); }
    });
    row.prepend(share);
  }
  box.appendChild(row);
  $('#cards').appendChild(box);
}
const weekOf = Math.floor(day / 7);

// 1) 今期の出演作が多い声優 TOP10
if (P.top.length) {
  const lines = P.top.slice(0, 3).map(a => a.rank + '位 ' + a.name + '（' + a.n + '作品）').join('\\n');
  addCard({
    name: '今期の出演作が多い声優 TOP10',
    text: '今期（' + P.seasonLabel + '）、出演作が多い声優 TOP10🎙\\n' + lines + '\\n4位以下は画像で👀\\nあなたの推しは何位でしたか？\\n\\n声優名で出演作と配信先を検索👇\\n' + utm('/ranking/', 'datapost') + '\\n#今期アニメ #声優',
    card: { kicker: P.seasonLabel + '｜配信中の作品で集計・同数は五十音順で10人まで', title: '今期の出演作が多い声優 TOP10', rows: P.top.map(a => ({ lead: a.rank + '位', main: a.name, right: a.n + '作品' })), foot: 'animecastnow.com で声優名を検索' },
  });
}
// 2) 来期作品のキャスト×今期の出演作数（週替わり）
if (P.castWorks.length) {
  const w = P.castWorks[weekOf % P.castWorks.length];
  const lines = w.cast.slice(0, 3).map(x => '・' + x.name + '（' + x.c + '）' + x.n + '作品').join('\\n');
  addCard({
    name: '来期作品のキャスト、今期は何作？',
    text: '来期の「' + w.t + '」のキャスト、今期の出演作は何作？🎙\\n' + lines + '\\n\\n放送前に、今期の出演作をチェック👇\\n' + utm('/work/' + w.id + '/', 'datapost') + '\\n#' + P.nextLabel.replace(/\\s/g, '') + ' #声優',
    card: { kicker: P.nextLabel + '｜キャストの今期の出演作数', title: '「' + w.t + '」', rows: w.cast.map(x => ({ lead: x.n + '作品', main: x.name + '（' + x.c + '）' })), foot: '放送前に今期の出演作をチェック' },
  });
}
// 3) 来期の新キャスト（直近7日）
const recent = (() => {
  if (!P.newCast.length) return [];
  const latest = P.newCast.reduce((m, e) => e.date > m ? e.date : m, '');
  const from = new Date(Date.parse(latest) - 7 * 864e5).toISOString().slice(0, 10);
  return P.newCast.filter(e => e.date > from);
})();
if (recent.length) {
  const lines = recent.slice(0, 4).map(e => '・「' + e.t + '」' + e.c + '：' + e.name).join('\\n');
  addCard({
    name: '今週わかった来期の新キャスト',
    text: '今週わかった来期（' + P.nextLabel + '）の新キャスト🎙\\n' + lines + (recent.length > 4 ? '\\nほか' + (recent.length - 4) + '件' : '') + '\\n\\n来期の放送日とキャストの一覧👇\\n' + utm('/next/', 'datapost') + '\\n#来期アニメ #声優',
    card: { kicker: P.nextLabel + '｜今週の追加分', title: '今週わかった来期の新キャスト', rows: recent.slice(0, 9).map(e => ({ lead: e.name.slice(0, 5), main: '「' + e.t + '」' + e.c })), foot: '来期の放送日とキャストは animecastnow.com/next/' },
  });
}
// 4) 今週から放送開始（今日から7日以内）
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const until = new Date(Date.now() + 9 * 3600e3 + 7 * 864e5).toISOString().slice(0, 10);
const soon = P.schedule.filter(s => s.d >= today && s.d <= until);
const md = d => { const [, m, dd] = d.split('-').map(Number); return m + '/' + dd; };
if (soon.length) {
  addCard({
    name: '今週から放送開始',
    text: '今週から放送開始の' + P.nextLabel + '📺\\n' + soon.slice(0, 5).map(s => md(s.d) + ' ' + s.t).join('\\n') + (soon.length > 5 ? '\\nほか' + (soon.length - 5) + '作品' : '') + '\\n\\nキャストと放送日の一覧👇\\n' + utm('/next/', 'datapost') + '\\n#' + P.nextLabel.replace(/\\s/g, ''),
    card: { kicker: P.nextLabel + '｜放送開始日', title: '今週から放送開始', rows: soon.slice(0, 9).map(s => ({ lead: md(s.d), main: s.t })), foot: 'キャストは animecastnow.com/next/' },
  });
}
if (!$('#cards').children.length) $('#cards').innerHTML = '<p class="empty">今週のデータポストはありません。</p>';
})();
</script>
</body>
</html>
`;
}

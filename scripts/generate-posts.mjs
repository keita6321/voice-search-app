#!/usr/bin/env node
// X投稿の下書き生成スクリプト（ANIME CAST NOW）
// 使い方: node scripts/generate-posts.mjs [オプション]   ※依存パッケージなし / Node 18+
//
//   --data <path>        data.json のパス（既定: ./data.json）
//   --days <n>           何日分つくるか（既定: 28＝4週間）
//   --start <YYYY-MM-DD> 開始日（既定: 明日）
//   --time <HH:MM>       投稿時刻の目安（既定: 21:30）
//   --mode <popular|random> 声優の選び方（既定: popular＝出演本数が多い順）
//   --weekly-day <0-6>   週の投稿（ランキング／データ小ネタ）にする曜日（0＝日曜、既定: 0、-1で無し）
//   --json <path>        下書きの控えの出力先（例: posts-out/posts.json）
//   --facts <path>       最初の日の1件について、本文を考えるための材料（JSON）を書き出す
//   --body <path>        本文を書いたファイル。文字数・URL・タグを確かめてから --message に使う（だめなら理由を出して止まる）
//   --message <path>     最初の日の1件を、毎晩の通知の文面（X を開くリンクとリプ欄の文）にして書き出す
//   --season-tag <tag>   季節ハッシュタグ（既定: データのシーズンから決める。例: 冬アニメ）
//   --base <url>         サイトURL（既定: https://animecastnow.com）
//   --link-style <utm|ref> リンクの計測パラメータ形式（既定: utm＝GA4向け）
//   --campaign <name>    utm_campaign の値（既定: reply＝自分のポストのリプ欄。/tools/x/ と同じ目印）
//   --utm-source <name>  utm_source の値（既定: x）
//   --ref <value>        （--link-style ref のとき）?ref= の値（既定: x）
//   --out <dir>          出力先（既定: ./posts-out）
//   --history <path>     紹介済み声優の記録（既定: ./scripts/.post-history.json）
//   --no-history         記録を読み書きしない（毎回同じ顔ぶれになる）
//   --inspect            data.json の読み取り結果だけ表示して終了
//   --verify-pages       声優紹介先の個別ページが存在するか確認
//   --seed <n>           文面パターンの乱数シード（既定: 日付から）
import fs from 'node:fs';
import path from 'node:path';

// ───────── 引数 ─────────
const argv = process.argv.slice(2);
const opt = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) continue;
  const k = a.slice(2);
  const nxt = argv[i + 1];
  if (nxt === undefined || nxt.startsWith('--')) opt[k] = true;
  else { opt[k] = nxt; i++; }
}
const CFG = {
  data: opt.data || 'data.json',
  days: Number(opt.days || 28),
  start: opt.start || null,
  time: String(opt.time || '21:30'),
  mode: opt.mode === 'random' ? 'random' : 'popular',
  weeklyDay: opt['weekly-day'] === undefined ? 0 : Number(opt['weekly-day']),
  json: opt.json || null,
  message: opt.message || null,
  facts: opt.facts || null,
  body: opt.body || null,
  seasonTag: opt['season-tag'] ? String(opt['season-tag']).replace(/^#/, '') : '', // 空ならデータのシーズンから決める
  base: String(opt.base || 'https://animecastnow.com').replace(/\/$/, ''),
  ref: String(opt.ref || 'x'),
  linkStyle: opt['link-style'] === 'ref' ? 'ref' : 'utm',
  campaign: opt.campaign ? String(opt.campaign) : 'reply', // アクセスのまとめの「X の投稿から」で見分ける
  utmSource: String(opt['utm-source'] || 'x'),
  out: opt.out || 'posts-out',
  history: opt['no-history'] ? null : (opt.history || 'scripts/.post-history.json'),
  inspect: !!opt.inspect,
  verifyPages: !!opt['verify-pages'],
};

// ───────── data.json の読み取り（スキーマ違いに強い版） ─────────
// うまく読めない場合は、下の MAP に自分のフィールド名を足してください。
const MAP = {
  vaList:   ['voiceActors', 'voice_actors', 'actors', 'vas', 'people', 'performers', 'seiyuu', 'items', 'data'],
  workList: ['works', 'animes', 'anime', 'titles', 'shows', 'programs', 'items', 'data'],
  id:       ['id', 'vaId', 'va_id', 'actorId', 'actor_id', 'slug', 'key'],
  name:     ['name', 'actor', 'actorName', 'va', 'vaName', 'voiceActor', 'voice_actor', 'cv', 'seiyuu', '名前'],
  works:    ['works', 'appearances', 'credits', 'roles', 'cast', 'shows', 'anime', 'titles', 'programs', 'work_ids', 'workIds'],
  cast:     ['cast', 'casts', 'characters', 'voiceActors', 'voice_actors', 'actors', 'vas'],
  title:    ['title', 'workTitle', 'work_title', 'animeTitle', 'name', 'titleJa', 'work', 'anime'],
  role:     ['character_name', 'role', 'character', 'characterName', 'roleName'],
};
const WORK_REF = ['workId', 'work_id', 'wid', 'work', 'annictId', 'annict_id', 'id'];
const WORKS_BY_ID = new Map();
const pick = (o, keys) => {
  if (o && typeof o === 'object') for (const k of keys) if (o[k] != null && o[k] !== '') return o[k];
  return undefined;
};
const asText = (v) => (v == null ? '' : typeof v === 'object' ? String(pick(v, MAP.name) ?? '') : String(v)).trim();
const isObjArray = (v) => Array.isArray(v) && v.length && typeof v[0] === 'object' && v[0] !== null;

function findArrays(data) {
  if (isObjArray(data)) return [['(root)', data]];
  const out = [];
  if (data && typeof data === 'object') {
    for (const [k, v] of Object.entries(data)) {
      if (isObjArray(v)) out.push([k, v]);
      else if (v && typeof v === 'object' && !Array.isArray(v)) {
        const vals = Object.entries(v);
        if (vals.length && vals.every(([, x]) => x && typeof x === 'object' && !Array.isArray(x)))
          out.push([k, vals.map(([kk, x]) => ({ id: kk, ...x }))]); // {"va0036": {...}} 形式
      }
    }
  }
  return out;
}
const refTitle = (ref) => { const w = WORKS_BY_ID.get(String(ref)); return w ? asText(pick(w, MAP.title)) : ''; };
const toWork = (w) => {
  if (typeof w === 'string') return { title: refTitle(w) || w.trim(), role: '' };   // 作品ID or 作品名
  let title = asText(pick(w, MAP.title));
  if (!title || WORKS_BY_ID.has(title)) {                                       // 作品IDで参照している形式
    for (const k of WORK_REF) { const t = w[k] != null ? refTitle(w[k]) : ''; if (t) { title = t; break; } }
  }
  // 開始日（「出演予定」と「出演中」の書き分けに使う）
  const ref = WORK_REF.map((k) => w[k]).find((x) => x != null && WORKS_BY_ID.has(String(x)));
  return { title, role: asText(pick(w, MAP.role)), start: WORKS_BY_ID.get(String(ref))?.start_date || '', hashtag: WORKS_BY_ID.get(String(ref))?.hashtag || '' };
};
// 配列でも、{"作品ID": {...}} のオブジェクトでも、作品リストとして受け取る
const toList = (x) => Array.isArray(x) ? x
  : (x && typeof x === 'object' ? Object.entries(x).map(([k, v]) => (v && typeof v === 'object' ? { id: k, ...v } : { id: k, role: String(v) })) : []);
const hasList = (x) => (Array.isArray(x) && x.length) || (x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length);

function normalize(data) {
  const arrays = findArrays(data);
  // A) 声優が主：各声優が works 的な配列を持つ
  for (const [, arr] of arrays) {
    const hasWorks = arr.slice(0, 20).some((o) => MAP.works.some((k) => hasList(o[k])));
    if (hasWorks && arr.some((o) => pick(o, MAP.name))) {
      return { shape: 'voice-actor-centric', list: arr.map((o) => {
        const wk = toList(MAP.works.map((k) => o[k]).find((x) => hasList(x)));
        const seen = new Set();
        const works = wk.map(toWork).filter((w) => w.title && !seen.has(w.title) && seen.add(w.title));
        return { id: pick(o, MAP.id), name: asText(pick(o, MAP.name)), works };
      }) };
    }
  }
  // B) 作品が主：各作品が cast 的な配列を持つ
  for (const [, arr] of arrays) {
    const hasCast = arr.slice(0, 20).some((o) => MAP.cast.some((k) => Array.isArray(o[k]) && o[k].length));
    if (hasCast) {
      const byId = new Map();
      for (const w of arr) {
        const title = asText(pick(w, MAP.title));
        const cast = MAP.cast.map((k) => w[k]).find((x) => Array.isArray(x)) || [];
        for (const c of cast) {
          const id = pick(c, ['vaId', 'va_id', 'actorId', 'actor_id', 'personId', 'id']);
          const name = asText(pick(c, ['va', 'actor', 'actorName', 'voiceActor', 'cv', 'name']));
          if (!name) continue;
          const key = id ?? name;
          if (!byId.has(key)) byId.set(key, { id, name, works: [] });
          const role = asText(pick(c, ['role', 'character', 'characterName', 'roleName']));
          if (title && !byId.get(key).works.some((x) => x.title === title)) byId.get(key).works.push({ title, role });
        }
      }
      return { shape: 'work-centric', list: [...byId.values()] };
    }
  }
  return null;
}

// ───────── ユーティリティ ─────────
// URL用ID：generate-pages.mjs と同じ変換（先頭の "va" を除く）
const idToPath = (id) => {
  const actorId = String(id);
  if (!actorId.startsWith('va') || !/^[a-zA-Z0-9_-]+$/.test(actorId.slice(2))) {
    throw new Error(`Invalid voice actor ID: ${actorId}`);
  }
  return actorId.slice(2);
};
// Xの文字数（日本語は1文字=2、URLは23）
function weightedLength(text) {
  const t = text.replace(/https?:\/\/\S+/g, 'x'.repeat(23));
  let n = 0;
  for (const ch of t) {
    const cp = ch.codePointAt(0);
    const w1 = cp <= 0x10ff || (cp >= 0x2000 && cp <= 0x200d) || (cp >= 0x2010 && cp <= 0x201f) || (cp >= 0x2032 && cp <= 0x2037);
    n += w1 ? 1 : 2;
  }
  return n;
}
const hashtag = (name) => '#' + name.replace(/[\s\u3000・･·.\-–—'’"“”!！?？,，、。]/g, '');
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const q = (s) => `「${clip(s, 16)}」`;
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ───────── 文面テンプレート ─────────
// 計測パラメータ付きURL。utm_content（声優ID・ranking・stats と投稿日）で、どの投稿から来たかを見分ける
const link = (p, content, date) => CFG.linkStyle === 'ref'
  ? `${CFG.base}${p}?ref=${CFG.ref}`
  : `${CFG.base}${p}?utm_source=${encodeURIComponent(CFG.utmSource)}&utm_medium=social&utm_campaign=${encodeURIComponent(CFG.campaign)}&utm_content=${encodeURIComponent(`${content}_${date.replace(/-/g, '')}`)}`;
const urlOf = (v, date) => link(`/va/${idToPath(v.id)}/`, `va${idToPath(v.id)}`, date);
// リプ欄に貼る文（URL は1つだけ）。同じ文が続かないように、日付の順で入れ替える。
// 声優ページには、配信のない作品も含めた今期の出演作がすべて出る（index.html の allRoles）ので、本文の作品数と同じ数を書ける
const VA_REPLIES = [
  (n, a) => `${n}さんの${a}作品の役名と配信先は、こちらにまとめています。`,
  (n, a) => `${n}さんの出演作${a}作品をどこで見られるかは、こちらで確認できます。`,
  (n, a) => `${n}さんの${a}作品の開始日と配信先を、1ページにまとめています。`,
];
const dayNo = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 864e5);
const vaReply = (v, date) => `${VA_REPLIES[dayNo(date) % VA_REPLIES.length](v.name, v.works.length)}\n${urlOf(v, date)}`;
// データの start_date は「先行配信も含めて、いちばん早く見られる日」（テレビの初回とは限らない）。文面では「放送日」と書かず「開始日」と書く
// 本文は出演作の中身だけにする。毎日同じ前置きは付けない（2026-12-31 オーナー判断）。問いかけ型・体験を見せる型も使わない
const FRIEND_TAG = '#アニメ好きと繋がりたい';
// タグ：声優名・本文に出した作品の公式タグ（2つまで。Annict に登録がある作品だけ）・繋がりたいタグ。作品タグが2つないときは季節のタグも付ける
const tagsOf = (v, shown) => {
  const works = [...new Set(shown.map((w) => w.hashtag).filter(Boolean))].slice(0, 2).map((t) => `#${t}`);
  return [...new Set([hashtag(v.name), ...works, ...(works.length < 2 ? [`#${CFG.seasonTag}`] : []), FRIEND_TAG])].join(' ');
};
const mdOf = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
// 副題（〜…〜、―…― など）を省いて短くする。「第2期」「3rd season」は残す
const shortTitle = (t) => clip(t.replace(/\s*[〜～―].+?[〜～―]\s*/g, ' ').replace(/\s+/g, ' ').trim(), 22);
// 投稿日の時点で、放送が始まっている作品と、これからの作品に分ける（放送日が未登録の作品は「これから」に入れる）
const splitByDate = (v, date) => {
  // 名前が途中で切れない作品を先に出す
  const cut = (w) => (shortTitle(w.title).endsWith('…') ? 1 : 0);
  const started = v.works.filter((w) => w.start && w.start <= date).sort((a, b) => cut(a) - cut(b));
  const upcoming = v.works.filter((w) => !(w.start && w.start <= date))
    .sort((a, b) => cut(a) - cut(b) || (a.start || '9').localeCompare(b.start || '9'));
  return { started, upcoming };
};
// 役名。「A／B」のように複数あるときは最初の1つ
const roleOf = (w) => {
  const role = clip(String(w.role || '').split(/[／/]/)[0].trim(), 14);
  return !role ? '' : /ナレーション|ナレーター/.test(role) ? `（${role}）` : `（${role}役）`;
};
function buildIntro(v, date) {
  const { started, upcoming } = splitByDate(v, date);
  const total = v.works.length;
  const mixed = started.length > 0 && upcoming.length > 0;
  const head = mixed ? `${v.name}さんの${CFG.seasonTag}は${total}作品。`
    : `${v.name}さんは、${CFG.seasonTag}${total}作品に${started.length ? '出演中' : '出演予定'}です。`;
  // 1行に1作品。これからの作品は開始日、始まっている作品は（両方あるときだけ）「開始済み」を頭に付ける
  const line = (w) => {
    const when = started.includes(w) ? (mixed ? '開始済み ' : '') : (w.start ? `${mdOf(w.start)}〜 ` : '');
    return `・${when}${shortTitle(w.title)}${roleOf(w)}`;
  };
  const order = [...started.slice(0, 1), ...upcoming, ...started.slice(1)];
  let text = '';
  for (const n of [4, 3, 2, 1]) {              // 文字数オーバーなら作品数を減らす
    // 選んだ作品を開始日の順に並べる（始まっている作品が先）
    const shown = order.slice(0, n).sort((a, b) => (a.start || '9').localeCompare(b.start || '9'));
    text = `${head}\n\n${shown.map(line).join('\n')}${total > n ? `\nほか${total - n}作品` : ''}\n\n${tagsOf(v, shown)}`;
    if (weightedLength(text) <= 280) return text;
  }
  return text;
}
function buildRanking(vas, from, date) {
  const sorted = [...vas].sort((a, b) => b.works.length - a.works.length || String(a.id).localeCompare(String(b.id)));
  // 放送前の作品が残っているあいだは「出演予定」と書く
  const before = vas.some((v) => splitByDate(v, date).upcoming.length);
  for (const n of [5, 3]) {
    const top = sorted.slice(from, from + n);
    if (!top.length) return null;
    const lines = top.map((v) => `${1 + sorted.filter((x) => x.works.length > v.works.length).length}位 ${v.name}さん（${v.works.length}作品）`);
    const text = `【${CFG.seasonTag} 出演${before ? '予定' : ''}本数ランキング${from ? `・続き` : ''}】\n${lines.join('\n')}\n\n続きはリプ欄から\n#${CFG.seasonTag} #声優`;
    if (weightedLength(text) <= 280) return text;
  }
  return null;
}
function buildStats(vas) {
  const titles = new Set(vas.flatMap((v) => v.works.map((w) => w.title)));
  const n3 = vas.filter((v) => v.works.length >= 3).length;
  return `【${CFG.seasonTag}の声優データ】\nキャストが分かっている${titles.size}作品・声優${vas.length}名をまとめました。\n3作品以上に出演する声優さんは${n3}名です。\n\n名前で引ける一覧はリプ欄から\n#${CFG.seasonTag} #声優`;
}

// ───────── 実行 ─────────
let raw;
try { raw = JSON.parse(fs.readFileSync(CFG.data, 'utf8')); }
catch (e) { console.error(`data.json を読めませんでした: ${CFG.data}\n${e.message}`); process.exit(1); }

// 作品辞書（作品ID → 作品）を先に作る
{
  const w = raw && raw.works;
  if (w && typeof w === 'object') for (const [k, v] of Object.entries(w)) { const o = Array.isArray(w) ? v : v; const id = Array.isArray(w) ? (v && v.id) : k; if (id != null) WORKS_BY_ID.set(String(id), o); }
}
const [, seasonName] = String(raw.season || '').split('-');
if (!CFG.seasonTag) CFG.seasonTag = `${{ winter: '冬', spring: '春', summer: '夏', autumn: '秋', fall: '秋' }[seasonName] || '今期の'}アニメ`;
const norm = normalize(raw);
if (!norm) {
  console.error('data.json の構造を判別できませんでした。トップレベルの構造:');
  for (const [k, v] of Object.entries(raw)) {
    const kind = Array.isArray(v) ? `配列(${v.length})` : v && typeof v === 'object' ? `オブジェクト(${Object.keys(v).length})` : typeof v;
    const first = Array.isArray(v) ? v[0] : v && typeof v === 'object' ? Object.values(v)[0] : null;
    console.error(`  ${k}: ${kind}${first && typeof first === 'object' ? ' 先頭の中身: ' + JSON.stringify(first).slice(0, 220) : ''}`);
  }
  console.error('→ scripts/generate-posts.mjs 冒頭の MAP に、フィールド名を追加してください。');
  process.exit(1);
}
const missingId = norm.list.filter((v) => v.id == null || v.id === '').length;
const vas = norm.list.filter((v) => v.name && v.works.length && v.id != null && v.id !== '');
console.log(`読み取り: ${norm.shape} / 声優 ${vas.length}名（IDなし等で除外 ${norm.list.length - vas.length}名${missingId ? '、うちIDなし ' + missingId : ''}）`);
if (CFG.inspect || !vas.length) {
  for (const v of vas.slice(0, 3)) console.log(' ', v.id, v.name, v.works.length + '作品', v.works.slice(0, 2).map((w) => w.title));
  if (!vas.length) console.error('投稿対象の声優が0名です。MAP のフィールド名を確認してください。');
  process.exit(vas.length ? 0 : 1);
}

const startDate = CFG.start ? new Date(CFG.start + 'T00:00:00') : (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); return d; })();
// 紹介済みの記録（日付と声優ID）。作り直すときは、開始日より前の分だけを紹介済みとして扱う。シーズンが変わったら最初からにする
let history = { season: raw.season, posts: [] };
if (CFG.history && fs.existsSync(CFG.history)) { try { const h = JSON.parse(fs.readFileSync(CFG.history, 'utf8')); if (h.season === raw.season && Array.isArray(h.posts)) history = h; } catch {} }
// 開始日にもう選んだ人がいれば、同じ人にする（昼の記録と夜の通知で、人が変わらないように）
const chosen = history.posts.find((p) => p.date === ymd(startDate))?.id;
history.posts = history.posts.filter((p) => p.date < ymd(startDate));
const used = new Set(history.posts.map((p) => String(p.id)));
let pool = vas.filter((v) => !used.has(String(v.id)));
let recycled = false;
if (CFG.history && pool.length < CFG.days) { recycled = true; pool = [...vas]; }
// 文面の選び方は日付で決める（同じ日の分を作り直しても、文面の型が変わらないように）
const rndOf = (date) => mulberry32(Number(opt.seed ?? 0) + Number(date.replace(/-/g, '')));
if (CFG.mode === 'random') { const r = rndOf(ymd(startDate)); pool.sort(() => r() - 0.5); }
else pool.sort((a, b) => b.works.length - a.works.length || String(a.id).localeCompare(String(b.id)));

if (chosen) pool.sort((a, b) => (String(b.id) === chosen) - (String(a.id) === chosen));

const rows = [];
let cursor = 0;
for (let d = 0; d < CFG.days; d++) {
  const day = new Date(startDate); day.setDate(day.getDate() + d);
  const date = ymd(day), time = CFG.time;
  // 1日1件。日曜だけは週の投稿（ランキング → データ小ネタ → ランキング6番目から、を順に）にする。リプ欄に貼る URL は毎回付ける
  if (CFG.weeklyDay >= 0 && day.getDay() === CFG.weeklyDay) {
    const k = Math.floor(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 864e5 / 7) % 3;
    const slot = [
      () => ({ type: 'ランキング', text: buildRanking(vas, 0, date), reply: `ランキングの続きはこちらです。\n${link('/ranking/', 'ranking', date)}` }),
      () => ({ type: 'データ小ネタ', text: buildStats(vas), reply: `声優さんの名前で引ける一覧はこちらです。\n${link('/', 'stats', date)}` }),
      () => ({ type: 'ランキング（6番目から）', text: buildRanking(vas, 5, date), reply: `ランキングの続きはこちらです。\n${link('/ranking/', 'ranking', date)}` }),
    ][k]();
    if (slot.text) { rows.push({ date, time, va: '', ...slot }); continue; }
  }
  const v = pool[cursor++]; if (!v) break;
  rows.push({ date, time, type: '声優紹介', va: `${v.name}(${v.id})`, vaName: v.name, vaId: String(v.id), text: buildIntro(v, date), reply: vaReply(v, date) });
  history.posts.push({ date, id: String(v.id) });
}
if (CFG.verifyPages) {
  const pageDirectory = path.resolve('va');
  if (!fs.existsSync(pageDirectory) || !fs.statSync(pageDirectory).isDirectory()) {
    console.warn('⚠ 個別ページが見つかりません。先に `npm run build:pages` を実行してください。');
  }
  for (const row of rows) {
    if (!row.vaId) continue;
    const pageId = idToPath(row.vaId);
    const expectedPath = path.posix.join('va', pageId, 'index.html');
    row.pageMissing = !fs.existsSync(path.join(pageDirectory, pageId, 'index.html'));
    if (row.pageMissing) {
      console.warn(`⚠ ${row.vaName}（${row.vaId}）: 個別ページが見つかりません（${expectedPath}）`);
    }
  }
}
rows.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
// 本文に URL は入れない。リプ欄に貼る文を、毎回別に出す（2026-12-31〜）
// 毎晩の本文は、Claude がその日の材料（--facts）から書く。同じ型の繰り返しにならないよう、切り口は日替わりにする
const ANGLES = [
  'いちばん近く始まる1作品に絞って、役名と開始日を伝える',
  '役名を並べて、役の違いが見えるようにする',
  '続編・シリーズものに絞る（なければ別の切り口）',
  '過去の出演作の役を1つ出してから、今期の役につなげる',
  '1作品に絞って、同じ作品に出るほかの声優さんも紹介する',
  '始まる順に、予定表のように並べる',
];
const allowedTags = (v) => [hashtag(v.name), ...v.works.map((w) => w.hashtag).filter(Boolean).map((t) => `#${t}`), `#${CFG.seasonTag}`, FRIEND_TAG];
const first = rows[0], firstVa = first?.vaId ? vas.find((v) => String(v.id) === first.vaId) : null;
if (CFG.facts) {
  let past = [];
  try { past = JSON.parse(fs.readFileSync('data/past-works.json', 'utf8')).actors[first.vaId]?.works ?? []; } catch {}
  const castOf = (title) => vas.flatMap((x) => (String(x.id) === first.vaId ? [] : x.works.filter((w) => w.title === title).map((w) => ({ name: x.name, role: w.role, total: x.works.length })))).sort((a, b) => b.total - a.total).slice(0, 5).map(({ name, role }) => ({ name, role }));
  fs.writeFileSync(CFG.facts, `${JSON.stringify(firstVa ? {
    date: first.date, type: first.type, name: firstVa.name, season: CFG.seasonTag, total_works: firstVa.works.length,
    angle: ANGLES[Math.floor(Date.parse(first.date) / 864e5) % ANGLES.length],
    works: firstVa.works.map((w) => ({ title: w.title, role: w.role, start: w.start || null, status: w.start && w.start <= first.date ? '開始済み' : 'これから', tag: w.hashtag ? `#${w.hashtag}` : null, other_cast: castOf(w.title) })),
    past_works: past.map((w) => ({ title: w.title, role: w.character, year: w.year })),
    allowed_tags: allowedTags(firstVa), template: first.text,
  } : { date: first?.date, type: first?.type, template: first?.text }, null, 1)}\n`);
}
if (CFG.body) {
  const body = fs.readFileSync(CFG.body, 'utf8').trim();
  const problems = [];
  if (!firstVa) problems.push('声優紹介の日ではないので、本文は差し替えない');
  else {
    if (weightedLength(body) > 280) problems.push(`文字数オーバー（${weightedLength(body)}/280）`);
    if (/https?:|www\./.test(body)) problems.push('URL が入っている');
    if (!body.includes(firstVa.name)) problems.push('声優の名前が入っていない');
    if (/[？?]/.test(firstVa.works.reduce((t, w) => t.split(w.title).join(''), body))) problems.push('問いかけの文が入っている');
    const ok = new Set(allowedTags(firstVa));
    const tags = body.match(/#[^\s#]+/g) || [];
    for (const t of tags) if (!ok.has(t)) problems.push(`使えないタグ：${t}`);
    if (!tags.includes(FRIEND_TAG)) problems.push(`${FRIEND_TAG} がない`);
  }
  if (problems.length) { console.error(`本文を使えません：\n- ${problems.join('\n- ')}`); process.exit(1); }
  first.text = body;
}
rows.forEach((r) => { r.len = weightedLength(r.text); });

fs.mkdirSync(CFG.out, { recursive: true });
const esc = (s) => `"${String(s).replace(/"/g, '""')}"`;
const csvHeader = ['日付,時刻,種類,声優,本文,文字数(上限280)', ...['返信（リンク）'], ...(CFG.verifyPages ? ['ページなし'] : [])].join(',');
const csv = '\uFEFF' + [csvHeader, ...rows.map((r) => [...[r.date, r.time, r.type, r.va, r.text, r.len], ...[r.reply || ''], ...(CFG.verifyPages ? [r.pageMissing ? 'ページなし' : ''] : [])].map(esc).join(','))].join('\r\n');
fs.writeFileSync(path.join(CFG.out, 'posts.csv'), csv);
const md = rows.map((r) => `### ${r.date} ${r.time}｜${r.type}${r.va ? `｜${r.va}` : ''}（${r.len}/280）\n\n\`\`\`\n${r.text}\n\`\`\`\n${r.reply ? `\n返信（投稿後に手動で）：\n\n\`\`\`\n${r.reply}\n\`\`\`\n` : ''}`).join('\n');
fs.writeFileSync(path.join(CFG.out, 'posts.md'), `# 投稿下書き（${rows[0]?.date} 〜）\n\n※投稿前に、放送日が変わっていないか確認してください。URL は本文に入れず、返信に貼ります。\n\n${md}`);


// ───────── 貼り付け補助ページ（posts-helper.html） ─────────
const fnv = (str) => { let h = 0x811c9dc5; for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const helperRows = rows.map((r) => ({ ...r, ...(CFG.verifyPages ? { pageMissing: !!r.pageMissing } : {}), id: fnv(`${r.date}|${r.time}|${r.text}`) }));
const helperHtml = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>投稿の予約｜貼り付け補助</title>
<style>
:root{color-scheme:light dark;--bg:#f8f7f2;--card:#fff;--ink:#1b2a4a;--sub:#6b6880;--line:#e3dfd2;--accent:#6b5b8c;--ok:#1f9d63}
@media (prefers-color-scheme:dark){:root{--bg:#141c36;--card:#1d2748;--ink:#f1efff;--sub:#a9a4c9;--line:#2f3a63;--accent:#b9a6ff;--ok:#4fd195}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 system-ui,"Hiragino Sans","Noto Sans JP",sans-serif}
header{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);padding:14px 16px;z-index:2}
h1{font-size:18px;margin:0 0 4px}.hint{color:var(--sub);font-size:13px;margin:0}
.bar{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:8px;font-size:14px}
main{max-width:820px;margin:0 auto;padding:12px 16px 80px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin:12px 0}
.card.done{opacity:.45}
.meta{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-bottom:8px}
.when{font-weight:800;font-size:18px}.tag{font-size:12px;background:var(--accent);color:#fff;border-radius:999px;padding:1px 10px}
.len{color:var(--sub);font-size:12px;margin-left:auto}.len.over{color:#d64545;font-weight:700}
pre{white-space:pre-wrap;word-break:break-word;font:inherit;margin:0 0 10px;padding:10px 12px;background:var(--bg);border-radius:10px}
.btns{display:flex;gap:8px;flex-wrap:wrap}
button,a.btn{font:inherit;font-weight:700;border:1.5px solid var(--accent);color:var(--accent);background:transparent;border-radius:999px;padding:7px 16px;cursor:pointer;text-decoration:none;min-height:40px;display:inline-flex;align-items:center}
button.primary{background:var(--accent);color:#fff}button.donebtn.on{border-color:var(--ok);background:var(--ok);color:#fff}
.page-warning{margin:0 0 10px;color:#d64545;font-weight:800}
</style></head><body>
<header>
  <h1>投稿の予約｜貼り付け補助</h1>
  <p class="hint">PCのブラウザでXを開く → 投稿画面の「カレンダーのアイコン」→ 日時を選ぶ → 本文を貼り付けて「予約設定」。予約できたら「予約済み」を押します。</p>
  <div class="bar"><strong id="prog"></strong><label><input type="checkbox" id="onlyTodo"> 未予約だけ表示</label></div>
</header>
<main id="list"></main>
<script>
const ROWS = ${JSON.stringify(helperRows).replace(/</g, '\\u003c')};
const key = (r) => 'acn-post-' + r.id;
const get = (r) => { try { return localStorage.getItem(key(r)) === '1'; } catch { return false; } };
const set = (r, v) => { try { v ? localStorage.setItem(key(r), '1') : localStorage.removeItem(key(r)); } catch {} };
const wd = (d) => new Date(d + 'T00:00:00').toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' });
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
  const o = btn.textContent; btn.textContent = 'コピーしました ✓'; setTimeout(() => (btn.textContent = o), 1200);
}
function render() {
  const only = document.getElementById('onlyTodo').checked;
  const list = document.getElementById('list'); list.innerHTML = '';
  let done = 0;
  for (const r of ROWS) {
    const d = get(r); if (d) done++;
    if (only && d) continue;
    const el = document.createElement('section'); el.className = 'card' + (d ? ' done' : '');
    const meta = document.createElement('div'); meta.className = 'meta';
    const when = document.createElement('span'); when.className = 'when'; when.textContent = wd(r.date) + ' ' + r.time;
    const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = r.type + (r.va ? '｜' + r.va : '');
    const len = document.createElement('span'); len.className = 'len' + (r.len > 280 ? ' over' : ''); len.textContent = r.len + '/280';
    meta.append(when, tag, len);
    const pre = document.createElement('pre'); pre.textContent = r.text;
    if (r.pageMissing) { const warning = document.createElement('p'); warning.className = 'page-warning'; warning.textContent = '個別ページが見つかりません'; el.append(warning); }
    const btns = document.createElement('div'); btns.className = 'btns';
    const c = document.createElement('button'); c.className = 'primary'; c.textContent = 'コピー'; c.onclick = () => copy(r.text, c);
    const x = document.createElement('a'); x.className = 'btn'; x.target = '_blank'; x.rel = 'noopener';
    x.href = 'https://x.com/intent/post?text=' + encodeURIComponent(r.text); x.textContent = 'Xで開く（本文入り）';
    const dn = document.createElement('button'); dn.className = 'donebtn' + (d ? ' on' : ''); dn.textContent = d ? '予約済み ✓' : '予約済みにする';
    dn.onclick = () => { set(r, !d); render(); };
    btns.append(c, x, dn);
    el.append(meta, pre, btns);
    if (r.reply) {
      const rl = document.createElement('p'); rl.className = 'hint'; rl.textContent = '返信（投稿されたあと、その投稿に返信として手動で）';
      const rp = document.createElement('pre'); rp.textContent = r.reply;
      const rc = document.createElement('button'); rc.textContent = '返信をコピー'; rc.onclick = () => copy(r.reply, rc);
      el.append(rl, rp, rc);
    }
    list.append(el);
  }
  document.getElementById('prog').textContent = '予約済み ' + done + ' / ' + ROWS.length;
}
document.getElementById('onlyTodo').onchange = render; render();
</script></body></html>`;
fs.writeFileSync(path.join(CFG.out, 'posts-helper.html'), helperHtml);

if (CFG.history) { fs.mkdirSync(path.dirname(CFG.history), { recursive: true }); fs.writeFileSync(CFG.history, JSON.stringify(history, null, 2)); }
// 下書きの控え（--json）。intent は、本文が入った X の投稿画面を開くリンク
if (CFG.json) fs.writeFileSync(CFG.json, `${JSON.stringify({ season: raw.season, data_updated_at: raw.updated_at, posts: rows.map((r) => ({ date: r.date, type: r.type, name: r.vaName || '', text: r.text, length: r.len, reply: r.reply || null, intent: `https://x.com/intent/post?text=${encodeURIComponent(r.text)}` })) }, null, 1)}\n`);
// 毎晩の通知の文面。その日の最新のデータから作るので、週の途中でデータが変わっても、本文とサイトの数字がずれない
if (CFG.message) {
  const t = rows[0];
  fs.writeFileSync(CFG.message, `今日のX投稿です${t.vaName ? `（${t.vaName}さん）` : `（${t.type}）`}。

**1. 押して投稿**

[Xの投稿画面を開く（本文入り）](https://x.com/intent/post?text=${encodeURIComponent(t.text)})

**2. 投稿したら、自分の投稿への返信にこれを貼る**

\`\`\`
${t.reply}
\`\`\`

本文の控え（リンクで本文が入らないとき用）

\`\`\`
${t.text}
\`\`\`
`);
}
const over = rows.filter((r) => r.len > 280);
console.log(`${rows.length}件を出力: ${path.join(CFG.out, 'posts-helper.html')}（貼り付け補助）/ posts.csv / posts.md${recycled ? '（未紹介の声優が足りないため、履歴をリセットしました）' : ''}`);
if (over.length) console.warn(`⚠ 文字数オーバー ${over.length}件（手で調整してください）`);

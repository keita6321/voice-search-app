import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { xToolsPage } from './x-tools.mjs';
import { plateClientData, plateFontHref, plateOf, splitTitle } from './plate.mjs';
import { popHead, castOf, ownerNoteOf, costarPairsPage, nextIndexPage, seasonPage, sequelGuidePage, top5Page, nextWorkPages, rankingPage, startLabel, vodPage, workPages, workIndexPage } from './articles.mjs';

if (Number(process.versions.node.split('.')[0]) < 18) {
  throw new Error('Node.js 18 or later is required.');
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const origin = 'https://animecastnow.com';
const sitemapUrl = `${origin}/sitemap.xml`;
const ogImage = `${origin}/assets/ogp-sticker.png`;
const seasonNames = {
  winter: '冬',
  spring: '春',
  summer: '夏',
  autumn: '秋',
  fall: '秋',
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function escapeXml(value) {
  return escapeHtml(value);
}

function toPageId(actorId) {
  if (!actorId.startsWith('va') || !/^[a-zA-Z0-9_-]+$/.test(actorId.slice(2))) {
    throw new Error(`Invalid voice actor ID: ${actorId}`);
  }
  return actorId.slice(2);
}

function seasonLabel(season) {
  const match = /^(\d{4})-(winter|spring|summer|autumn|fall)$/.exec(season);
  if (!match) {
    throw new Error(`Invalid season: ${season}`);
  }
  return `${match[1]}年${seasonNames[match[2]]}アニメ`;
}

function characterLength(value) {
  return Array.from(value).length;
}

function makeDescription(actor, roles, works, label) {
  const prefix = `${actor.name}さんが${label}で出演する${roles.length}作品`;
  const suffix = 'と、見られるVODをまとめて確認。';
  const listStart = `${prefix}（`;
  const titleNames = [...new Set(roles.map(role => works[role.work_id].title))];
  const available = Math.max(0, 110 - characterLength(`${listStart}）${suffix}`));
  let titleList = '';
  let truncated = false;

  for (const title of titleNames) {
    const separator = titleList ? '、' : '';
    const candidate = `${titleList}${separator}${title}`;
    if (characterLength(candidate) <= available) {
      titleList = candidate;
      continue;
    }

    truncated = true;
    let remaining = available - characterLength(titleList);
    if (separator && remaining > 1) {
      titleList += separator;
      remaining -= 1;
    }
    if (remaining > 0) {
      titleList += `${Array.from(title).slice(0, remaining - 1).join('')}…`;
    } else if (available > 0) {
      titleList = `${Array.from(titleList).slice(0, available - 1).join('')}…`;
    }
    break;
  }

  if (!truncated && titleNames.length > 0 && titleList !== titleNames.join('、')) {
    truncated = true;
  }
  if (truncated && titleList && !titleList.endsWith('…')) {
    titleList = `${Array.from(titleList).slice(0, Math.max(0, available - 1)).join('')}…`;
  }

  return `${listStart}${titleList}）${suffix}`;
}

function makeStaticContent(actor, roles, works, upcoming) {
  const past = pastWorksOf(actor.actor_id);
  const pastItems = past.map(w => `<li>${escapeHtml(w.title)}${w.year ? `（${w.year}年）` : ''}${w.character ? ` — ${escapeHtml(w.character)}` : ''}</li>`).join('\n');
  const roleItems = roles.map(role => {
    const work = works[role.work_id];
    return `<li>${escapeHtml(work.title)} — ${escapeHtml(role.character_name)}</li>`;
  }).join('\n');
  const nextItems = (upcoming?.roles ?? []).map(role => {
    const work = upcoming.works[role.work_id];
    const date = startLabel(work.start_date);
    return `<li><a href="/work/${escapeHtml(role.work_id)}/">${escapeHtml(work.title)}</a> — ${escapeHtml(role.character_name)}（${date ? `${escapeHtml(date)}放送開始` : '放送日未定'}）</li>`;
  }).join('\n');

  return `<main class="wrap seo-content" id="seo-content">
  <h1>${escapeHtml(actor.name)}</h1>
  <p>読み：${escapeHtml(actor.reading)}</p>
${roles.length ? `  <h2>今期の出演作品</h2>
  <ul>
${roleItems}
  </ul>
` : ''}${nextItems ? `  <h2>来期の出演予定（${escapeHtml(upcoming.label)}）</h2>
  <ul>
${nextItems}
  </ul>
` : ''}${pastItems ? `  <h2>主な過去の出演作</h2>
  <ul>
${pastItems}
  </ul>
` : ''}</main>
`;
}

function makeNextDescription(actor, upcoming) {
  const titles = [...new Set(upcoming.roles.map(role => upcoming.works[role.work_id].title))];
  let list = titles.join('、');
  if (characterLength(list) > 60) list = `${Array.from(list).slice(0, 59).join('')}…`;
  return `${actor.name}さんが${upcoming.label}で出演予定の${titles.length}作品（${list}）の放送日と役名をまとめて確認。`;
}

// upcoming: { label, works, roles } 来期の出演予定（なければ null）
// 今期（配信あり）と来期の出演作が合わせて1作品以下の声優ページは中身が薄いので、noindex にしてサイトマップから外す（2026-12-02、方針B）
function isThinActor(roles, upcoming) {
  return new Set(roles.map(r => r.work_id)).size + new Set((upcoming?.roles ?? []).map(r => r.work_id)).size <= 1;
}

function makePage(template, actor, roles, works, pageId, label, upcoming = null) {
  const thin = isThinActor(roles, upcoming);
  const pageUrl = `${origin}/va/${pageId}/`;
  const nextOnly = !roles.length;
  // 検索は声優名だけで来ることが多いので、名前を先頭に、「声優」「出演作」「配信先」を入れる
  const title = nextOnly
    ? `${actor.name}（声優）の来期出演作・${upcoming.label}｜ANIME CAST NOW`
    : `${actor.name}（声優）の出演作・${label}と配信先｜ANIME CAST NOW`;
  let description = nextOnly ? makeNextDescription(actor, upcoming) : makeDescription(actor, roles, works, label);
  if (!nextOnly && upcoming?.roles.length) description = description.replace(/。$/, `。来期の出演予定${new Set(upcoming.roles.map(r => r.work_id)).size}作品も掲載。`);
  // 声優の人物情報（ProfilePage + Person）と、出演作（作品ページへのリンクつき）
  const seenWorks = new Set();
  const appearances = [...roles, ...(upcoming?.roles ?? [])]
    .filter(role => !seenWorks.has(role.work_id) && seenWorks.add(role.work_id))
    .map(role => ({ '@type': 'TVSeries', name: (works[role.work_id] ?? upcoming?.works?.[role.work_id])?.title, url: `${origin}/work/${role.work_id}/` }))
    .filter(work => work.name);
  const breadcrumb = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'トップ', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: actor.name, item: pageUrl },
        ],
      },
      {
        '@type': 'ProfilePage',
        url: pageUrl,
        mainEntity: {
          '@type': 'Person',
          name: actor.name,
          ...(actor.reading ? { alternateName: actor.reading } : {}),
          jobTitle: '声優',
          url: pageUrl,
          // 「この人が actor（出演者）になっている作品」を逆向きの関係で書く
          ...(appearances.length ? { '@reverse': { actor: appearances } } : {}),
        },
      },
    ],
  }).replace(/[<>&]/g, character => ({
    '<': '\\u003c',
    '>': '\\u003e',
    '&': '\\u0026',
  })[character]);
  // 声優ごとの X 用画像（scripts/og_images.py が作る）。あれば使い、画像が変わったら URL も変える
  let actorOg = ogImage;
  try {
    const bytes = readFileSync(path.join(root, 'og', 'va', `${toPageId(actor.actor_id)}.jpg`));
    actorOg = `${origin}/og/va/${toPageId(actor.actor_id)}.jpg?v=${createHash('sha1').update(bytes).digest('hex').slice(0, 8)}`;
  } catch {}
  const metadata = [
    ...(thin ? ['<meta name="robots" content="noindex, follow">'] : []),
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<link rel="canonical" href="${pageUrl}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${pageUrl}">`,
    '<meta property="og:site_name" content="ANIME CAST NOW">',
    `<meta property="og:image" content="${actorOg}">`,
    '<meta property="og:locale" content="ja_JP">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(description)}">`,
    `<meta name="twitter:image" content="${actorOg}">`,
    `<script type="application/ld+json">${breadcrumb}</script>`,
  ].join('\n');
  const initialVa = `<script>window.__INITIAL_VA__ = ${JSON.stringify(actor.actor_id)};</script>\n`;
  const metadataMarker = /<!-- SOCIAL_METADATA_START -->[\s\S]*?<!-- SOCIAL_METADATA_END -->/;
  const headMarker = `</title>`;
  const bodyMarker = '<body>\n<div class="wrap">';
  const scriptMarker = '<script>\nconst $=';

  if (!template.includes(headMarker) || !metadataMarker.test(template) || !template.includes(bodyMarker) || !template.includes(scriptMarker)) {
    throw new Error('index.html is missing a required page-generation marker.');
  }

  return template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(metadataMarker, metadata)
    .replace(bodyMarker, `<body>\n${makeStaticContent(actor, roles, works, upcoming)}<div class="wrap">`)
    .replace(scriptMarker, `${initialVa}${scriptMarker}`);
}

// 台帳にいるが、今期の配信ありの出演作がない人のページ。URLを維持するため404にはしない。
// 中身が薄いので noindex にして、サイトマップには載せない。
function makeNoWorksPage(template, person, pageId, label, isCurrent, season) {
  const pageUrl = `${origin}/va/${pageId}/`;
  const title = `${person.name}さん｜ANIME CAST NOW`;
  const lastSeen = person.last_seen && person.last_seen !== season ? seasonLabelOrNull(person.last_seen) : null;
  const message = isCurrent
    ? `${label}の出演作は、配信先を確認中です。`
    : `${label}の出演作はありません。${lastSeen ? `（最後に出演を確認したのは${lastSeen}）` : ''}`;
  const description = `${person.name}さんの出演作をANIME CAST NOWで確認できます。${message}`;
  const metadata = [
    '<meta name="robots" content="noindex">',
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<link rel="canonical" href="${pageUrl}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${pageUrl}">`,
    '<meta property="og:site_name" content="ANIME CAST NOW">',
    `<meta property="og:image" content="${ogImage}">`,
    '<meta property="og:locale" content="ja_JP">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(description)}">`,
    `<meta name="twitter:image" content="${ogImage}">`,
  ].join('\n');
  const content = `<main class="wrap seo-content" id="seo-content">
  <h1>${escapeHtml(person.name)}</h1>
  ${person.kana ? `<p>読み：${escapeHtml(person.kana)}</p>\n  ` : ''}<p>${escapeHtml(message)}</p>
  <p>ほかの声優は、下の一覧から検索できます。</p>
</main>
`;
  return template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(/<!-- SOCIAL_METADATA_START -->[\s\S]*?<!-- SOCIAL_METADATA_END -->/, metadata)
    .replace('<body>\n<div class="wrap">', `<body>\n${content}<div class="wrap">`);
}

// 統合（merged）された旧IDのページ。統合先のページへ転送する。
function makeRedirectPage(person, targetPageId) {
  const target = `/va/${targetPageId}/`;
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<title>${escapeHtml(person.name)}さん｜ANIME CAST NOW</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${origin}${target}">
<meta http-equiv="refresh" content="0; url=${target}">
<script>location.replace(${JSON.stringify(target)} + location.search);</script>
</head><body><p><a href="${target}">${escapeHtml(person.name)}さんのページへ移動します</a></p></body></html>
`;
}

function seasonLabelOrNull(season) {
  try {
    return seasonLabel(season);
  } catch {
    return null;
  }
}

async function readRegistry() {
  try {
    return JSON.parse(await readFile(path.join(root, 'data', 'registry', 'people.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function ensureRobotsSitemap() {
  const robotsPath = path.join(root, 'robots.txt');
  let robots = '';
  try {
    robots = await readFile(robotsPath, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!robots.split(/\r?\n/).some(line => line.trim() === `Sitemap: ${sitemapUrl}`)) {
    const separator = robots.trimEnd() ? '\n\n' : '';
    await writeFile(robotsPath, `${robots.trimEnd()}${separator}Sitemap: ${sitemapUrl}\n`);
  }
}

const data = JSON.parse(await readFile(path.join(root, 'data.json'), 'utf8'));
const label = seasonLabel(data.season);
// トップの <title> や説明文の「2026年秋アニメ」を、data.json のシーズンに合わせて書き換える（シーズンが変わっても手作業不要）
const rawTemplate = (await readFile(path.join(root, 'index.html'), 'utf8')).replace(/\r\n/g, '\n');
// 更新情報（最終更新日・お知らせ）も、data.json と data/news.json から差し込む
let news = [];
try {
  news = JSON.parse(await readFile(path.join(root, 'data', 'news.json'), 'utf8')).items ?? [];
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const md = date => { const [, m, d] = String(date).split('-').map(Number); return `${m}/${d}`; };
const escHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// season を書いたお知らせは、そのシーズンが今期のあいだだけ出す
news = news.filter(n => !n.season || n.season === data.season);
const latestNews = news[0];
// 「最終更新」の置き場所。'sub'：シーズン表記の行の続き／'h1'：見出しのすぐ下に1行／'search'：検索窓の下に小さく
const UPDATE_DATE_STYLE = process.env.UPDATE_DATE_STYLE || 'sub';
const updated = md(data.updated_at.slice(0, 10));
const dateHtml = {
  sub: `<span class="upd-date upd-sub">${updated}更新・毎週月曜</span>`,
  h1: `<p class="upd-date upd-h1">毎週月曜更新・最終更新 ${updated}</p>`,
  search: `<p class="upd-date upd-search">毎週月曜更新・最終更新 ${updated}</p>`,
}[UPDATE_DATE_STYLE];
const newsLink = latestNews ? `<${latestNews.url ? `a href="${escHtml(latestNews.url)}" data-ga-event="news_click" data-ga-page-type="home"` : 'span'} class="news-item"><time datetime="${escHtml(latestNews.date)}">${md(latestNews.date)}</time>${escHtml(latestNews.text)}</${latestNews.url ? 'a' : 'span'}>` : '';
const newsHtml = `<!--news-->${UPDATE_DATE_STYLE === 'search' ? dateHtml : ''}<div class="newsbar">${latestNews ? `<b class="news-label">お知らせ</b><div class="news-track"><div class="news-run">${newsLink}</div></div>` : '<span class="news-track"></span>'}</div><!--/news-->`;
// タイトルプレート（作品のジャンルごとの見た目）を index.html のスクリプトに渡す。トップの注目作品の作品名だけ Web フォントを読み込む
let workNotesForPlate = {};
try { workNotesForPlate = JSON.parse(await readFile(path.join(root, 'data', 'work_notes.json'), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const nextForPlate = await readFile(path.join(root, 'data-next.json'), 'utf8').then(JSON.parse).catch(() => null);
const plateTitles = [...Object.values(data.works), ...Object.values(nextForPlate?.works ?? {})].map(w => w.title);
const plateJson = JSON.stringify(plateClientData(plateTitles)).replace(/</g, '\\u003c');
// 注目作品の候補（配信先がある作品）の作品名だけ、Web フォントの文字に含める
const featuredTitles = Object.values(data.works).filter(w => w.vod_links?.length).map(w => splitTitle(w.title).main);
// トップの見出し（Dela Gothic One）で使う文字。index.html の見出しや特集の文言を変えたら、ここにも足す
const TOP_HEADING_TEXT = '推しの声優、今期なにに出てる？来期の注目作品あと0123456789日1位は誰見る前に予習名コンビ→・';
const fontHref = plateFontHref([...featuredTitles, TOP_HEADING_TEXT]);
const plateFontHtml = `<!--plate-font-->${fontHref ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${escHtml(fontHref)}">` : ''}<!--/plate-font-->`;
// トップの「続編19作品」タイル用：/sequel/ に載る作品数（今期・来期の作品で、提携サービスで見られると確かめたもの）
const partnerSet = new Set(['Amazon Prime Video', 'DMM TV', 'Hulu']);
const seqTitles = new Set([...Object.values(data.works), ...Object.values(nextForPlate?.works ?? {})].map(w => w.title));
const seqCount = Object.entries(JSON.parse(await readFile(path.join(root, 'data', 'prev-seasons.json'), 'utf8').catch(() => '{}')).works ?? {})
  .filter(([title, e]) => seqTitles.has(title) && partnerSet.has(e.provider)).length;
const template = rawTemplate.replace(/\d{4}年( ?)[冬春夏秋]アニメ/g, (_, space) => (space ? label.replace('年', '年 ') : label))
  .replace(/<!--updates-->[\s\S]*?<!--\/updates-->/, `<!--updates-->${UPDATE_DATE_STYLE === 'sub' ? dateHtml : ''}<!--/updates-->`)
  .replace(/<!--h1date-->[\s\S]*?<!--\/h1date-->/, `<!--h1date-->${UPDATE_DATE_STYLE === 'h1' ? dateHtml : ''}<!--/h1date-->`)
  .replace(/<!--news-->[\s\S]*?<!--\/news-->/, newsHtml)
  .replace(/<!--plate-font-->[\s\S]*?<!--\/plate-font-->/, () => plateFontHtml)
  .replace(/\/\*PLATE\*\/[\s\S]*?\/\*\/PLATE\*\//, () => `/*PLATE*/${plateJson}/*/PLATE*/`)
  .replace(/\/\*SEQN\*\/\d*\/\*\/SEQN\*\//, `/*SEQN*/${seqCount}/*/SEQN*/`);
if (template !== rawTemplate) await writeFile(path.join(root, 'index.html'), template);
// 来期の先行取得（data-next.json）。なければ来期のページは作らない
let next = null;
try {
  next = JSON.parse(await readFile(path.join(root, 'data-next.json'), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (next && next.season === data.season) next = null; // 今期と同じシーズンなら使わない（切り替え後の取り残し）
const nextLabel = next ? seasonLabel(next.season) : null;
// 主な過去の出演作（past_works.py が AniList から作る）。なければ出さない
let pastStore = { actors: {} };
try {
  pastStore = JSON.parse(await readFile(path.join(root, 'data', 'past-works.json'), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
function pastWorksOf(actorId) {
  return pastStore.actors?.[actorId]?.works ?? [];
}
// 今期と同じタイトルの作品（同じID）は、今期のページを優先する
const nextWorkIds = new Set(next ? Object.keys(next.works).filter(id => !data.works[id]) : []);
const upcomingById = new Map();
for (const actor of next?.voice_actors ?? []) {
  const roles = actor.roles.filter(role => nextWorkIds.has(role.work_id));
  if (roles.length) upcomingById.set(actor.actor_id, { actor, upcoming: { label: nextLabel, works: next.works, roles } });
}
const actors = [];
const seenIds = new Set();

for (const actor of data.voice_actors) {
  const pageId = toPageId(actor.actor_id);
  if (seenIds.has(pageId)) {
    throw new Error(`Duplicate voice actor page ID: ${pageId}`);
  }
  seenIds.add(pageId);
  const roles = actor.roles.filter(role => data.works[role.work_id]?.vod_links?.length);
  if (roles.length) actors.push({ actor, roles, pageId, thin: isThinActor(roles, upcomingById.get(actor.actor_id)?.upcoming) });
}

for (const { actor, roles, pageId } of actors) {
  const directory = path.join(root, 'va', pageId);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'index.html'), makePage(template, actor, roles, data.works, pageId, label, upcomingById.get(actor.actor_id)?.upcoming));
}
// 今期の配信ありの出演作はないが、来期の出演予定がある人のページ（検索対象にする）
const nextOnlyActors = [];
for (const [actorId, { actor, upcoming }] of upcomingById) {
  const pageId = toPageId(actorId);
  if (actors.some(item => item.pageId === pageId)) continue;
  const directory = path.join(root, 'va', pageId);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'index.html'), makePage(template, actor, [], data.works, pageId, label, upcoming));
  nextOnlyActors.push({ pageId, thin: isThinActor([], upcoming) });
}

// 声優詳細で読み込む過去作（/past/va0001.json）。今期・来期の声優の分だけ
await rm(path.join(root, 'past'), { recursive: true, force: true });
await mkdir(path.join(root, 'past'), { recursive: true });
let pastCount = 0;
for (const actorId of new Set([...data.voice_actors, ...(next?.voice_actors ?? [])].map(actor => actor.actor_id))) {
  const works = pastWorksOf(actorId);
  if (!works.length) continue;
  toPageId(actorId);
  const slim = works.map(({ title, year, character }) => ({ title, year, character }));
  await writeFile(path.join(root, 'past', `${actorId}.json`), JSON.stringify({ works: slim }));
  pastCount += 1;
}

// 台帳（data/registry/people.json）にいる全員のURLを維持する
const registry = await readRegistry();
let noWorksCount = 0;
let redirectCount = 0;
if (registry) {
  const currentIds = new Set(data.voice_actors.map(actor => actor.actor_id));
  for (const actor of data.voice_actors) {
    if (!registry.people[actor.actor_id]) {
      throw new Error(`data.json の ${actor.actor_id}（${actor.name}）が台帳にありません。build_data_from_sources.py で data.json を作り直してください`);
    }
  }
  for (const actorId of upcomingById.keys()) {
    if (!registry.people[actorId]) {
      throw new Error(`data-next.json の ${actorId} が台帳にありません。build_data_from_sources.py --preview で作り直してください`);
    }
  }
  const pageIds = new Set([...actors, ...nextOnlyActors].map(({ pageId }) => pageId));
  for (const [actorId, person] of Object.entries(registry.people)) {
    const pageId = toPageId(actorId);
    if (pageIds.has(pageId)) continue;
    const directory = path.join(root, 'va', pageId);
    await mkdir(directory, { recursive: true });
    if (person.status === 'merged' && person.redirect_to) {
      await writeFile(path.join(directory, 'index.html'), makeRedirectPage(person, toPageId(person.redirect_to)));
      redirectCount += 1;
    } else {
      await writeFile(path.join(directory, 'index.html'), makeNoWorksPage(template, person, pageId, label, currentIds.has(actorId), data.season));
      noWorksCount += 1;
    }
  }
}

// 記事ページ（データから毎クール作り直す）
// 提携済みサービスは index.html の PARTNER_SERVICES と同じものを使い、リンクは data.json から取る
const partnerMatch = template.match(/PARTNER_SERVICES=new Set\((\[[^\]]*\])\)/);
const partnerServices = partnerMatch ? JSON.parse(partnerMatch[1].replaceAll("'", '"')) : [];
const partnerLinks = {};
for (const work of Object.values(data.works)) {
  for (const link of work.vod_links ?? []) {
    if (partnerServices.includes(link.provider)) partnerLinks[link.provider] ??= link.url;
  }
}
// 手で書いているページ（運営者情報・プライバシーポリシー）にも、共通のデザインと書体を差し込む
for (const dir of ['about', 'privacy']) {
  const file = path.join(root, dir, 'index.html');
  const before = await readFile(file, 'utf8');
  const after = before.replace(/<!--pop-->[\s\S]*?<!--\/pop-->/, () => popHead(before));
  if (after !== before) await writeFile(file, after);
}
const aboutHtml = await readFile(path.join(root, 'about', 'index.html'), 'utf8');
let castLog = null;
try {
  castLog = JSON.parse(await readFile(path.join(root, 'data', 'next-cast-log.json'), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
let notes = {};
try {
  notes = JSON.parse(await readFile(path.join(root, 'data', 'work_notes.json'), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
// トップの「今期の注目作品」：運営者の期待度TOP5（data/top5.json）が今期のものなら、そこに載せた作品だけを同じ順で出す。
// 今期のものがないときは、配信先がある作品から20作品（運営者が今見ている作品、ひとことがある作品、提携サービスで見られる作品の順）。放送が終わった作品は除く
// その次にキャストの人数が多い作品。AI の下書きの文（キャッチコピー・タグ）は使わない（2026-12-01 オーナー判断）。
// 画像は使わず、作品ごとのタイトルプレート（scripts/plate.mjs、data/work_style.json）で見せる
const castByWork = castOf(data);
const FEATURED_MAX = 20;
// 放送が終わった作品は注目作品から外す（data/ended.json。今期のデータには前のクールから続いていた作品も入るため）
const endedTitles = new Set(Object.keys(JSON.parse(await readFile(path.join(root, 'data', 'ended.json'), 'utf8').catch(() => '{}')).works ?? {}));
const top5 = JSON.parse(await readFile(path.join(root, 'data', 'top5.json'), 'utf8').catch(() => 'null'));
const top5Live = top5?.season === data.season;
const top5Titles = top5Live ? [...top5.ranking, ...top5.others].map(x => x.title) : [];
// 運営者が今まさに見ている作品は先頭に（data/featured_pick.json の順）
const pickTitles = top5Titles.length ? top5Titles : JSON.parse(await readFile(path.join(root, 'data', 'featured_pick.json'), 'utf8').catch(() => '{}')).titles ?? [];
const pickRank = title => { const i = pickTitles.indexOf(title); return i < 0 ? Infinity : i; };
const featured = Object.entries(data.works)
  .filter(([, work]) => work.vod_links?.length && !endedTitles.has(work.title) && (!top5Titles.length || top5Titles.includes(work.title)))
  .map(([id, work]) => {
    const title = work.title;
    const partner = partnerServices.find(p => work.vod_links.some(v => v.provider === p)) ?? null;
    const plate = plateOf(title);
    const castAll = castByWork.get(id) ?? [];
    // 主役級3人（作品ページのキャストと同じ順番）。役名は「・」より前の短い形
    const cast = castAll.slice(0, 3).map(({ actor, roles }) => ({ c: String(roles[0] ?? '').split(/[・（(]/)[0], n: actor.name }));
    const { main, sub } = splitTitle(title);
    // 運営者のひとことの最初の一文（カードに引用として出す）
    const ownerNote = ownerNoteOf(title);
    const quote = ownerNote ? String(ownerNote.comment).split('。')[0] + '。' : '';
    return { id, title, t1: main, t2: sub, start: work.start_date ?? null, partner, owner: Boolean(ownerNote), quote, genre: plate.key, label: plate.label, cast, castCount: castAll.length };
  })
  .sort((a, b) => (pickRank(a.title) - pickRank(b.title) || 0) || Number(b.owner) - Number(a.owner) || Number(Boolean(b.partner)) - Number(Boolean(a.partner)) || b.castCount - a.castCount)
  .slice(0, FEATURED_MAX)
  .map(({ castCount, ...rest }) => rest);
await writeFile(path.join(root, 'featured.json'), `${JSON.stringify({ season: data.season, works: featured })}\n`);
let prevSeasons = {};
try {
  prevSeasons = JSON.parse(await readFile(path.join(root, 'data', 'prev-seasons.json'), 'utf8')).works ?? {};
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const articleContext = { data, notes, past: pastWorksOf, prevSeasons, seasonLabel: label, seasonLabelOf: seasonLabel, nextLabel: next ? seasonLabel(next.season) : '', nextHasCast: Boolean(next?.voice_actors.length), origin, ogImage, aboutHtml, partnerLinks, partnerServices };
// X 運用ツール（オーナー専用。noindex、サイトマップにも入れない）
await mkdir(path.join(root, 'tools', 'x'), { recursive: true });
await writeFile(path.join(root, 'tools', 'x', 'index.html'), xToolsPage({ data, next, castLog, origin, past: pastWorksOf, ownerNoteOf, seasonLabel: label, nextLabel: next ? seasonLabel(next.season) : '' }));
// 来期ランキングの週ごとの控え（data/next-ranking-history.json）。データの更新日が新しければ足し、先週分と比べて「↑○位から」「+○作品」を出す
function nextRankingHistory(next) {
  const file = path.join(root, 'data', 'next-ranking-history.json');
  let h = { _about: '来期の出演本数ランキングの週ごとの控え（先週からの変化を出すため）。ページ生成のたびに、データの更新日が新しければ1件足す。直近8件だけ残す', season: next.season, snapshots: [] };
  try { h = JSON.parse(readFileSync(file, 'utf8')); } catch {}
  if (h.season !== next.season) h = { ...h, season: next.season, snapshots: [] };
  const date = next.updated_at.slice(0, 10);
  const snap = { date, roles: next.voice_actors.reduce((n, a) => n + a.roles.length, 0), counts: Object.fromEntries(next.voice_actors.map(a => [a.actor_id, new Set(a.roles.map(r => r.work_id)).size])) };
  const i = h.snapshots.findIndex(x => x.date === date);
  if (i >= 0) h.snapshots[i] = snap; else h.snapshots.push(snap);
  h.snapshots = h.snapshots.sort((a, b) => a.date.localeCompare(b.date)).slice(-8);
  writeFileSync(file, JSON.stringify(h));
  // 比べる相手は、5日以上前のいちばん新しい控え（同じ週に何度生成しても先週と比べるように）
  const prev = [...h.snapshots].reverse().find(x => (Date.parse(date) - Date.parse(x.date)) >= 5 * 864e5) ?? null;
  return { date, current: snap, prev };
}

for (const [dir, html] of [['ranking', rankingPage(articleContext)], ['vod', vodPage(articleContext)], ['work', workIndexPage(articleContext)], ['next', nextIndexPage(articleContext, next, castLog)], ...(next ? [['next/ranking', rankingPage({ ...articleContext, data: next, seasonLabel: seasonLabel(next.season), upcoming: true, history: nextRankingHistory(next) })]] : []), ['costar', costarPairsPage(articleContext)], ['sequel', sequelGuidePage(articleContext, next)]]) {
  await mkdir(path.join(root, dir), { recursive: true });
  await writeFile(path.join(root, dir, 'index.html'), html);
}
// 運営者の期待度TOP5（data/top5.json）。シーズンが変わったあとは作り直さず、前のページをそのまま残す（サイトマップからは外す）
if (top5Live) {
  await mkdir(path.join(root, 'top5'), { recursive: true });
  // 作品名が変わって見つからないときは、順位がずれないように作り直さず前のページを残す（週1の自動更新は止めない）
  try {
    await writeFile(path.join(root, 'top5', 'index.html'), top5Page(articleContext, top5));
  } catch (error) {
    console.warn(`TOP5 を作り直せませんでした: ${error.message}`);
  }
}
// 作品ページ（/work/<作品ID>/）。今期のデータにない作品のディレクトリは消さずに残す
const works = [...workPages(articleContext), ...(next ? nextWorkPages(articleContext, next, new Set(Object.keys(data.works))) : [])];

// シーズンのまとめ（/season/<シーズン>/）と、放送が終わったシーズンの作品ページ。
// 今期のデータを data/archive/<シーズン>.json に毎回残しておき、シーズンが変わったあとはそこから作る。
const archiveDir = path.join(root, 'data', 'archive');
await mkdir(archiveDir, { recursive: true });
await writeFile(path.join(archiveDir, `${data.season}.json`), `${JSON.stringify(data)}\n`);
const liveWorkIds = new Set([...Object.keys(data.works), ...Object.keys(next?.works ?? {})]);
const seasonUrls = [];
for (const file of (await readdir(archiveDir)).filter(name => name.endsWith('.json')).sort()) {
  const season = file.replace(/\.json$/, '');
  const archivedData = season === data.season ? data : JSON.parse(await readFile(path.join(archiveDir, file), 'utf8'));
  const archived = season !== data.season;
  const seasonCtx = { ...articleContext, data: archivedData, seasonLabel: seasonLabel(season), archived };
  await mkdir(path.join(root, 'season', season), { recursive: true });
  await writeFile(path.join(root, 'season', season, 'index.html'), seasonPage(seasonCtx));
  // 終わったシーズンは noindex なので、サイトマップにも入れない
  if (!archived) seasonUrls.push(`${origin}/season/${season}/`);
  if (archived) works.push(...workPages({ ...seasonCtx, skip: liveWorkIds }));
}
for (const { id, html } of works) {
  await mkdir(path.join(root, 'work', id), { recursive: true });
  await writeFile(path.join(root, 'work', id, 'index.html'), html);
}
const indexedWorkUrls = works.filter(w => w.indexed).map(w => `${origin}/work/${w.id}/`);

const sitemapDate = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
const sitemapUrls = [`${origin}/`, `${origin}/ranking/`, `${origin}/vod/`, `${origin}/work/`, ...(next ? [`${origin}/next/`, `${origin}/next/ranking/`] : []), `${origin}/costar/`, `${origin}/sequel/`, ...(top5Live ? [`${origin}/top5/`] : []), ...seasonUrls, ...indexedWorkUrls, `${origin}/about/`, `${origin}/privacy/`, ...[...actors, ...nextOnlyActors].filter(({ thin }) => !thin).map(({ pageId }) => `${origin}/va/${pageId}/`)];
// lastmod は、中身が変わったページだけ進める（毎回すべて今日にすると、Google が lastmod を当てにしなくなる）。
// ページごとの中身のハッシュと更新日を data/sitemap-state.json に残す。日付や「あと○日」など毎回変わる部分は除いて比べる。
const statePath = path.join(root, 'data', 'sitemap-state.json');
let sitemapState = {};
try {
  sitemapState = JSON.parse(await readFile(statePath, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const stableHash = html => createHash('sha1').update(html
  .replace(/<!--(updates|news|h1date)-->[\s\S]*?<!--\/\1-->/g, '')
  .replace(/\d{4}-\d{2}-\d{2}/g, '')
  .replace(/\d{1,2}\/\d{1,2}更新/g, '')
  .replace(/あと\d+日/g, '')
  .replace(/\?v=[0-9a-f]{8}/g, '')).digest('hex').slice(0, 16);
const nextState = {};
const lastmodOf = {};
for (const url of sitemapUrls) {
  const rel = url.slice(origin.length).replace(/^\//, '');
  let html = '';
  try {
    html = await readFile(path.join(root, rel, 'index.html'), 'utf8');
  } catch {}
  const hash = stableHash(html);
  const prev = sitemapState[rel || '/'];
  const lastmod = prev && prev.hash === hash ? prev.lastmod : sitemapDate;
  nextState[rel || '/'] = { hash, lastmod };
  lastmodOf[url] = lastmod;
}
await writeFile(statePath, `${JSON.stringify(nextState, null, 1)}\n`);
const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapUrls.flatMap(url => [
    '  <url>',
    `    <loc>${escapeXml(url)}</loc>`,
    `    <lastmod>${lastmodOf[url]}</lastmod>`,
    '  </url>',
  ]),
  '</urlset>',
  '',
].join('\n');

await writeFile(path.join(root, 'sitemap.xml'), sitemap);
await ensureRobotsSitemap();
if (next) console.log(`Next season (${nextLabel}): ${nextWorkIds.size} works, ${upcomingById.size} actors (${nextOnlyActors.length} next-only pages).`);
console.log(`Past works: ${pastCount} actors.`);
console.log(`Thin voice actor pages (noindex, not in sitemap): ${[...actors, ...nextOnlyActors].filter(({ thin }) => thin).length}`);
console.log(`Generated ${actors.length} voice actor pages, ${works.length} work pages (${indexedWorkUrls.length} indexed) and sitemap.xml.`);
if (registry) {
  console.log(`Kept ${noWorksCount} pages without current works (noindex) and ${redirectCount} redirect pages from the ID registry.`);
}

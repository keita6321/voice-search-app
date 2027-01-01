// 一時的な処理：冬アニメの公式サイトから公式 PV（YouTube）の動画 ID を拾う。/tools/pick/ 用。
import { readFile, writeFile } from 'node:fs/promises';
const { works } = JSON.parse(await readFile('data.json', 'utf8'));
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; AnimeCastNow/1.0; +https://animecastnow.com)', 'accept-language': 'ja' };
const get = async (u) => { try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(15000) }); return r.ok ? { url: r.url, text: await r.text() } : { err: r.status }; } catch (e) { return { err: e.cause?.code || e.name }; } };
const RE = /(?:youtube(?:-nocookie)?\.com\\?\/(?:embed\\?\/|watch\?(?:[^"'\s<>]*?&(?:amp;)?)?v=|shorts\\?\/|v\\?\/)|youtu\.be\\?\/|ytimg\.com\\?\/vi(?:_webp)?\\?\/|youtube\.com\\?\/vi\\?\/|data-(?:youtube|yt|video|movie)(?:-?id)?=["'])([\w-]{11})(?![\w-])/gi;
const ids = (t) => [...t.matchAll(RE)].map((m) => m[1]).filter((i) => i !== 'videoseries');
const list = Object.entries(works).filter(([, w]) => !w.start_date || w.start_date >= '2026-12-01');
const out = {};
async function one([id, w]) {
  const found = new Set(), seen = new Set(), log = [];
  const top = await get(w.official_url); 
  if (top.err) { out[id] = { title: w.title, url: w.official_url, err: top.err, videos: [] }; return; }
  ids(top.text).forEach((i) => found.add(i)); seen.add(top.url);
  const host = new URL(top.url).host;
  const links = [...top.text.matchAll(/(?:href|src)=["']([^"'#]+)["']/g)].map((m) => { try { return new URL(m[1].replace(/&amp;/g, '&'), top.url).href; } catch { return ''; } })
    .filter((u) => { try { return new URL(u).host === host && !/\.(png|jpe?g|webp|svg|css|ico|gif|woff2?|mp4)(\?|$)/i.test(u); } catch { return false; } });
  const pages = links.filter((u) => /movie|video|\bpv\b|trailer/i.test(u) && !/\.js(\?|$)/.test(u)).slice(0, 5);
  const js = found.size ? [] : links.filter((u) => /\.js(\?|$)/.test(u) && !/jquery|swiper|gsap|vendor/i.test(u)).slice(0, 6);
  for (const u of new Set([...pages, ...js])) { if (seen.has(u)) continue; seen.add(u); const p = await get(u); if (p.text) ids(p.text).forEach((i) => found.add(i)); }
  const videos = [];
  for (const v of [...found].slice(0, 30)) {
    const r = await get('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v));
    if (r.text) { const j = JSON.parse(r.text); videos.push({ id: v, title: j.title, author: j.author_name }); } else log.push(v + ':' + r.err);
  }
  out[id] = { title: w.title, url: w.official_url, videos, log };
}
const q = [...list];
await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const x = q.shift(); try { await one(x); } catch (e) { out[x[0]] = { title: x[1].title, err: String(e), videos: [] }; } } }));
await writeFile('pv-candidates.json', JSON.stringify(out, null, 1));
console.log(Object.values(out).filter((o) => o.videos.length).length, '/', list.length);

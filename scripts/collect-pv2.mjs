// 一時的な処理：HTML に動画が書かれていないサイトを、ブラウザで開いて公式 PV を拾う。403 などで断られたサイトは開かない。
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const d = JSON.parse(await readFile('pv-candidates.json', 'utf8'));
const RE = /(?:youtube(?:-nocookie)?\.com\\?\/(?:embed\\?\/|watch\?(?:[^"'\s<>]*?&(?:amp;)?)?v=|shorts\\?\/)|youtu\.be\\?\/|ytimg\.com\\?\/vi(?:_webp)?\\?\/|youtube\.com\\?\/vi\\?\/|(?:youtube|yt|movie|video)[\w-]*["']?\s*[:=]\s*["'])([\w-]{11})(?![\w-])/gi;
const ids = (t) => [...t.matchAll(RE)].map((m) => m[1]);
const b = await chromium.launch();
const q = Object.entries(d).filter(([, o]) => !o.videos.length && !o.err);
async function one([id, o]) {
  const f = new Set(), ctx = await b.newContext({ locale: 'ja-JP', viewport: { width: 1280, height: 900 } }), p = await ctx.newPage(), jobs = [];
  p.on('request', (r) => ids(r.url()).forEach((i) => f.add(i)));
  p.on('response', (r) => { if (/json|javascript/.test(r.headers()['content-type'] || '') && !/google|youtube|twitter/.test(r.url())) jobs.push(r.text().then((t) => ids(t).forEach((i) => f.add(i))).catch(() => {})); });
  const open = async (u) => { try { await p.goto(u, { waitUntil: 'load', timeout: 30000 }); await p.waitForTimeout(4000); for (let y = 0; y < 8; y++) { await p.mouse.wheel(0, 1200); await p.waitForTimeout(250); } ids(await p.content()).forEach((i) => f.add(i)); } catch (e) { o.log2 = String(e).slice(0, 80); } };
  await open(o.url);
  const host = new URL(p.url()).host;
  const ls = await p.$$eval('a[href]', (a) => a.map((x) => x.href)).catch(() => []);
  for (const u of [...new Set(ls)].filter((u) => { try { return new URL(u).host === host && /movie|video|\bpv\b/i.test(u); } catch { return false; } }).slice(0, 2)) await open(u);
  await Promise.all(jobs); await ctx.close();
  for (const v of [...f].slice(0, 40)) { const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v)).catch(() => ({})); if (r.ok) { const j = await r.json(); o.videos.push({ id: v, title: j.title, author: j.author_name }); } }
}
await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) { try { await one(q.shift()); } catch (e) { console.log(String(e)); } } }));
await b.close(); await writeFile('pv-candidates2.json', JSON.stringify(d, null, 1));

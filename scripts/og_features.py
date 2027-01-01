"""特集ページの X 用画像（OGP、1200×630）を og/feature/<名前>.jpg に作る。

文字と色だけで作り、他社の画像やロゴは使わない。中身（順位・作品数）はページと同じデータから取るので、
データが変わると画像も変わる。日本語フォントがないときは何もせずに終わる。
X では画像の左下にリンク先の文字が重なるため、左下には大事なものを置かない。
"""

from __future__ import annotations

import itertools
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from og_images import H, NAVY, PURPLE, ROOT, W, WHITE, YELLOW, find_font, fit, jp_font, season_label  # noqa: E402

OUT = ROOT / "og" / "feature"
PROVIDER_LABEL = {"Amazon Prime Video": "Prime Video"}


def load(name: str) -> dict | None:
    path = ROOT / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def card(font: str, bg, ink, accent, kicker: str, lines: list[str], rows: list[tuple[str, str, str]], big: str = "") -> Image.Image:
    """左に見出し、右に中身（最大5行：順位・名前・数）。"""
    image = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(image)
    f = lambda size: jp_font(font, size)  # noqa: E731
    d.text((56, 40), "ANIME CAST NOW", font=f(32), fill=ink)
    left = 500
    y = 128
    d.text((56, y), fit(d, kicker, f(34), left), font=f(34), fill=accent)
    y += 62
    for line in lines:
        size = 76
        while d.textlength(line, font=f(size)) > left and size > 40:
            size -= 2
        d.text((56, y), line, font=f(size), fill=ink)
        y += int(size * 1.28)
    if big:
        size = 190
        while d.textlength(big, font=f(size)) > left and size > 80:
            size -= 4
        d.text((52, y - 26), big, font=f(size), fill=accent)
    # 右の白いパネル
    x0, x1 = 596, W - 40
    d.rounded_rectangle([x0, 40, x1, H - 40], radius=30, fill=WHITE)
    step = (H - 80 - 24) / len(rows)
    for i, (no, name, tail) in enumerate(rows):
        top = 52 + step * i
        mid = top + step / 2
        if i:
            d.line([x0 + 28, top, x1 - 28, top], fill=(222, 217, 230), width=2)
        x = x0 + 32
        if no:
            nf = f(64)
            d.text((x, mid), no, font=nf, fill=PURPLE, anchor="lm")
            x += 62
        tf = f(34)
        tail_w = d.textlength(tail, font=tf) + 18 if tail else 0
        size = 46
        room = x1 - 30 - tail_w - x
        while d.textlength(name, font=f(size)) > room and size > 34:
            size -= 2
        d.text((x, mid), fit(d, name, f(size), room), font=f(size), fill=NAVY, anchor="lm")
        if tail:
            d.text((x1 - 30, mid), tail, font=tf, fill=PURPLE, anchor="rm")
    return image


def ranking_rows(data: dict, n: int = 5) -> list[tuple[str, str, str]]:
    actors = sorted(((len({r["work_id"] for r in a["roles"]}), a["reading"], a["name"]) for a in data["voice_actors"]), key=lambda x: (-x[0], x[1]))
    rows, prev, rank = [], None, 0
    for i, (count, _, name) in enumerate(actors[:n]):
        if count != prev:
            rank = i + 1
        prev = count
        rows.append((str(rank), name, f"{count}作品"))
    return rows


def build(font: str) -> dict[str, Image.Image]:
    data, nxt = load("data.json"), load("data-next.json")
    label = season_label(data["season"])
    out: dict[str, Image.Image] = {}
    top5 = load("data/top5.json")
    if top5 and top5["season"] == data["season"]:
        rows = [(str(i + 1), x.get("short") or x.get("name") or x["title"], "") for i, x in enumerate(top5["ranking"])]
        out["top5"] = card(font, PURPLE, WHITE, YELLOW, label, [f"勝手に{top5['label']}", "期待度"], rows, "TOP5")
    out["ranking"] = card(font, YELLOW, NAVY, (91, 63, 0), label, ["声優の", "出演本数", "ランキング"], ranking_rows(data))
    # 共演の多い2人
    cast = defaultdict(dict)
    for a in data["voice_actors"]:
        for r in a["roles"]:
            cast[r["work_id"]][a["actor_id"]] = a
    pairs: Counter = Counter()
    people = {a["actor_id"]: a for a in data["voice_actors"]}
    for ids in cast.values():
        pairs.update(itertools.combinations(sorted(ids), 2))
    best = sorted(pairs.items(), key=lambda x: (-x[1], people[x[0][0]]["reading"], people[x[0][1]]["reading"]))[:4]
    out["costar"] = card(font, (163, 68, 109), WHITE, (255, 214, 102), label, ["よく共演", "している", "声優コンビ"], [("", f"{people[a]['name']}×{people[b]['name']}", f"{n}作") for (a, b), n in best])
    # 続編
    prev = (load("data/prev-seasons.json") or {}).get("works", {})
    titles = {w["title"] for w in data["works"].values()} | {w["title"] for w in (nxt or {}).get("works", {}).values()}
    seq = [(t, e) for t, e in prev.items() if t in titles]
    if seq:
        seq.sort(key=lambda x: len(x[1]["series"]))
        out["sequel"] = card(font, (46, 107, 79), WHITE, YELLOW, f"{len(seq)}作品を予習", ["続編の前に", "見ておきたい", "アニメ"], [("", e["series"], e["label"] if len(e["label"]) <= 4 else "") for _, e in seq[:5]])
    # 配信サービス
    count: Counter = Counter()
    for w in data["works"].values():
        count.update({v["provider"] for v in w.get("vod_links") or []})
    out["vod"] = card(font, (43, 69, 102), WHITE, YELLOW, label, ["配信サービス", "別の作品数"], [("", PROVIDER_LABEL.get(p, p), f"{n}作品") for p, n in count.most_common(5)])
    out["season"] = card(font, NAVY, WHITE, YELLOW, f"全{len(data['works'])}作品", [label, "放送日と", "声優一覧"], dated(data))
    if nxt:
        nl = season_label(nxt["season"])
        out["next"] = card(font, (31, 90, 82), WHITE, YELLOW, f"全{len(nxt['works'])}作品", [nl, "放送日と", "キャスト"], dated(nxt))
        if nxt["voice_actors"]:
            out["next-ranking"] = card(font, YELLOW, NAVY, (91, 63, 0), nl, ["声優の", "出演予定", "ランキング"], ranking_rows(nxt))
    return out


def dated(data: dict) -> list[tuple[str, str, str]]:
    """キャストの多い5作品を、開始日の順に。"""
    n = Counter(w for a in data["voice_actors"] for w in {r["work_id"] for r in a["roles"]})
    works = [(w["start_date"], w["title"]) for i, w in sorted(data["works"].items(), key=lambda x: -n[x[0]]) if w.get("start_date") and w["start_date"][:4] == data["season"][:4]][:5]
    return [("", t, f"{int(s[5:7])}/{int(s[8:])}") for s, t in sorted(works)]


def main() -> int:
    font = find_font()
    if not font:
        print("日本語フォントが見つからないため、特集の X 用画像は作りませんでした。", file=sys.stderr)
        return 0
    OUT.mkdir(parents=True, exist_ok=True)
    images = build(font)
    for name, image in images.items():
        out, tmp = OUT / f"{name}.jpg", OUT / f".{name}.tmp.jpg"
        image.save(tmp, "JPEG", quality=84, optimize=True, progressive=True)
        if out.exists() and out.read_bytes() == tmp.read_bytes():
            tmp.unlink()
        else:
            tmp.replace(out)
    print(f"特集の X 用画像：{len(images)}枚")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""声優ページの X 用画像（OGP、1200×630）を作る。

data.json（今期）と data-next.json（来期）から、声優ごとに
「名前・今期の出演作品数・出演作（役名）」を入れた画像を og/va/<ページID>.jpg に書き出す。
同じ内容なら同じ画像になるので、変わった声優の分だけ Git の差分が出る。

日本語フォント（Noto Sans CJK）が見つからないときは何もせずに終わる（ページは共通の画像のまま）。
GitHub Actions では fonts-noto-cjk を入れてから動かす。
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from og_style import BLUE, INK, PINK, WHITE, YELLOW, Type, box, clip, sticker  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "og" / "va"
W, H = 1200, 630
SEASON_JA = {"winter": "冬", "spring": "春", "summer": "夏", "autumn": "秋"}
FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
]
# ttc の中の日本語（JP）フォントの番号
JP_INDEX = 0


def find_font() -> str | None:
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            return path
    return None


def season_label(season: str) -> str:
    year, name = season.split("-")
    return f"{year}年{SEASON_JA.get(name, '')}アニメ"


def page_id(actor_id: str) -> str:
    return actor_id[2:] if actor_id.startswith("va") else actor_id


def jp_font(path: str, size: int) -> ImageFont.FreeTypeFont:
    # Noto Sans CJK の ttc は JP / KR / SC / TC / HK の順。名前に JP を含むものを選ぶ
    for index in range(10):
        try:
            font = ImageFont.truetype(path, size, index=index)
        except OSError:
            break
        if "JP" in " ".join(font.getname()):
            return font
    return ImageFont.truetype(path, size, index=JP_INDEX)


def roles_by_work(actor: dict, works: dict, need_vod: bool) -> list[tuple[str, str]]:
    """作品ごとの役名。今期は声優ページと同じく、配信先がわかっている作品だけを数える。"""
    seen: dict[str, list[str]] = {}
    for role in actor.get("roles", []):
        work = works.get(role["work_id"], {})
        if need_vod and not work.get("vod_links"):
            continue
        title = work.get("title")
        if not title:
            continue
        seen.setdefault(title, [])
        if role.get("character_name") and role["character_name"] not in seen[title]:
            seen[title].append(role["character_name"])
    return [(title, "／".join(chars)) for title, chars in seen.items()]


def render(name: str, kicker: str, count_label: str, items: list[tuple[str, str]], rest: int, t: Type) -> Image.Image:
    image = Image.new("RGB", (W, H), YELLOW)
    draw = ImageDraw.Draw(image)
    # サイト名とシーズン
    right = sticker(image, 56, 36, "ANIME CAST NOW", t.get("head", 30, "A"), WHITE, 1.2)
    sticker(image, right + 26, 38, kicker, t.get("body", 28, kicker), BLUE, -1.5)
    # 名前
    sticker(image, 56, 122, name, t.shrink("head", name, 84, 44, W - 180), PINK, 1, pad=(30, 8), radius=22, border=6, shadow=8)
    # 出演作品数
    draw.text((60, 302), count_label, font=t.get("head", 44, count_label), fill=INK, anchor="lm")
    # 出演作（最大3件）
    y = 340
    for title, chars in items:
        line = f"{title}（{chars}）" if chars else title
        font = t.get("body", 30, line)
        box(image, [56, y, W - 64, y + 56], WHITE, radius=14, border=4, shadow=5)
        draw.text((80, y + 28), clip(line, font, W - 176), font=font, fill=INK, anchor="lm")
        y += 70
    if rest > 0:
        text = f"ほか{rest}作品"
        draw.text((60, H - 42), text, font=t.get("body", 28, text), fill=INK, anchor="lm")
    # 下の案内
    foot = "出演作と配信先は animecastnow.com"
    draw.text((W - 60, H - 42), foot, font=t.get("body", 26, foot), fill=INK, anchor="rm")
    return image


def main() -> int:
    font_path = find_font()
    if not font_path:
        print("日本語フォントが見つからないため、声優ごとの X 用画像は作りませんでした。", file=sys.stderr)
        return 0
    fonts = Type(lambda size: jp_font(font_path, size))
    current = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
    next_path = ROOT / "data-next.json"
    upcoming = json.loads(next_path.read_text(encoding="utf-8")) if next_path.exists() else None
    next_by_id = {a["actor_id"]: a for a in (upcoming or {}).get("voice_actors", [])}

    OUT.mkdir(parents=True, exist_ok=True)
    wanted: set[str] = set()
    actors = {a["actor_id"]: a for a in current["voice_actors"]}
    for actor_id, actor in actors.items():
        items = roles_by_work(actor, current["works"], True)
        if items:
            kicker = season_label(current["season"])
            count_label = f"今期 {len(items)}作品に出演"
        elif actor_id in next_by_id and upcoming:
            actor = next_by_id[actor_id]
            items = roles_by_work(actor, upcoming["works"], False)
            kicker = season_label(upcoming["season"])
            count_label = f"来期 {len(items)}作品に出演予定"
        else:
            continue
        if not items:
            continue
        pid = page_id(actor_id)
        wanted.add(f"{pid}.jpg")
        image = render(actor["name"], kicker, count_label, items[:3], len(items) - 3, fonts)
        out = OUT / f"{pid}.jpg"
        # 同じ画像なら書き直さない（Git の差分を出さない）
        tmp = OUT / f".{pid}.tmp.jpg"
        image.save(tmp, "JPEG", quality=74, optimize=True, progressive=True)
        if out.exists() and out.read_bytes() == tmp.read_bytes():
            tmp.unlink()
        else:
            tmp.replace(out)
    # 声優がいなくなった画像は消す
    for old in OUT.glob("*.jpg"):
        if old.name not in wanted:
            old.unlink()
    print(f"X 用画像：{len(wanted)}人分")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

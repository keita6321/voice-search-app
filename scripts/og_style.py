"""X 用画像の共通の見た目（ステッカー風：クリーム色の背景、黒枠。影は、いちばん見せたいものだけに付ける）。サイトの assets/pop.css と揃える。

見出しは Dela Gothic One、本文は M PLUS Rounded 1c（scripts/fonts/、どちらも SIL OFL）。
その書体にない漢字が入る文字列は、まるごと Noto Sans CJK で書く。
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONTS = Path(__file__).resolve().parent / "fonts"
INK = (20, 20, 20)
WHITE = (255, 255, 255)
YELLOW = (255, 217, 59)
CREAM = (255, 246, 217)
PINK = (255, 143, 192)
BLUE = (127, 208, 255)
MINT = (134, 229, 173)
FILES = {"head": "DelaGothicOne-Regular.ttf", "body": "MPLUSRounded1c-ExtraBold.ttf"}


@lru_cache(maxsize=None)
def _font(kind: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / FILES[kind]), size)


@lru_cache(maxsize=None)
def _has(kind: str, char: str) -> bool:
    font = _font(kind, 40)
    return char.isspace() or bytes(font.getmask(char)) != bytes(font.getmask("\uffff"))


class Type:
    """文字列に合わせて書体を選ぶ。fallback は (サイズ) -> 書体。"""

    def __init__(self, fallback):
        self.fallback = lru_cache(maxsize=None)(fallback)

    def get(self, kind: str, size: int, text: str) -> ImageFont.FreeTypeFont:
        return _font(kind, size) if all(_has(kind, c) for c in text) else self.fallback(size)

    def shrink(self, kind: str, text: str, size: int, least: int, width: float) -> ImageFont.FreeTypeFont:
        """幅に収まるまで小さくする。"""
        while size > least and self.get(kind, size, text).getlength(text) > width:
            size -= 2
        return self.get(kind, size, text)


def clip(text: str, font: ImageFont.FreeTypeFont, width: float) -> str:
    if font.getlength(text) <= width:
        return text
    while text and font.getlength(text + "…") > width:
        text = text[:-1]
    return text + "…"


def box(image: Image.Image, xy, fill, radius: int = 18, border: int = 5, shadow: int = 7) -> None:
    """黒枠と、右下にずれた影のついた箱。"""
    d = ImageDraw.Draw(image)
    x0, y0, x1, y1 = xy
    if shadow:
        d.rounded_rectangle([x0 + shadow, y0 + shadow, x1 + shadow, y1 + shadow], radius=radius, fill=INK)
    d.rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=fill, outline=INK, width=border)


def sticker(image: Image.Image, x: int, y: int, text: str, font, fill, angle: float = 0, pad=(22, 10), radius: int = 16, border: int = 5, shadow: int = 6, ink=INK) -> int:
    """文字を入れたステッカーを、少し傾けて貼る。(x, y) は左上。右端の x を返す。"""
    w = int(font.getlength(text)) + pad[0] * 2
    size = font.size
    h = int(size * 1.3) + pad[1] * 2
    s = 2  # 傾けたときに縁がぎざぎざにならないよう、2倍で描いて縮める
    m = 30
    big = Image.new("RGBA", ((w + m * 2) * s, (h + m * 2) * s), (*INK, 0))
    d = ImageDraw.Draw(big)
    at = lambda *v: [n * s for n in v]  # noqa: E731
    if shadow:
        d.rounded_rectangle(at(m + shadow, m + shadow, m + w + shadow, m + h + shadow), radius=radius * s, fill=INK)
    d.rounded_rectangle(at(m, m, m + w, m + h), radius=radius * s, fill=fill, outline=INK, width=border * s)
    d.text(((m + w / 2) * s, (m + h / 2) * s), text, font=font.font_variant(size=size * s), fill=ink, anchor="mm")
    if angle:
        big = big.rotate(angle, resample=Image.BICUBIC)
    big = big.resize((w + m * 2, h + m * 2), Image.LANCZOS)
    image.paste(big, (x - m, y - m), big)
    return x + w


def logo(image: Image.Image, x: int, y: int, width: int) -> None:
    """サイトのロゴ（assets/logo.svg を画像にしたもの）を貼る。"""
    art = Image.open(Path(__file__).resolve().parent / "og_logo.png").convert("RGBA")
    art = art.resize((width, round(art.height * width / art.width)), Image.LANCZOS)
    image.paste(art, (x, y), art)

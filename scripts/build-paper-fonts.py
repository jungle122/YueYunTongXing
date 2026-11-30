"""Build the bundled display fonts from the mini program's fixed text."""

import argparse
import base64
from html.parser import HTMLParser
from io import BytesIO
from pathlib import Path
import re
import string
import unicodedata

from fontTools import subset
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[1]
STYLES = ROOT / "styles/paper-fonts.wxss"
SOURCE_DIR = ROOT.with_name("YueYunTongXing-Prototype") / "design-system/shared-fonts"
FONT_FACES = re.compile(r'^@font-face \{ font-family: (YYHeading|YYBody|YYNickname);[^\n]+\n', re.M)
HEADING_RULE = re.compile(r'([^{}]+)\{[^{}]*\bYYHeading\b[^{}]*\}')
HEADING_DATA = {
    "pages/home/home.js": ("title",),
    "utils/game-scores.js": ("title",),
    "pages/community/community.js": ("name",),
}
CORPUS_SUFFIXES = {".js", ".wxml", ".json", ".jsonl"}


class HeadingText(HTMLParser):
    def __init__(self, classes):
        super().__init__()
        self.classes = classes
        self.stack = []
        self.parts = []

    def handle_starttag(self, tag, attrs):
        names = dict(attrs).get("class") or ""
        active = self.classes.intersection(names.split()) or (
            self.stack and self.stack[-1][1]
        )
        self.stack.append((tag, bool(active)))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        if self.stack and self.stack[-1][1]:
            self.parts.append(data)


def read(path):
    return path.read_text(encoding="utf-8-sig")


def corpus_texts():
    yield read(ROOT / "app.js")
    yield read(ROOT / "app.json")
    for folder in ("pages", "components", "game-quiz", "utils", "static/indexes", "cloudbase"):
        for file in sorted((ROOT / folder).rglob("*")):
            if file.suffix in CORPUS_SUFFIXES:
                yield read(file)
    ai_materials = ROOT / "cloudfunctions/aiExplain/materials.json"
    yield read(ai_materials)


def heading_texts():
    styles = [ROOT / "app.wxss", *(ROOT / "pages").rglob("*.wxss"),
              *(ROOT / "styles").glob("*.wxss")]
    classes = set()
    for file in styles:
        if file != STYLES:
            for selectors in HEADING_RULE.findall(read(file)):
                classes.update(re.findall(r"\.([\w-]+)", selectors))
    for folder in ("pages", "components", "game-quiz"):
        for file in sorted((ROOT / folder).rglob("*.wxml")):
            parser = HeadingText(classes)
            parser.feed(read(file))
            parser.close()
            yield from parser.parts
    for file, keys in HEADING_DATA.items():
        alternatives = "|".join(keys)
        literal = re.compile(rf'''\b(?:{alternatives})["']?\s*:\s*(["'])(.*?)\1''')
        yield from (value for _, value in literal.findall(read(ROOT / file)))


def codepoints(texts):
    return {ord(char) for text in texts for char in text
            if ord(char) >= 32 and unicodedata.category(char)[0] in "LNPS"} | {32}


def make_face(family, path, required):
    with TTFont(path, recalcTimestamp=False) as font:
        supported = font.getBestCmap().keys()
        available = required & supported
        missing_letters = {code for code in required - supported
                           if unicodedata.category(chr(code))[0] in "LN"}
        if missing_letters:
            chars = "".join(map(chr, sorted(missing_letters)))
            raise ValueError(f"{family} source font is missing required text: {chars}")
        worker = subset.Subsetter()
        worker.populate(unicodes=available)
        worker.subset(font)
        font.flavor = "woff2"
        output = BytesIO()
        font.save(output)

    data = output.getvalue()
    with TTFont(BytesIO(data)) as decoded:
        if decoded.flavor != "woff2" or not available <= decoded.getBestCmap().keys():
            raise ValueError(f"Invalid {family} WOFF2 subset")
    print(f"{family}: {len(available)} characters, {len(data):,} bytes")
    encoded = base64.b64encode(data).decode("ascii")
    return (f'@font-face {{ font-family: {family}; '
            f'src: url("data:font/woff2;base64,{encoded}") format("woff2"); '
            'font-style: normal; font-weight: 400; }\n')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--source-dir", type=Path, default=SOURCE_DIR)
    cli.add_argument("--check", action="store_true", help="Check without writing files")
    args = cli.parse_args()

    current = read(STYLES)
    heading = codepoints(heading_texts()) | set(map(ord, string.digits))
    body = codepoints(corpus_texts()) | heading
    nickname_text = (line for line in read(ROOT / "scripts/nickname-characters.txt").splitlines()
                     if not line.lstrip().startswith("#"))
    nickname = codepoints(nickname_text) - body
    body_source = args.source_dir / "LXGWWenKai-Regular.ttf"
    faces = (
        make_face("YYHeading", args.source_dir / "mashanzheng-regular.ttf", heading)
        + make_face("YYBody", body_source, body)
        + make_face("YYNickname", body_source, nickname)
    )
    if set(FONT_FACES.findall(current)) - {"YYNickname"} != {"YYHeading", "YYBody"}:
        cli.error(f"Expected the heading and body font faces in {STYLES}")
    background = FONT_FACES.sub("", current).split("\n", 1)[1]
    header = "/* 由 scripts/build-paper-fonts.py 生成。保留本地语料与昵称常用字。 */\n"
    updated = header + faces + background
    if args.check:
        if current != updated:
            cli.exit(1, "Run scripts/build-paper-fonts.py to update the bundled fonts.\n")
    else:
        STYLES.write_text(updated, encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

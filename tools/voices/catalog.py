"""Turn the offline drafting sheet into ordered sets of single and two-part lines."""
from collections import defaultdict
import json
from pathlib import Path
import re

from models import LAB

HERE = Path(__file__).resolve().parent
WEB = HERE.parents[1] / "web" / "voices"
MOODS = {"normal", "surprise", "shy", "smile", "sad", "anger"}

# Reading overrides affect speech and QA only. Keep the Japanese subtitle intact.
READINGS = {
    "亜紗花": "あさか", "聖奠教": "せいてんきょう", "境門": "きょうもん",
    "主よ": "しゅよ", "あの方": "あのかた", "手紙は一行": "手紙は、いちぎょう",
    "一行": "いちぎょう", "宝物": "たからもの", "何て": "なんて", "日本の": "にほんの",
    "お店中": "おみせじゅう", "夏はね": "夏は、ね", "一礼は": "一礼は、",
    "小箱": "こばこ", "空になった": "からになった", "お傍": "おそば", "額を": "ひたいを",
    "一緒にパンを": "一緒に、パンを",
    "おひげは要らない": "お髭は、要らない", "手袋を片方ずつ": "手袋を、片方ずつ",
    "この焼き色、カティア": "この焼き色。カティア", "思い出に浸って": "思い出に、浸って",
    "これに花束を": "これに、はなたばを", "兎の席を": "うさぎの席を",
    "それでも、選んだ手は": "それでも。えらんだ手は", "キミの上着、": "きみの、上着。",
    "一周で終わり": "一周で、終わり", "待ち遠しいとは": "待ち遠しい、とは",
    "ブリジットのお茶、色は": "ぶりじっとのお茶。色は、", "名簿を二つに": "名簿を、ふたつに",
}


def pronunciation(text):
    for name, reading in READINGS.items():
        text = text.replace(name, reading)
    return text.replace("　", "").replace("……", "…")


def collect():
    outfits = json.loads((HERE / "outfits.json").read_bytes())
    gifts = json.loads((HERE / "greetings.json").read_bytes())
    turns = {}
    rows = defaultdict(dict)
    for raw in (LAB / "home-ja.jsonl").read_text("utf-8-sig").splitlines():
        line = json.loads(raw)
        key = line["id"]
        unit = line["unit_id"]
        if (key in turns or not re.fullmatch(r"C\d{3}-[123][ab]?", key)
                or line["language"] != "ja" or line["text_origin"] != "original_draft"
                or line["expression"] not in MOODS or unit not in gifts
                or not line["text"].strip() or not line["translation_zh"].strip()):
            raise ValueError(f"Invalid draft {key}")
        turns[key] = dict(id=key, unit=unit, mood=line["expression"],
                          ja=line["text"], zh=line["translation_zh"])
        for ref in line["references"]:
            row, turn = ref["row"], ref["turn"]
            if turn in rows[row]:
                raise ValueError(f"Duplicate turn {row}/{turn}")
            rows[row][turn] = key

    playlists = {}
    seen = set()
    for art, cards in outfits.items():
        if not re.fullmatch(r"\d{6}", art) or not cards:
            raise ValueError(art)
        queue = playlists[art] = []
        for card in cards:
            for slot in (1, 2, 3):
                seq = rows[f"{card}-{slot}"]
                if sorted(seq) not in ([1], [1, 2]):
                    raise ValueError(f"Missing or unordered turns in {card}-{slot}")
                keys = tuple(seq[i] for i in sorted(seq))
                if keys in seen or art[:4] not in {turns[key]["unit"] for key in keys}:
                    raise ValueError(f"Wrong partner or repeated line in {art}: {keys}")
                seen.add(keys)
                queue.append(keys)
    if ({tuple(seq[n] for n in sorted(seq)) for seq in rows.values()} != seen
            or {key for keys in seen for key in keys} != set(turns)
            or set(gifts) != {art[:4] for art in outfits}):
        raise ValueError("Unassigned recordings, reference or birthday greeting")
    for unit, (ja, zh) in gifts.items():
        key = "B" + unit
        turns[key] = dict(id=key, unit=unit, mood="smile", ja=ja, zh=zh)
    return turns, playlists


if __name__ == "__main__":
    turns, playlists = collect()
    print(f"{len(playlists)} outfits, {sum(map(len, playlists.values()))} interactions, "
          f"{sum(len(s)==2 for q in playlists.values() for s in q)} duets, "
          f"{len(turns)} clips including {sum(k.startswith('B') for k in turns)} greetings")

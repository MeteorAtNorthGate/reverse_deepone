"""Sparse, text-aware Japanese reactions for the main quest reader only."""
import re
import zlib


# Use the visible speaker, not the ADV voice command: its order changes by chapter.
# Deliberately omit unnamed narration, anonymous speakers, groups and monster effects.
SPEAKERS = {
    "1001": "赤井亞紗花 赤井亚纱花 赤井亜紗花 ASAKA アサカ",
    "1002": "布麗吉特・芭德薇 布丽吉特·芭德薇 ブリジット・ボードウィン 布丽吉特的影子",
    "1003": "卡蒂婭・布倫茨瓦 卡蒂亚·布兰瑟瓦 卡蒂亚的影子",
    "1004": "達納・達蕾露・道明寺 达娜·达雷尔·道明寺 达娜的影子",
    "1005": "艾蒂爾加爾德・愛因斯坦 艾蒂尔加德纳·爱因斯坦 艾蒂尔加德纳的影子",
    "1006": "芙勞 芙拉 フラウ 芙拉的影子",
    "1007": "吉澤爾・芭德薇", "1008": "霍莉・哈穀李維斯",
    "1009": "伊莉娜・伊麗莎洛瓦", "1010": "潔美拉・吉普莉爾", "1011": "姬莉葉・桐原",
    "1012": "莉迪亞・林德曼", "1013": "米露瓦・林德曼",
    "1014": "諾恩・納爾維諾特 諾恩 诺恩 ノルン",
    "1016": "潘多莉西亞・波特曼 潘多莉西亞", "1017": "昆茜",
    "1022": "唯", "1023": "貝托麗薩", "1024": "澤乃・娜莎莉 泽诺・娜扎莉",
    "1026": "零", "1041": "爱花·维纳迪奥 アイカ・ヴェナティオ AIKA Aika 愛花",
    "1042": "想花·维纳迪奥 ソーカ・ヴェナティオ", "1043": "斋条柘榴 齊條ざくろ",
    "1044": "达芙妮", "1046": "帕露菲 ペルフェ", "1048": "莎夏・奥唐纳",
    "1051": "栖条茉莉", "1052": "库库露·Y·特雷塞纳 ククル・Y・トレセーナ",
    "1053": "诺瓦·瓦拉德 ノワ・ヴァラード", "1054": "索拉 ソラ",
    "1055": "琳妮 琳涅 リンネ", "1094": "特尔蒂亚", "1816": "梅琪露・梅尔库里",
}
NAMES = {n: unit for unit, names in SPEAKERS.items() for n in names.split()}

# Rules are onset-anchored: a word in the middle might be quoted or negated.
OPENINGS = [(re.compile(pattern), intent) for pattern, intent in [
    (r"早安|早上好|おはよ", "morning"),
    (r"谢[谢謝]|謝[謝谢]|多謝|多谢|非常感[谢謝]|ありがとう|ありがと", "thanks"),
    (r"对不起|對不起|抱歉|很抱歉|不好意思|ごめん|すまな|すみません", "sorry"),
    (r"等一[下等]|等[等會会]！?|且慢|待って|ちょっと待|まって", "wait"),
    (r"[别別][来來]?妨[礙碍]我|不要妨[礙碍]我|邪魔しないで|邪魔をするな", "move"),
    (r"(?:大家|各位)?[，、]?(?:小心[！!，、]|快[躲逃]|危[险險！!]|気をつけ|危な)", "danger"),
    (r"(?:我[们們]|大家|各位)?[，、]?(?:上[吧啊！!]|出[击擊]|出发|出發|行くよ|行きます|行こう)", "go"),
    (r"没事[吧嗎吗]|沒事[吧嗎吗]|大丈夫[？?で]|还好[吗嗎]|還好[吗嗎]", "okay"),
    (r"为什[么麼]|為什[么麼]|怎么会[这這]|怎麼會[这這]|どうして|なぜ", "why"),
    (r"难道|難道|莫非|まさか", "impossible"),
    (r"原来如此|原來如此|なるほど", "see"),
    (r"明白[了，]|知道了|了解[！!。]|遵命|わかりまし|わかった|分かった", "understood"),
    (r"不[对對是，！!。]|才不|並非|并非|不要[！!]|いいえ|ううん|違う|いや[、！]", "no"),
    (r"是[啊呀的，。]|好的[，。！!]|没错|沒錯|[嗯恩][，。！!]|そうだ[ねよ]|そうですね|はい[、。！]|うん[、。！]", "yes"),
    (r"嘿嘿|呵呵|嘻嘻|哈[哈啊]|诶嘿|えへ|ふふ|あはは", "laugh"),
    (r"呀[，。！!]|喂[，、!！]|嘿[，。！!]|嗨[，。！!]|ねえ|ねぇ|おい[、！]", "hey"),
    (r"那[个個][、，…]|[呃唔][，…]|あの[、…]|ええと|えっと", "hesitate"),
    (r"怎么会|怎麼會|不可能|そんな[、…！]|うそ[！…]", "shock"),
    (r"什[么麼][？!！…]|[诶欸咦誒啊哎哈][！？!?…]|诶诶|[えあ]っ|ええ[？!！]|なに[？!！]", "startle"),
    (r"[呜嗚唔咕嘖啧][！!…]|くっ|うっ|っ[！!…]", "strain"),
    (r"唉[，…！。]|はぁ|ふぅ|はあ[、…]", "sigh"),
]]
WORDS = re.compile(r"[A-Za-z一-龥ぁ-んァ-ヶ]")
PAUSE = re.compile(r"^[…─―—⋯·・\s]{2,}")
CALLS = {"go", "move", "wait", "danger"}


def intent(frame, unit, roll):
    raw = frame["text"].strip("「」『』“”\"（） \n")
    text = PAUSE.sub("", raw)
    if not WORDS.search(text):
        return None
    mood = "normal"
    focus = frame.get("focus") or ""
    if focus.startswith(unit) and focus in frame.get("cast", []) and frame.get("expressions"):
        mood = frame["expressions"][frame["cast"].index(focus)]
    # A gasp under attack is distinct from a normal hesitation or laugh.
    if re.match(r"唔[⋯…]+[！!]|哈啊[⋯…！!]", text):
        return "startle" if mood == "surprise" else "strain"
    for pattern, cue in OPENINGS:
        if pattern.match(text):
            return cue
    if "？" in text[:36] or "?" in text[:36]:
        return "question" if roll % 3 else None
    if mood == "surprise" and roll % 3:
        return "startle"
    if mood == "anger" and "！" in text:
        return "strain"
    if PAUSE.match(raw) and mood != "smile" and roll % 3:
        return "sigh" if mood == "sad" else "hesitate"
    if mood == "shy" and roll % 2:
        return "hesitate"
    if not roll % 4:
        return {"sad":"sigh", "anger":"strain", "smile":"soft"}.get(mood, "breath")
    return None


def select_reactions(key, frames):
    """Stable on re-read and extended branches. A real voice always wins."""
    last, recent = -100, {}
    for i, row in enumerate(frames):
        if row.get("voice"):
            last = i
            continue
        unit = NAMES.get(row.get("name"))
        if not unit or not row.get("text") or i-last < 2:
            continue
        seed = zlib.crc32((key+"|"+str(i)+"|"+row["text"]).encode("utf8"))
        cue = intent(row, unit, seed)
        if not cue or i-recent.get(cue, -100) < 6:
            continue
        # Reserve the next beat for an explicit battle call or original voice.
        if cue not in CALLS and i+1 < len(frames):
            following = frames[i+1]
            speaker = NAMES.get(following.get("name"))
            if following.get("voice"):
                continue
            if speaker and following.get("text"):
                call = intent(following, speaker, 1)
                if call in CALLS and i+1-recent.get(call, -100) >= 6:
                    continue
        recent[cue], last = i, i
        yield i, unit, cue


def apply_reactions(key, frames, bank):
    if bank:
        for i, unit, cue in select_reactions(key, frames):
            ref = bank.get(unit, {}).get(cue)
            if ref:
                frames[i]["reaction"] = ref

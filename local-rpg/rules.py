"""风灯小队的原创测试规则。只在内存里处理单次行动。"""

from secrets import choice


# 名称、初始生命、初始攻击
UNITS = {
    "kite": ("纸鸢", 9, 10),
    "oak": ("老橡", 34, 3),
    "reed": ("芦笛", 18, 6),
    "flint": ("燧火", 12, 12),
    "bell": ("铜铃", 39, 4),
}
# 名称、生命、攻击、通关奖励
STAGES = [("渡口", 46, 10, 25), ("雾塔", 76, 11, 35), ("浮灯港", 124, 15, 50)]
TRAIN_COST, RECRUIT_COST, MAX_LEVEL = 10, 15, 8


class InvalidAction(ValueError):
    pass


def new_game():
    return {
        "revision": 0, "coins": 0, "cleared": 0,
        "levels": {"kite": 1, "oak": 1, "reed": 1},
        "team": ["kite", "oak"],
    }


def unit(key, level):
    name, hp, attack = UNITS[key]
    return {"id": key, "name": name, "level": level,
            "hp": hp + 4 * (level - 1), "attack": attack + 2 * (level - 1)}


def snapshot(state):
    return {
        **state,
        "roster": [unit(k, v) for k, v in state["levels"].items()],
        "stages": [
            {"id": i, "name": name, "hp": hp, "attack": attack, "reward": reward,
             "unlocked": i <= state["cleared"] + 1}
            for i, (name, hp, attack, reward) in enumerate(STAGES, 1)
        ],
        "rules": {"train": TRAIN_COST, "recruit": RECRUIT_COST, "max_level": MAX_LEVEL},
    }


def battle(state, stage):
    if type(stage) is not int or not 1 <= stage <= len(STAGES):
        raise InvalidAction("关卡不存在")
    if stage > state["cleared"] + 1:
        raise InvalidAction("请先通过上一关")

    _, hp, attack, reward = STAGES[stage - 1]
    fighters = [unit(k, state["levels"][k]) for k in state["team"]]
    turns = []
    # 每回合全队先攻，敌人还活着时只反击最前面的存活队员。
    while fighters and hp > 0:
        damage = sum(f["attack"] for f in fighters)
        hp = max(0, hp - damage)
        turn = {"damage": damage, "enemy_hp": hp}
        if hp:
            front = fighters[0]
            front["hp"] = max(0, front["hp"] - attack)
            turn.update(target=front["id"], target_hp=front["hp"])
            if not front["hp"]:
                fighters.pop(0)
        turns.append(turn)
    if hp == 0:
        state["coins"] += reward
        state["cleared"] = max(stage, state["cleared"])
    return {"won": hp == 0, "reward": reward if hp == 0 else 0, "turns": turns}


def apply_action(state, action, value):
    levels = state["levels"]
    if action == "team":
        if (not isinstance(value, list) or len(value) != 2
                or not all(isinstance(k, str) and k in levels for k in value)
                or value[0] == value[1]):
            raise InvalidAction("编队需要两名不同的已拥有队员")
        state["team"] = value
        return {"team": value}
    if action == "fight":
        return battle(state, value)
    if action == "train":
        if not isinstance(value, str) or value not in levels:
            raise InvalidAction("尚未招募该队员")
        if levels[value] >= MAX_LEVEL:
            raise InvalidAction("已满级")
        if state["coins"] < TRAIN_COST:
            raise InvalidAction("训练所需金币不足")
        state["coins"] -= TRAIN_COST
        levels[value] += 1
        return unit(value, levels[value])
    if action == "recruit" and value is None:
        pool = [k for k in UNITS if k not in levels]
        if not pool:
            raise InvalidAction("已招募全部队员")
        if state["coins"] < RECRUIT_COST:
            raise InvalidAction("招募所需金币不足")
        key = choice(pool)
        state["coins"] -= RECRUIT_COST
        levels[key] = 1
        return unit(key, 1)
    raise InvalidAction("行动或参数不合法")

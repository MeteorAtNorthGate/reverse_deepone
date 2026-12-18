# 风灯小队 · 本地 RPG 服务端实验

这是一个单玩家、单存档的独立样例，使用原创角色、关卡与战斗规则。它只和自带的命令行客户端通信，不包含第三方游戏的协议、资源、账号或图形界面。Python 3.11 及以上即可运行，无需安装第三方包。

## 一次看完编队、战斗和读档

在 PowerShell 里执行以下命令。

```powershell
Set-Location -LiteralPath 'D:\reverse\local-rpg'
python client.py demo
```

演示会启动临时 HTTP 服务，使用独立的临时存档，最后关闭服务并移除该存档。正常游戏进度不受影响。

每回合所有存活队员先攻击。敌人若存活，只反击前排。纸鸢攻击高，但第一回合就会被击倒。把老橡调到前排，纸鸢可以连续攻击四轮，队伍就能通过渡口。胜利带来的 25 金币刚好够训练一次、招募一次。演示会重启服务并比对完整状态。

## 手动尝试

在该目录的第一个终端运行 `python server.py`，用 Ctrl+C 退出。服务只监听 `127.0.0.1:8765`。默认存档是脚本旁的 `game.sqlite3`，可用 `python server.py --db second.sqlite3` 另开存档。此样例无账号验证，仅用于本机实验。

在同一目录另开一个终端。新存档可以按下面的顺序体验。

```powershell
python client.py show
python client.py fight 1
python client.py team oak kite
python client.py fight 1
python client.py train kite
python client.py recruit
python client.py show
```

可以重复过关赚取金币，队员最多 8 级。招募在尚未拥有的队员中等概率选一名。角色 ID、攻击、生命和关卡解锁情况都可用 `show` 查看。

## 接口与存档

- `GET /state` 返回存档版本、队员、编队、金币和关卡进度。
- `POST /action` 接收 JSON。以下请求在新存档中调换两人站位。

```json
{"id":"setup-1","revision":0,"action":"team","value":["oak","kite"]}
```

| action | value | 效果 |
|---|---|---|
| team | 两个不同的队员 ID 组成的数组 | 按前后排顺序保存 |
| fight | 从 1 开始的关卡编号 | 记录回合，胜利时发放金币并更新进度 |
| train | 队员 ID | 消耗 10 金币升一级 |
| recruit | null | 消耗 15 金币招募一名新队员 |

每次新行动都使用新的 `id` 和最近读取的 `revision`。提交成功后版本加一，战斗失败也算一次有效行动。若因超时未收到回执，可用完全相同的请求重试。服务会返回该次行动的原始回执，最新状态需再读 `/state`。手动重跑命令行会生成新的 ID，视为再次执行。

当版本过期或旧 ID 对应的请求内容发生变化时，服务返回 HTTP 409。非法编队、余额不足等返回 HTTP 400。拒绝的请求不会改变存档。存档和回执在同一 SQLite 事务中写入。样例会保留所有成功请求的回执，长期使用时数据库会随行动次数增长。

## 代码与测试

修改 `rules.py` 可以调整数值、战斗顺序和成长规则。`server.py` 负责 HTTP 与 SQLite，`client.py` 提供命令行和临时演示。运行 `python -m unittest -v` 可检查编队、关卡、非法操作、并发结算和重启后的存档一致性。

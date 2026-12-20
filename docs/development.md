# 开发与界面交接

在 `rebuild` 目录执行下方命令。默认端口为 8731，素材根目录为 `..\resources\download`。只做界面实验时，建议另开测试存档。这样可以随意演练拆礼物、抽卡、导入存档，不影响正式进度。

```powershell
python -X utf8 server.py --port 8732 --save-dir .test\design
```

源码版会打开系统默认浏览器。调试时加 `--no-browser` 可以只启动服务。页面使用 ES 模块，无需 npm、前端构建器或外部字体。修改已有 CSS、JS 和 HTML 后刷新即可。服务启动时会列出允许访问的文件，新增文件要重启服务。EXE 内嵌一份快照，重新打包后才会包含源码改动。

## 改版从哪里开始

设计坐标为 **1440 × 810**，原点位于画布左上角。`web/app.mjs` 中的 `fit()` 按视口等比缩放，剩余空间显示模糊背景。提供设计稿时可以按这个尺寸标注。现有样图在 `preview` 目录中。

| 改动 | 结构与行为 | 样式 |
| --- | --- | --- |
| 字体、色板、通用按钮、窗口缩放 | `index.html`、`ui.mjs`、`app.mjs → fit` | `base.css` |
| 顶栏与底栏 | `views.mjs → sections, chrome` | `home.css` 的 `header` 和 `nav` |
| 主页立绘、签名、左侧快捷入口、宣传图、出击按钮 | `views.mjs → home, banner` | `home.css` 的 `.hero`、`.signature`、`.shortcuts`、`.promo`、`.gate` |
| 关卡与路径 | `views.mjs → quest, spots` | `panels.css` 的 `.map`、`.waypoint`、`.stage` |
| 编队、角色、召唤 | `views.mjs → team, units, summon, tile` | `panels.css` 的 `.slots`、`.unitInfo`、`.tile`、`.spell` |
| 回想检索与人物图鉴 | `views.mjs → archive, filtered`、`gallery.mjs` | `panels.css` 的 `.archive`、`.gallery` |
| 阅读、战斗与弹窗 | `scenes.mjs → story, battle, spell, dialog` | `scenes.css`、`panels.css` 的 `.dialog` |
| 图标、角色头像中心点与星盘 | `ui.mjs → shapes, faces, astro` | `base.css` 与各自页面 |
| 存档队列、音乐与操作音效 | `client.mjs` | 音量控制在 `scenes.mjs → settings` |
| 队员表、敌方数值、关卡条件、养成经济 | `game.mjs` | 与 DOM 解耦，可用 Node 单独测试 |

`ui.mjs` 的 `btn(action, body, cssClass, title, disabled)` 生成带 `data-act` 的按钮。`app.mjs` 在文档上统一接收点击，再交给 `handle()`。例如，`go:quest` 进入关卡，`stage:4` 选中 01-05，`storyStage` 打开本篇。换按钮外观或位置时保留它的动作名即可。要改交互顺序，改 `handle()` 里的分支。由脚本、玩家名字或自定义信件生成的 HTML 必须先经过 `esc()` 或用 `textContent` 写入。

`s` 是持久数据，`ui` 是当前会话的画面状态。`draw()` 重绘场景，`show()` 与 `close()` 管理弹窗和计时器。重要数据变更后调用 `persist()`，页面切换本身不写盘。新存档字段要同步更新 `game.mjs` 中的 `initial()` 和 `validate()`，并考虑旧版本升级。阅读书签只记录脚本 ID、已选答案、当前帧和关联关卡。恢复时服务重算路径，避免把整段剧本写进存档。

## 数据流

- `library.py` 用 `CATEGORIES` 显式选择脚本，`PORTRAITS` 和 `EXTRA_ART` 控制能加载的角色 PNG。`manifest()` 提供关卡顺序和可用美术。`100110xxx` 系列只进回想。章节标题、每章 10 关和每关对应一篇的排列均是本地设计。
- `interpret()` 解释 `name`、`msg`、`select`、`if`、`elseif`、`endif`、`val` 等指令，处理常见富文本、立绘槽位、明暗、背景和精确匹配的语音路径。只解释受支持的指令，不执行脚本文本。未回答时停在第一个选项。剧本里有多余或缺失的 `endif`，两个活动还有命名变量组成的嵌套分支。
- `server.py` 仅绑定 `127.0.0.1`。`GET /api/game` 提供清单与进度，`GET /api/catalog` 提供故事索引，`GET /api/story?id=quest/10001/100101001&answers=2` 返回沿指定路线的帧。`POST /api/save` 使用版本号防止旧窗口覆盖新进度，先写临时文件再替换。媒体只能通过已登记的 `/media/` 路径取得。
- `audit.py` 只读扫描原包。在 `inventory` 生成 Excel 可读的 UTF-8 CSV 和 JSON 汇总。`files.csv` 中的「仅登记」表示未接入游戏。不会根据文件名相似程度给对白猜配音，也不会改写原始脚本。
- `build.py` 把入选剧本、媒体和目录打入中间 ZIP，逐项回读比对后再与 `web`、Python 服务打成单文件程序。`release\Reverie.exe` 运行时直接读取包内剧本，无需把几千个脚本解压到工作目录。

## 测试与构建

```powershell
python -X utf8 -m unittest discover -s tests -v
node --test tests/test_game.mjs
python -X utf8 audit.py --verify
python -X utf8 tests/preview.py
```

前三条命令分别验证服务与解释器、离线规则和全部可达选项路径。最后一条单独运行测试服务。它在 `.test` 内使用临时存档，测试页不打入发行程序。打开 `http://127.0.0.1:18731/test.html#home`，用下表的名称更换 `#` 后面的内容，然后刷新。使用真实时间，等待测试页加载完成。每个结果写入 `.test\<名称>.txt`。连续测试同一存档时按下列顺序执行，想从初始状态开始时重启测试服务。

| 名称 | 检查内容 |
| --- | --- |
| `home`、`quest`、`battle`、`story`、`choice` | 主页、关卡、战斗、剧情与选项布局 |
| `go:archive,gallery:` | 从回想进入人物图鉴 |
| `media` | 音频加载、图鉴所有页面的图片解码、音效开关状态 |
| `checkpoint` → `reload` | 在锁定关卡中阅读，刷新后续读，不应解锁战斗 |
| `smoke` | 领取、召唤、强化、编队、收藏、选项、回读、战斗和下一关 |
| `ending` | 阅读第一篇，选择路线，使用技能并结算 |
| `terminal` | 阅读以选项结尾的真实篇目，再跳到下一篇 |
| `retry` | 导入测试用的高关卡低等级存档，战败后再次挑战 |

此次使用 Windows、Python 3.12、Node 24 和 PyInstaller 6.6 构建。请先关闭正在运行的旧 EXE。重新打包需有原始素材和 PyInstaller。当前机器已有所需工具。

```powershell
python -X utf8 build.py
```

源码测试、截图与构建产物均在项目子目录里。Git 只跟踪代码、文档和原创美术。`.env`、个人书信、存档、用户素材的索引、截图和可执行文件均已排除。

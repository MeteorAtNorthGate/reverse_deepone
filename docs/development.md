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
| 分章选景、音乐、碎镜 | `campaign.mjs`、`campaign-panels.mjs`、`encounter.mjs` | `campaign.css`、`chapters/` |
| 编队、角色、召唤 | `views.mjs → team, units, summon, tile` | `panels.css` 的 `.slots`、`.unitInfo`、`.tile`、`.spell` |
| 回想检索与人物图鉴 | `views.mjs → archive, filtered`、`gallery.mjs` | `panels.css` 的 `.archive`、`.gallery` |
| 版本、素材检索和文件预览 | `extras.mjs → extras, sceneRows, files, fileViewer` | `extras.css` |
| 画面、视频连播、定位和音量 | `player.mjs`、`client.mjs → audioPlayer`、`app.mjs → read, scheduleRead` | `extras.css` 的 `#storyMedia`、`.chapterControl` |
| 阅读、战斗与弹窗 | `scenes.mjs → story, battle, spell, dialog` | `scenes.css`、`panels.css` 的 `.dialog` |
| 图标、角色头像中心点与星盘 | `ui.mjs → shapes, faces, astro` | `base.css` 与各自页面 |
| 存档队列、音乐与操作音效 | `client.mjs` | 音量控制在 `scenes.mjs → settings` |
| 立绘超分 | `upscale.mjs`、`app.mjs`、`superres/` | `extras.css` 的 `.qualityRow`，`base.css` 的 `.sprite` |
| 队员表、敌方数值、关卡条件、养成经济 | `game.mjs` | 与 DOM 解耦，可用 Node 单独测试 |

`ui.mjs` 的 `btn(action, body, cssClass, title, disabled)` 生成带 `data-act` 的按钮。`app.mjs` 在文档上统一接收点击，再交给 `handle()`。例如，`go:quest` 进入关卡，`stage:4` 选中 01-05，`storyStage` 打开本篇。换按钮外观或位置时保留它的动作名即可。要改交互顺序，改 `handle()` 里的分支。由脚本、玩家名字或自定义信件生成的 HTML 必须先经过 `esc()` 或用 `textContent` 写入。

`s` 是持久数据，`ui` 是当前会话的画面状态。`draw()` 重绘场景，`show()` 与 `close()` 管理弹窗和计时器。重要数据变更后调用 `persist()`，页面切换本身不写盘。新存档字段要同步更新 `game.mjs` 中的 `initial()` 和 `validate()`，并考虑旧版本升级。阅读书签只记录脚本 ID、已选答案、当前帧和关联关卡。恢复时服务重算路径，避免把整段剧本写进存档。

## 数据流

- `library.py` 用 `CATEGORIES` 显式选择脚本，`PORTRAITS` 和 `EXTRA_ART` 控制能加载的角色 PNG。`manifest()` 提供关卡顺序和可用美术。`100110xxx` 系列只进回想。章节标题、每章 10 关和每关对应一篇的排列均是本地设计。
- `interpret()` 解释 `name`、`msg`、`select`、`if`、`elseif`、`endif`、`val` 等指令，处理常见富文本、立绘槽位、明暗、背景和精确匹配的语音路径。只解释受支持的指令，不执行脚本文本。未回答时停在第一个选项。剧本里有多余或缺失的 `endif`，两个活动还有命名变量组成的嵌套分支。
- `server.py` 仅绑定 `127.0.0.1`。`GET /api/game` 提供清单与进度，`GET /api/catalog` 提供基础故事索引，`GET /api/story?id=quest/10001/100101001&answers=2` 返回指定路线。`POST /api/save` 用版本号防止旧窗口覆盖新进度。基础媒体走 `/media/`。
- `assets.py` 按允许的文件名读取原目录或未压缩的 ZIP64。`scenes.py` 在首次访问时索引扩展回想，用版本、目录、文件名区分同编号脚本。访问 `/api/scenes` 取回想目录，`/api/assets` 取媒体索引和异常状态，`/api/related?path=...` 反查关联篇目。帧中 `still` 记录图片，`clips` 保存按顺序排列的原始文件名，`hold` 记录独立画面的停留毫秒数。多文件指令保留重复的标签，视频最后一段默认循环。
- `#storyMedia` 独立于每句重绘的阅读器。同段视频翻页时保持播放。浏览器从 `/scene-media/` 取原文件，`/play-media/` 会优先取通过校验的可读片段。两个入口都限制在已登记的媒体路径内，支持 HEAD、完整 GET 和单段 Range 请求。ZIP 中的随机读取按原文件长度截断。
- `audit.py --verify` 生成只读盘点结果，并沿每个可达选项确认匹配且可用的画面与语音在播放序列中出现。`inventory/scenes.csv` 按篇列出缺失数量，`missing.csv` 汇总扩展回想中原目录没有的路径。只按路径匹配，保留各版本原文。
- 普通进度保存在 `s`，扩展进度放在 `s.scenes`。从旧存档恢复时补齐新增字段。书签按行和选项恢复，视频从该行对应的片段开头播放。保存不包含媒体内容。
- `build.py` 把基础剧本、媒体及目录写入中间 ZIP，逐项回读比对，再与 `web`、Python 服务和恢复片段打包为 EXE。大资源包在旁边按需读取。源码或 EXE 都可以用 `--assets` 指定独立 ZIP 或 `download` 文件夹。`--resources` 指定含基础故事的完整原目录。

## 交谈和生日信

`web/home-voice.mjs` 根据 `artOf(s,s.cover)` 选取衣装列表。每条交谈是一组有序发言，`unit` 表示正在说话的人，`mood` 表示建议表情。客串伙伴发言时在气泡标明姓名，主页立绘恢复原表情。点击「重听」只重播当前发言。换装轮换位置只保存在本次会话，不增加存档字段。生日祝福按 `s.cover` 独立选择，同领取状态无关。

游戏从 `/api/game` 的 `voices` 取得日中字幕、时长和 MP3 路径。每次发言使用单独的 Audio 实例，只允许当前实例推进下一段。正常播完按 ended 事件切换，静音和缺件按中文字数计时。重绘、开关弹窗、跳转和离开页面都会取消播放和计时器，恢复音乐音量。设置里的语音音量为零时只显示文字。

生成文件位于 Git 忽略的 `web/voices`，由 `build.py` 随网页一起复制进 EXE。没有索引的源码版使用原有三句话。只改 UI 时保留该目录即可。若在新目录构建带配音的版本，先还原该目录或按[配音制作说明](../tools/voices/README.md)重做。测试发行版时在 `tests/check_release.py` 的端口参数后追加 `--voices`，逐条核对索引、MP3 内容和文件指纹。

## 主线演出

按 `manifest.chapters.flat()` 的顺序取场景，每 10 关一章。原脚本目录中有跳号，第 10 章对应 `10011`。回想按实际脚本 ID 查场景。地名、色调和 5 首场景曲在 `web/campaign.mjs`。背景为[各章单独生成的 PNG](chapter-art.md)，共 17 张。

从关卡进入时，`canEnter` 同时核对脚本、关卡号和星数进度。读完先结清书签、登记已读，然后进入战斗。跳过不登记已读。回想和战后回顾传入空关卡号。碎镜先画出当前背景、在场立绘和可见表情，约 190 毫秒时切换底层页面和配乐，碎片继续掉落。转场中锁定输入并暂缓自动战斗。没有可用画布、未加载背景或减少动效时可以直接入场。

原始素材和新增音频走不同的目录。主线短句由 `quest_voice.py` 按说话人和台词选取，优先保留原配音。关卡设定和验证在 `game.mjs`，旧存档默认 `pitch=1.5`、`reactions=true`、`battleSong="auto"`。音高只作用于合成音频。前端用目标与录音之间的半音差计算播放速率，默认播放速率为 1。

### 重建自用音乐

本机的普通 MP3 原件在 `F:\CloudMusic`。运行下列命令需要 NumPy 和 FFmpeg，找不到 FFmpeg 命令时脚本会尝试使用 `imageio-ffmpeg`。

```powershell
python -X utf8 tools\campaign\music.py 'F:\CloudMusic'
```

脚本只读取相应文件名的普通 MP3，保留原件。它调整曲首和响度、去掉封面和元数据，输出到 `web/score`。加 `--force` 重新处理整套音乐。每次运行都会用固定随机种子合成约 1.64 秒的立体声碎镜音效。独立的音乐、音效、语音音量分别控制三类声音。播放长曲目支持分段读取。

| 场合 | 曲目 |
| --- | --- |
| 地图与对话 | StudioEIM《Aquarium》《Sleepy Wood》《神秘的航行》，梶浦由記《A Tender Feeling》《Will》 |
| 普通战 | Wall5 Project《力の解放》，光宗信吉《熱き決闘者たち》 |
| 首领战 | 遠藤正明《Clear Mind》，KIMERU《Overlap》 |

音乐来自本机私人曲库，各曲权利归原权利人。请保留 `web/score`、`web/reactions`、`web/voices` 三个本地目录以便离线重建，三者不随 Git 传输。缺少某组可选音频时仍能运行游戏。手动替换音乐后重启程序。已有浏览器缓存时刷新缓存再试听。

## 表情差分

`library.py` 从 `spriteatlas` 中识别 `smile`、`sad`、`anger`、`surprise` 和 `shy`。相同标签的数字后缀使用同一份差分，`normal`、`unique` 和单独的数字回到原画。对话行的 `expressions` 按 `cast` 的位置排列，同一角色在画面中出现两次时可各自切换。全为原画时省略该字段。扩展回想继续用自己的静帧、视频和语音。

当一组新立绘在 `wait` 后直接被 `spriteoff,all` 清除，解释器把定时镜头存到下一个对话或选项的 `before` 数组。电影式的短镜头不占对白行号，不进入对话记录。顺读时自动播放，点画面可跳到下一镜。打开设置后暂停，续读和回退会直接定位到台词。活动 `event/20198/1042404` 的开场可用于检查四人同屏。

`expressions.py` 读取资源包内的 `reverie/expressions.zip`。源码版从素材文件夹启动时，直接挂载 `..\expression-lab\expressions.zip`。每个编号只开放一个带 CRC 的 `/faces/` 地址。浏览器通过 `/api/game` 收到裁片坐标、边长、表情顺序和地址，`web/expressions.mjs` 负责把表情贴在同一张 1200 单位画布上。放大、滤色、移动都作用于整组图层。普通平滑缩放和 Anime4K 共享同一套差分。

当前基础剧本有 106,785 条可识别的表情指令，覆盖 615 种立绘和表情组合。另有换装和剧本没有直接指定的表情，图鉴可看全部 740 个。模型、裁片和候选图仅留在 `expression-lab`。重做局部差分、替换成品和离线校对见[制作说明](../tools/expressions/README.md)。

## 立绘超分

`settings.upscale` 在新旧存档中默认关闭。关闭时浏览器用 `image-rendering: auto` 显示原 PNG。`web/upscale.mjs` 的 `targets` 指定要替换的大图。切换图片前先在独立的 `Image` 中解码，并核对当前模式、图片编号和节点是否仍然有效。加载期间原图可见。关闭、切换人物和导入存档时，较早的请求不能覆盖新画面。

`POST /api/upscale` 只接受本机同源请求、`X-Game: reverie` 请求头和布尔值 `enabled`。开启时先在常用目录检查 cuDNN 文件版本，不加载第三方 DLL。之后创建 Direct3D 11 硬件设备，编译四个计算着色器并做一次读回自检。需要功能级别 11.0 和 Windows 自带的 `d3dcompiler_47.dll`。cuDNN 检测仅用于提示，未检出时也可正常运行。

`GET /upscale/101403.png` 等请求仅对清单中存在的角色大图生效。Pillow 解码调色板和透明度，GPU 对颜色进行 2 倍超分，透明度按预乘后的双线性覆盖率保留，降低半透明边缘的颜色修正强度。计算任务串行处理，服务端缓存最近生成的 PNG，上限 32 MiB。禁用时释放 GPU 和服务端缓存。原图请求和扩展媒体路径不受影响。

模型是 [Anime4K Upscale + Denoise CNN x2 L](https://github.com/bloc97/Anime4K/blob/master/glsl/Upscale%2BDenoise/Anime4K_Upscale_Denoise_CNN_x2_L.glsl)。`tools/import_anime4k.py` 读取本机 [Magpie](https://github.com/Blinue/Magpie) v0.10.3 附带的参数，不运行 Magpie 或执行外部 HLSL。数值文件与 [许可说明](../superres/LICENSE-Anime4K.txt) 已随程序打包。下面的命令可复核 4,284 个参数，去掉 `--check` 可重新提取。

```powershell
python -X utf8 tools/import_anime4k.py 'I:\Magpie_v0.10.3' --check
```

## 测试与构建

```powershell
python -X utf8 -m unittest discover -s tests -v
node --test tests/test_game.mjs tests/test_home_voice.mjs tests/test_campaign.mjs
python -X utf8 audit.py --verify
python -X utf8 tests/preview.py
```

前三条命令分别验证服务与解释器、离线规则和全部可达选项路径。最后一条单独运行测试服务。它在 `.test` 内使用临时存档，测试页不打入发行程序。打开 `http://127.0.0.1:18731/test.html#home`，用下表的名称更换 `#` 后面的内容，然后刷新。使用真实时间，等待测试页加载完成。每个结果写入 `.test\<名称>.txt`。连续测试同一存档时按下列顺序执行，想从初始状态开始时重启测试服务。

| 名称 | 检查内容 |
| --- | --- |
| `home`、`quest`、`battle`、`story`、`choice` | 主页、关卡、战斗、剧情与选项布局 |
| `go:archive,gallery:` | 从回想进入人物图鉴 |
| `media` | 音频加载、图鉴所有页面的图片解码、音效开关状态 |
| `hdOff` → `hdOn` → `hdReload` | 诺恩的原图、超分与刷新后的设置。`hdAsakaOff`、`hdAsakaOn` 切换到赤井亚纱花。`hdSettings` 显示开启后的设置 |
| `hdGallery`、`hdCampaign` | 快速切人、图鉴小头像保持原图、切回平滑缩放、召唤、剧情和战斗中检查实际解码尺寸 |
| `hdFallback` | 用 `tests/preview.py --no-gpu` 模拟显卡不可用，验证开关回退和原图显示 |
| `faceGallery`、`faceGallery-1001-100107`、`faceGallery-1808`、`faceHd` | 原画与五格差分、换装、围巾遮挡和超分 |
| `faceHome`、`faceTimeout`、`faceSettings`、`faceOff` | 主页交谈、超时恢复、超分与表情开关 |
| `chatTalk`、`chatList`、`chatSwitch`、`chatGift`、`voiceNotes` | 初始静音、新稿、双语列表、人物与服装切换、生日信、合成配音署名 |
| `chatAudio`、`chatGiftAudio`、`chatDuo` | 连点停播、音量、静音与重听、领取后重播、切换到剧情、客串先开口、音乐等整段结束后恢复 |
| `chatMatrix`、`chatDecode`、`chatGiftLong` | 使用临时存档轮换全部 288 段交谈，检查 31 套衣装、日中字幕、气泡边界和 12 句祝福，逐条解码 303 条 MP3，模拟 160 字多行生日信 |
| `chapters`、`mixer`、`campaignMap`、`campaignLocked` | 查看章节与声音面板，遍历 17 章和阅读器，确认未解锁及回想只读 |
| `campaignFlow`、`campaignGlass`、`campaignBookmark`、`campaignBoss` | 实测短语音、跳过迎战、撤退、末句续读、首领曲与关闭动效。Glass 会保留一帧真实碎镜供截图 |
| `campaignMixer`、`campaignDecode` | 试听 4 首战斗曲，切换音高和短句，核对保存、重播和战斗曲名，逐条解码全部可达的 340 个短句 |
| `faceStory`、`faceBranch` → `faceReload` | 按站位换表情，回退重选后重载存档 |
| `faceInterlude`、`faceInterludeAuto` | 定时镜头、主动推进、暂停、回退及续读行号 |
| `checkpoint` → `reload` | 在锁定关卡中阅读，刷新后续读，不应解锁战斗 |
| `smoke` | 领取、召唤、强化、编队、收藏、选项、回读、战斗和下一关 |
| `ending` | 阅读第一篇，选择路线，使用技能并结算 |
| `terminal` | 阅读以选项结尾的真实篇目，再跳到下一篇 |
| `retry` | 导入测试用的高关卡低等级存档，战败后再次挑战 |
| `annexCatalog`、`annexLibrary`、`annexDamage` | 用 `tests/preview.py --packed` 查看全量包的筛选、未引用图片、异常文件与反查 |
| `annexPlayer` → `annexReload` | 用 `tests/preview.py --fixtures` 检查测试视频连播、静音、版本、收藏、跨页面续读和改选分支 |
| `annexStill`、`annexFiles`、`annexLinked`、`annexAudio` | 同一测试素材模式，检查静态画面、文件切换、定位与自动等待语音 |

测试素材模式通过 FFmpeg 临时生成两段纯色视频、一条 3 秒测试音，并使用本地房间背景。自动语音测试要求浏览器允许该测试页播放声音。预览服务优先使用已生成的 `build/stories.zip`。

此次使用 Windows、Python 3.12、Node 24 和 PyInstaller 6.6 构建。重新打包需原始素材、PyInstaller 和 Pillow。当前机器已有所需工具。覆盖旧版之前先关闭运行中的 EXE。想在游玩时做独立测试，可执行 `python -X utf8 build.py --mode code --stage`，新文件写入 `build/staged/Reverie.exe`，不会覆盖发行程序。

```powershell
python -X utf8 build.py --mode plan
python -X utf8 build.py --mode full
python -X utf8 build.py --mode code
python -X utf8 build.py --mode lean
```

这四条命令按需要选一条。默认 `full`，最终复制 `release` 内的 EXE 和同名资源包。

| 模式 | 用途 |
| --- | --- |
| `plan` | 扫描脚本引用和基础界面使用的图片、背景及音乐，只生成 `inventory/prune.csv`，不写资源包 |
| `full` | 保留下载目录的全部 105,270 个文件，包括空标记和未引用媒体。发现未知格式时停止列出样例，以免无声漏包 |
| `code` | 仅重建 EXE，保留旁边的资源包。改 UI 时用这一项即可 |
| `lean` | 另写到 `release-lean`，保留全部脚本和直接、间接引用的媒体。当前可省 17,288,351 字节，排除 57 张图片和一个空标记 |

`pack_assets.py` 使用 ZIP64 存储模式，写入临时文件后核对条目、长度、CRC，再改为正式文件名。完整重建时需额外预留约 41 GB 临时空间。可用 `python -X utf8 pack_assets.py verify` 独立复核完整包。

`media_health.py --recover` 读取资源包，查验图片头尾、视频容器和可用的 MP3 长度字段，生成 `inventory/media-health.csv` 和 JSON。若 FFmpeg 或 Python 包 `imageio-ffmpeg` 可用，会对截断文件做数据包复制并解码到空输出校验，结果写入 `inventory/recovered.zip`。只保留原文件能读出的部分。媒体检查无法保证每一帧都无损。全量构建和精简构建已包含这一步。单独重跑后使用 `--mode code` 更新 EXE。

发布前从单独的目录启动两文件版，另开一个控制台回到项目目录执行检查。第二条命令在测试控制台运行。

```powershell
.\Reverie.exe --no-browser --port 18733
python -X utf8 tests/check_release.py --port 18733 --headers --routes --voices --campaign
python -X utf8 tests/check_upscale.py --port 18733 --all
```

检查会核对当前素材版本的篇目、文件清单、异常标记、原件和恢复片段，以及超过 4 GB 偏移的文件分段读取。含差分的版本还会逐张比对 HTTP 响应与包内 PNG。`--routes` 使用 `build/stories.zip` 重放所有可达路径，核对同一位置的人物与表情。最后一条在测试进程中开关超分，逐张对比 148 张原图与输出的尺寸、透明覆盖率，抽查缓存一致性。省略 `--all` 只抽测 4 张。请勿指向正在游玩的服务。升级素材库后先核对数量变化再更新相应的测试断言。

源码测试、截图与构建产物均在项目子目录里。Git 只跟踪代码、文档和原创美术。`.env`、个人书信、存档、用户素材的索引、截图和可执行文件均已排除。

# 离线表情制作

日常游玩只需 `release\Reverie.exe` 和 `release\Reverie.assets.zip`。这里的程序供本机制作差分使用。以下命令都在 `rebuild` 目录的 PowerShell 中执行。

## 先看成品

双击 [expression-lab/index.html](../../../expression-lab/index.html)。页面直接读取相邻的 `reference` 和 `export`，不需要服务器。可搜人物或立绘编号，切换主线、其他剧情、换装或手工遮挡。左右方向键切换立绘，按住空格对照原画。点击「打开透明贴片」查看五格原文件。每格下方是剧本中的指令数，包含选项分支，0 次表示当前剧本未指定该表情。

| 路径 | 作用 |
| --- | --- |
| `..\expression-lab\downloads`、`cuda`、`.venv`、`node_modules` | 模型、推理程序、定位依赖和图像处理依赖 |
| `roster.json`、`boxes.json`、`points.json` | 立绘编号、使用次数、原图上的脸框和关键点 |
| `source`、`reference`、`inputs` | 160 像素原画裁片、320 像素 Anime4K 参考图、512 像素模型输入 |
| `guides`、`masks`、`protected` | 表情草图、推理范围、最终必须保留的原画区域 |
| `candidates\<组名>` | 每次推理的参数与输出图。只有 [selection.json](selection.json) 选中的图进入合成 |
| `export`、`export-sources.json`、`coverage.json` | 成品图条、每格选图记录和校验结果 |
| `review\final-*.png` | 原画与五个最终表情的对照图 |
| `expressions.zip` | 唯一需要写进游戏资源包的文件 |

表中除代码链接外，工作文件都在 `..\expression-lab`。生成器仅连本机回环地址，无需 DMM 或 NovelAI 账号。不要分发制作环境、模型、用户凭据或 `runner.key`。

## 复用已生成的图

```powershell
node tools/expressions/produce.mjs
node tools/expressions/assemble.mjs
python -X utf8 tools/expressions/publish.py
node tools/expressions/review.mjs --size 122 --rows 10
```

第一条只检查入选候选图与参数，后续三条重做图条、验证并输出本地资源、刷新校对页。无需启动 Anima。全量导出要求 148 张立绘、每张 5 格。导出前检查候选文件、尺寸、透明边界、遮挡、重复格和空格。游戏开发服务需重启才能挂载新版 ZIP。

## 只重做一张立绘

用 `100103` 举例。先用独立窗口启动本机生成器，在另一个窗口执行下面的制图命令。结束后在生成器窗口按 Ctrl+C 释放显存。

```powershell
node tools/expressions/start.mjs
```

```powershell
node tools/expressions/guide.mjs 100103
node tools/expressions/render.mjs --set trial01 --ids 100103 --strength 0.30 --steps 21 --seed 19 --mask
```

- [geometry.mjs](geometry.mjs) 的坐标以原图脸部中心周围 128 × 128 区域的左上角为原点。`obstruction` 描出头发、眼罩、半框眼镜、手套、围巾等。最终合成会让原画透出。镜片边缘和上睫毛应分开描。
- [guide.mjs](guide.mjs) 负责五官草图。模型以 512 × 512 工作，最终只有 256 × 256 的透明裁片，映射回原画的 128 × 128 区域。
- 更改草图、参数或种子后使用新的 `--set` 名称，保留旧候选。若只想改一格，可加 `--moods shy`。选好后在 [selection.json](selection.json) 的 `profiles` 登记参数，在 `overrides` 按立绘或「立绘编号-表情」指定 `set`。`eyes`、`mouth`、`cheeks` 分别控制模型结果在对应位置的混合权重。
- 用 `node tools/expressions/assemble.mjs --ids 100103` 和 `node tools/expressions/review.mjs --ids 100103 --tag sample` 预览。确认后再执行上一节的完整导出。局部预览不会更新完整索引。
- 缺少多张候选时，启动生成器后执行 `node tools/expressions/produce.mjs --render`。按最终选图表分组，仅补缺失的输出。可用 `--ids 100103,101405` 限制范围。同组同名的已完成文件会复用。
- `--draft` 只查看草图合成，输出单独的 `draft` 文件夹。它不会进入正式包。

## 重建制作环境

本机已保留环境。以下信息供更换电脑或重做底图时使用。

1. 使用 Python 3.12、Node.js 和本机留存的 `package-lock.json`、`requirements-lock.txt`。绘图依赖 `@napi-rs/canvas 0.1.80`，定位依赖 CPU 版 PyTorch 2.7.1、ONNX Runtime 和 anime-face-detector。下载与导出脚本使用 requests、NumPy 和 Pillow。
2. [fetch.py](fetch.py) 记录了 [Anima Turbo v1.2、文本编码器与 VAE](https://huggingface.co/circlestone-labs/Anima)、[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp)、[人脸检测](https://huggingface.co/deepghs/imgutils-models)和[关键点模型](https://huggingface.co/hysts/anime-face-detector-hrnetv2)的来源、长度与 SHA-256。`python -X utf8 tools/expressions/fetch.py face points cuda runtime vae encoder anima` 会校验现有文件、续传缺失文件。两份 CUDA ZIP 的文件都在 `..\expression-lab\cuda`，`sd-server.exe` 应直接位于这个目录。保留 Anima 原许可文件和依赖的许可说明。
3. 在模型制作目录保留现有脸框与定位点时可直接跳过定位。新立绘需要先生成 `roster.json`、`boxes.json` 和 `points.json`。必要时可另存 `boxes.review.json` 和 `points.review.json` 覆盖个别坐标。
4. 本地测试版游戏负责提供 Anime4K 放大图。`prepare.mjs` 会短暂开关超分，仅对独立测试端口运行。它复用现有裁片。人工修正了脸框时，先将对应编号的 `source`、`reference` 和 `inputs` 原文件移到备份目录，再重做该编号。

```powershell
python -X utf8 tools/expressions/locate.py roster boxes
..\expression-lab\.venv\Scripts\python.exe -X utf8 tools/expressions/locate.py landmarks
python -X utf8 server.py --no-browser --port 18745 --save-dir .test\lab-preview
```

在另一个窗口执行下面的两条命令。完成后即可关闭测试版游戏，另开生成器并执行 `produce.mjs --render`。

```powershell
node tools/expressions/prepare.mjs 18745
node tools/expressions/guide.mjs
```

## 写入便携版

正常重建用 `python -X utf8 build.py --mode full`。默认素材目录打完整包和精简包时都会读取已通过检查的 `..\expression-lab\expressions.zip`，放在 `reverie/expressions.zip`。只重建代码不会更新资源包。保留现有旧版并在空闲目录构建时，确保额外有约 41 GB 空间。

首次从无差分资源包升级时，`publish.py --attach-staged-copy` 只允许向 `build/portable` 下独立的旧版副本追加一次，且会比对旧版全部条目、偏移、长度、CRC 和新成员内容。不可拿它反复更新已含差分的包。

便携版发布前使用独立测试存档，详见[开发说明](../../docs/development.md)。`python -X utf8 tests/check_release.py --routes` 用 `build/stories.zip` 重放所有基础剧情路径。回退、续读和无对白镜头的测试不会改写玩家存档。

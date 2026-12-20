# 主页交谈、生日祝福与关卡短句

制作目录位于项目外的 [voice-lab](../../../voice-lab/)。试音时打开[离线台词表](../../../voice-lab/index.html)，点「试听」或展开「生日祝福试听」。试听页直接读取 [web/voices](../../web/voices/) 的成品，玩家不需要这一页。

## 台词和衣装

- [catalog.py](catalog.py) 只读取 [home-ja.jsonl](../../../voice-lab/home-ja.jsonl) 里标为 `original_draft` 的新稿。按每条引用的 `row` 分组，按 `turn` 排序。卡蒂亚的 C230 复用 C221。C120 的第二段先播布丽吉特，再播亚纱花。
- [outfits.json](outfits.json) 按人物、衣装外观和话题给每套立绘分配一个或多个三句组。卡号是台词表的本地索引。部分立绘没有完全对应的同款台词，选配仅用于这份礼物。不要根据顺序反推线上卡号。诺恩在程序里的编号为 1014。
- [greetings.json](greetings.json) 保存 12 位伙伴的生日祝福，键是伙伴编号。B1001 对应亚纱花。它们独立于玩家写的生日信，不读取或朗读 `birthday.txt`。
- 291 条记录合并为 288 次交谈，双人接话拆成 6 条录音，共 291 个单人音频，加上 12 条生日祝福，共 303 个文件。读音覆盖放在 `catalog.py` 的 `READINGS`，保留字幕里的汉字。个别专有词如「境門」「聖奠教」按推定读音处理。

## 音高和关卡配音

新版在 [synthesize.py](synthesize.py) 中统一使用 `OFFSET = 1.5`，单位为半音。在 VITS 推理时先补偿时长，再升调并稍减低中频、提亮高频。原版保存在 [before-offset](../../../voice-lab/before-offset/)。默认播放的是重制后的音频，速率为 1。设置面板允许在 −2 至 +4 半音之间试听和保存，手动调整通过播放速率实现，语速也会微变。音乐和原素材中的语音不受影响。

[quest_voice.py](../../quest_voice.py) 根据说话人、台词开头和表情给主线安排稀疏回应。短句前后留出空白，同类语气至少间隔 6 个画面。优先保留已有语音和「小心」「让开」等明确提示，匿名对白和旁白不配音。语气判断使用脚本规则，不能保证每处语境完全贴合。回想中重看同一篇也会听到相同短句。

[reactions.py](reactions.py) 遍历 170 篇主线的 219 条完整分支，复用 10 位主页伙伴的声音，另为 23 位说话人安排参数。共有 340 个成品，时长 0.428 至 1.653 秒。分支中的重复片段分别计算，共有 4,033 处播放点。原始录音和校验数据在 `voice-lab/reactions`，只导出用到的 MP3 和清单。

## 重做

以下命令在 `rebuild` 执行。合成使用独立的 Python 3.12 环境，语音识别另用 `.check`。模型、依赖和校对记录不进发行包。全程使用本地日语推理，不上传台词，也不从游戏回想提取训练素材。

```powershell
$voice = '..\voice-lab\.venv\Scripts\python.exe'
$check = '..\voice-lab\.check\Scripts\python.exe'
python -X utf8 tools\voices\catalog.py
& $voice -X utf8 tools\voices\synthesize.py C001-1 C120-2a C120-2b B1001
& $voice -X utf8 tools\voices\synthesize.py
& $check -X utf8 tools\voices\audition.py
& $voice -X utf8 tools\voices\export.py
& $voice -X utf8 tools\voices\reactions.py --plan
& $voice -X utf8 tools\voices\reactions.py
& $voice -X utf8 tools\voices\reactions.py --export
& $voice -X utf8 tools\voices\sampler.py
```

合成按伙伴加载参数，用可重复的逐句随机种子，按需修正音高、速度和情绪。先去掉多余头尾静音，再做短淡入淡出、响度调整和峰值限制。每次录制都重新解码 MP3，检查采样率、时长、峰值和均方根电平。成品为 44.1 kHz 单声道。

想单独换一条录音时，先留一份同名的 MP3 和 JSON，再给 `synthesize.py` 加 `--take 2 C001-1` 选择另一组随机数。重录后再执行校对和导出。已存在的录音沿用其 JSON 中的版本号。录音目录为空时优先按 `PREFERRED_TAKES` 重建，其他句子默认第 1 版。`STRETCH` 记录逐句时长系数，值越大越慢。

核对 [audit.json](../../../voice-lab/audit.json) 的 `target`、`heard` 和假名差异。机器转写仅用于排查漏字，多音字、口语和专名都可能误识别。要比较音色和语气，请实际试听。更换模型或日语词典后，要对比新旧版时可把原来的 `audit.json` 与 `takes` 一起备份。

关卡语音步骤需要先有本机的 `build/stories.zip`，可以用 `python -X utf8 build.py --mode code --stage` 生成。修改短句规则后，先运行 `--plan` 核对使用范围，再录制和导出。若旧文件不再被引用，先把对应的成品移到制作目录备存。长期留存的原始录音不影响导出。

最后一步 `sampler.py` 拼接试听文件，另写同名日中双语 SRT 字幕。交谈节选依次为 C001-1、C120-3a、C120-3b 和 B1001，祝福合辑按祝福表顺序排列。关卡配音可用时另写 [9 句试听](../../../voice-lab/quest-sample.mp3)，保留旧录音时另写 [升调对比](../../../voice-lab/pitch-comparison.mp3)。试听文件留在制作目录，不增加 EXE 的大小。

只调整分组或翻译时直接导出。生成器校验台词和音色参数的签名以及 MP3 的 SHA-256。模型或后期算法改变时，先保留旧版 `takes`，换一个干净的目录再合成。只在不需要音频的开发预览中使用 `export.py --text-only`，发布前重新执行完整导出。

如果模型不在本机，运行 `python -X utf8 tools\voices\models.py` 下载固定版本的公开模型和 Open JTalk 词典，`--check` 单独下载转写模型。下载支持续传并校验文件。重新创建环境时可以用 [合成依赖](../../../voice-lab/requirements-lock.txt) 和 [转写依赖](../../../voice-lab/check-requirements-lock.txt)。PyTorch 的 CPU 版需要对应平台的 wheel。日语专用环境使用 `pip install --no-deps -r` 安装清单中的全部固定版本，省略英文、中文前端。

## 音源和署名

- 合成程序为 [Style-Bert-VITS2](https://github.com/litagin02/Style-Bert-VITS2)，使用 JP-Extra 推理。基础日语文本模型为京都大学 [ku-nlp/deberta-v2-large-japanese-char-wwm](https://huggingface.co/ku-nlp/deberta-v2-large-japanese-char-wwm)。
- [litagin 的 JVNV F1 和 F2](https://huggingface.co/litagin/style_bert_vits2_jvnv) 和上述文本模型标注 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。[zgock 的 Zonoko](https://huggingface.co/zgock/style-bert-vits2-zonoko-cc0) 标注 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。合成过程中在内存里混合权重并调整语速、音高和风格。三种基础音色衍生出 12 组参数，没有为每个角色训练独立模型。
- [Faster Whisper small](https://huggingface.co/Systran/faster-whisper-small) 仅用于制作端日语转写。游戏不包含模型文件。

## 发行

运行 `python -X utf8 build.py --mode code --stage`。构建流程将 `web/voices`、`web/reactions`、`web/score` 和前端一起嵌入 EXE。语音目录只放 `index.json` 与成品 MP3。播放器沿用原存档的声音开关和语音音量。旧源码没有导出目录时仍可显示三句通用文字。详见[开发说明](../../docs/development.md)。

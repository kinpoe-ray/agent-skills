# 动态海报与交互讲解短片

## 安装与第一次使用

从公开合集只安装这个技能：

```sh
npx skills add kinpoe-ray/agent-skills --skill motion-story
```

Multica 导入地址：`https://skills.sh/kinpoe-ray/agent-skills/motion-story`。安装后在新会话里让助手使用 `motion-story`，或让助手直接读取本目录的 [SKILL.md](SKILL.md)。仅用海报编辑器可以直接打开 [index.html](index.html)。

合集包含源码和可生成的案例，不附三维底图、成片或本机依赖。下文命令从技能目录运行；请将输出路径换成作品目录下未占用的文件名。先试无素材的饮品 HTML，只需 Node.js 20+。需要 PNG 或视频时再看「导出文件」；三维底图可按下文用 Blender 重建。安装地址不要求在作品里添加署名。

## 新题从一个镜头开始

让编程助手读 [SKILL.md](SKILL.md)，给出观众、原始材料和想讲清的问题。比如：「给第一次租房的人看，同样一张床，为什么换个位置就打不开衣柜？按我给的尺寸做一段手机上能看懂的动画。」场景由创作者或编程助手依题编写，工具负责在同一秒比较不同讲法和导出，不是输入一句话就自动产片的在线服务。

自己动手时，从 [导演手册](DIRECTING.md) 里的可运行示例开始。写一个按帧绘制的函数，就能生成两到三种拍法的手机检查图、离线对照页和选定版本的 MP4。只有单图时可直接用 [海报编辑器](index.html)；已有工程原样导出不用重新试镜。

### 先跑一个不需要三维软件的例子

有 Node.js 20+ 即可执行第一行，打开 `offers.html`，停在 4.2 秒切换两种标注。第二杯标价 20 元时，两根吸管一样长，两种优惠都省 10 元。试试先不看总结，能否指出哪一刻反超。其余命令依赖见下文「导出文件」。

```sh
node study/drinks.mjs offers.html
node study/drinks.mjs offers-proof.png
node study/drinks.mjs customer.html --solo
node study/drinks.mjs customer.mp4
```

[两杯饮品](study/drinks.mjs) 是独立新题的例子。虚构门店第一杯 30 元，第二杯原价 10 至 30 元，第二杯半价和两杯都八折互斥，不计其他费用和分以下舍入。PNG 用相同帧号比较两种标注并遮住优胜结论，方便检查画面能否独立说明。`--solo` 只隐藏切换控件，仍内含两版代码。MP4 输出选中版，10 秒、无声。正文和镜头各用同一组价格计算，变价时数字让位给动作。修改示例常量后须重新检查适用范围、阈值、措辞和画面比例。

### 复现《餐桌之外》重拍节选

完整试镜包里直接打开 `compare.html`，切换原片、旧素材重排与重拍光影。结尾试一次窄 15 cm 的反例。三版共用原片 4.70–15.20 秒；HTML 静音，MP4 为选中的重拍镜头配原段合成音。对照页显示完整条件，局部镜头不是两侧净宽都够的证明。

带 `measured` 文件夹可以跳过第一条。只有源码时，第一条用 Blender 5.2 后台生成 15 张图；默认用 CPU，有 OptiX 时可加 `--gpu`。先试景可用 `--width 640 --samples 5`，宽度须为 16 的倍数。使用空目录，勿与三片 `objects` 或建筑 `plates` 混放。在技能目录运行，依赖见「导出文件」。

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P series/objects.py -- measured --only clearance --width 2048 --samples 30
node study/clearance.mjs measured my-proof.png
node study/clearance.mjs measured my-cuts.html
node study/clearance.mjs measured my-cut.mp4
```

[入口](study/clearance.mjs) 管素材、挑选的帧与声音；[取景与标注](study/table.mjs) 管镜头；[试镜工具](study.mjs) 对新题也可用。PNG 是同刻对照表，不是落版。三维图用固定位置采样并插值合成，非逐帧仿真。HTML 需要完整的本地图组才能生成，成品可单独分享。

## 三个能自己验证的判断

拿到三片素材包，打开 `decisions.html` 选片。点画面播放，每条 20 秒。看完试一次片尾提问，也可以随时展开下方条件区。拖动参数或点「看结果」会暂停影片并显示试算画面，进度仍记在原处；点「继续」从刚才的位置看新条件，尚未播放或已经结束时点「从头看」。「怎么算的？」列出假设与算式，「保存参数」下载当前短片的 JSON。页面不会自动保存。

| 短片 | 试一试 | 结论的边界 |
|---|---|---|
| `dining` 餐桌之外 | 把 325 cm 净宽改成 310 cm，35 cm 深的柜子不动。 | 90 cm 桌，单侧通行，桌边到障碍物分别按 82、112 cm 试摆，已含座椅。出自 NKBA《Kitchen Planning Guidelines》第 8 条第 8–9 页的 32、44 英寸，向上取整。不是法定净宽或无障碍标准。俯视图按输入重算，透视图只展示默认场景。 |
| `mix` 消失的转化率 | 把本期老客占比从 20% 改回 80%，看 13% 如何变成 22%。 | 两期各 1,000 名访客，模拟数据。先换组内转化率，再换客群占比。每一步的差额取决于分解顺序，不能直接归因给页面或渠道。 |
| `stay` 两晚的账单 | 第一晚从 5 月 31 日改成 6 月 1 日，看错误算法何时也能算对。 | 虚构规则按住宿日逐夜封顶，与下文 `policy` 按入住日选版本的练习不同。没有连接真实模型、知识库或财务系统。 |

只有源码时，用 Blender 5.2 从 [场景脚本](series/objects.py) 生成九张图。带 `objects` 的工程无需再渲染底图。也可打开 [三片播放器](series/index.html) 一次选入九张图。HTML 会内嵌全部案例，MP4 和 PNG 只导出指定短片。运行环境见下文「导出文件」。

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P series/objects.py -- objects
node render.mjs --series objects dining gallery.html
node render.mjs --series objects mix mix-film.mp4
node render.mjs --series objects stay bill.png
node render.mjs --series objects dining.json my-layout.mp4
```

试景可在 Blender 命令末尾加 `--width 800 --samples 4`，支持 OptiX 时可加 `--gpu`。更换输出目录，不覆盖旧素材。改逻辑和镜头看 [films.js](series/films.js)，改节奏和声效看 [score.js](series/score.js)。修改 JSON 后也可重新生成单页。`--series objects mix` 是三维按键版，`node render.mjs mix` 仍是原有图解版。

## 建筑短片《光的尺度》

同一个问题有两种拍法：图解版直接画出阴影；空间版先让人看到地板上的阳光，再切到剖面找原因。空间版用六张原创三维渲染图合成约 21 秒的动画。窗高 1.80 米，挑檐从窗的计算平面向外量，默认 80 厘米。

**看成片。** 有素材包时，直接打开 `daylight.html`，点画面或「播放」。点「图解版」切换到相同檐深的平面讲解。切换前的进度会保留，拖动进度条或用方向键逐帧查看。点「调太阳」可以改变剖面里的太阳高度角，滑到 66° 再向右移一格，看最后一线直射光消失。滑块实时计算剖面，不会重渲染室内景象。

**改片。** 素材包带 `plates` 目录，里面是六张 JPG 和 `geometry.json`。也可打开 [播放器模板](studio/index.html) 一次选中这七个文件。改节奏、字、转场、音效用 [light.js](studio/light.js)，然后在工程目录里另存成品。HTML 只需 Node.js 20+；PNG 和 MP4 的依赖见下方「导出文件」。

```sh
node render.mjs --daylight plates my-study.html
node render.mjs --daylight plates my-study.png
node render.mjs --daylight plates my-study.mp4
```

**只有源码，或想换檐深。** 用 Blender 5.2 的后台模式跑 [room.py](studio/room.py)，输出到新目录。命令默认使用 CPU，有兼容的 NVIDIA OptiX 设备可在末尾加 `--gpu`。试景可加 `--width 640 --samples 4`；默认输出 2560×1440，每像素采样 40 次。

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P studio/room.py -- plates --depth 80
```

`--depth` 接受 40 到 120 之间的整数厘米。换深度时重建整组，再将导出命令中的 `plates` 换成新目录。单改 JSON 会造成模型和标注不符。图解版只支持 5 厘米一档，其余深度只显示空间版和太阳控制。改相机或雕塑位置，须重新量出球心与半径并更新 `anchors`。改窗高还要同步修改模型、剖面坐标和计算式。

**怎么算。** 假定太阳的水平方向正对窗面，水平挑檐下缘和窗顶齐平，忽略侧向入射及其他遮挡。墙面阴影高度 = 檐深 × tan(太阳高度角)，窗上阴影最多算到窗台。按默认尺寸，30° 时遮住约 26% 的窗高，70° 时遮满；临界角为 arctan(1.80 / 0.80) ≈ 66.04°。这是直射光的几何示意，不能用来判断房间亮度、节能率或日照合规性。

## 试四条能改变答案的短片

打开 [讲解短片编辑页](examples/index.html)，点击上方题目播放，拖动下方参数改变条件。点「保存与二次创作」可以另存单页或 JSON 工程。原来的一图海报仍由 [海报编辑页](index.html) 制作。两个编辑页使用不同的工程格式。

| 题目 | 试一试 | 渲染代号 |
|---|---|---|
| 挑檐能挡住多少阳光 | 深度从 80 改到 40 厘米，比较 70° 时的阴影。窗高 1.8 米，墙上投影为挑檐深度乘太阳高度角的正切值。只演示正投剖面，不是日照模拟。 | `shade` |
| 两份制度如何选 | 把入住日从 5 月改到 6 月。两条虚构条款按入住日生效，报销日不参与计算。这里没有真实搜索或模型调用。 | `policy` |
| 各组转化率都涨，整体呢 | 把老客占比从 20% 调回 80%，剔除客群变化带来的影响。两期各 1,000 人，演示数据不是经营记录。 | `mix` |
| 圆面积为什么有 π | 看 12 个扇形逐步细分成 96 个。上下两条弧边各长半个圆周，极限才是长方形。图形会缩放以适应画面。 | `circle` |

把下列命令中的代号替换成其他代号或保存的工程路径，即可导出对应短片。环境要求见下文。

```sh
node render.mjs shade shade.html
node render.mjs policy policy.mp4
node render.mjs mix mix.png
node render.mjs circle lesson.mp4
```

[讲解源码](examples/scenes.js) 的 `catalog` 定义参数范围和默认值。每个项目只存版本、题目代号、参数值。修改示例计算时要同步检查图形、文字和测试。

## 一张图做动态海报

换图、改字、调节奏，把工程交给下一个人继续改。内置插画和声音由代码生成。离线预览不用账号、服务器或模型密钥。

**Open [index.html](index.html) locally.** Edit the title, caption, color and tempo. Clear the opening prompt to skip the simulated typing. Save a project with its image included, or export a standalone editable HTML file with the commands below. No credit or watermark is required for the original project material.

## 第一次改片

1. 解压完整目录，在现代浏览器中打开 [index.html](index.html)。初始画面是落版，按播放从头看。
2. 点「换一张图」选择不超过 20 MiB 的本地 PNG 或 JPEG。编辑页会缩小过大的图片，保留 PNG 透明背景。也可以用内置插画。
3. 修改标题和副标题。清空「开场输入文字」，再按播放，短片会改成直接展示画面。
4. 拖动进度条逐帧查看。点「保存当前帧」得到 PNG，点「保存工程」下载 `story.json`。页面关闭后不会自动保留改动。
5. 点「另存为单页」，把下载的 `poster.html` 发给别人。对方双击就能接着改，不需要源码目录。已经有编辑页的人也可点「打开工程」载入 JSON。两种文件都内含所选图片。

只下载了一个可编辑 HTML？它也能独立预览、修改和保存工程。要逐帧导出视频，请使用完整源码目录。

## 按内容选开场

| 要讲什么 | 示例工程 | 动作 |
|---|---|---|
| 一张图本身，如摄影、建筑或插画 | [拱廊，内嵌建筑插图](examples/direct.json) | 8 拍，不出现输入框 |
| 一句创作意图与一张结果图 | [侧光，英文排版](examples/process.json) | 16 拍，模拟输入、点击，圆点放大接入画面 |

输入框是动画，不提交文字，也不生成图片。示例不能用来证明真实软件的效果。时长按拍数乘以 60 再除以 BPM 计算，取到最近的视频帧。

## 导出文件

把 `story.json` 放进解压目录。在该目录打开终端。文件名已存在时换一个名字，导出命令不会覆盖旧文件。以下命令都可省略 `story.json` 来使用内置示例。

只打开来源可信的素材与工程。图片文件的字节限制不等于解码后的内存上限，超大像素图片应先缩小再导入。若写入时磁盘已满或导出被中断，可能留下不完整的文件；请确认可用空间并换新文件名重试，核对成品后再分享。

**可编辑单页。** 需要 Node.js 20 或以上。不需要安装 npm 依赖。生成的文件内嵌画面代码、编辑器和当前工程，双击即可打开。

```sh
node render.mjs story.json poster.html
```

**高清落版和视频。** 首次在此目录运行 `npm install`。导出 MP4 还需可从终端运行的 FFmpeg，带 `libx264` 与 AAC 编码器。输出是 1920×1080、60 fps 的 H.264 视频，配 48 kHz 单声道合成音效。

```sh
npm install
npm test
node render.mjs story.json cover.png
node render.mjs story.json film.mp4
```

浏览器预览和离线渲染共用 [film.js](film.js)。字体由系统提供。跨电脑导出或使用中文前先检查 `cover.png`，确保当前系统有相应字形。打字时刻、转场和声音使用同一时钟。网页播放卡顿不改变导出帧率。

## 给编程助手

让助手读取 [SKILL.md](SKILL.md)。支持项目技能的工具也可以把完整文件夹放到自己的技能目录下，文件夹名用 `motion-story`。不使用助手也能完成上面的操作。

> 读这张照片。给观众看建筑中光线的方向，不声称任何性能数据。请选合适的开场，输出一份可继续编辑的工程和离线 HTML。

## 自定义工程

[`story.js`](story.js) 定义了工程格式。`version` 为 1。`title` 是 1 到 20 个字符，`subtitle` 最多 44 个，`prompt` 最多 40 个。三项均为单行。`color` 使用 `#RRGGBB`，`bpm` 为 72 到 156 的整数。`image` 为 `null` 时用内置插画，换图时编辑页会把图片长边缩至不超过 1920 像素并写成内嵌数据。自定义图片建议主体居中。工程不读取网址或本机文件路径。

修改镜头或音效请从 `createFilm` 开始。改内置人物时，`drawFace`、`drawHair`、`drawVisor` 和 `drawJacket` 分别负责脸部、头发、眼镜与衣服。用 `draw(frame)` 定位画面，用 `sound(48000)` 生成音轨。运行 `npm test`，再用两份示例各输出一张落版，确认改动没有破坏另一条路径。

## 复用许可

本目录的原创代码、文档、示例、内置插画、原创三维场景及配套渲染图、短片与合成声音采用 [0BSD](LICENSE)。允许修改、再分发和商用，无需署名。使用者自行加入的图片、字体、文案和外部软件不在这个授权范围内。分享前请核对素材权利、隐私和画面上已有的标识。只需要交换素材时可只发 JSON，不要运行陌生人提供的脚本。

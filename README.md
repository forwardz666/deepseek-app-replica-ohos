<div align="center">

# DeepSeek Replica for HarmonyOS

DeepSeek App Replica 的 HarmonyOS（OpenHarmony）适配版 —— 尽可能复刻 DeepSeek 官方手机端交互与视觉体验的客户端

[![Release](https://img.shields.io/github/v/release/forwardz666/deepseek-app-replica-ohos?style=flat-square&color=2563eb&label=Release)](https://github.com/forwardz666/deepseek-app-replica-ohos/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-HarmonyOS%20%2F%20OpenHarmony-0b57d4?style=flat-square)](https://github.com/forwardz666/deepseek-app-replica-ohos)
[![License](https://img.shields.io/badge/License-GPL%20v3-blue?style=flat-square)](LICENSE)

<br />

[**📥 前往 Releases 下载 HAP 安装包**](https://github.com/forwardz666/deepseek-app-replica-ohos/releases/latest) · [**反馈问题**](https://github.com/forwardz666/deepseek-app-replica-ohos/issues)

</div>

## 项目简介

本仓库是 [DeepSeek App Replica（Android）](https://github.com/LiJiaHua1024/deepseek-app-replica) 的 **HarmonyOS / OpenHarmony 适配版本**，尽可能保留原版的交互与视觉体验。

与官方客户端一样未接入官方账号体系，改为直接使用你自己的 DeepSeek 开放平台 API Key（按量计费，Pay-as-you-go），只要账户额度充裕即可自由使用；所有会话数据均保存在设备本地。

> 本项目是一个独立的移植工程：**ArkUI 原生容器 + ArkWeb WebView** 承载上游的 React Web 交互层，通过 JS 桥把系统能力（API Key 存储、历史导入导出、外链打开等）暴露给 Web 层。所有前端构建产物已随仓库提交，克隆后无需 Node 环境即可直接构建 HAP。

## 与 Android 原版的差异

| 功能 | Android 原版 | HarmonyOS 版 |
|---|---|---|
| 对话、流式回复、深度思考、联网搜索 | ✅ | ✅（Web 层直连 DeepSeek API） |
| Markdown / KaTeX 公式 / Mermaid 图表 / 代码高亮 | ✅ | ✅ |
| 历史会话管理、搜索 | ✅ | ✅ |
| 导入 Android 版导出的数据备份（ZIP） | — | ✅ |
| 导出全部历史对话（进度显示，保存到 `Download/DeepSeek Replica/`） | ✅（SAF 选目录） | ✅（公共下载目录，首次启动申请授权） |
| 外观主题（浅色 / 深色 / 跟随系统） | ✅ | ✅（含系统深浅色自动跟随） |
| 中 / 英多语言 | ✅ | ✅ |
| 服务协议、帮助与反馈等外链 | 应用内浏览器 | 系统浏览器打开 |
| 语音对讲（麦克风录音） | ✅ | ✅（官方 API：AudioCapturer 录音编码 WAV 后调 `POST /v1/tools/asr`；本地免费：系统识别引擎直接采集麦克风做实时识别，音频不出设备、不消耗额度） |
| 朗读回复 | ✅ | ✅（海星 / 暗潮两种官方 API 音色，另可切换系统本地 TTS：免费、离线、不消耗额度） |
| 相册选图发送（多模态输入） | ✅（应用内最近照片网格 + 相册） | 部分可用（手机/平板：图片按钮一步直达系统图库，文件按钮走文件管理器；PC 全部走系统文件选择器；应用内最近照片网格未适配） |
| 保存图片到本地 | ✅（系统图库） | ✅（三级通道存入系统相册：系统保存页 → 相册确认框 → 免弹窗直写；仅 2in1 在全部不可用时退到下载目录） |
| 账户余额与用量统计 | — | ✅（余额走官方 `GET /user/balance`；用量与费用为本机统计，按官方公开价格估算，另提示峰谷时段） |
| 外部 API 聊天 | — | ✅（通用 OpenAI/Anthropic 兼容配置；内置 LongCat 2.5 模板，第一版验证 OpenAI Chat Completions） |
| 返回键 / 侧滑手势状态机 | ✅（含预测性返回动画） | ✅（返回键与侧滑按 Web 协议逐层关闭；预测性返回动画未适配） |

> 当前在 **手机 / 平板 / PC（2in1）设备（OpenHarmony API 26）** 上验证，其他设备形态未逐一测试。

## 更新记录

### v1.0.50

- **LongCat 支持读取 PDF（第一版仅文字型 PDF）**：PDF 只在用户点击发送后处理，App 先用 `pdf-lib` 在本地校验文件签名、是否加密、页数和大小；校验失败不会调用任何远程 API。
- **使用 DeepSeek 文档解析而非 OCR**：校验通过后按 PDF 附件上传 DeepSeek Files API，`purpose=text_recognition`，解析成功后保存 `file_id`。
- **增加文档证据提取步骤**：由于 LongCat 不能直接读取 DeepSeek 的 `file_id`，使用 `deepseek-flash` 从已解析文档中提取与当前问题相关的原文、表格和页码，再交给 LongCat 生成最终回答。
- **PDF 缓存**：同一 PDF 的 DeepSeek `file_id` 写回附件，后续追问复用解析结果，避免重复支付文档解析页数费；DeepSeek 文件按 7 天有效期上传。
- **其他格式不变**：DOCX / PPTX / XLSX 继续本地提取文字；图片继续使用 LongCat 视觉输入；仅 PDF 进入 DeepSeek 文档解析流程。
- **限制**：PDF 最大 100 MB、最多 300 页；本地加密或损坏文件直接拒绝；第一版只处理以文字为主的 PDF，复杂图表/扫描版式的视觉还原留待后续。
- **费用**：文档解析按成功页数计费（每 1,000 页 1.5 元），另加 DeepSeek 证据提取的 token 费用和 LongCat 最终回答的 token 费用。

### v1.0.48

- **LongCat 接入 DeepSeek 联网搜索**：外部 API 下开启搜索后，App 调用 DeepSeek Search API（`POST /v1/tools/search`），取前 5 条结果注入 LongCat 本轮系统上下文，再由 LongCat 流式回答。搜索词和结果会经过 DeepSeek，需要 DeepSeek API Key。
- **搜索来源展示**：回答结束后显示网页数量与前 4 个站点图标，点击复用搜索结果面板查看标题、摘要和链接。
- **搜索状态与错误**：搜索期间显示“搜索中…”，搜索无结果或失败时明确停止本轮并显示原因，不静默降级。
- **费用**：DeepSeek Search API 按成功请求计费，每 1,000 次 5 元；失败、无结果不计费。LongCat 对话费用仍由 LongCat 账户承担。
- 本版采用固定预搜索方案；LongCat 自主决定搜索词与多轮工具调用的方案 B 预留到 v1.0.49 评估。

### v1.0.47

- **修复 LongCat 外部接口非流式输出**：原生 SSE 转发不再等待 `requestInStream` 的 Promise 或完整 `dataEnd` 才发送 headers。现在 `headersReceive`、第一块 `dataReceive` 或请求状态任一先到就立即放行；后续 chunk 逐块送往 Web，恢复逐字显示。
- **修复思考过程不显示**：在流式恢复的基础上补充 `reasoning_content` / `reasoning` / `thinking` 以及对象包裹形式的思考增量解析。LongCat 开启 `thinking` 后应能在回答生成期间显示思考内容。
- **明确联网限制**：LongCat 官方网页版有联网搜索，但公开 API 目前没有内置 `web_search`；本版不会用 DeepSeek 联网冒充 LongCat 联网。外部接口下搜索按钮保持不可用，点击会明确说明原因。
- 本版只处理流式输出与思考展示，联网搜索仍留到 v1.0.48 讨论后再做。

### v1.0.46

- **通用外部 API 聊天**：设置 → 账户 → 外部 API 可配置名称、完整接口地址、协议格式、模型名、API Key 和是否支持 `thinking`。LongCat 2.5 只是预填模板，不写死服务商。
- **内置 LongCat 2.5 模板**：`https://api.longcat.chat/openai/v1/chat/completions`，模型 `LongCat-2.5`，支持流式输出与深度思考参数。
- **原生 SSE 转发**：补齐 `beginChatRequest` / `cancelChatRequest` 的鸿蒙实现，外部请求不再受 `file://` CORS 限制；新增 `testExternalApi`，通过 `GET /models` 做连接测试。
- **可靠切换**：输入框上方使用始终渲染的 DeepSeek / 外部 API 两个固定按钮；会话记录自己的 `providerId`，新会话跟随上次选择，回答底部显示外部模型名。
- **能力边界**：外部接口第一版只承担聊天；智能搜索自动置灰。DeepSeek 继续负责联网、语音、文档和余额。没有 DeepSeek Key 时也可以只用外部接口聊天。
- **已知限制**：OpenAI Responses 与 Anthropic Messages 配置入口已保留，但第一版只在 OpenAI Chat Completions（LongCat 2.5）上做端到端目标验证。

### v1.0.45

- **启动画面与桌面图标分开处理**：之前把两者当成同一张图，反复在「白底突兀」与「桌面无底色」之间摇摆。现在按各自场景区分：
  - `start_icon.png` —— **透明底**，素材只有蓝鲸；底色由系统窗口背景提供（浅色 `#FFFFFF` / 深色 `#151517`），深色模式不再出现白色圆块。
  - `icon.png` —— **白底圆角**（22% 圆角半径），作为桌面/应用列表图标；白底保证在任意壁纸上都能看清，圆角与系统图标风格一致。

### v1.0.44

- **修复深色模式下启动页出现白色圆底**：图标之前自带白色圆形背景，而深色模式的启动窗口背景是 `#151517`，中间那块白圆非常突兀。现在图标改为**透明背景**，只保留蓝色鲸鱼，底色完全交给系统窗口背景（浅色 `#FFFFFF` / 深色 `#151517`），两种模式都自然融合。桌面图标同样使用透明版本。
- 蓝鲸在深色底（4.21:1）与白底（4.33:1）上的对比度接近，透明方案在两端都清晰可辨。

### v1.0.43

- **图标配色与比例按官方样式修正**：改为**蓝色鲸鱼 + 白色背景**（此前是白鲸配蓝底，反了）。图形宽度占画布 81.5%、水平垂直居中，与官方 App 图标实测一致（原为 66%，偏小）。「深色模式下另有深蓝底」的设计一并取消，保持单一白底。

### v1.0.42

- **替换应用图标为 DeepSeek 官方鲸鱼标志**：取自 deepseek-ai 官方仓库 `DeepSeek-V2/figures/logo.svg`（MIT 协议），从原图的横版组合标志中提取纯鲸鱼路径，矢量重绘为 1024×1024 正方形图标——品牌蓝 `#4D6BFE` 满幅背景、白色鲸鱼居中占 66%，四周留足安全边距以适配系统圆角与圆形裁切。`start_icon` 另出圆形版，避免启动页二次裁切露出直角。
- 说明：本工程使用的 OpenHarmony 26.0.0 SDK 的打包工具不支持 `layered_image.json`（分层图标，`app_packing_tool` 会报 `failed to init parameter map`），因此采用单张自适应图标方案——这也是鸿蒙对单图标的标准做法，圆角由系统统一施加。

### v1.0.41

- **彻底作废历史「高级设置」配置（含模型名）**：v1.0.40 只清了 `endpoint` 却保留了 `model`，于是请求仍带着第三方模型名 `LongCat-2.5`，被 DeepSeek 官方拒绝（`The supported API model names are…`）。现在 `readChatConfig` 每次读取都校验：只要 endpoint 非空、或 model 不是 `deepseek` 前缀，就整体回落到官方默认，并把干净值同时写回 localStorage 与原生 preferences。

### v1.0.40

- **修复「深度思考 / 智能搜索」开关消失**：这两个开关原本包在 `customEndpoint ? null :` 里——配了自定义端点就整组隐藏。而高级设置已在 v1.0.39 移除，用户无法查看或清除历史遗留的端点值，开关于是永久消失且无从恢复。现在开关**始终显示**，且开/关完全由用户控制，不再被端点配置静默覆盖（`createReply` 里同样的压制一并去掉）。
- **一次性清理遗留端点**：启动时若读到非空 endpoint，回落到官方默认并写入 `replica:chat-config-reset-v1` 标记，只执行一次。避免"看不见的配置"继续产生副作用。

### v1.0.39

- **移除「高级设置」**：该页只用于配置模型名 / 端点 / 协议格式，属于小众场景（默认全部走官方端点即可），入口分别位于账户页与 API Key 界面，两处一并移除，组件与相关文案（14 个键 × 2 语言）同步删除。
- **修复「设置」按钮退出后仍保持高亮**：侧栏底部按钮用 `@media (hover: hover) { &:hover }` 做悬停底色，而该媒体查询在本 WebView 中恒为真，触摸后 hover 状态在松手、甚至关闭设置页之后仍然粘着，看起来像一直处于选中态。现在移除悬停底色，改用 `:active` 提供按下瞬间的反馈，并清除 `-webkit-tap-highlight-color`。

### v1.0.38

- **按需求移除多接口/模型切换功能，回归单一 DeepSeek**：v1.0.25～v1.0.37 引入的 Provider/Model 体系（接口管理页、模型胶囊、多服务商切换）整体移除，Web 源码从 v1.0.24 备份恢复。多接口源码完整保留在 `_backup-v1.0.37-20261123-201619/`，需要时按其中 MANIFEST.json 的步骤还原。
- 保留期间验证过的独立改进：新装用户 TTS/语音识别默认本地离线（免费、不出网）；选 API 音色/官方识别但未配 Key 时给出明确提示；余额查询不再被自定义端点阻挡。
- （v1.0.39 起高级设置已按需求移除）
- 期间修过的底层问题随本版一并生效：ArkWeb 未注册 `onAlert/onConfirm/onPrompt` 导致的 JS 阻塞已在原生侧兜底（v1.0.27）；抽屉手势不再吞掉普通点击（v1.0.28）。

### 已知问题备忘

本 WebView 中「点击后出现的界面」事件传递不可靠（浮层列表、原生 select 的 change 均无法送达，连续 9 版复现）。涉及此类交互的功能（如将来的列表式选择器）建议走原生桥接（ETS `bindMenu`/`ActionSheet`）实现。

### v1.0.37

- **模型切换改为「点胶囊循环切换」**：经过九轮验证，本 WebView 中一切「点击后出现的界面」（浮层列表、原生下拉的 change 事件）都收不到，而胶囊自身的 click 从第一版起始终有效。于是彻底放弃选择列表：点一下胶囊切到下一个模型（所有服务商的模型排成一个环），toast 显示新模型名；能力降级时在 toast 里附加说明。想指定某个模型仍可去「设置 → 接口管理」里「设为默认」。

### v1.0.36

- **select 的选择结果改用原生 `change` 监听接收**：原生下拉能展开、能选中（内核行为），但 React 的 `onChange` 收不到——与此前浮层列表项同样的合成事件问题。现在在 `useEffect` 里用 `addEventListener('change', ...)` 接收内核派发的 DOM 事件，彻底不经过 React 事件系统。

### v1.0.35

- **模型选择改用原生 `<select>`**：连续六种自制浮层方案（内嵌、portal、Modal、阈值、委托、原生捕获监听）都无法让列表项收到点击——同一弹层里胶囊和遮罩的事件都正常，唯独列表项失灵，判断是 WebView 对浮层内元素的命中测试问题。改为一个伪装成胶囊的原生 `<select>`：点击展开由内核渲染的系统选项列表，选择后 `onChange` 由内核派发，完全不经过自制浮层。
- 能力降级提示改为切换后 toast 说明，不再弹确认框。

### v1.0.34

- **模型条目改用原生捕获阶段监听**：React 合成事件在这个弹层内对列表项完全失效（同一弹层的胶囊、遮罩都正常，唯独条目无响应）。改为在 `document` 上用 `addEventListener(..., true)` 于捕获阶段接管，按 `data-provider-id` / `data-model-id` 识别目标，彻底不经过 React 事件系统。

### v1.0.33

- **模型列表改为事件委托**：弹层已能正常打开，但逐条按钮的 `click` 仍收不到。现在不再依赖每个条目自己的事件，而是把 `pointerup` 委托到遮罩层，用 `data-provider-id` / `data-model-id` 识别点击目标。只要事件能从 DOM 冒泡上来就能处理，规避了单个元素事件不派发的内核差异。

### v1.0.32

- **修复模型弹层「闪一下就消失」**：上一版用 `pointerup` 打开弹层，浏览器随后仍会合成一次 `click`，这一枪落在刚出现的遮罩上，把弹层立刻关掉（幽灵点击）。现在打开时记录时间戳，遮罩关闭在 400ms 内不生效；弹层改为自建 portal 结构，以便插入这层保护。

### v1.0.31

- **模型选择条目改为 `pointerup` + `click` 双绑并去重**：弹层能正常打开，但点条目无反应，说明 `click` 的合成在这个 WebView 里不可靠。现在按下抬起即触发（`pointerup`），`click` 作为兜底，300ms 内重复触发自动忽略。选择成功会立即弹出一条显示模型名的短提示，便于确认点击是否真正到达。

### v1.0.30

- **模型选择改用全应用统一的 `Modal` 组件**：之前自己画浮层，无论挂在输入框内还是 portal 到 body，都绕不开侧滑手势的干扰。现在直接复用 `base/Modal`——它是应用里唯一长期验证过的弹层（portal 到 body、`z-index: 1000`、遮罩用于关闭、自带返回键拦截），行为与设置页弹窗完全一致。

### v1.0.29

- **模型选择改为底部弹层，彻底脱离侧滑手势范围**：上一版只在手势层加了位移阈值，但手势一旦判定为拖拽就会 `setPointerCapture` 独占指针，内部按钮仍然收不到点击，反而更难点。现在面板通过 `createPortal` 挂到 `body`，不经过手势层；同时手势层不再抢指针捕获，并且只有抽屉进度变化超过 2% 才拦截事件，普通点击一律放行。

### v1.0.28

- **修复模型面板点选无效（第三次定位，终于找到根因）**：侧滑抽屉手势在**捕获阶段**处理 `pointerup`，只要横向位移超过 `touchSlop=8px` 就调用 `preventDefault()`。手指按在按钮上抬起时的自然抖动很容易超过这个值，于是普通点击被当成拖拽——按压高亮出现了、`click` 却被引擎取消，面板不关、模型不换，看起来就是「卡死」。现在改用整段手势的跨度判断，只有真正拖动（超过两倍阈值）才当手势，否则放行点击；模型胶囊与面板也标记 `data-drawer-gesture-ignore`，彻底退出该手势的判定范围。
- 面板选项去掉 `:hover` 样式、改用 `data-active`，并清除 `-webkit-tap-highlight-color`：此前移动端触摸后 hover 态粘住，会出现「两个条目同时变蓝」的假选中。

### v1.0.27

- **修复切换模型时整个界面卡死（真正的根因）**：ArkWeb 若未注册 `onConfirm` 回调，JS 的 `window.confirm` 会**永久阻塞渲染线程**——不报错、不放行、界面失去响应。切换模型时的「能力降级二次确认」正好用了它，所以点一下模型就卡住。现在两处都换成应用内确认框（`ConfirmDialog`），并在原生侧显式注册 `onAlert` / `onConfirm` / `onPrompt` 三个回调兜底，任何遗留的 `confirm()` 都会立即返回「取消」而不再挂起。

### v1.0.26

- **修复切换模型后卡住**：在欢迎页（尚未建立会话）点选模型此前什么都不做，因为切换只写会话级记录而新会话还没有 id。现在这种情况会改全局默认，下一条消息直接用新模型。
- **修复胶囊不刷新**：会话选择改由 store 承载，切换后立即重渲染，不再需要手动触发。
- **接口管理替代高级设置**：原先的高级设置（模型名 / 协议 / 端点 / Key）已完全被接口管理覆盖，入口移除；旧入口统一跳到接口管理。接口管理中新增协议格式勾选与各格式路径编辑，删除高级设置不会丢能力。
- **服务商模板扩充并可搜索**：内置 24 个服务商（国内 13 家、海外 10 家、自定义），改为可输入搜索的下拉对话框，支持中文名与别名（如输「豆包」命中火山方舟、输「claude」命中 Anthropic）。

### v1.0.25

- **多接口（Provider / Model）**：设置 → 账户 → 接口管理，可添加任意服务商（内置 LongCat、Moonshot、SiliconFlow、OpenRouter、智谱模板，也可自定义），一个服务商下挂多个模型。保存前会先验证端点与 Key，通过后自动拉取模型列表并探测能力（探测结果可手动改）。
- **对话时切换接口**：输入框上方新增模型胶囊，显示当前模型（如 `LongCat-2.5`）。选择按会话记忆，新会话跟随全局默认；在有历史会话中切到能力更弱的模型会二次确认。
- **能力按模型声明**：思考 / 联网 / 图片 / 文档四项能力挂在模型上。当前模型没勾的能力，输入框开关会置灰并说明原因，请求里也不会带对应参数。
- **每条回答标注模型**：消息底部显示该条用的接口与模型，切换接口后历史仍可追溯。
- **DeepSeek 回归本职**：DeepSeek 作为内置接口常驻、不可删除（可改名），即使没配 Key 也保留灰色占位。它继续负责联网、语音、文档解析；对话可以完全交给第三方。
- **DeepSeek Key 改为可选**：不填也能用第三方聊天。相应地，新装用户的 TTS 与语音识别**默认改成本地离线**（免费、不上传音频）；选了 API 音色或官方识别却没配 Key 时会明确提示，不会静默失败。
- **余额查询解绑**：余额属于 DeepSeek 账户，只要配了 Key 就能查，与对话走哪个接口无关。

### v1.0.24

- **修复用量统计全部显示 `NaN`**：记账时把协议字段（`input_tokens` / `cache_read_input_tokens` / `output_tokens`）显式映射成账本字段，此前字段名不匹配导致累加成 NaN；同时给读取账本加了数值清洗，历史脏数据自动归零。

### v1.0.23

- **账户余额**：设置 → 账户顶部显示余额总额，并拆分「赠金」与「充值」；点按可手动刷新，余额不足时给出提示。仅在使用官方端点时可用。
- **用量与费用统计**：设置 → 账户 → 用量与费用，按「今日 / 近 7 天 / 近 30 天」汇总对话与语音的 token 用量和费用，对话与语音分色展示，另附今日分时费用柱状图。
- **峰谷时段提示**：输入框下方常驻一行，显示当前处于高峰还是空闲时段及其倍率（高峰单价为空闲的 2 倍）；周末与中国法定节假日按空闲计。
- 说明：官方未提供用量/账单查询接口，用量统计只累计本机、本应用发起的调用，费用按官方公开价格估算，实际扣费以开放平台账单为准。

### v1.0.22

- **本地语音上线**：设置 → 语音新增「本地 TTS（免费）」与「语音识别 → 本地免费离线识别」。朗读与识别均调用系统 Core Speech Kit，音频不出设备、不消耗 API 额度；原有两种音色更名为「海星(API)」「暗潮(API)」。
- **本地朗读修复**：按引擎 `CompleteResponse.type` 区分「合成完成」与「播放完成」，长回复不再只读开头几个字。
- **深色模式修复**：长按非当前会话不再出现白底白字（按压态改用主题色变量）；启动图消失到首帧绘制之间不再闪白。
- 应用图标与启动图更新。

## 下载与安装

请前往 [GitHub Releases](https://github.com/forwardz666/deepseek-app-replica-ohos/releases) 页面获取最新发布的 HAP 文件。由于应用采用侧载方式分发（未上架应用市场），安装需要以下任一方式：

- **开发者模式 + hdc 安装（推荐）**：在设备的「设置 → 关于」中连点版本号开启开发者模式，随后：
  ```bash
  hdc install dsreplica-1.0.45-unsigned.hap
  ```
- **DevEco Studio 签名后安装**：使用 DevEco Studio 的「Build → Build App(s)/Hap(s)」或在工程中配置你自己的 `signingConfigs` 签名后安装。仓库内的 `build-profile.json5` 出于安全考虑未附带任何签名材料。

## 使用步骤

1. 安装并打开应用，进入「设置」。
2. 在 API 配置中填入你在 [DeepSeek 开放平台](https://platform.deepseek.com) 申请的 API Key。
   - 如需使用外部 API：设置 → 账户 → 外部 API，填入接口地址、模型名和 Key；内置 LongCat 2.5 模板可直接补 Key 后保存。
   - 没有 DeepSeek Key 时也可以只用外部 API；联网、文档和 DeepSeek API 语音会保持不可用。
3. 返回主页面即可开始对话；输入框上方可切换 DeepSeek / 外部 API。首次启动会申请「下载目录」权限（用于导出历史对话到 `Download/DeepSeek Replica/`）。使用语音输入时系统会询问麦克风权限。
4. 如需迁移数据：在 Android 版中使用「导出所有历史对话」生成备份 ZIP，在本应用中导入即可。

## Web 层来源与许可

`web/` 目录中的客户端来自 **[@LiJiaHua1024/deepseek-app-replica](https://github.com/LiJiaHua1024/deepseek-app-replica)**（GPL-3.0），本仓库在其基础上做了 HarmonyOS 适配，主要改动：

- `src/app/android.ts` —— 对齐鸿蒙原生桥契约（`window.DeepSeekAndroid`，覆盖存储、导出、选择器、录音、系统语音与原生 HTTP 流）
- 语音输入 / 朗读接入 `@hms.ai.textToSpeech`、`@hms.ai.speechRecognizer`
- DeepSeek 保持为内置基础设施；新增通用外部 API 聊天配置，内置 LongCat 2.5 模板但不写死服务商
- 移动端交互修复（hover 粘滞、动态界面事件传递等）

本项目同样以 **GPL-3.0** 发布，与上游一致。上游原版面向 Android，其 `android/` 目录保留在 `web/android/` 中仅作参考。

---

## 技术架构

项目采用 ArkUI 原生容器承载 Web 交互内核的架构：

- **ArkUI 原生层**：基于 ArkTS 与 OpenHarmony SDK 26。`entry/src/main/ets/` 由主页面（`Index.ets`，承载 ArkWeb WebView）、JS 桥（`DeepSeekBridge.ets`）与服务层（`services/`）组成。封装系统能力：API Key 与配置的本地存储、历史对话导出（Base64 分块传输写入公共下载目录）、图片保存（三级通道写入系统相册）、麦克风录音、系统本地 TTS 与端侧语音识别、外链打开、权限申请等。
- **Web 交互层**：与上游 Android 版同源的 React 18 + TypeScript 构建产物（`entry/src/main/resources/resfile/web/`），包含 KaTeX、Mermaid 与 Prism.js 排版渲染，直接由 ArkWeb 从本地加载，无需网络。
- **通信协议**：Web 层通过 `window.DeepSeekAndroid` 桥对象调用原生方法，原生通过 `CustomEvent` 向 Web 层派发异步事件（导出进度、朗读状态、识别结果等）。系统语音能力在 OpenHarmony SDK 中没有 `@kit.CoreSpeechKit` 声明，原生层按其运行时模块名（`@hms.ai.textToSpeech` / `@hms.ai.speechRecognizer`）通过 `requireNapi` 直接加载；接入方式参考了 [Deepseek GO（HarmonyOS）](https://github.com/APXS114514/DeepSeekGo-Harmony)。

## 源码构建

### 环境要求

- DevEco Studio（或配置好的鸿蒙命令行环境：Node.js、Hvigor、OpenHarmony SDK 26）

### 构建步骤

```bash
# 1. 克隆代码
git clone https://github.com/forwardz666/deepseek-app-replica-ohos.git
cd deepseek-app-replica-ohos

# 2. 构建 Web 层（仅在改动前端时需要；产物替换到 resfile/web/）
cd web
pnpm install --frozen-lockfile
pnpm build                      # 输出到 web/dist
cd ..
rm -rf entry/src/main/resources/resfile/web
cp -r web/dist entry/src/main/resources/resfile/web

# 3. 构建 HAP（DevEco Studio 打开工程构建，或命令行）
hvigorw assembleHap --mode module -p product=default --no-daemon
```

第 2 步可跳过：仓库已包含 Web 层构建产物，只改原生壳时直接执行第 3 步。

构建输出：`entry/build/default/outputs/default/entry-default-unsigned.hap`（未配置签名时）。发布包按 `dsreplica-<versionName>-unsigned.hap` 命名，版本号取自 `AppScope/app.json5`。

> 命令行构建需让 `OHOS_BASE_SDK_HOME` 指向的目录下存在以 `compileSdkVersion`（如 `26.0.0`）命名的 SDK 子目录。若本机 SDK 目录名是版本号（如 `26.0.0.18_1`），可建一层链接再指向它：
>
> ```bash
> mkdir -p ~/ohos-sdk && ln -sfn /path/to/sdk/26.0.0.18_1 ~/ohos-sdk/26.0.0
> OHOS_BASE_SDK_HOME=~/ohos-sdk hvigorw assembleHap --mode module -p product=default --no-daemon
> ```
>
> 工程级 `build-profile.json5` 不要写 `runtimeOS` 字段：命令行 hvigor 的 schema 只接受 `HarmonyOS`，写了会让 OpenHarmony 构建在配置校验阶段直接失败。

> Web 层源码已随本仓库提供（`web/` 目录），无需再去上游拉取。上游原版面向 Android，其 `android/` 子目录在 `web/android/` 中仅作参考，不参与鸿蒙构建。
>
> **若用 webpack 代替 rspack 构建**（rspack 的 native binding 在部分 ARM 环境没有预编译包）：仓库提供 `web/webpack.config.mjs`，先安装构建依赖，再执行：
>
> ```bash
> cd web
> npm install --no-save --legacy-peer-deps webpack webpack-cli html-webpack-plugin copy-webpack-plugin style-loader css-loader esbuild-loader esbuild
> npx webpack --config webpack.config.mjs
> ```
>
> 注意让 `.ts` 走 `esbuild-loader` 的 `loader: 'ts'`、`.tsx` 走 `loader: 'tsx'`。两个都用 `tsx` 会把 `.ts` 里的 `<T>(x) => ...` 泛型箭头函数误判成 JSX 元素而报错。

## 项目结构

```text
├── AppScope/                        # 应用级配置（应用名、图标、bundleName）
├── entry/
│   └── src/main/
│       ├── ets/
│       │   ├── bridge/              # JS 桥：系统能力封装（存储、导出、图片、语音、权限）
│       │   ├── entryability/        # UIAbility 入口（首启权限申请、窗口底色）
│       │   ├── pages/               # 主页面（ArkWeb 容器）
│       │   └── services/            # 系统能力实现（存储、导出、图片保存、录音、系统语音）
│       ├── resources/
│       │   ├── base/                # 应用资源（图标、权限说明文案）
│       │   ├── dark/                # 深色模式资源覆盖
│       │   └── resfile/web/         # React Web 层构建产物（随仓库提交）
│       └── module.json5             # 模块配置与权限声明
├── web/                             # Web 层源码（TypeScript + React，源自上游 Android 版）
│   ├── src/                         # 界面、状态、请求、语音等全部前端代码
│   ├── android/                      # 上游 Android 工程，仅作参考，不参与鸿蒙构建
│   └── rspack.config.ts             # 默认构建配置
├── scripts/
│   ├── restore_binaries.py          # 从 base64 清单还原二进制资源
│   └── binary-assets.*.b64          # 图标与字体的 base64 清单
└── build-profile.json5              # 工程构建配置（未含签名材料）
```

## 免责声明

本项目仅供个人技术研究与跨平台移植学习交流使用，非 DeepSeek 官方发布版本。项目内所有商标、标识及版权均归其各自所有者所有。

## 开源协议与致谢

本项目采用 [GPL-3.0 许可证](LICENSE)。

本项目的 Web 交互层与整体设计源自 **[DeepSeek App Replica（Android）](https://github.com/LiJiaHua1024/deepseek-app-replica)**，感谢原作者 **LiJiaHua1024** 的高质量开源工作 —— 本仓库的鸿蒙适配正是建立在这一基础之上；部分基础代码源自 DeepSeek 官方开源的 [chat-demo](https://github.com/deepseek-ai/chat-demo)（MIT 许可证），依其条款保留原作者版权声明。

系统语音能力（本地 TTS 与端侧语音识别）的接入参考了 **[Deepseek GO（HarmonyOS）](https://github.com/APXS114514/DeepSeekGo-Harmony)**（MIT 许可证，作者 **APXS114514**）。本仓库在 Core Speech Kit 的引擎创建形态、朗读的 `playType` 播放模式、端侧识别由引擎直接采集麦克风而非写入音频文件等关键细节上，均得益于该项目的实现。如果只想找一个专注鸿蒙原生的 DeepSeek 客户端，推荐直接使用它。

对上述所有先行者与开源社区贡献者的成果表示敬意与感谢。

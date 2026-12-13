# 研面 AI · 保研模拟面试

研面帮助准备夏令营、预推免和九推的同学反复练习一场复试。考官从简短的自我介绍开始，结合考生的回答、课程、简历或论文追问。没有科研经历也能从自己学过的课程和感兴趣的问题谈起。

**两种练习方式**　完整面试支持材料预审、语音或文字作答、逐轮追问和复盘。专项重练可以直接选题，无需先完成面试，也可以从历史记录中找回原题。

![研面首页与专项重练入口](docs/images/home.png)

## 快速运行

本地版在 Windows 上使用 Python 3.12、Node.js 24 和 npm。请先安装 Git、Python 启动器及 Node.js，在 PowerShell 中执行以下命令。

```powershell
git clone https://github.com/Zhang-B666/YanMian-AI.git
Set-Location YanMian-AI
.\Demo.cmd
```

首次启动会创建虚拟环境、安装依赖、生成示例并构建网页。打开 [本地演示站](http://127.0.0.1:3001/) 体验预设流程，**无需模型密钥**。这些本地链接只在相应服务运行时可用。

要使用自己的材料、动态追问和 AI 反馈，先复制配置模板。

```powershell
Copy-Item backend/.env.example backend/.env
```

编辑 `backend/.env`，将 `AI_BASE_URL` 和 `AI_MODEL` 设置为所用 OpenAI 兼容服务的接口地址与实际可用的模型名。增加 `AI_API_KEY` 并填入自己的密钥，或用 `AI_KEY_FILE` 指向仓库外的 UTF-8 密钥文件。模型需支持流式对话和 JSON 对象输出。模型服务可能收费，仓库不含密钥、账号、面试数据或模型权重。

```powershell
.\Stop.cmd
.\Start.cmd
```

打开 [本地正式站](http://127.0.0.1:3000/)。文字练习无需安装语音模型。录音转写和考官语音的可选安装方法见下文。停止本地服务可运行 `.\Stop.cmd`。

## 技术栈与目录

| 目录 | 技术 | 主要职责 |
| --- | --- | --- |
| [frontend/src](frontend/src) | Next.js、React、TypeScript、Tailwind CSS、Radix UI | 目标选择、上传、面试间、复盘和专项训练 |
| [backend/app](backend/app) | FastAPI、Pydantic、SQLAlchemy、SQLite、PyMuPDF | 解析材料、管理面试轮次、流式进度、评分及重练记录 |
| [backend/app/agents.py](backend/app/agents.py) | 异步 OpenAI 兼容客户端 | 预审、判答、出题与报告生成 |
| [backend/app/voice.py](backend/app/voice.py) | sherpa-onnx、SenseVoice、Kokoro | 语音转写和中英文语音合成 |
| [frontend/preview](frontend/preview) | 独立 Next.js 入口 | 使用隔离的示例数据展示完整流程 |
| [deploy](deploy) | Caddy、systemd、[托管入口](backend/hosted.py) | 邀请注册、登录、按账号独立存储和正式站打包 |

## 面试流程

1. 双击 `Start.cmd`，或在服务运行期间直接进入 [首页](http://127.0.0.1:3000)。端口 3000 和 8000 仅监听本机。
2. 在首页选择或填写目标院校、报考方向和面试强度（温和、严谨、高压），再进入材料页。可设置夏令营、预推免或九推，补充导师方向与跨考说明。支持粘贴文字及多份文件，包括简历、成绩单、论文、个人陈述、研究计划、项目、竞赛、实习及其他材料。
   - 支持有文本层的 PDF、DOCX、PPTX、XLSX、TXT、MD、CSV、JPG、JPEG 和 PNG。每份限 10 MB，PDF、幻灯片和工作表各最多 60 页或张。扫描 PDF 可将重点页导出为图片。图片使用本机 Windows 文字识别，小字、公式和表格可能错漏，请确认成绩、数字和姓名。
3. 先检查预览，移除无关或敏感段落。预审最多 60 段，长论文建议保留摘要、方法和主要结果。点击「生成材料预审单」后才调用外部模型。可按来源或待核实内容筛选预览。确认后页面按后端完成批次显示已审阅的段数、已用时间和准备状态。点击「查看预审单」后核对风险提示。更改设置或材料需重新预审。
4. 可先试听声音、检查麦克风和摄像头，点击「开始模拟面试」后才计时。陈教授先邀请考生简短自我介绍，再结合自述和提交材料追问。没有科研经历也可以从课程、学习兴趣、实习或自学经历谈起。可全屏、打开本机镜像、隐藏字幕或点击画面打断播报。下方输入框可展开。「材料」「对话」「教练反馈」分别显示原文、历史问答与上一轮评议。教练反馈默认收起。温和、严谨、高压都会追问技术细节，临近结束时讨论未来研究计划。支持 15 或 25 分钟，最后 50 秒为提交宽限，最多 18 轮。模型等待、播报和语音转写均计时。
   - 「自动播放语音」默认开启，关闭即停止当前声音，后续题目也保持关闭。点击画面打断只影响当前题。若浏览器拦截声音，手动打开开关即可。点击「语音作答」会停止播报。首次录音需授权麦克风，点击「结束录音」或满两分钟后在本机转写。可以回听本题最近一次录音，切题或刷新即清除。正式场次的当前题文字草稿暂存在当前标签页，刷新可以恢复，提交成功后清除。可校对、补录或打字，按 Ctrl + Enter 提交。未经提交的语音转写不参与评分，复盘只依据提交的文字。
5. 在 [面试记录](http://127.0.0.1:3000/history) 继续或查看已结束的场次。只有提交过的回答会参与评分。报告依次展示「材料分析」和「面试分析」。原题按满意度筛选，默认折叠，展开后可看回答、理由和建议。重练独立保存，不改动正式对话和报告。若报告生成中断，可以重新生成。关闭网页不会暂停计时。要停服请双击 `Stop.cmd`，建议先等待正在提交的回答和报告处理完成。

## 专项重练

[打开本地专项重练](http://127.0.0.1:3000/practice)。首页与导航均可进入。可选自我介绍、专业基础、英语表达、报考动机，也可自己输入题目。提交后查看反馈，回看、重答或删除独立练习记录。专项作答不改变正式面试评分。

![独立专项练习](docs/images/practice.png)

### 面试原题重练

[面试记录](http://127.0.0.1:3000/history) 汇总已生成报告的优先练习、待改进题和重练过的题目。可直接打开原题查看任务、过关标准及历次反馈。判分将参考原报告标准和考查要点。重练通过后，依次间隔 1、3、7 天复习，提前重复通过不跳级，未通过重新进入待练。按北京时间计算日期。清单根据现有记录在本机计算，删除原场次后同步移除。专项重练页也会列出待练的面试原题。

## 独立演示站

用 `Demo.cmd` 单独启动，正式站没有演示入口或演示路由。[材料准备过程](http://127.0.0.1:3001/#preparing) 使用固定时序。两个网页独立构建，共用本机语音服务。

[独立演示](http://127.0.0.1:3001/) 可以直接跳到[预审](http://127.0.0.1:3001/#review)、[第 7 轮追问](http://127.0.0.1:3001/#turn-7)、[复盘](http://127.0.0.1:3001/#report)或[第 6 轮的重练结果](http://127.0.0.1:3001/#retry)。在演示里可以查看材料、切换轮次、展开教练反馈和筛选诊断。模拟回答和时间固定。演示有独立的语音开关，可以试用打字、本机播报与录音转写。试答不评分。「恢复示例」可返回预设回答。演示不调用云端模型，不读写个人草稿或正式面试记录。

页面与正式版共用组件。仅执行 `npm.cmd --prefix frontend run build:demo` 时，构建前会在独立进程运行 `backend/demo_fixture.py`。它用公开材料、模拟问答、内存数据库与预设模型返回值走正式接口，检查追问、结场、报告和重练，再生成 `frontend/preview/demo.json`。若修改模型提示词或新增情境，请同时检查脚本中的示例话术和反馈，并用真实模型另行验证。预设评分不衡量在线模型的实际表现。

演示的材料来自[作者公开学术履历](https://si1entt.github.io/)、[公开推免经历](https://dut-future-guide.github.io/stories/huluoming/)及其论文 [FocalJudge](https://aclanthology.org/2026.acl-long.1410/)。履历为去除个人标识后的摘要。问题、个人贡献描述、作答和评分均为模拟，不能代表作者的实际申请材料、面试或表现。

## 语音与面试架构

- 语音模型需要另行下载。先运行一次启动脚本安装依赖，再执行 `.venv\Scripts\python.exe backend/setup_voice.py`。该命令会下载约 239 MB 的 [SenseVoice 离线识别模型](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/tree/main)和词表，依次尝试 ModelScope 与 Hugging Face。文件大小和 SHA-256 摘要均通过校验后才会安装到 `backend/models/sensevoice`，已有的合格文件直接复用。使用系统备用语音时需启用普通话和英语语音包。语音不可用时可以继续文字练习。
- 使用 Edge 或 Chrome 在本机打开。浏览器将麦克风信号转成单声道 16 kHz PCM，即每秒采样 16000 次的音频。本机服务按停顿分段转写，不将录音发送给外部模型，也不将录音保存在面试记录中。正式回答提交的文字会发送给所配置的模型服务。语音转写可能误识专业名词、数字和英文缩写。
- 考官语音使用 [Kokoro v1.1 中文模型](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh)，[sherpa-onnx 双语模型包](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html) 的第 68 号男声音色。迁移时运行 `.venv\Scripts\python.exe backend/setup_examiner.py`，下载约 365 MB，校验后生成固定开场白。个性化追问仅在本机合成，不保存音频文件。
- `frontend/src/voice.ts` 负责播放、录制、转写和取消，`backend/app/voice.py` 提供本机语音接口，`say.ps1` 在本地神经语音模型不可用时调用 Windows 备用声音。考官为生成的静态人物图，窗光、浮尘与发言波形由页面渲染。长问题在播放过程中预先合成下一段。后端根据问题、回答和材料调整下一问的考查重点。复盘保留逐题证据、过关标准和独立重练记录。
- 交互参考 [InterviewGuide](https://github.com/Snailclimb/interview-guide) 的录音和播放状态控制、[职面](https://sspai.com/post/119223) 与 [Lollipop](https://lollipop.plus/) 的模拟面试体验，以及 [Big Interview](https://support.biginterview.com/en/article/practiceai-qxju4/) 的逐题反馈。

## 模型连接排查

连接建立失败会自动重试一次。遇到读取超时或已经开始返回内容时不会自动重发。材料页提示模型故障后，可点「检测模型连接」，它仅向预审模型发送一条固定短消息，会消耗少量额度。检测成功后点击「生成材料预审单」继续。若仍无法连接，请检查当前网络或代理是否可访问配置的模型服务。服务运行状态接口仅验证本机程序。

## 隐私与配置

- 后端从 `backend/.env` 指向的 UTF-8 密钥文件读取授权信息。也支持通过环境变量 `AI_API_KEY` 设置。请勿将密钥写进前端、仓库或截图。文件移动后修改 `AI_KEY_FILE` 并重新启动服务。
- 配置模板中的服务和模型仅为示例。每次预审、判答、生成后续考官发言、复盘和重练都会产生真实模型调用，费用和速度取决于服务商。材料超过 10 段时分批处理。可用 `MODEL_PRECHECK`、`MODEL_CRITIQUE`、`MODEL_INTERVIEW`、`MODEL_REPORT` 分别指定兼容模型。
- 原文件在本机解析，不持久保存。当前标签页的会话存储中会保留设置和未提交的材料草稿。常见手机号、邮箱和 18 位身份证号按规则遮盖。姓名、学校、学号、项目机密等仍需自行检查。预审、对话、复盘和重练会将所需的目标信息、处理后的文本和对话发送给服务商。
- 资料、会话、评分和重练存在本机 `backend/interview.db`，不加密。删除记录会移除该场次的本机数据库记录，无法撤回此前已发送的内容。本机入口不提供多用户隔离，请勿将端口暴露到公网或在不可信的共享电脑使用。
- 反馈是模型根据文字给出的练习建议。对证据缺口的提醒不能用于判定学术不端，分数也不能推断录取概率。

### 托管版

`deploy/package.py` 按清单打包托管版，不包含演示路由、用户数据和密钥。托管版需配置 HTTPS、账号存储目录、服务端模型凭据和邀请码，不能直接公开本机单人端口。托管版的材料解析与语音转写由服务器完成。请在提交前核对并移除敏感内容。

## 院校资料和适用范围

[院校库](http://127.0.0.1:3000/schools) 可按校名、常用简称、拼音、地区和学科搜索。未匹配的院校可以手填，只依据个人材料和方向练习。

本地快照收录 459 所院校，学校信息参照教育部 2026 年全国高等学校名单，学科信息来自第二轮“双一流”名单与第四轮学科评估。985、211 为历史背景标签。该库不代表当年具有推免资格或招生名额的完整清单。推免通知单独注明年份和适用单位，只有匹配的学校与报考方向才会使用对应条款。练习深度由产品设计，具体考核以当年院系公告为准。

更新资料时，按 `backend/data/sources.json` 的 xls、double、four 分别保存为 `output/sources/uni.xls`、`moe.pdf`、`4.pdf`。在项目根目录运行以下命令，检查未匹配学校、历史校名和标签数量，再重启后端。通知及适用专业在 `backend/app/schools.py` 的 notices 中单独维护。

```powershell
.venv\Scripts\python.exe -m pip install xlrd pypinyin
.venv\Scripts\python.exe -c "import pymupdf,pathlib; p=pathlib.Path('output/sources/moe.pdf'); p.with_suffix('.txt').write_text(''.join(page.get_text() for page in pymupdf.open(p)),encoding='utf8')"
.venv\Scripts\python.exe backend/data/build.py
```

## 开发与验证

当前使用 Python 3.12 和 Node.js 24。新环境先按 `backend/.env.example` 建立自己的 `backend/.env`。Windows 启动脚本会在缺少运行环境时创建虚拟环境、安装锁定依赖和构建前端。修改网页源码后请停服并执行 `npm.cmd --prefix frontend run build`，再启动。

本机开发时可在两个 PowerShell 窗口分别运行以下命令，先停掉生产服务。

```powershell
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
npm.cmd --prefix frontend run dev
```

执行回归测试和前端类型检查。后端测试使用内存数据库和模拟模型响应，不消耗真实 API 额度。

```powershell
.venv\Scripts\python.exe -m unittest discover -s backend
npm.cmd --prefix frontend run check
```

会话锁和报告任务由单个服务进程管理，请使用单 worker。状态逻辑在 `backend/app/engine.py`，模型调用在 `agents.py`，解析脱敏在 `materials.py`，数据库和接口在 `db.py`、`main.py`。前端路由在 `frontend/src/app`。预审候选题、模型配置和系统提示词仅在服务端使用。

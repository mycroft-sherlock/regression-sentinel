# 软件回归巡检员 · Regression Sentinel v0.3.0

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE) [![Preview release](https://img.shields.io/badge/release-v0.3.0-blue.svg)](https://github.com/mycroft-sherlock/regression-sentinel/releases/tag/v0.3.0)

**Try in 3 minutes / 三分钟先看真实报告：** Catch a deliberately injected 14 CSS px layout shift even when business assertions pass. 普通业务断言全部通过时，仍检测到故意注入的 14 CSS px 布局偏移。

[快速上手 · Quickstart](QUICKSTART.md) · [Download preview · 下载预览版](https://github.com/mycroft-sherlock/regression-sentinel/releases/tag/v0.3.0) · [Tester feedback · 试用反馈](https://github.com/mycroft-sherlock/regression-sentinel/discussions/1)

[![Watch the bilingual demonstration / 观看真实报告演示](regression-sentinel-demo-cover.png)](https://github.com/mycroft-sherlock/regression-sentinel/raw/refs/heads/main/regression-sentinel-demo.mp4)

[Watch or download the demo video / 观看或下载短片（无声双语字幕）](https://github.com/mycroft-sherlock/regression-sentinel/raw/refs/heads/main/regression-sentinel-demo.mp4)

MIT applies to original project software and documentation as described in [third-party notices](THIRD-PARTY.md). The accepted historical release tag and ZIP remain unchanged. / 原创部分按 MIT 授权，第三方内容遵循原许可；历史标签及已验收 ZIP 不变。


**同一套操作，两个版本自动跑。** 针对本机开发/测试网站，不依赖人工逐页截图与核对。比较真实浏览器中的操作结果、截图、控制台异常和运行时错误，生成可离线查看的报告与证据目录。通过后才进入发布流程；退出码也能接入 CI。

**v0.3 新增：** 可指定页面关键元素，检测缺失、重复、角色、禁用标记、可见性与坐标/尺寸退化（默认容差 2 CSS px）。即使截图变化未超阈值，也能触发门禁。每个失败/不稳定分组可导出独立复跑配置，每次完成的套件生成 JUnit XML 供 CI 读取。

**v0.2 保留：** 每组可重复 1–5 次；逐一比较同版本的截图、观察值、错误和步骤表现，区分重复通过、重复退化与不稳定（不稳定不算通过）。可选保留每一步的截图，在失败发生的同一步骤对照基线与候选。

![实际巡检报告](report-preview.png)

[不稳定判定示例](stability-preview.png) · [真实项目元素级偏移对照](fit-trial-preview.png) · [元素探针报告](structure-preview.png)

## 试用（Windows / macOS / Linux）

1. 解压本项目，使用 Node.js 20 以上。在目录运行 `npm ci`。
2. 安装 Playwright Chromium：`npx playwright install chromium`（首次需要下载；若已有兼容 Chromium，也可设置 `CHROME_PATH` 或传 `--browser`）。
3. 不需要自己的项目就能验证：`npm run demo -- demo-evidence`。它会在临时本地端口起三个合成测试站点，测试正常/正常、正常/故障、故障/正常，并实际检查退出码与每组测试结果。
4. 运行 `node repeat-test.mjs` 可以实际复现不稳定测试和重复退化；`node structure-test.mjs` 可验证元素级变化、JUnit 和实际定向重跑。打开输出的 `demo-evidence-regression/report.html`，查看折扣金额错误、布局损坏与 JavaScript 异常的证据。（也可解压随包附带的 `sample-evidence.zip` 直接查看已生成报告。）

## 用于自己的 Web 项目

将待发布的两个版本分别运行在不同的**本机测试端口**（例如 4100、4200）。复制 `demo-scenario.json`，用测试专用选择器与虚构数据定义操作路径：

```bash
node cli.mjs run --config my-scenario.json --base http://127.0.0.1:4100 --candidate http://127.0.0.1:4200 --out review-001
```

输出目录必须不存在，避免覆盖历史证据。在 JSON 根部设置 `"repeat": 3, "captureSteps": true` 即可开启重复巡检与同一步骤截图。核心配置与各动作详见 MANUAL.md。每个场景及视口在独立、全新浏览器上下文运行基线和候选，不访问真实个人浏览器档案。

- **0**：本次配置涉及的所有操作、观察值、结构探针和视觉阈值通过。
- **1**：健康基线对应的候选出现断言失败、新错误、差异超阈值、元素结构变化或缺失 checkpoint。
- **2**：基线不健康、重复结果不稳定、无效配置或执行环境失败；不应把未知状态当作通过。

## CI 与定向重跑

完整运行都输出 `report.html`、`report.json`、`junit.xml`，每个场景×视口是一个 CI test case。退化为 failure，不稳定或不可信基线为 error。仍应使用原始 CLI 退出码判断是否允许发布；浏览器启动/配置失败可能未生成 JUnit 成品。CI 需要由调用方先启动两个独立、可重置的本机版本，保留退出码并按隐私要求归档证据。不包含真实的 GitHub Actions runner 验证。

失败分组的报告链接可打开或保存 `replay-config.json`，保留同场景、视口、重复次数、阈值与步骤。让相同两个测试版本运行，使用该文件作为 `--config` 并选择新的 `--out` 即可单独尝试复现。服务器状态、随机性和原版本代码不是配置文件的一部分，重跑不能保证必现。

## 限制与隐私

只支持 loopback HTTP(S) Web 开发测试目标，不是桌面应用、游戏引擎或移动真机通用测试框架。重复运行是有限次采样，不能证明故障永远不会偶发，也不能判断不稳定来自应用还是环境；两版本必须使用可重置的独立测试数据，浏览器上下文隔离不重置服务端状态。不同浏览器/字体/运行环境可能造成视觉差异；像素匹配为启发式（忽略抗锯齿），有意设计改动应人工审查。页面的服务器、重定向及浏览器内部网络活动不能由这个应用级拦截器安全隔离；请只测试自己控制的可信本地应用，不把它当网络沙箱。默认拦截至非目标 origin 的常规路由请求，阻断 WebSocket 和 Service Worker，故不适用于依赖它们的场景。本机测试地址也可能接入真实服务，必须用虚构/测试专用数据和不产生真实外部操作的路径。

元素探针不采集元素文字、input 值或 HTML，但其选择器、角色和布局仍可能敏感；不是完整 DOM diff、可达性或无障碍审计。报告、复跑配置包含截图引用、观察值、错误及配置字面值，可能敏感；仅本地生成，不自动上传。Mask 是截图局部遮罩，不保证删除所有隐私。无需真实凭据，不支持读取当前用户会话。不要复制未经审查的测试报告至公共 GitHub。

当前版本通过 Node 单测及真实 Chromium 测试，详见 TEST-RESULTS.md。尚未进行 Windows/macOS 真实安装、Chromium Stable 多版本及 Firefox/Safari 测试。不是安全审计或完整质量保证。

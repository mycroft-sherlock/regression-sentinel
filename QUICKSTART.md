# Regression Sentinel v0.3.0 · Quickstart / 快速体验

**A 14px layout regression can pass every ordinary business assertion.** Compare two trusted local Web builds, gather screenshot and element-level evidence, and distinguish repeated regressions from unstable results.

**一个 14px 的布局回归，可能通过全部普通业务断言。** 用同一套测试路径对比两个可信本机 Web 版本，定位视觉及元素级差异，并区分重复退化与不稳定。

## 1. See a real report without installing anything / 免安装先看报告

1. [Download the v0.3.0 pre-release ZIP / 下载 v0.3.0 预览版 ZIP](https://github.com/mycroft-sherlock/regression-sentinel/raw/refs/tags/v0.3.0/regression-sentinel-v0.3.0.zip) and extract the folder. / 下载并解压。
2. Extract its `sample-evidence.zip` to another folder. / 继续解压附带的 `sample-evidence.zip`。
3. Open `synthetic-regression/report.html` in a browser. The report shows deliberately injected calculation, visual and JavaScript failures. / 用浏览器打开上述 HTML，查看故意注入的计算、视觉和 JavaScript 故障。
4. Open `fit-layout-css-mutated-copy/report.html` for a real trial against a temporary copy of Fit Layout Studio: only the candidate's status label was shifted by 14 CSS px; all ordinary assertion/observation checks passed. / 查看实际项目临时副本的 14 CSS px 位置偏移案例，普通业务断言和观察值全部通过。

The evidence is synthetic or from a deliberately mutated temporary copy. It does not imply that the original published Fit Layout Studio contains the defect. / 证据来自合成测试或故意注入故障的临时副本，不代表已发布的尺寸试装台本身存在此故障。

## 2. Run it yourself / 自己实际跑一次

Requires Node.js 20+, npm, and Playwright Chromium. Browser and dependency setup may download files; Linux may need system browser dependencies. / 需要 Node.js 20+、npm 与 Playwright Chromium；首次安装依赖和浏览器需下载，Linux 可能需要系统依赖。

In the extracted project directory / 在解压的项目目录运行：

```sh
npm ci
npx playwright install chromium
npm run demo -- trial-001
```

The demo starts three fictional local test sites, compares clean/clean, clean/broken and broken/clean, verifies the expected exit codes 0/1/2 and checks all outcomes automatically. The demo script itself should finish successfully when these expected faults are found. Open `trial-001-regression/report.html`. Choose a new prefix when repeating; output directories must not already exist.

演示自动启动三个合成测试站点，比较正常/正常、正常/故障、故障/正常，并断言退出码 0、1、2 正确。故意注入的故障被检出时，演示脚本本身应成功结束。打开 `trial-001-regression/report.html`。重跑时更换输出名前缀，避免覆盖证据。

## 3. Compare your own two builds / 对比自己的两个版本

Keep both versions running independently on trusted loopback ports, such as 4100 and 4200. Copy `demo-scenario.json` to `my-scenario.json` and adapt paths, stable selectors, test input and expected assertions to your application. Use fictional or test-only data.

分别启动两个可独立重置的可信本机 Web 版本，例如端口 4100 和 4200。复制 `demo-scenario.json` 为 `my-scenario.json`，将路径、稳定选择器、测试输入与预期断言改成自己的应用；使用虚构或测试专用数据。

```sh
node cli.mjs run --config my-scenario.json --base http://127.0.0.1:4100 --candidate http://127.0.0.1:4200 --out review-001
```

Set `"repeat": 3, "captureSteps": true` in the JSON root for repeated checks and optional same-step screenshots. Enable named element probes inside checkpoints to detect structure or geometry changes. / 在 JSON 根部设置上述参数开启重复巡检与同一步骤截图；在 checkpoint 中添加具名元素探针可比较结构或位置变化。

| CLI exit / 退出码 | Meaning / 含义 |
|---|---|
| 0 | Configured checks passed / 已配置检查通过 |
| 1 | Candidate regression detected with healthy baseline / 健康基线下检测到候选退化 |
| 2 | Inconclusive, unstable, invalid setup or execution error / 不确定、不稳定、配置无效或执行出错 |

A completed suite writes `report.html`, `report.json`, `junit.xml`. Nonpassing groups have a standalone `replay-config.json`; use it with the same local test versions and a fresh output path. Exit codes are the CI gate; startup failure might not produce JUnit. / 完整套件生成前三个文件；未通过分组包含独立复跑配置。服务器状态不会被复跑配置还原，偶发故障不保证复现；启动失败可能不会生成 JUnit。

## Limits / 限制

- Preview, not a universal test framework. Trusted loopback HTTP(S) Web apps only; not for arbitrary sites, desktop apps or live transactions. WebSocket and Service Worker workflows are unsupported. / 仅用于可信本机 Web 测试，不是安全沙箱或全平台测试框架。
- The tool runs defined scenarios; it does not generate tests or repair bugs for you. Repetition cannot prove absence of flakiness. / 需人工定义测试路径，不自动修复故障；有限次重复不能证明永不偶发。
- Never use real credentials or unredacted private reports. Screenshots, selectors, observations and replay configs may contain secrets. / 使用测试专用数据，分享截图和配置前检查敏感信息。
- Linux Chromium testing verified; real Windows/macOS installation, GitHub Actions runner and other browsers are not yet independently verified. / 已实测 Linux Chromium；Windows/macOS 真实安装、GitHub Actions runner 与其他浏览器尚未验证。

**More / 进一步了解**: [Manual / 手册](https://github.com/mycroft-sherlock/regression-sentinel/blob/v0.3.0/MANUAL.md) · [Test results / 实测记录](https://github.com/mycroft-sherlock/regression-sentinel/blob/v0.3.0/TEST-RESULTS.md) · [Feedback / 试用反馈](https://github.com/mycroft-sherlock/regression-sentinel/discussions/1)

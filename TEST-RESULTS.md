# 实测记录 v0.3.0 · 2026-12-30

环境：Node 24.24.0，Playwright 1.62.1，Chromium headless 158.0.8127.0（临时 Linux 二进制）；所有测试站点位于本机回环端口。以合成测试数据及已发布项目临时复制品测试。

- `npm run check` 语法通过，`npm test` **32/32**。原 25 项继续通过；新增元素 schema、布局容差、属性和匹配数、基线健康优先、独立复现、JUnit 映射与坐标精度边界。
- `CHROME_PATH=/tmp/chromium node structure-test.mjs`（最终代码再次执行）：七场景每组两次，**14 次真实双版本配对**：
  1. 正常对照 2/2 通过。
  2. 位置偏移 14px，两次均发现 x 变化；视觉比值阈值为 1，单靠像素阈值不会失败。
  3. 角色、nativeDisabled、ariaDisabled 变化，两次均发现。
  4. 候选元素消失（匹配数 1→0），两次发现。
  5. 候选重复匹配（1→2），两次发现。
  6. 基线选择器失效，两次均不确定，不归咎候选。
  7. 基线与候选同步布局波动：两次配对均通过，同版本比较发现 x 变化，组判不稳定。
  随后使用自动生成的局部复现配置重跑位置偏移，**2 次真实配对**再次定位 x 变化；全部原报告字节不变。JUnit XML 解析得到 7 testcases / 4 failures / 2 errors；独立复跑 1 testcase / 1 failure，未包含原始诊断、标题或选择器。
- 真实先前项目 Fit Layout Studio v0.3.0：从批准发行 ZIP 复制四个 dashboard 文件到两个临时目录，仅在候选 CSS 追加状态标签相对偏移 14px。两视口各两次，**4/4** 找出 before/status 与 after/status 的 x 偏移，apply 元素不变；所有业务断言及观察值通过，视觉差异比值阈值设为 1 以隔离此功能。两组均 repeated-regression，exit 1，JUnit 2 failures。原项目 ZIP 与 Regression Sentinel v0.1/v0.2 ZIP SHA256 均未改变。
- `node repeat-test.mjs` **18 次真实配对**继续通过脚本的精确验证：稳定通过、重复退化、偶发失败、两个版本同步画面波动、基线不健康、缺失遮罩拒绝补充截图。JUnit 6 testcases / 2 failures / 3 errors。
- `npm run demo -- /tmp/regsent-v03-demo` **18 次配对**，三场景×两视口×三种版本组合。正常6/6通过（0%像素变化）；候选故障6/6探测（¥90 vs ¥95、2.957%/7.682%布局变化、控制台和运行时错误）；错误基线4组不确定、2组反向视觉变化，退出0/1/2均正确。
- `node integration-test.mjs` **1 次配对**：本地404与常规跨 origin 资源请求均检测，另一本机 origin 实收0个请求。不是对所有网络活动的安全证明。
- 实际报告在真实 Chromium 打开：结构报告七分组，42个图片元素全部成功加载、390px无横溢、0未捕获页面异常。独立复现 JSON 与 JUnit XML 链接均能打开；Chromium file:// 选择直接导航而不是发起下载，可另存或从证据目录直接读取。真实 Fit 报告全部图片加载。XML 由独立解析器检验结构与数量。
- 合计 **57 次真实双版本配对**（14+2+4+18+18+1，不计开发阶段追加重跑）。所有脚本断言符合预期。此处“发现”指故意注入的合成/临时副本退化，不是官方产品实际存在的故障。

未验证真实 Windows/macOS 安装、GitHub Actions runner、Firefox/Safari 或非 Web 应用。不支持真实交易、现有个人登录会话、Service Worker/WebSocket 应用流程。结构探针为指定元素的快照/显式属性，不是完整 DOM、无障碍或安全审计。复跑配置不能还原服务器状态或保证偶发故障必现。报告和配置可能有敏感数据，未经检视不要公开。

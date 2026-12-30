# Software regression should be evidence, not guesswork / 软件回归巡检员

发布前人工点一遍按钮，你很难保证每次都走了相同路径，更难说清楚哪里变化。Regression Sentinel 把已定义的测试流程在两个本机版本中重复运行：相同输入、独立上下文、固定视口、截图和实际断言结果。错误会在报告里留下证据，而不是一句笼统的“测试失败”。

**真实演示**：在虚构购物车里，候选版把 10% 优惠打成 5%；设置页多出一块布局区域；健康页抛出运行时异常。桌面与移动两个视口全部抓住了这三种故障，正常对照均通过。本地真实试装台项目的临时错误版本也被检测出来，未修改已发布源码。

v0.3 新增关键元素层面的布局与结构差异、JUnit 报告及独立复现配置。在真实试装台临时副本中仅移动状态标签 14px，常规业务断言仍通过，但四次真实配对全部检测到位置退化。

v0.2 不再只取一次结果：同版本重复对比发现偶发故障或画面波动，哪怕每次双版本配对看似都通过，也会明确提示不稳定。失败时可查看同一步骤的基线与候选现场。

欢迎将工具用于你自己的本机测试程序，检查报告是否能指到具体失败步骤。请只提交合成数据与脱敏截图。

Regression Sentinel runs declarative test paths against two loopback test builds using fresh Chromium browser contexts. It compares checks, observed text, visual checkpoints and browser diagnostics, then generates a local HTML report and structured JSON with CI exit codes. Version 0.3 adds opt-in element-level layout/structure probes, JUnit group outcomes and validated standalone replay configs. In a prior project fixture, a deliberate 14-CSS-pixel shift was detected even though all ordinary assertions still passed. Version 0.2 adds up to five fresh attempts per group, all-pairs within-version stability checks and optional same-step failure evidence. Mixed results and unstable evidence are inconclusive rather than majority-voted away. An unhealthy baseline is inconclusive, not a passing test. It is not a universal test generator, security sandbox, or deployment tool. Use trusted local test fixtures, inspect screenshots for secrets and review intentional visual changes.

Try the synthetic checkout demo, compare an unchanged app with an intentionally broken candidate, or adapt `demo-fit-case.json` for the existing Fit Layout Studio preview. The goal is a repeatable failure with evidence a person can act on, not a prettier manual checklist.

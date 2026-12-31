# Regression Sentinel · Clock mask stabilization
# 软件回归巡检员 · 时钟掩码稳定性修复

**Status / 状态：** Main-branch demo/test patch; approved for publication. This is a scoped demo/test fix, not a core image comparison or threshold change. The historical v0.3.0 release and ZIP are unchanged.

## Problem / 问题
In [Discussion #1](https://github.com/mycroft-sherlock/regression-sentinel/discussions/1), external tester Abas Ahmed (@yoits9090) reported that the synthetic settings page's clock could change width when digits changed, shifting the screenshot mask and causing false alarms on macOS. He also reported a successful 2 CSS px tolerance / 3 CSS px failure boundary and targeted replay on a synthetic booking page. That is his reported external result, not an independent cross-platform certification.

## Change / 修复
- Give only the synthetic clock a stable layout width (17em constrained by its container) and request tabular numerals; never widen the mask to neighboring controls. An explicit width also handles fonts that do not implement tabular numerals.
- Use two different fixed 13-digit synthetic clock values instead of real timestamps so every demo run exercises the mask.
- Add direct checks for both 1120×750 and 390×820 viewports using system-ui and Arial fallback, comparing the whole mask rectangle and exact decoded RGBA pixels. Keep normal CLI thresholds unchanged and retain all existing deliberately injected failures.
- No change to cli.mjs, core.mjs, package dependencies, production code, historical screenshots or release tag.

## Verification / 验证
Environment: Linux, Node.js 24.24.0, Playwright 1.62.1, Chromium 158.0.8127.0 via CHROME_PATH, existing pinned dependencies copied into a clean extraction.

| Check | Result |
| --- | --- |
| Negative control: restore original clock CSS, keep deterministic values, Arial fallback | Fail on both desktop and mobile (204.609375 vs 218.859375 CSS px widths). Default system-ui on this Linux machine happened to be stable even before the fix. |
| Fixed mask box in desktop/mobile × system-ui/Arial | 4/4 equal bounding boxes, 272 CSS px wide; complete decoded screenshot RGBA exactly equal. |
| Existing unit suite | 32/32 passed. |
| Complete demo (3 suites × 6 browser pairs) | Expected CLI exit codes 0, 1, 2; actual 0, 1, 2. |
| Healthy comparison | 6/6 passes, eight checkpoint comparisons returned zero changed-pixel ratio under existing engine settings. |
| Deliberate bug comparison | 6/6 regressions found, including wrong total, layout regression, console and runtime errors. |
| Unhealthy baseline | 4 inconclusive results and 2 directional visual regressions, exit 2 as designed. |

Mac installation/retest has not been independently performed by the maintainer. An independent recheck by the tester is welcome. The test does not guarantee all fonts, all zoom levels, or arbitrary web application masks behave identically.

## Apply and reproduce / 应用与复现
1. Clone this repository into a **new test folder**, then check out the commit that introduced this note. No actual user project data is needed. The original v0.3.0 ZIP remains unchanged.
2. In that folder, run:

```sh
npm ci
npx playwright install chromium
npm test
npm run demo -- clock-fix-trial
```

Use a fresh output prefix on each run. If a compatible browser is already installed, specify CHROME_PATH as described in the original README. The script should print four stable mask checks, then the expected exit codes and final assertion success. Installation may require internet and local OS browser libraries; all demo data and servers are local.

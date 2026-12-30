# 使用手册

## 场景文件（schema version=1）

```json
{
  "version": 1,
  "pixelThreshold": 0.1,
  "maxDiffRatio": 0.005,
  "timeoutMs": 5000,
  "domTolerancePx": 2,
  "repeat": 3,
  "captureSteps": true,
  "viewports": [{"id":"desktop","width":1440,"height":900}],
  "scenarios": [
    {
      "id":"search",
      "title":"搜索流程",
      "steps":[
        {"type":"goto","path":"/search"},
        {"type":"fill","selector":"#query","value":"fictional query"},
        {"type":"click","selector":"#go"},
        {"type":"assertText","selector":"#status","value":"Done"},
        {"type":"observeText","selector":"#result","id":"result"},
        {"type":"checkpoint","id":"complete","mask":["#clock"],"elements":[{"id":"submit","selector":"#go"},{"id":"results","selector":"#result"}]}
      ]
    }
  ]
}
```

IDs use ASCII letters/digits/hyphen/underscore, 1–60 characters, unique within their kind. `failure` is reserved as checkpoint ID. A scenario begins with goto, and must contain ≥1 checkpoint. 30 scenarios × 4 viewports × up to 60 steps each. Config max 256 KiB. Width 320–1920, height 240–1440, timeout 250–30000 ms, thresholds 0–1. Each step validates known fields. Optional `repeat` is an integer 1–5 (default 1), capped at 240 paired runs total. `captureSteps` is boolean (default false); when enabled, total planned successful-step screenshots across both versions is capped at 1200, excluding failure/checkpoint images. Large suites should be split deliberately. Optional `domTolerancePx` is an integer 0–100, default 2. Each checkpoint permits up to 20 named element probes, max 8,000 scheduled probes across both versions and all repeats. IDs are scoped to the checkpoint. CSS/Playwright selectors should refer to stable test hooks; avoid brittle generated classes.

| Type | Additional fields | Meaning |
|---|---|---|
| goto | path | Relative origin path; base origin is fixed per version |
| click | selector | Click a unique visible control |
| fill | selector, value | Fill a literal test value |
| select | selector, value | Native select option value |
| check / uncheck | selector | Toggle checkbox/radio as supported by browser |
| assertVisible | selector | Wait for visible unique element |
| assertText | selector, value | Exact normalized visible text (trim/whitespace collapse, bounded to 2000 chars) |
| assertValue | selector, value | Exact input value |
| assertCount | selector, count | Count matching elements |
| observeText | selector, id | Compare normalized visible text against the baseline |
| checkpoint | id; mask, elements (optional) | Capture the viewport, plus explicitly named element probes; mask selectors must exist on both runs |

Assertions poll until configured timeout; ordinary steps fail fast and stop that scenario/viewport. Checkpoint screenshots disable animations, hide caret, set viewport scale and deterministic locale/timezone settings. Mask areas are filled with a stable grey; mask selectors must exist and match content that could vary. Prefer fixing fixture timestamps and random data. No scripts/eval in JSON; no arbitrary shell commands. Dialogs/new tabs/downloads remain unsupported.

## Element probes / 元素级定位

Opt-in for each checkpoint: `"elements":[{"id":"save","selector":"#save"}]`. After screenshot capture, sample each selector in the main page. The baseline must match exactly one element; zero, duplicate or unreadable baseline is inconclusive. Candidate count changes, tag name, explicit role attribute, layout visibility (nonzero rectangle and CSS visibility/display), native disabled and own aria-disabled flags, viewport intersection and bounding rectangle x/y/width/height changes are checked. Coordinate/size diffs exceed the configured CSS-pixel tolerance to fail; other flags are exact. Values rounded to 0.01 CSS px. Viewport coordinates depend on scroll position, not page coordinates. Offscreen elements can still have valid rectangles. Opacity, occlusion, hit testing, computed accessible name, ancestor aria-disabled and full semantics are not assessed; an aria role is an explicit attribute, not an accessibility-tree verdict. The page may change between screenshots and probes, so use deterministic fixtures.

No text, form value or markup is read by these probes. Raw selector names and role attributes may still be sensitive. Same-version repeats also compare probe snapshots using the same tolerance. Probe changes can independently fail a pair even when the ratio of visual changes is below the visual threshold.

## Understand the report

- The browser drives the same scenario against each origin in fresh contexts; missing or unhealthy baseline is inconclusive.
- Candidate visual checkpoint compared to baseline using pixelmatch threshold; ratio is changed pixels / viewport area, and size mismatch is a failure. Pixelmatch ignores antialiasing. Red pixels show significant changes. The screenshot checks are not semantic accessibility checks or guaranteed stable across machines.
- HTTP ≥400 responses, real runtime exceptions, console errors, failed local requests, blocked routed requests and WebSockets, unexpected popup are diagnostic evidence. A baseline with any diagnostics is treated conservatively as inconclusive.
- Observations compare exact normalized text. If an earlier failure prevented observation/checkpoint, missing output is not proof text itself changed; inspect the preceding failure. Source data and UI messages can be intentional changes.
- Repeat mode runs base then candidate for each attempt. It compares every pair of attempts within each version for normalized step/error/observation/checkpoint signals and visual checkpoint differences beyond the configured threshold. A baseline failure on any attempt takes priority. Mixed pair verdicts, varying evidence, or different regression signals produce inconclusive / unstable (exit 2), including when every pair independently passed but same-version visuals varied. All sampled attempts must be stable with the same verdict to report repeated pass or repeated regression. The raw attempt reports remain visible; no majority voting or automatic threshold relaxation. It does not prove a regression is permanent, diagnose the cause of flakiness, or compare every cross-version permutation.
- With captureSteps, both versions attempt to save a screenshot after each successful step. A candidate failing step shows the corresponding successful baseline step and the candidate failure screenshot, with a diagnostic pixel diff if both available. This is not an additional visual assertion: timing differs and screenshots may alter animation timing. All configured checkpoint masks must exist before supplementary step/failure evidence is captured; unavailable images are explicitly marked rather than captured unmasked. Masks are not a privacy guarantee, and raw checkpoint images use their own masks. The underlying verdict does not depend on these supplementary screenshots.
- The HTML displays links for any failure screenshot; never share reports without checking for private details. No cloud or server upload. report.json is structured CI evidence, includes configuration, raw normalized diagnostics and file paths, no passwords by design but literal configured data and rendered text can contain secrets if the user enters them.
- JUnit XML: one test case for each scenario × viewport group (not one per repeat). Repeated regression → failure; inconclusive/unstable → error; pass → ordinary testcase. Raw diagnostics, selectors, titles, and literal values are not inserted into JUnit; scenario and viewport IDs are present. CI should use exit code as the authoritative gate and archive evidence on failure only according to its access rules. JUnit is produced after completed suites, not guaranteed after an invalid configuration or launch failure.
- Each nonpassing group includes a standalone validated replay-config.json. Open or save it from the report (file:// may navigate to the JSON rather than download), or find the relative path in report.json; run CLI with the same local app versions, use replay config as --config and a fresh --out. Preserves settings and literal scenario data, not application state or environment. Do not publicly share unreviewed replay configs.
- The two candidate/base development apps run under user control. This CLI does not build your source, invent scenarios, repair regressions, deploy code or perform actual transactions.

## Troubleshooting

If Chromium fails, install Playwright's browser using `npx playwright install chromium` or pass a compatible binary path. On Linux system libraries may be required. Use clean test data and remove or explicitly mask known dynamic content. If the app uses WebSocket, service workers or popup flows, this version cannot meaningfully verify it; don't loosen the scope silently. Ensure both base and candidate local test endpoints are running.

## Actual prior-project trial

`demo-fit-case.json` is a scenario for the publicly previewed *尺寸试装台 v0.3.0*. In a temporary copy only, an intentionally broken status label was introduced: after shrinking the room width, the candidate incorrectly displayed “当前无已知冲突” instead of “1 项实体/门口冲突”. Start the original and mutated temporary files with a local HTTP server and use this scenario. Both desktop and mobile detected the error in two repeated pairings each. The published original source was untouched.


### v0.3 structural trial
`demo-fit-structure.json` checks the prior Fit Layout application on desktop and mobile, with visual ratio threshold set to 1 on purpose to isolate structure. Original sources are the same four dashboard files from the published package. Candidate CSS alone was appended with `#status {position:relative;left:14px!important;}`. The original layout and business assertions/observations all passed; both probes before and after submit showed the status label x coordinate moved by 14 CSS px while the apply button stayed unchanged. Four paired runs detected the change. Do not alter published sources.

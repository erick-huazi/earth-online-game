---
name: earth-online-playtest
description: 验收地球 Online 的远征、每日辨典、摘录挑战和阅读往返。在调整游戏状态、日期规则、阅读交互或离线版本时使用。
---

# 地球 Online 游玩验收

从仓库根运行 `npm ci` 和 `npm run build`。浏览器测试读取 `outputs/` 中玩家实际打开的 HTML。使用已安装的 Chrome 时可设置 `PLAYWRIGHT_CHANNEL=chrome`；使用 Playwright Chromium 时运行 `npx playwright install chromium`。

先按改动写出玩家要完成的动作、进入页面时的存档状态，以及最终可在页面上观察到的结果。用与发送方隔离的浏览器上下文模拟接收方。跑对应的脚本，再手动探索自动用例未覆盖的一条相邻路径。

| 流程 | 入口 | 检查重点 |
| --- | --- | --- |
| 回放站点分享 | `node work/qa-replay-station-link.cjs` | 在发送方定位到非首站，从页面实际复制链接。接收方用独立浏览器上下文保留一局未完成远征，打开链接，核对站号、当时行动和资源；从该站练习再返回，比较正式存档字节。另验旧口令、越界站号和离线粘贴。[Playwright CLI 会话隔离](https://github.com/microsoft/playwright/blob/2cfa0bc6777a4b385a39d02c398738c850f03602/packages/playwright-core/src/tools/skills/playwright-cli/references/session-management.md#browser-session-isolation-properties) |
| 远征行势图 | `npm run test:expedition-trend` | 从一份新版发布前就存在的战报分别进入正式结算与朋友回放。按各站资源的前后值独立计算最低点及最大跌幅，覆盖并列、无下降和开局最低。选中站点后读出原选择，接手练习再返回，核对正式存档。 |
| 远征行动账本 | `npm run test:expedition-ledger` | 从 v2.17 的固定开局核对来源与净值，至少包含护印部分减免、上限、下限和净零。比较三个选择后才提交，检查回声、刷新与旧回放中的练习撤销，核对原局存档。 |
| 我的游程 | `npm run test:play-hub` | 从空档和真实旧档打开目录，答今日卷、个人排简与一份朋友卷，关闭后核对两种个人进度。用第二个标签、北京时间零点及禁用存储区分进度来源。通过公网根路径和断网 index.html 打开日期、口令和目录书签，验证可返回上一页。 |
| 战报与扫码 | `npm run test:sharing` | 从结算生成真实回放，另一位玩家逐站查看再关闭。比对接收方原有的进行中存档；随后单独验证主动挑战。用独立解码器读取呈现的二维码和导出图片，对照实际分享链接。 |
| 原文定位 | `npm run test:occurrence` | 用在同一章反复出现的词检索，从首个命中走到下一个，再反向返回。核对当前标记对应的原文、所在章节及滚动可见性，并在手册与独立全书上分别操作。 |
| 从回放接手 | `npm run test:practice` | 接收方先有进行中的远征，再从朋友战报的中间站开始练习。选择不同路线、走到结局并退出。比对原回放站点及接收方正式存档。 |
| 保存原文摘录 | `npm run test:clippings` | 在同章保存两段原文，与旧章节书签一并导出后恢复。从手册和独立全书进入摘录，对照高亮原句。用重复语句检查前后文，无法确定位置时核对界面提示。 |
| 多词与键盘 | `npm run test:search`、`npm run test:a11y` | 测试简繁查询、多个词同章及键盘焦点。使用窄屏，并在断网的 `file://` 页面验证本地交互。 |
| 练习逐站对照 | `npm run test:compare` | 从已知行动记录选一站改走支线。核对默认显示的分歧站、两边的选择及站末资源，再到其中一方已经归营的站。用键盘返回原回放，比较进入前后的正式存档。 |
| Markdown 摘录 | `npm run test:quote-export` | 准备两本书的摘录和普通书签。执行筛选并点击导出，从浏览器实际下载的文件字节解析 CommonMark；核对书名、章名、完整引文和条数，再检查无匹配时的反馈。 |
| 练习历史 | `npm run test:history` | 在不同阶段撤销、重做，至少一次从结局回退。核对原路重做时的资源和结局。改选后确认旧未来无法再做。退出并比较正式存档。 |
| 辨典挑战 | `npm run test:recall` | 从没有摘录的游戏首页打开挑战，再用另一份有普通书签与摘录的档案按筛选出题。揭晓之前不能读到答案。标记一条再练，核对下一轮只出现留下的原句，退出后核对阅读记录。 |
| 每日辨典 | `npm run test:daily-canon` | 用两个不同时区的浏览器，在同一绝对时刻走完五题，比较题句和选项顺序。首答后刷新并查看原典，验证选中的是原句，返回时日期与首答一致。冻结时钟跨过北京时间零点，原局保留原日，重新进入今日挑战才换题。 |
| 错题复习 | `npm run test:canon-practice` | 用已作答的 v2.8 日卷做输入，覆盖重复导入、跨日到期、再次出错和第 4 次按期答对。每次复习后比较原日卷首答。 |
| 辨典存档 | `npm run test:canon-transfer` | 用两个隔离的浏览器实际下载并导入 JSON。给接收设备留一份相同开头的日卷和一份首答冲突的日卷，比较取消、确认和重复选择后的数据。 |
| 辨典日历 | `npm run test:canon-calendar` | 从导入的旧卷找一天续答，完成后从月历回看同一天。用跨月、闰日和未来日核对键盘移动、月份统计及焦点。 |
| 原典排简 | `npm run test:canon-order` | 用键盘把同一段下移并上移还原，再调整一次并刷新。分别验证独立答对、借线索答对和排错。揭晓后从真实读书页核对章节顺序和选中的原句。 |
| 排简同卷挑战 | `npm run test:order-challenge` | 先让出题者用一条线索，再从独立浏览器打开其真实邀请。对照九段引文的初始顺序和双方的提示状态。给接收者留一份未完成的个人局，检查预览、接受、刷新和返回时的存档。在 320 像素宽的屏幕上截取二维码，用独立解码器读取图像，再从该地址进入挑战。 |

改动涉及共享引擎或保存逻辑时，运行 `npm test`。若浏览器验收失败，保留输入、界面状态和失败断言，核对成品是否重建，再判断是选择器失效还是玩家操作被打断。反馈中区分已在本机验证和已在公网验证的结果。

错序讲评用 `npm run test:order-analysis` 验收。先从馆藏章节独立确定三简顺序，提交一个有多处颠倒的答案，核对讲评的关系、每一步实际换位及前后边界。再验证全对题、重练与已完成旧卷。用键盘展开和折叠，并检查未提交时讲评入口未出现。场景按初始状态、玩家操作和可观察结果组织。[Playwright Test Planner Agent](https://github.com/microsoft/playwright/blob/2b9f878491699cbf85272fa8a36959174c2b4911/packages/playwright/src/agents/playwright-test-planner.agent.md)

排简重练用 `npm run test:order-drill` 验收。先做出一份有独立正确、借线索正确和错误首答的原卷，保存其回执和朋友对照。只重练后两题，故意错一次再独立排对，核对重现次序、刷新后的题面、原书定位和返回后的首答。规则层用 27 种首答组合检查选题与恢复。[Property-Based Testing 技能](https://github.com/trailofbits/skills/blob/149d7b21f4067765b82e67029730b42d228ef4b4/plugins/property-based-testing/skills/property-based-testing/SKILL.md)

同卷成绩用 `npm run test:order-results` 验收。让两位玩家用不同方式做完同一卷，互换从结算页实际取得的回执。用作答时观察到的结果逐格核对双方，再试异卷、刷新和撤下；保存前后比较原局记录。协议的 27 种结果组合交给规则测试覆盖。[E2E Testing Patterns 技能](https://github.com/wshobson/agents/blob/c96b5f6552dba32e4492307493ee613581430715/plugins/developer-essentials/skills/e2e-testing-patterns/SKILL.md)

改动涉及路线重演或文本锚点时，运行 `npm run test:properties`。用正向游戏过程记录的入站状态校验回放重建，用已知文本偏移校验引文定位。失败后将 fast-check 输出的种子和收缩路径填入 `FC_SEED`、`FC_PATH`，并把 `FC_CASE` 设为失败的用例名再运行。工具与设计来源见[项目评估](../../../outputs/github-review-v2.5.html)。

浏览器验收采用 Playwright Test Planner 的场景规划方法及 webapp-testing 的浏览器侦察方法。[Playwright Test Agents](https://github.com/microsoft/playwright/blob/main/docs/src/test-agents-js.md) · [webapp-testing](https://github.com/anthropics/skills/tree/main/skills/webapp-testing)

对照与导出用例采用“准备、操作、断言”的结构。让断言读取玩家看到的字段或拿到的文件，为每个流程保留一个结果容易被算错的反例。[JavaScript Testing Patterns 固定来源](https://github.com/wshobson/agents/blob/c96b5f6552dba32e4492307493ee613581430715/plugins/javascript-typescript/skills/javascript-testing-patterns/SKILL.md)

练习历史的模型用两摞独立记录预测每次操作之后的状态。对照当前值、可否撤销和可否重做。若生成的序列失败，把 fast-check 输出的种子与收缩路径填入 `FC_SEED` 与 `FC_PATH`，把命令序列的 replayPath 填入 `FC_COMMAND_PATH`，再执行 `node work/qa-history-model.cjs` 重现。[本轮来源与采用方式](../../../outputs/github-review-v2.7.html)

每日辨典的日期边界使用 Playwright Clock 固定浏览器时刻。核对分享时取实际复制或显示供复制的文案，检查得分、结果格与日期链接；题句、出处和选项答案应留在题面。发布前读取本次运行的退出码、测试断言和线上成品哈希，再报告已验证行为。[Playwright Clock](https://github.com/microsoft/playwright/blob/26a9e470a7b3c7822084b09fb7f13902c5f37b51/docs/src/clock.md) · [Verification Before Completion](https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a520321035526f7/skills/verification-before-completion/SKILL.md)

复习存档测试取同一批旧日卷，调换导入顺序、重复导入，并在保存与恢复之间插入答题。检查各卡的阶段、下次日期和完整的每日首答。浏览器另从旧版游戏亲自留下一道错题，在同一来源加载新版，揭晓后实际打开原书并返回。[Property-Based Testing 技能](https://github.com/trailofbits/skills/blob/149d7b21f4067765b82e67029730b42d228ef4b4/plugins/property-based-testing/skills/property-based-testing/SKILL.md)

验证迁移时，在旧版本离线游戏里答题、重练，再原位升级后下载。接收端重新打开各日期，核对可接续的题序、冲突日的原答案和下次复习日期。中断测试让另一个标签持有最后一份日卷的写锁，在两次写入之间真正关闭正在导入的标签；再选择同一文件，核对已保存的记录与此前的首答。[Dexie 的导入预览](https://github.com/dexie/Dexie.js/blob/95666bf5370a222a21d7f53130d87b42e9b7bac7/addons/dexie-export-import/README.md) · [Git 的快进合并](https://github.com/git/git/blob/acba8bf9753134d9bde89f94369f775838a8c5fe/Documentation/git-merge.adoc)

日历往返使用真实旧版导出的日卷。把设备时区设为洛杉矶，固定在北京时间已跨月的时刻；从日历打开有首答的旧卷，去原书再回来，核对月份、焦点和原首答。单纯浏览月份时比较存档字节。[Playwright Test Planner 的场景结构](https://github.com/microsoft/playwright/blob/a804c193562095b0da20e5d4679fa87e4c8e5563/packages/playwright/src/agents/playwright-test-planner.agent.md) · [W3C 日历键盘交互](https://github.com/w3c/aria-practices/blob/f14b2490a6728cda85fd7feafbd148b3c3eaf038/content/patterns/dialog-modal/examples/datepicker-dialog.html)

排简验收从玩家看到的三段引文出发，在发布的独立全书中找出对应章节，再用该顺序检验计分。检查改变顺序后焦点仍落在同一段、线索指向同一对引文，以及关闭原书后能继续本题。[Playwright Interactive Skill](https://github.com/openai/skills/blob/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/playwright-interactive/SKILL.md) · [W3C 可排序列表示例](https://github.com/w3c/aria-practices/blob/f14b2490a6728cda85fd7feafbd148b3c3eaf038/content/patterns/listbox/examples/listbox-rearrangeable.html)

检查返回焦点时直接读取活动元素，并在页面滚动、刷新和返回完成后再核对一次。对目录中的每个入口至少走一遍键盘打开、关闭和继续操作。[W3C 对话框焦点返回](https://github.com/w3c/aria-practices/blob/f14b2490a6728cda85fd7feafbd148b3c3eaf038/content/patterns/dialog-modal/dialog-modal-pattern.html#L60-L108) · [Playwright Test Planner](https://github.com/microsoft/playwright/blob/2b9f878491699cbf85272fa8a36959174c2b4911/packages/playwright/src/agents/playwright-test-planner.agent.md#L37-L65)

检查行势图的跳转时，使用两个独立的浏览器环境。发送端留一份已结算的旧战报，接收端先走一局自己的远征，再开朋友回放。用键盘从跌幅最大的站点进入练习，退出后核对站号、原行动和接收端的存档字节。[Playwright Test Planner 的场景编排](https://github.com/microsoft/playwright/blob/2b9f878491699cbf85272fa8a36959174c2b4911/packages/playwright/src/agents/playwright-test-planner.agent.md)

改动资源结算时，用旧版固定种子生成参照结果。核对每项来源之和等于变化量、期初加变化等于结余，并在真实页面提交核账，包含净零但分项互相抵消的场景。[Property-Based Testing 技能](https://github.com/trailofbits/skills/blob/149d7b21f4067765b82e67029730b42d228ef4b4/plugins/property-based-testing/skills/property-based-testing/SKILL.md)

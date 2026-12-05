from pathlib import Path
from datetime import date
from tempfile import NamedTemporaryFile
import zipfile
import json
import re

root = Path(__file__).resolve().parents[1]
out = root / 'outputs'
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']
heading = re.search(r'^## ' + re.escape(version) + r' · (\d{4}-\d{2}-\d{2})$', (root / 'CHANGELOG.md').read_text(encoding='utf-8'), re.MULTILINE)
if not heading:
    raise RuntimeError('Missing dated changelog for version ' + version)
release_date = heading.group(1)
readme = '''地球 Online · 通关手册 / 全书 HTML 版

使用方法
1. 完整解压此压缩包。
2. 用 Chrome、Edge 或其他现代浏览器打开 earth-online-manual.html。
3. 选择典籍，在“阅读原文”中选篇章或卷册；“导读与心得”保留阅读任务和笔记。
4. 所有书目的收录文字均已转换并内置到 HTML。阅读正文不需要 PDF 阅读器。
5. 点“展开全书 HTML”可从当前章节开始连续阅读整本书。html/ 文件夹也提供十本书各自的完整 HTML，支持目录跳转、全文搜索、字号调整与自动续读；目录随阅读位置更新。
6. 请保留 earth-online-manual.html、html/ 和 books/ 的相对位置。books/ 中保存原页图、原始文件和校验记录；原页图用于查看图示或核对识别文字。
7. “目录与搜索”可选择当前书或全部十本书；跨书搜索后可回到同组结果。全书页支持键盘跳过目录，中文输入法提交文字后才检索。
8. 页尾“备份与恢复阅读记录”可下载 JSON，换浏览器后选择文件预览，再合并恢复。现有心得、阅读位置及同节书签优先保留；完整备份还包含书签与配色，原 Markdown 导出仍可用。
9. 阅读中点“存书签”，可在“我的书签”回到具体词句；同一节再次保存会更新位置，删除可撤销。可按书籍筛选，用书名、章节或摘录词句查找；每批显示40枚，清除可恢复全部。筛选不会改变导出范围。全书页也可导出书签 JSON，在主手册合并恢复。
10. 在主手册“目录与搜索”或全书页书首“阅读配色”中选择纸色、夜读或素白；切色保留阅读位置。
11. github-optimization-report.html 提供本轮 11 项 GitHub 项目、Agent、Skills 评分及实测依据，成品阅读不依赖这些项目的远程服务。
12. 《毛选》《炁体源流》支持“按原文件页码定位”：先选卷册，再输入 PDF 文件中的页序。它可能与书上印刷页码不同；合并页会进入覆盖该页的阅读节。
13. 全书页书首增加“返回刚才阅读处”。阅读后回到书首查看配色、书签等工具，不会把正文续读位置改成书首。
14. 多窗口交替编辑不同书籍时，心得和探索标记会合并。同一本书出现不同稿件时，在“导读与心得”下展开“其他窗口的心得副本”查看；JSON 和 Markdown 导出都保留副本。编辑框中的本页草稿不会被另一窗口的新稿直接替换。
15. deep-optimization-checklist.html 列出 2026-09-17 本轮优化点、完成情况和验证范围；另有 Markdown 版本。GitHub 选型证据的核查日期仍为 2026-09-16。

16. 搜索默认兼容简繁字形、标点和空白。“北冥有鱼”可匹配“北冥有魚”，“道可道非常道”可匹配带逗号的原文。高亮和正文保留原字形；如需原样查找，可选择“按原文精确匹配”。字表内嵌，各种匹配方式都可离线使用。
17. 心得副本可复制，或“作为当前心得继续整理”；操作会先保留当前稿件。浏览器不允许自动复制时会选中文字并提示手动复制。

收录范围
10 项书目的全书 HTML，含《毛泽东选集》五卷与《炁体源流》上下册全部原文件页序。
“四柱八字”对应《子平真诠评注》，“五运六气”对应《素问》运气七篇，均为相关原典匹配。
文本原始文件、合并 TXT、PDF、下载来源、文件哈希与页数记录都在 books/ 内。
《炁体源流》为扫描文字识别，未逐字校订；每页可展开原图。不能把识别文字视为无误的校勘本。
《毛选》第三卷源PDF第151–153页存在损坏，文字补全及来源见对应书的转换说明。
文字内容保持来源版本，未声称逐字校勘；章节整理情况见每本书的版本说明。

本机记录
阅读进度、章节内位置、字号和心得保存在当前浏览器。主手册与独立全书页各自保存续读位置；不同浏览器或打开方式可能有各自的记录。
同一网址来源下，主手册和全书页共享书签与配色。直接双击 HTML 时，浏览器可能按文件分别保存；请在全书页“我的书签”中导出，再到主手册合并恢复。每节保留一个书签，最多保存 500 枚。多页面临时记录合并超上限时，现有磁盘记录保持原样；页面与导出保留全部合并记录，请先导出，再删除不再需要的书签。导入超过可用容量时会显示未合并数量，请保留原备份。
手机默认收起“目录与搜索”，展开后可换篇章或搜索；搜索结果直接定位到命中的文字。调整字号或清除搜索会尽量保持正在阅读的位置。
重要心得请使用页面“导出我的阅读存档”另行保存。离线包不包含你的个人阅读记录。

版本：2026-09-17
'''
readme = '''地球 Online · 山河远征 v__GAME_VERSION__ / 游戏与完整典籍手册

山河远征
1. 完整解压后打开 index.html 或 earth-online-game.html。点击“挑战今日山河”或“自由远征”，选择角色后出发。
2. 每局最多12站，从30个原创事件、90个选项中生成旅程；先选路线，再根据眼前资源做取舍。每个选项都有代价与收益，没有始终正确的固定答案。
3. 3种角色提供不同开局，10枚遗物书印提供不同能力；旅途中选择书印组成自己的流派。9种结局记录不同的归途，页面保存本机最佳旅程分和已见结局。
4. 每日挑战按北京时间每日零点更换共用种子。同种子、同角色、同选择可复现相同结果；自由远征生成新种子。一次约3–5分钟是体验设计目标，实际时长取决于阅读和选择速度。
5. 结算后可下载PNG战报，复制同图挑战链接或分享口令。朋友可在游戏中粘贴口令重建相同种子与角色的开局，走出自己的结局。分享不包含心得、书签或存档；本机分数不是全球排行榜。
6. 刷新自动续局。远征使用独立本机存储键 earth-online-expedition-v2；经典剧情使用 earth-online-game-v1，典籍记录保持原有存储。界面“导出续局”可下载JSON，再用“导入远征存档”恢复该局。续局文件不等于全部本机成就档案。
7. 更换浏览器、设备、网址或 file:// 打开方式时，记录可能分别保存，请先导出。浏览器无法保存时，此页仍可游玩，关闭前应导出续局。
8. seedrandom 3.0.5、lz-string 1.5.0、canvas-confetti 1.9.4 已作为本地代码内嵌；游玩无需CDN。它们分别提供确定性随机、挑战口令压缩和成功结局庆祝；减少动态偏好会关闭庆祝动画。完整许可见 game-third-party-notices.txt。
9. game-research-v2.html 提供8个GitHub项目的六维评分、融合方式与取舍；game-research-v2.json 保留证据、版本和哈希。评分是本项目适配判断，不是上游品质总排名，也不是玩家留存或爆款保证。

10. v2.1支持键盘操作：1 / 2 / 3选择路线、行动和书印，事件中也可用A / B / C，回声页按Enter继续。输入文字或打开对话框时不会触发这些快捷键。
11. 结局图鉴展示已遇见的归途，每日挑战记录当天最佳分与连续天数；资源即将归零的选项会提示归营，结算会提示新纪录或新结局。浏览器支持时可通过系统分享发送挑战链接。

12. 首页“继续上次远征”可恢复未完成的旅程。结算后展开行程，查看每站的资源收支；用同一角色重走同一个开局，可与本机同规则下的历史最佳分比较。
13. 从游戏打开原典后，可用书页上的入口回到对应模式。手册和全书页之间的阅读链接会携带当前书目与章节。
14. 结算后展开一站的“如果这一站换个选择”，即可比较另外两种行动的资源结余与去向。
15. 在手册的原文检索中选择多词同章，输入用空格分开的词。
16. 战报中可以分享只读回放或显示手机二维码。复制到另一台设备后可以逐站观看，也可以用相同开局挑战。
17. 在阅读工具中输入检索词，用命中导航逐处跳转。
18. 打开一份回放，选择要练习的站点，可以从本站重新选路。结束练习后可返回原回放。
19. 在章节正文中选择想留下的文字，保存为摘录。以后可从摘录列表返回原段。
20. 练习结算后可逐站对照原局，查看路线、行动与资源。
21. 在书签与摘录面板可选范围导出 Markdown，保留原文与出处。
22. 远征练习可逐步撤销与重做。从更早一步改走新路线后可继续试到结局。
23. 从游戏首页或摘录面板进入辨典挑战，看原句回忆出处，揭晓后可把难题留给下一轮。
24. 每日辨典按北京时间出五题。《周易》《道德经》《庄子》三选一，答后可打开原句，在原局继续作答。完成后可复制战绩。
25. 可从游戏首页、每日结算或手册打开「错题复习」。先猜出处，答后可读原文。首答成绩单独保留，复习进度按北京时间计算。
26. 要换浏览器或设备时，从「辨典存档」导出 JSON。在另一端选择文件，查看首答与复习记录的合并预览，再确认导入。
27. 在「辨典日历」按月查找以前的五题，续答未完成的日卷、回看已完成的战绩，也可补玩过去的日期。
28. 原典排简每题有三段引文，按馆藏章节的先后调整位置再提交。需要时可看一对引文的先后线索，揭晓后可去原书对照。
29. 在排简里分享同卷邀请，朋友可以打开链接或在离线版输入口令，按相同的初始顺序独立答题。
30. 同卷三题答完后，可复制自己的成绩回执。把朋友的回执贴到结算页，逐题查看两人的结果。
31. 完卷后可重练自己排错或借线索排对的题。重练中独立排对即可移出队列，返回原卷仍可查看首答和朋友对照。
32. 提交排序后展开错序讲评，对照三对引文的先后关系，并用上一步、下一步查看纠正顺序的过程。
33. 从首页进入“我的游程”，查看今天的辨典和个人排简答了几题，也可以打开日历、错题复习或辨典存档。离线时双击 index.html 即可进入。
34. 远征选好路线后，可展开“行动账本”比较三种行动的旅费、书印和结余。确认后在回声页再看实际账目。回放内的练习也能逐项核账。
35. 远征结算或打开朋友回放后，展开“远征行势图”。选择体力、补给或声望，查看最低值和最大单站跌幅，点站点可回看实际行动。
36. 从正式结算记录或朋友回放选中一站，可复制本站链接，或展开本站二维码。朋友打开链接，或在离线游戏粘贴链接，就会进入相同站点。

经典剧情与原典
1. 点击“进入经典剧情 · 33场故事”，仍可探索十境与归途终章，共33场原创情境、99个选项；每境三题，达到4/6点领悟即可解锁下一境。
2. 原有锦囊、十枚信物、原典入口、重试保留最佳成绩、刷新续玩和JSON存档导入导出继续保留。“我的营地”操作只管理经典剧情存档。
3. 游戏与完整原文可离线运行；原页图与原件需保留配套 books/ 文件夹，独立全书页需保留 html/ 文件夹。完整典籍手册仍为 earth-online-manual.html。
4. 原创事件、剧情、锦囊和评分不等同于原典结论，不用于医学诊断、命运预测或现实人生评价。

游戏版本：__GAME_VERSION__ / __GAME_DATE__

以下为完整典籍手册说明：

''' + readme
readme = readme.replace('__GAME_VERSION__', version).replace('__GAME_DATE__', release_date)
(out / '使用说明.txt').write_text(readme, encoding='utf-8', newline='\n')
archive = out / 'earth-online-offline-library.zip'
files = [out / 'index.html', out / 'earth-online-game.html', out / 'earth-online-manual.html', out / '使用说明.txt', out / 'github-optimization-report.html', out / 'github-optimization-report.md', out / 'github-optimization-evidence.json', out / 'deep-optimization-checklist.html', out / 'deep-optimization-checklist.md', out / 'search-normalization-sources.json', out / '第三方许可-检索字表.txt', out / 'github-review-v2.20.html', out / 'github-review-v2.19.html', out / 'github-review-v2.18.html', out / 'github-review-v2.17.html', out / 'github-review-v2.16.html', out / 'github-review-v2.15.html', out / 'github-review-v2.14.html', out / 'github-review-v2.13.html', out / 'github-review-v2.12.html', out / 'github-review-v2.11.html', out / 'github-review-v2.10.html', out / 'github-review-v2.9.html', out / 'github-review-v2.8.html', out / 'github-review-v2.7.html', out / 'github-review-v2.6.html', out / 'github-review-v2.5.html', out / 'github-review-v2.4.html', out / 'github-review-v2.3.html', out / 'game-research-v2.html', out / 'game-research-v2.json', out / 'game-third-party-notices.txt']
files += [p for p in (out / 'books').rglob('*') if p.is_file() and not p.name.endswith('.part')]
files += list((out / 'html').glob('*.html'))
files.sort(key=lambda p: p.relative_to(out).as_posix())
day = date.fromisoformat(release_date)
stamp = (day.year, day.month, day.day, 0, 0, 0)
with NamedTemporaryFile(dir=out, prefix='offline-library-', suffix='.part', delete=False) as temp:
    candidate = Path(temp.name)

try:
    with zipfile.ZipFile(candidate, 'w') as z:
        for path in files:
            entry = zipfile.ZipInfo(path.relative_to(out).as_posix(), stamp)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=5)
    with zipfile.ZipFile(candidate) as z:
        corrupt = z.testzip()
        if corrupt:
            raise RuntimeError('Archive integrity error: ' + corrupt)
        names = set(z.namelist())
        catalog = json.loads((out / 'books' / 'download-catalog.json').read_text(encoding='utf-8'))
        for book in catalog['books']:
            for name in [book['htmlPath'], *(file['path'] for file in book['files'])]:
                if name not in names:
                    raise ValueError('Missing book file: ' + name)
    candidate.replace(archive)
finally:
    candidate.unlink(missing_ok=True)
print(json.dumps({'archive': str(archive), 'bytes': archive.stat().st_size, 'files': len(files), 'integrity': 'passed'},ensure_ascii=False))

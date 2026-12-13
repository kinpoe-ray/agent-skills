# 小红书作者主页能否匿名翻页

核查日期为 2026-12-13。目标是仅凭作者 ID，匿名取得可核验的笔记 ID，持续翻页到平台明确返回末页。未找到同时满足这三个条件的公开实现。平台行为可能变化。

## 公开页面实测

此前用无登录请求检查公开分享样本。有效的单篇分享页能给出笔记 ID、作者 ID、正文和媒体信息。一次作者主页分享样本只显示 6 张卡片，卡片标识为 32 位，无法确认与单篇页面中的 24 位笔记 ID 对应，也没有可核验的下一页入口。直接打开主页时还遇到了登录页或验证页。样本数量不能当成平台固定上限。

`profile --links` 只盘点所给链接。`profile --file` 可核对已有的结构化清单。这两条路径都不推断作者发布总量。

## 候选来源核查

以下结论来自源码或公开说明。没有调用付费服务，没有用真实登录会话测试翻页。

| 来源 | 核查结果 | 对 red-cli 的意义 |
|---|---|---|
| [小红书官方授权范围](https://openaccount.xiaohongshu.com/docs/scope) | `read_notes` 仍标为规划中，文档属于用户授权流程 | 未找到向匿名访客开放的任意作者列表接口 |
| [jackwener/xiaohongshu-cli 0.6.4](https://pypi.org/project/xiaohongshu-cli/0.6.4/) | Python 版的 `user-posts` 接受翻页游标，调用前要求已有会话或尝试读取浏览器会话 | 借鉴分页字段和终止条件。内置适配器禁止从浏览器获取会话 |
| [jackwener/xhs-cli 0.1.4](https://pypi.org/project/xhs-cli/0.1.4/) | 需要会话，只取主页初始列表 | 只能标记为首页 |
| [tamnd/xiaohongshu-cli](https://github.com/tamnd/xiaohongshu-cli/blob/main/xiaohongshu/user.go#L200-L236) | 另一个 Go 项目。`UserNotes` 匿名分支读取首屏，已登录分支才按游标分页 | 调高数量上限无法让匿名分支翻页 |
| [RSSHub 用户路由](https://github.com/DIYgod/RSSHub/blob/master/lib/routes/xiaohongshu/user.ts)及[解析逻辑](https://github.com/DIYgod/RSSHub/blob/master/lib/routes/xiaohongshu/util.ts) | 可不配置登录 Cookie，发布列表来自页面初始数据，未实现连续翻页 | 可作为近期更新线索，订阅中断或更新过快会漏记 |
| [LinkDigest](https://linkdigest.dev/zh/xiaohongshu-zhuye-shuju) | 服务商说明仅提供访客首屏，最多 8 条 | 无法证明末页 |
| [OpenCLI](https://github.com/jackwener/OpenCLI/blob/main/docs/adapters/browser/xiaohongshu.md#user-profile-pagination) | 浏览器模式支持滚动、按 ID 去重、报告停滞。文档说明分页变更仅用离线样本验证 | 没有证据表明能稳定匿名翻页，不自动连接用户浏览器 |
| [RedNote-Vibe](https://github.com/ydli-ai/RedNote-Vibe)等公开研究数据集 | 样本有时间范围和选题范围，按研究主题收集 | 可作线索；本轮未找到能按作者核对完整发布清单的公开索引 |
| [TikHub](https://tikhub.apifox.cn/420136396e0)和 [OKData](https://github.com/okdataapi/xiaohongshu-api) | 文档提供分页，调用方使用服务商密钥。服务端获取方式、平台授权、实际覆盖率均未独立验证 | 会向外部服务发送查询目标，可能收费。未接入，不自动调用 |

## 如何判断清单是否完整

- 用真实笔记 ID 去重，核对作者 ID。置顶内容可能跨页重复，标题、昵称和卡片顺序不足以确认身份。
- 仅当非空页带来新 ID、游标没有循环且平台明确给出 `has_more: false` 时，才报告本次可见列表已到末页。空页、达到上限、停滞、验证或错误都保留部分结果并注明原因。
- 用户另行考虑使用登录会话时，先提醒自动读取可能导致账号受限或封号。建议只使用本人不常用的账号，避免使用主账号，风险仍然存在。`--user` 仅指定目标作者。无法确认已有会话归属时，保留离线或匿名方式。

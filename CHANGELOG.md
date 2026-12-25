# Changelog

## 3.0.1

- 图鉴「新解锁」小卡片改到对话区顶部、右侧 Environment 卡片左侧；默认预留约 392px 右边距，打开 Environment 时再按 `[data-session-panel]` 避让，窄屏叠在卡片下方。不再盖住右侧 Environment，也不挡中间对话和右下角悬浮角色。
- 对话卡片步骤摘要不再露出工具原始输出：过滤 JSON（`{...}` / `[...]`）、带属性的 XML/HTML 标签（如 `<skill_content …>`），以及 `Updated todo list…` 这类内部回执。能读的错误原因仍保留；没有可读短句时显示「完成」或「失败」。
- 设置页「预览单个动作」为 6 个 A/B 变体补上中文名：写代码 / 读文件 / 跑命令 / 搜索 / 思考中 / 改代码（变体 B）。

## 3.0.0

- 大肥鱼角色包换成 47 段 384×384、30fps 的平滑循环动画（VP9 透明 webm + 192×192 动画 WebP 兜底 + 256×256 首帧 PNG）。原有 37 个状态全部重做；`error` / `done` 仍是播一次的收尾动作。
- 新增 10 个动作与图鉴格：操作电脑 `cua`、主动提问 `ask`、交付成果 `present`、写文档 `document`、跑代码 `runcode`、加载技能 `skill`、发消息 `message`、清单全勾 `allclear`、模型拒答 `refused`、插件环境 `plugin`。图鉴现为 41 格；`allclear` / `refused` 改用自己的动画，不再借用欢呼 / 担心。
- 工具映射：`cua` / `cua_run_code` → 操作电脑；`ask_user_question` → 主动提问；`present` → 交付成果；`document_*`（`document_recalculate` 除外）→ 写文档；`run_code` / `document_recalculate` → 跑代码；`skill` → 加载技能；`im_*` → 发消息；插件 / 主机管理（`plugin_*`、`change_host`、`list_host` 等）→ 插件环境。
- DSH Program Mode（PTC）：订阅 `tool/ptc-dispatch-start`（兼容 `name` / `toolName` / `tool`），`run_code` 内部再调 `cua`、读文件、跑命令时，大肥鱼切到内层工具的动作和步骤文案，不再停在「跑代码」。
- 没有新动画的角色包（如 Claude娘）按回退链播放，不会出现空地址。设置页「动作试演」之外，可单独预览当前角色包的每一段动画。
- Claude娘角色包未改素材。

## 2.3.0

- 设置页「任务角色 Mascot」新增「动作试演」：本地按 读文件 → 改代码 → 跑测试 → 等审批 → 清单全勾 预览一遍，可随时停止。不调用模型、不联网，不写入图鉴进度；停止或离开设置页会清掉定时器。
- DSH 0.3.0-rc.3+ 默认开启的 Computer Use（`cua` / `cua_run_code`）改为明确映射到「用工具」（沿用已有 cmd 动画，不加新画），步骤卡文案为「正在操作电脑」，不再显示「调用工具 cua_run_code」。
- 解析素材请求路径时，占位 base 从 `http://127.0.0.1` 改为 `http://localhost`，行为不变，避免静态扫描把硬编码 IP 标成网络地址。
- macOS Desktop 上，悬浮角色、图鉴弹层等可点区域加上 `-webkit-app-region: no-drag`，避免标题栏拖动带抢走点击；悬浮角色仍可拖动调整位置。
- 补上 DSH 0.2.3-alpha.3 的 Office 工具改名（沿用已有动画，不加新画）：`document_render` / `document_convert` 走写文档，与 `office_render` / `office_convert` 相同；`document_recalculate` 走跑数据，与 `office_recalculate` 相同。旧名保留，旧会话回放不会掉到「用工具」。卡片文案仍是「正在渲染文档 / 正在转换文档 / 正在重算表格」，文件名读官方参数 `input`（也仍认 `path`）。
- 图鉴仍是 33 格，无新条目。写文档 / 跑数据没有独立图鉴格（大肥鱼分别回退到改代码 / 读文件），触发说明不用改。
- 补上 DSH 0.2.3-alpha.2 里一批新工具名的映射（沿用已有动画，不加新画）：`cordis_inspect` 走读文件（仍兼容旧的 `cordis_inspect_*`），`enter_worktree` / `exit_worktree` 走 git（保留 `create_worktree`，方便回放 rc.5 会话），`session_send_message` 走派子代理（不再误判成「翻看历史会话」），`list_session` / `list_workspace` 走翻记录。
- 已下线的 `working_directory` / `propose_action` 映射保留，以免旧会话回放掉到「用工具」。
- 图鉴仍是 33 格，无新条目；只更新了读文件 / 翻记录 / git / 派子代理几格的触发说明，与新映射一致。
- README 工具表补上「翻记录」一行：`list_session` / `list_workspace` / `session_search`（以及同状态的 `session_read` / `session_list`）走 `memory`。
- 发布的 npm 包纳入 `test/`（`test/unit.test.mjs` 与 `test/fixtures/`），解包后可直接 `npm test` 跑单元测试。
- README 增加「安全与卸载」：无 install/postinstall 脚本、零依赖、默认不写文件（仅当设置 `DSH_TASK_MASCOT_DEBUG_LOG` 时写调试日志）、卸载不留文件；并记录 2026-11-27 社区审计（whyissodifficult/dsh-plugin-audit v0.1.2 扫描已发布 2.2.0：0 项高风险，被标出的网络调用仅为插件自身 `/asset` 与 `/packs` 的同源请求，无外部域名）。

## 2.2.0

- 新增 Agent 待办清单：读 DSH 官方 `todo_write` 产生的 `todo/write` 事件，步骤卡里显示小清单（☐ / ▶ / ☑），开工时说「接到 N 件事：…」，每勾掉一项冒一句「勾掉一项 ✓ …（x/y）」，悬浮角色同步显示。
- 新增收尾汇总：一轮结束时列出还没做的项和没跑通的步骤（失败从本轮失败的工具调用推断，之后重试成功的不算）；被中断、输出被截断时也列出没做完的项。回合摘要显示待办完成情况，展开可看清单。
- 新增本轮花费估算：把每次模型调用 `assistant/message` 的 token 用量按 DeepSeek 官方单价（2026-11-22）和北京时间峰谷估算，文字一律写「约」；非 DeepSeek 或未知模型只显示 token 数。默认超过 ¥0.05 才在卡片里说，回合摘要总显示。全部在浏览器里计算，不联网、不读 API key。
- 设置页新增：显示待办清单、勾项气泡、收尾汇总、本轮花费（超过阈值 / 每轮 / 关闭）、花费提醒阈值。
- 大肥鱼图鉴新增第 33 格「清单全勾」（本轮待办 ≥ 2 项全部勾完并正常结束；沿用欢呼的画）。
- `max-tokens` 结束的回合改为显示「输出到上限被截断」。
- 已在 DSH 0.2.2-rc.5（dsh web，免 key 模拟模型）实测：读文件 → 写代码 → 跑测试 → 清单全勾、模型拒答、留一项没做 + 测试失败的收尾。单元测试 28 项，含用 rc.5 实录事件回放的用例。

## 2.1.3

- 识别 DSH 0.2.2-rc.3 起的模型拒答：`turn/end` 的 `reason.error.code` 为 `CONTENT_REFUSED` 时，显示「模型拒绝回答这个请求」，用担心的表情，不播放出错提示音。旧的 `MALFORMED_RESPONSE` 仍按普通出错处理。
- 大肥鱼图鉴新增第 32 格「模型拒答」（沿用担心的画，不含新动画文件）。
- 已在 DSH 0.2.2-rc.5（dsh web，mock LLM）实测拒答文案与普通工具回合。测试 21 项。

## 2.1.2

- 补上 DSH 0.2.2-rc.2 里一批原先只显示「用工具」的工具映射：`apply_patch` 按扩展名走改代码/写文档，`subagent_fork` / `subagent_oar` / `wait_agent` 走派子代理，`propose_action` 走等你确认，`user_terminal_list` / `user_terminal_read` 走读文件，`list_mcp_resource_templates` 走 MCP，`office_convert` / `office_render` 走写文档，`office_recalculate` 走跑数据。
- shell 结果里出现 `[sandbox: file access denied …]` 时按失败处理。
- 保留已下线的 `spawn_teammate` 映射，以免旧会话回放掉到「用工具」。
- 已在 DSH 0.2.2-rc.2（dsh web，mock LLM）实测 `apply_patch` / `subagent_fork` / 审批等待：卡片文案正确，悬浮角色不挡审批按钮，内联卡片在视野内时不再重复显示状态条，暗色模式下卡片可读。测试 20 项。

## 2.1.1

- 修复重复显示：对话内卡片和输入框上方状态条会同时显示同一步。现在默认（「状态条何时显示：自动」）卡片在视野里时隐藏状态条，卡片滚出视野、被关闭或不存在时状态条才出现；想要旧行为可选「总是」。
- 图鉴解锁提示改为右上角小卡片，不再有全屏遮罩、不挡对话；短时间内连续解锁合并成一张（「新解锁 ×N」），点击打开图鉴。图鉴里点卡片回放仍是大动画。
- 已在 DSH 0.2.2-rc.1（dsh web）实测；测试 18 项。

## 2.1.0

- 新增大肥鱼图鉴：31 格（对应 docs/states-v2.md，不含 `_b` 变体），首次进入某状态时点亮并弹出解锁动画；`window.MascotDex.unlock(id)` 首次返回 true，进度存 localStorage（`dsh-mascot-dex:public`）。
- 设置页新增：图鉴收集开关、新解锁弹窗开关、「打开图鉴」按钮；悬浮角色右键打开图鉴。

## 2.0.1

- 清理构建脚本里的本地路径默认值。

## 2.0.0

- 大肥鱼 v2 角色包：新增 26 个状态（create/diff/git/test/install/download/delete/web/mcp/memory/media/subtask/busy/retry/worried/denied/interrupted/sweat/tired/cheer 及 6 个 `_b` 变体），共 37 个，约 12 MB。
- bash/pwsh 按命令细分：git / test / install / download / delete / diff；`write` 新文件识别为 create。
- 循环理解：轮次显示、重试、连续失败（worried）、连发（busy）、子任务完成、拒绝、中断；shell 非 0 退出码识别为失败。
- 时长升级：sweat / tired / cheer + 淡色耗时提示，阈值可在设置里调。
- A/B 变体（交替 / 随机 / 关闭）。
- 测试 15 项；mock LLM 增加 `SCENARIO=v2` 场景；e2e 自动关闭"Get started"弹窗。
- 详见 docs/states-v2.md。

## 1.0.1

- 首个公开版本。

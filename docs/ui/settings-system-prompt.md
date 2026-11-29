# 设置页「系统提示词」（模板管理）

## 背景

「个性化」是追加指令（注入 meta_user，见 [settings-personalization.md](settings-personalization.md)）；本分区管理的是 **system prompt 本身**：用户以模板形式保存多套系统提示词，启用其中一套来替换 ZCode 内置系统提示词。

落点在设置页「Agent 能力」组的第一项，其后紧跟「个性化」。

## 单一事实源：`~/.zcode/system-prompts.json`

- 桌面 UI 通过 `ISettingService.getSystemPromptTemplates()` / `saveSystemPromptTemplates(document)` 整份读写；CLI 在创建会话时由 `apps/zcode-cli/packages/adapters/src/context/system-prompt.ts` 的 `resolveActiveSystemPromptTemplate()` 直接读同一文件，**不走 ZCode Protocol**。
- 因此桌面、Web、CLI/TUI 一致生效；远程设备（远程 Source 的 Host）读的是远端机器的文件，需单独配置。
- home 解析两侧一致：`env.HOME || env.USERPROFILE || os.homedir()`，与个性化同源（`packages/services/src/paths.ts` 的 `resolveAgentUserInstructionsHomeDir`）。
- 文件缺失、非法 JSON、schema 不合法、`activeTemplateId` 为 `null` 或指向不存在的模板 → 全部等价于「启用内置模板」，Agent 继续用默认提示词，不阻断会话创建。

### 文档结构

```jsonc
{
  "version": 1,
  "activeTemplateId": null, // null = 内置模板；否则必须是 templates 中的 id
  "templates": [
    {
      "id": "tpl-...",
      "name": "名称",
      "description": "说明",
      "body": "系统提示词正文",
      "sections": {
        "productIdentity":   { "enabled": true, "text": null },
        "codeStyle":         { "enabled": true, "text": null },
        "pronouns":          { "enabled": true, "text": null },
        "actionCaution":     { "enabled": true, "text": null },
        "sessionGuidance":   { "enabled": true },
        "memory":            { "enabled": true },
        "contextManagement": { "enabled": true, "text": null },
        "finishingWork":     { "enabled": false, "text": null },
        "memoryNotes":       { "enabled": false, "text": null },
        "desktopContext":    { "enabled": true }
      },
      "updatedAt": 1760000000000
    }
  ]
}
```

schema 定义在 `packages/shared/src/systemPromptTemplates.ts`，服务端保存与 CLI 读取共用；约束：name 1–80、description ≤ 200、body ≤ 100KB、templates ≤ 50、id 唯一。

## 生效语义（CLI）

启用自定义模板 = 走 CLI 既有 `customSystemPrompt` 路径（`ContextBuilder.build()`）：

- **替换** stable body（`identity` 段：intro + 安全声明 + `# Harness`）；
- 自定义正文之后，按 `sections` 逐段拼接内置段落，**跳过关闭的段**：Desktop context、Dynamic Behavior（代码风格 / 代词 / 危险操作确认三段独立开关）、Session Guidance、Memory、Context Management、Finishing work、Memory notes、Total Tokens（机制段，始终发送）、Git 快照（机制段，不提供开关）；
- **仍然发送**：环境/模型公告、技能列表、用户指令（AGENTS.md）、当前日期；
- `sections.productIdentity.enabled = false` 时不发送 `system[0]` 的 CLI prefix；`text` 非空时用自定义身份句替换默认 `You are ZCode, an interactive agent`；
- `text: null` 表示使用默认文案（`@zcode/shared` 常量，与 CLI 默认路径同源），「还原默认」即置回 `null`；
- `finishingWork` / `memoryNotes` 默认为关闭。已保存、字段缺失的模板读入时补成关闭，不改变当时的生效结果；开启后可编辑，空文本不发送；
- 带运行时插值的段落（`sessionGuidance` / `memory` / `desktopContext`）只能开关，不能编辑；
- 优先级：调用方显式传入的 `runtimeConfig.systemPrompt`（workflow 脚本、内嵌调用）高于本文件；文件只在没有显式提示词/段落配置时生效；
- 子代理（`SubagentContextBuilder`）、compact 摘要、标题生成、Memory agent 等独立提示词不受影响；workflow actor 与 legacy workflow child 不继承本模板（`script-workflow-child-runtime.ts` 显式剥离 `systemPrompt` 与 `systemPromptSections`）；
- **旧文档迁移**：读到只有 `suppressProductIdentity` 的旧模板时，映射为「`productIdentity.enabled = !suppressProductIdentity`，其余段落全部关闭」，生效结果与旧版本一致。
- **生效时机：新会话**。已开会话的 system 被 prompt snapshot 冻结，压缩或换会话模型后才变化（`docs/design/v2/loop/prompt-snapshot.md`）；UI 文案如实写「新会话生效」。

## 服务边界

- `getSystemPromptTemplates()`：先排空写队列再读；文件缺失返回空文档；schema 不合法或 JSON 解析失败按空文档返回并记日志（设置页不整页失败）。
- `saveSystemPromptTemplates(document)`：zod 校验（失败抛 `SYSTEM_PROMPT_TEMPLATES_INVALID_ERROR_CODE`）；进程内 FIFO 排队 + 文件锁 + `atomicWritePrivateTextFile`（0600）原子写；建目录在取锁之前。
- CRUD 在 UI 侧完成（整份文档读-改-写）。单 Host 单写者；多窗口并发编辑存在互相覆盖的已知限制，与个性化相同。

## UI 行为

- 侧栏「Agent 能力」组第一项，其后为「个性化」；图标 `MessageSquareCode`。
- 仅桌面本地入口渲染管理页；Web / 手机远控只显示「前往本地桌面端设置」的指引，不发起任何读写。
- **列表（默认进入）**：说明文字 → 组头（标题 + 数量 + 「新建模板」）→ `SettingsResourceList`。
  - 首行恒为内置模板「ZCode 系统提示词」：说明、启用状态、无更新时间、启用开关（启用中时置灰）、`…` 菜单仅「复制」。
  - 自定义行：名称 + `bg-tag` 状态标签（启用中 / 未启用）、说明、更新时间、启用开关、`…` 菜单（编辑 / 复制 / 删除）。
  - 启用互斥：打开某个模板即把 `activeTemplateId` 指向它；关闭当前启用即回落内置（`activeTemplateId = null`）。
  - 启用中的模板删除项置灰并给出原因；删除走 `useConfirmDialog` 破坏性确认。
  - 没有自定义模板时显示空态提示。
- **表单（新建 / 编辑 / 复制）**：`SettingsBreadcrumbReporter` 投影子页标题 → 名称、说明、正文（`SettingsFormTextarea`，自然语言不用等宽）→「默认提示词段落」分组（`SystemPromptSectionsEditor`）→ 保存（`size="lg"` 主按钮，名称非空且未超限可用）+ 取消（ghost）。
  - 段落分组：可编辑段落 = 开关 + textarea（默认文案以较弱文字色展示）+「还原默认」；只读段落 = 仅开关。关闭段落时隐藏其 textarea。
  - 新建 / 复制默认**全开**（`createDefaultSystemPromptSections()`），用户可自行关闭后保存。
  - 复制内置模板预填内置正文（`BUILT_IN_SYSTEM_PROMPT_BODY`），复制自定义模板名称加后缀。
- 所有样式走 DESIGN.md 语义 token 与 `text-ui-*`；保存/启停/删除成功后 `toast`，失败 `toast` + `logger.warn`。
- 已知取舍：切换分区会丢失未保存的表单草稿（个性化为此做了模块级 store；本功能首版不做）。

## 内置模板正文来源

`packages/shared/src/systemPromptTemplates.ts` 持有 `AGENT_IDENTITY_INTRO`、`SECURITY_NOTICE`、`HARNESS_BLOCK_MCS` / `HARNESS_BLOCK_NO_MCS` 与 `BUILT_IN_SYSTEM_PROMPT_BODY`；CLI 的 `identity.ts` 改为消费这些常量，逐字行为不变。修改内置身份文案时必须改共享常量（`context-builder` 测试会守住逐字契约）。

## 验证

- E2E（`packages/desktop/test/e2e/settings/agent/settings-system-prompt.test.ts`）：
  - 「系统提示词」在「Agent 能力」组内、紧跟「个性化」；
  - 默认进入列表，首行为内置模板且处于启用中，`…` 菜单只有「复制」；
  - 新建模板 → 保存后文件出现该模板；启用后 `activeTemplateId` 指向它，内置模板变为未启用；
  - 复制内置 → 副本正文等于内置正文常量；编辑副本后保存回显；
  - 启用中模板的删除项置灰；停用后删除成功；
  - 关闭当前启用 → `activeTemplateId` 为 `null`；
  - 关闭「产品身份声明」段落并保存后，文件中 `sections.productIdentity.enabled` 为 `false`。
- 代码检查：`pnpm typecheck`、`pnpm lint`、`pnpm architecture:check --changed`。
- CLI 回归：`core/tests/context-builder.test.ts`（段落关闭跳过 CLI prefix、自定义身份文案、按开关只拼启用段、编辑文本替换默认文案）、`adapters/tests/system-prompt.test.ts`（文件缺失 / 非法 JSON / schema 不合法 / 无生效模板 / 生效模板 / 旧字段迁移 / 空正文仍生效）。

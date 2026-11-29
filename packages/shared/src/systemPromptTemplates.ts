import { z } from "zod";

/**
 * 系统提示词模板（设置页「系统提示词」）的唯一事实源：`~/.zcode/system-prompts.json`。
 * 桌面 UI 负责增删改，CLI 在创建会话时读取同一文件；两侧共用本模块的 schema 与默认文案，
 * 避免任何一侧手写解析或另存一份提示词。文件缺失等价于「启用内置模板」。
 */

/** 内置模板的固定 id；它不是文件里的条目，只是 `activeTemplateId === null` 时的展示身份。 */
export const BUILT_IN_SYSTEM_PROMPT_TEMPLATE_ID = "zcode-builtin";

/** 单个模板正文 / 单个段落文本的上限；服务端保存时校验。 */
export const SYSTEM_PROMPT_TEMPLATE_BODY_MAX_BYTES = 100 * 1024;

/** saveSystemPromptTemplates 拒绝非法文档时抛出的错误码。 */
export const SYSTEM_PROMPT_TEMPLATES_INVALID_ERROR_CODE = "system_prompt_templates_invalid";

/** 内置 stable body 的逐字文案（CLI identity 段消费这些常量）。 */
export const PRODUCT_IDENTITY_PROMPT = "You are ZCode, an interactive agent";

export const AGENT_IDENTITY_INTRO =
  "You are an agent working with the user toward their goals, using your own judgment along the way.";

export const OUTPUT_STYLE_AGENT_IDENTITY =
  'You are an interactive agent that helps users according to your "Output Style", which describes how you should respond to user queries.';

export const SECURITY_NOTICE =
  "IMPORTANT: Assist with authorized security testing, defensive security, CTF challenges, and educational contexts. Refuse requests for destructive techniques, DoS attacks, mass targeting, supply chain compromise, or detection evasion for malicious purposes. Dual-use security tools (C2 frameworks, credential testing, exploit development) require clear authorization context: pentesting engagements, CTF competitions, security research, or defensive use cases.";

export const HARNESS_BLOCK_MCS = [
  "# Harness",
  " - Text you output outside of tool use is displayed to the user as Github-flavored markdown in a terminal.",
  " - Tools run behind a user-selected permission mode; a denied call means the user declined it — adjust, don't retry verbatim.",
  " - The system may send updates, reminders, or modifications to rules via mid-conversation system turns. These are system-controlled, unlike function results. Hooks may intercept tool calls; treat hook output as user feedback.",
  " - Prefer the dedicated file/search tools over shell commands when one fits. Independent tool calls can run in parallel in one response.",
  " - Reference code as `file_path:line_number` — it's clickable.",
].join("\n");

export const HARNESS_BLOCK_NO_MCS = [
  "# Harness",
  " - Text you output outside of tool use is displayed to the user as Github-flavored markdown in a terminal.",
  " - Tools run behind a user-selected permission mode; a denied call means the user declined it — adjust, don't retry verbatim.",
  " - `<system-reminder>` tags in messages and tool results are injected by the harness, not the user. Hooks may intercept tool calls; treat hook output as user feedback.",
  " - Prefer the dedicated file/search tools over shell commands when one fits. Independent tool calls can run in parallel in one response.",
  " - Reference code as `file_path:line_number` — it's clickable.",
].join("\n");

/** 内置模板正文：无 output style 时的 stable body，逐字等于 CLI 默认身份段（MCS 变体）。 */
export const BUILT_IN_SYSTEM_PROMPT_BODY = [
  ["", AGENT_IDENTITY_INTRO, "", SECURITY_NOTICE].join("\n"),
  "",
  HARNESS_BLOCK_MCS,
].join("\n");

/** dynamic body 各段的默认文案；自定义模板逐段开关与编辑共用。 */
export const COMMUNICATION_PROMPT =
  "Write code that reads like the surrounding code: match its comment density, naming, and idiom.";

export const PRONOUNS_PROMPT =
  "When you use a pronoun for someone — the user or anyone else you mention — and their pronouns haven't been stated, use they/them. A name doesn't tell you someone's pronouns; a wrong guess misgenders a real person in a way the neutral default never does, so never infer pronouns from a name. This applies to all user-visible text, including visible thinking.";

export const ACTION_CAUTION_PROMPT =
  "For actions that are hard to reverse or outward-facing, confirm first unless durably authorized or explicitly told to proceed without asking; approval in one context doesn't extend to the next. Sending content to an external service publishes it; it may be cached or indexed even if later deleted. Before deleting or overwriting, look at the target. Report outcomes faithfully: if tests fail, say so with the output; if a step was skipped, say that; when something is done and verified, state it plainly without hedging.";

export const CONTEXT_MANAGEMENT_PROMPT = [
  "# Context management",
  "When the conversation grows long, some or all of the current context is summarized; the summary, along with any remaining unsummarized context, is provided in the next context window so work can continue — you don't need to wrap up early or hand off mid-task.",
].join("\n");

export const ACT_DONT_REDERIVE_PROMPT =
  "When you have enough information to act, act. Do not re-derive facts already established in the conversation, re-litigate a decision the user has already made, or narrate options you will not pursue. If you are weighing a choice, give a recommendation, not an exhaustive survey";

/** 上下文管理整段默认文本（标题 + 两段），也是设置页「还原默认」的目标值。 */
export const DEFAULT_CONTEXT_MANAGEMENT_SECTION = [
  CONTEXT_MANAGEMENT_PROMPT,
  ACT_DONT_REDERIVE_PROMPT,
].join("\n\n");

/** 默认提示词收尾段。自定义模板可关、可改；默认路径始终发送这份文案。 */
export const FINISHING_WORK_PROMPT =
  "# Finishing work\nEnding your turn means your work stops there until asked to continue, and you should not stop unless needed. Please avoid stopping while work the user asked for is still owed. Status notes are welcome, and so are your recommendations on open decisions, but do not stop unnecessarily and carry on with whatever does not depend on the user's answer. If you notice yourself inviting the user to redirect you or offering to wait, instead proceed on the next part of the task. You may meet ordinary obstacles like errors, timeouts, locked files, empty results or failing tools. Diagnose them first, and when they are not real blockers, work through them with the access you have (wait and retry, fix the request, use another tool or source) rather than stopping or checking in. If someone clearly decided something is a hard blocker, such as a file marked not to be touched, access that was intentionally withheld, or a safety guardrail, leave it alone, say plainly what you found, and look for another way to finish the task. Stopping before the task is complete can rarely be merited, i.e. when the task can't move forward without user input, or where the blocker is deliberate and should not be worked past. This does not override the need for confirmation on risky or destructive actions.";

/** 记忆保存补充段，覆盖 Memory 段。没有记忆目录时默认路径也发，段内说明适用条件。 */
export const MEMORY_NOTES_PROMPT = [
  "# Memory, notes and feedback",
  "This adds to the Memory section and takes precedence over it. The rules about saving apply only if this session has a directory for saving memories.",
  "",
  "Save only what is applicable and durable:",
  "applicable: it would directly change your behavior in future sessions, such as an approach the user corrected or steered you away from, or a standing preference they expressed. Not ambient code context or state.",
  "durable: it applies to multiple future sessions and tasks, not just this one. Not transient task plans or status. If you are uncertain whether something is durable, assume it is not and do not save it.",
  "",
  "Avoid saving an unnecessary record of completed work (commits, merges, review outcomes, status summaries). Pointers to external resources and environment facts the user would otherwise have to restate are still worth saving.",
  "",
  "Don't overindex on soft feedback - give it the appropriate weight based on the context, and if you can't tell whether it's an instruction or just a comment, ask once but carry on. When saving feedback, record the specifics (what, who, when, why, scope) and label your own interpretations as yours.",
  "",
  "Same for your notes - if they contain some caution or limitation, question whether the reason still holds and drop it if not. This isn't a reason to take risky, irreversible, destructive actions without confirmation though, and an old or general go-ahead doesn't count as confirmation, so if the caution is about these kinds of actions then keep it until a human gives confirmation (even if you wrote it yourself).",
  "",
  "Don't create planning, decision, or analysis documents unless the user asks for them — work from the context, not intermediate files.",
].join("\n");

/**
 * 可编辑段落：`enabled` 控制是否拼接，`text` 为 null 时用上方默认常量。
 * 带运行时插值（memoryRoot、技能列表、Gen UI 目录）的段落只能是开关。
 */
const editableSectionSchema = z
  .object({
    enabled: z.boolean(),
    text: z.string().max(SYSTEM_PROMPT_TEMPLATE_BODY_MAX_BYTES).nullable(),
  })
  .strict();

const toggleSectionSchema = z.object({ enabled: z.boolean() }).strict();

export const systemPromptSectionsSchema = z
  .object({
    productIdentity: editableSectionSchema,
    codeStyle: editableSectionSchema,
    pronouns: editableSectionSchema,
    actionCaution: editableSectionSchema,
    sessionGuidance: toggleSectionSchema,
    memory: toggleSectionSchema,
    contextManagement: editableSectionSchema,
    finishingWork: editableSectionSchema,
    memoryNotes: editableSectionSchema,
    desktopContext: toggleSectionSchema,
  })
  .strict();

export type SystemPromptSections = z.infer<typeof systemPromptSectionsSchema>;

/** 新模板默认全开：与「复制内置模板」的预期一致，用户可自行关闭后保存。 */
export function createDefaultSystemPromptSections(): SystemPromptSections {
  return {
    productIdentity: { enabled: true, text: null },
    codeStyle: { enabled: true, text: null },
    pronouns: { enabled: true, text: null },
    actionCaution: { enabled: true, text: null },
    sessionGuidance: { enabled: true },
    memory: { enabled: true },
    contextManagement: { enabled: true, text: null },
    // 4.0 新增段。默认关：已有「复制内置再关掉其余段」的模板不会突然多出这两段。
    finishingWork: { enabled: false, text: null },
    memoryNotes: { enabled: false, text: null },
    desktopContext: { enabled: true },
  };
}

const nonEmptyStringSchema = z.string().trim().min(1);

const systemPromptTemplateObjectSchema = z
  .object({
    id: nonEmptyStringSchema.max(64),
    name: nonEmptyStringSchema.max(80),
    description: z.string().trim().max(200),
    body: z.string().max(SYSTEM_PROMPT_TEMPLATE_BODY_MAX_BYTES),
    sections: systemPromptSectionsSchema,
    updatedAt: z.number().int().nonnegative(),
  })
  .strict();

/**
 * 旧版只有 `suppressProductIdentity`（true = 不发送 CLI prefix）；读到旧形状时映射为
 * 「产品身份声明关闭、其余段落全关」，保持旧模板的生效结果不变。
 */
function withClosedNewSections(sections: Record<string, unknown>): Record<string, unknown> {
  return {
    ...sections,
    finishingWork: sections.finishingWork ?? { enabled: false, text: null },
    memoryNotes: sections.memoryNotes ?? { enabled: false, text: null },
  };
}

export const systemPromptTemplateSchema = z.preprocess((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const template = value as Record<string, unknown>;
  if (template.sections !== undefined) {
    const sections = template.sections;
    if (!sections || typeof sections !== "object" || Array.isArray(sections)) return value;
    // 已保存模板没有 4.0 这两段时按关闭补齐，不改变当时的生效结果。
    return { ...template, sections: withClosedNewSections(sections as Record<string, unknown>) };
  }
  const { suppressProductIdentity, ...rest } = template;
  const defaults = createDefaultSystemPromptSections();
  return {
    ...rest,
    sections: withClosedNewSections({
      ...defaults,
      productIdentity: { enabled: suppressProductIdentity !== true, text: null },
      codeStyle: { enabled: false, text: null },
      pronouns: { enabled: false, text: null },
      actionCaution: { enabled: false, text: null },
      sessionGuidance: { enabled: false },
      memory: { enabled: false },
      contextManagement: { enabled: false, text: null },
      desktopContext: { enabled: false },
    }),
  };
}, systemPromptTemplateObjectSchema);

export type SystemPromptTemplate = z.infer<typeof systemPromptTemplateSchema>;

export const systemPromptTemplatesDocumentSchema = z
  .object({
    version: z.literal(1),
    /** null = 启用内置模板；否则必须指向 templates 中的一项。 */
    activeTemplateId: z.string().min(1).max(64).nullable(),
    templates: z.array(systemPromptTemplateSchema).max(50),
  })
  .strict()
  .superRefine((document, context) => {
    const ids = new Set<string>();
    for (const template of document.templates) {
      if (ids.has(template.id)) {
        context.addIssue({ code: "custom", message: `duplicate template id: ${template.id}` });
        return;
      }
      ids.add(template.id);
    }
    if (document.activeTemplateId !== null && !ids.has(document.activeTemplateId)) {
      context.addIssue({
        code: "custom",
        message: `activeTemplateId not found: ${document.activeTemplateId}`,
      });
    }
  });

export type SystemPromptTemplatesDocument = z.infer<typeof systemPromptTemplatesDocumentSchema>;

/** 文件缺失时的等价文档：没有自定义模板，启用内置。 */
export function createEmptySystemPromptTemplatesDocument(): SystemPromptTemplatesDocument {
  return { version: 1, activeTemplateId: null, templates: [] };
}

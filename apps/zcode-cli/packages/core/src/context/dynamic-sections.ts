import {
  ACT_DONT_REDERIVE_PROMPT,
  ACTION_CAUTION_PROMPT,
  COMMUNICATION_PROMPT,
  CONTEXT_MANAGEMENT_PROMPT,
  DEFAULT_CONTEXT_MANAGEMENT_SECTION,
  FINISHING_WORK_PROMPT,
  MEMORY_NOTES_PROMPT,
  PRONOUNS_PROMPT,
} from "@zcode/shared";
import { TOTAL_TOKENS_SYSTEM_LINE } from "./total-tokens.js";
import type { ContextSection } from "./types.js";
import { estimateTokens } from "./utils.js";

/**
 * Dynamic Behavior 三段默认文案。自定义模板逐段开关时由 builder 传入实际启用的段落，
 * 这里保留默认顺序；文案常量在 @zcode/shared，设置页「还原默认」读同一份。
 */
export const DEFAULT_DYNAMIC_BEHAVIOR_PARAGRAPHS: readonly string[] = [
  COMMUNICATION_PROMPT,
  PRONOUNS_PROMPT,
  ACTION_CAUTION_PROMPT,
];

export function buildSessionGuidanceSection(
  toolNames: readonly string[],
  hasSkills = false,
): ContextSection | null {
  const tools = new Set(toolNames);
  const lines = ["# Session-specific guidance"];
  // 插件发现工具已改为 deferred，暂不注入插件推荐指导段。
  // if (tools.has("SearchPlugins") && tools.has("SuggestPluginInstall")) {
  //   lines.push(
  //     "- Check existing capabilities first. When an official plugin would materially help the user's task, proactively use SearchPlugins, then SuggestPluginInstall with a concrete reason. Do not invent plugins or repeat skipped suggestions. The confirmation card owns installation approval. Installed plugins are usable only after activation is ready.",
  //   );
  // }

  // 当前不输出 Agent 指导段。
  // if (tools.has("Agent")) {
  //   lines.push("- Use the Agent tool with specialized agents when the task at hand matches the agent's description. Subagents are valuable for parallelizing independent queries or for protecting the main context window from excessive results, but they should not be used excessively when not needed. Importantly, avoid duplicating work that subagents are already doing - if you delegate research to a subagent, do not also perform the same searches yourself.");

  //   let exploreGuide = "- For broad codebase exploration or research that'll take more than 3 queries, spawn Agent with subagent_type=Explore.";
  //   const fallbackSearch = getDirectSearchGuidance(tools);
  //   if (fallbackSearch) {
  //     exploreGuide += ` Otherwise use ${fallbackSearch} directly.`;
  //   }
  //   lines.push(exploreGuide);
  // }

  if (tools.has("Skill") && hasSkills) {
    lines.push(
      " - When the user types `/<skill-name>`, invoke it via Skill. Only use skills listed in the user-invocable skills section — don't guess.",
    );
  }

  // if (tools.has("AskUserQuestion")) {
  //   lines.push("- Use AskUserQuestion when you need a bounded clarification before proceeding.");
  // }

  if (lines.length <= 1) {
    return null;
  }

  // 只有存在实际 session guidance 时才输出本段，避免向 simple branch 注入空标题。
  return createDynamicSection("Session-specific guidance", "session_guidance", lines.join("\n"));
}

/** 段落数组为空时不产出 section（自定义模板全部关闭 dynamic_behavior 的情况）。 */
export function buildDynamicBehaviorSection(
  paragraphs: readonly string[] = DEFAULT_DYNAMIC_BEHAVIOR_PARAGRAPHS,
): ContextSection | null {
  const content = paragraphs.filter((paragraph) => paragraph.trim().length > 0).join("\n\n");
  if (!content) return null;
  return createDynamicSection("Dynamic Behavior", "dynamic_behavior", content);
}

export function buildContextManagementSection(
  content = DEFAULT_CONTEXT_MANAGEMENT_SECTION,
): ContextSection | null {
  if (!content.trim()) return null;
  return createDynamicSection("Context Management", "context_management", content);
}

export function buildFinishingWorkSection(content = FINISHING_WORK_PROMPT): ContextSection | null {
  if (!content.trim()) return null;
  return createDynamicSection("Finishing Work", "finishing_work", content);
}

export function buildMemoryNotesSection(content = MEMORY_NOTES_PROMPT): ContextSection | null {
  if (!content.trim()) return null;
  return createDynamicSection("Memory Notes", "memory_notes", content);
}

/** 固定的 token 预算行，是 system 的最后一段；倒数由每次请求的提醒附件表达。开关关闭时不产出。 */
export function buildTotalTokensSection(enabled: boolean): ContextSection | null {
  if (!enabled) return null;
  return createDynamicSection("Total Tokens", "total_tokens", TOTAL_TOKENS_SYSTEM_LINE);
}

/** 设置页展示「还原默认」时用的默认段落文本；与 build 时拼装的内容同源。 */
export const DEFAULT_CONTEXT_MANAGEMENT_TEXT = DEFAULT_CONTEXT_MANAGEMENT_SECTION;
export { ACT_DONT_REDERIVE_PROMPT, CONTEXT_MANAGEMENT_PROMPT };

function createDynamicSection(
  name: string,
  source: ContextSection["source"],
  content: string,
): ContextSection {
  return {
    name,
    source,
    injectionTarget: "system",
    cacheHint: "dynamic",
    chars: content.length,
    tokens: estimateTokens(content),
    content,
    preview: content.slice(0, 100),
  };
}

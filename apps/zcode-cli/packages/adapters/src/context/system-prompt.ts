// ============================================================
// User-configurable system prompt template (setting page source)
// ============================================================

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  systemPromptTemplatesDocumentSchema,
  type SystemPromptSections,
  type SystemPromptTemplate,
} from "@zcode/shared";

/** 生效的自定义系统提示词模板；undefined 表示走内置默认提示词。 */
export interface ResolvedSystemPromptTemplate {
  id: string;
  body: string;
  /** 自定义正文下方逐段拼接的内置段落配置。 */
  sections: SystemPromptSections;
}

/**
 * 读取 `{home}/.zcode/system-prompts.json` 并返回当前生效的自定义模板。
 * home 解析必须与 services 侧 `getSystemPromptTemplatesFilePath` 一致（只认 HOME/USERPROFILE），
 * 否则 UI 写的文件和 Agent 读的文件会分叉。
 * 文件缺失、非法 JSON、schema 不合法或未启用自定义模板都返回 undefined：Agent 继续用内置提示词，
 * 不能因为用户手改坏了文件就让会话创建失败。
 */
export async function resolveActiveSystemPromptTemplate(
  env: NodeJS.ProcessEnv = process.env,
): Promise<ResolvedSystemPromptTemplate | undefined> {
  const filePath = join(resolveUserHomeDir(env), ".zcode", "system-prompts.json");
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const result = systemPromptTemplatesDocumentSchema.safeParse(parsed);
  if (!result.success) return undefined;
  const { activeTemplateId, templates } = result.data;
  if (activeTemplateId === null) return undefined;
  const active: SystemPromptTemplate | undefined = templates.find(
    (template) => template.id === activeTemplateId,
  );
  // 正文与段落可以同时为空（例如只想要内置段落）：此时仍生效，由段落开关决定实际内容。
  if (!active) return undefined;
  return {
    id: active.id,
    body: active.body,
    sections: active.sections,
  };
}

function resolveUserHomeDir(env: NodeJS.ProcessEnv): string {
  const envHome = env.HOME?.trim() || env.USERPROFILE?.trim();
  return envHome && envHome.length > 0 ? envHome : homedir();
}

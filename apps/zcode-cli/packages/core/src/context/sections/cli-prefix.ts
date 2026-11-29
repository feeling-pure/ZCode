// ============================================================
// CLI Prefix Section Builder
// ============================================================

import { PRODUCT_IDENTITY_PROMPT } from "@zcode/shared";
import type { ContextSection } from "../types.js";
import { estimateTokens } from "../utils.js";

/**
 * 产品身份声明。默认文案在 @zcode/shared，设置页「系统提示词」的段落开关可以关闭整段
 * 或替换文案（高级配置）；不传时逐字等于内置默认。
 */
export function buildCliPrefixSection(content = PRODUCT_IDENTITY_PROMPT): ContextSection {
  return {
    name: "CLI Prefix",
    source: "cli_prefix",
    injectionTarget: "system",
    cacheHint: "stable",
    chars: content.length,
    tokens: estimateTokens(content),
    content,
    preview: content.slice(0, 100),
  };
}

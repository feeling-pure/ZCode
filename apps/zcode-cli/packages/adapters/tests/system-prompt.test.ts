import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDefaultSystemPromptSections } from "@zcode/shared";
import { resolveActiveSystemPromptTemplate } from "../src/context/system-prompt.js";

const TEMPLATE_ID = "tpl-test";

function documentWithActive(body: string, identityEnabled = true) {
  return {
    version: 1,
    activeTemplateId: TEMPLATE_ID,
    templates: [
      {
        id: TEMPLATE_ID,
        name: "Test template",
        description: "",
        body,
        sections: {
          ...createDefaultSystemPromptSections(),
          productIdentity: { enabled: identityEnabled, text: null },
        },
        updatedAt: 1,
      },
    ],
  };
}

describe("resolveActiveSystemPromptTemplate", () => {
  let home: string;
  const env = () => ({ HOME: home, USERPROFILE: home }) as NodeJS.ProcessEnv;
  const writeDocument = async (value: unknown) => {
    await mkdir(join(home, ".zcode"), { recursive: true });
    await writeFile(join(home, ".zcode", "system-prompts.json"), JSON.stringify(value));
  };

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "zcode-system-prompt-"));
  });

  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("文件缺失时返回 undefined（走内置提示词）", async () => {
    await expect(resolveActiveSystemPromptTemplate(env())).resolves.toBeUndefined();
  });

  it("非法 JSON 返回 undefined，不抛错", async () => {
    await mkdir(join(home, ".zcode"), { recursive: true });
    await writeFile(join(home, ".zcode", "system-prompts.json"), "{ not json");
    await expect(resolveActiveSystemPromptTemplate(env())).resolves.toBeUndefined();
  });

  it("schema 不合法时返回 undefined", async () => {
    await writeDocument({ version: 1, activeTemplateId: "missing", templates: [] });
    await expect(resolveActiveSystemPromptTemplate(env())).resolves.toBeUndefined();
  });

  it("activeTemplateId 为 null 时返回 undefined（启用内置模板）", async () => {
    await writeDocument({ version: 1, activeTemplateId: null, templates: [] });
    await expect(resolveActiveSystemPromptTemplate(env())).resolves.toBeUndefined();
  });

  it("返回生效模板的正文与段落配置", async () => {
    await writeDocument(documentWithActive("You are a custom agent.", false));
    const resolved = await resolveActiveSystemPromptTemplate(env());
    expect(resolved?.id).toBe(TEMPLATE_ID);
    expect(resolved?.body).toBe("You are a custom agent.");
    expect(resolved?.sections.productIdentity).toEqual({ enabled: false, text: null });
    expect(resolved?.sections.contextManagement.enabled).toBe(true);
  });

  it("旧版 suppressProductIdentity 模板迁移为段落配置", async () => {
    await writeDocument({
      version: 1,
      activeTemplateId: TEMPLATE_ID,
      templates: [
        {
          id: TEMPLATE_ID,
          name: "Legacy",
          description: "",
          body: "Legacy body.",
          suppressProductIdentity: true,
          updatedAt: 1,
        },
      ],
    });
    const resolved = await resolveActiveSystemPromptTemplate(env());
    expect(resolved?.sections.productIdentity.enabled).toBe(false);
    // 旧模板的生效结果是「只有自定义正文」，dynamic 段全部关闭。
    expect(resolved?.sections.codeStyle.enabled).toBe(false);
    expect(resolved?.sections.contextManagement.enabled).toBe(false);
    expect(resolved?.sections.finishingWork.enabled).toBe(false);
    expect(resolved?.sections.memoryNotes.enabled).toBe(false);
  });

  it("缺少 finishingWork 与 memoryNotes 的已保存模板按关闭补齐", async () => {
    const defaults = createDefaultSystemPromptSections();
    const { finishingWork: _finishingWork, memoryNotes: _memoryNotes, ...sections } = defaults;
    await writeDocument({
      version: 1,
      activeTemplateId: TEMPLATE_ID,
      templates: [
        {
          id: TEMPLATE_ID,
          name: "Saved before 4.0 sections",
          description: "",
          body: "You are a custom agent.",
          sections,
          updatedAt: 1,
        },
      ],
    });
    const resolved = await resolveActiveSystemPromptTemplate(env());
    expect(resolved?.sections.finishingWork).toEqual({ enabled: false, text: null });
    expect(resolved?.sections.memoryNotes).toEqual({ enabled: false, text: null });
    expect(resolved?.sections.codeStyle.enabled).toBe(true);
  });

  it("正文为空但有段落配置时仍然生效", async () => {
    await writeDocument(documentWithActive("", true));
    const resolved = await resolveActiveSystemPromptTemplate(env());
    expect(resolved?.body).toBe("");
    expect(resolved?.sections.codeStyle.enabled).toBe(true);
  });
});

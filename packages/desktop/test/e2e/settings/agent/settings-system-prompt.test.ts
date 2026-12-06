import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_CONFIRM_DIALOG_CONFIRM,
  TID_FORM_FIND_INPUT,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SETTINGS_SYSTEM_PROMPT_BODY,
  TID_SETTINGS_SYSTEM_PROMPT_DESCRIPTION,
  TID_SETTINGS_SYSTEM_PROMPT_MENU,
  TID_SETTINGS_SYSTEM_PROMPT_NAME,
  TID_SETTINGS_SYSTEM_PROMPT_NEW,
  TID_SETTINGS_SYSTEM_PROMPT_ROW,
  TID_SETTINGS_SYSTEM_PROMPT_SECTION_TOGGLE,
  TID_SETTINGS_SYSTEM_PROMPT_SAVE,
  TID_SETTINGS_SYSTEM_PROMPT_TOGGLE,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@zcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { sel } from "#e2e/helpers/selectors";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

interface StoredTemplate {
  id: string;
  name: string;
  description: string;
  body: string;
  sections: Record<string, { enabled: boolean; text?: string | null }>;
  updatedAt: number;
}

/** 新模板默认全开，与 shared 的 createDefaultSystemPromptSections 一致。 */
function allSectionsEnabled() {
  return {
    productIdentity: { enabled: true, text: null },
    codeStyle: { enabled: true, text: null },
    pronouns: { enabled: true, text: null },
    actionCaution: { enabled: true, text: null },
    sessionGuidance: { enabled: true },
    memory: { enabled: true },
    contextManagement: { enabled: true, text: null },
    desktopContext: { enabled: true },
  };
}

interface StoredDocument {
  version: 1;
  activeTemplateId: string | null;
  templates: StoredTemplate[];
}

/** 系统提示词模板的单一事实源文件；e2e 的 HOME 已指向隔离目录。 */
function systemPromptFile(): string {
  return join(getE2EAppDataPaths().storageRoot, "system-prompts.json");
}

async function readDocument(): Promise<StoredDocument | null> {
  try {
    return JSON.parse(await readFile(systemPromptFile(), "utf8")) as StoredDocument;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function writeDocument(document: StoredDocument): Promise<void> {
  await mkdir(getE2EAppDataPaths().storageRoot, { recursive: true });
  await writeFile(systemPromptFile(), `${JSON.stringify(document, null, 2)}\n`);
}

async function openSettingsSection(sectionId: string) {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, sectionId), {
    timeout: 15000,
    timeoutMsg: `设置页没有出现分区入口：${sectionId}`,
  });
}

function row(templateId: string) {
  return $(sel(testId(TID_SETTINGS_SYSTEM_PROMPT_ROW, templateId)));
}

describe("设置页系统提示词（模板管理）E2E", () => {
  before(async () => {
    await rm(systemPromptFile(), { force: true });
  });

  after(async () => {
    await clearAppData();
  });

  beforeEach(async () => {
    const back = $(sel(TID_SETTINGS_BACK_BUTTON));
    if (await back.isDisplayed()) await back.click();
    await prepareV4ConversationE2E({ skipProvider: true });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
  });

  it("SP-00: 系统提示词是「Agent 能力」组的第一项，个性化紧随其后", async () => {
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 15000 });
    await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });

    const groupSections = await browser.execute(() => {
      const group = document.querySelector(
        '[aria-labelledby="settings-sidebar-group-agentCapabilities"]',
      );
      if (!group) return null;
      return Array.from(group.querySelectorAll<HTMLElement>("[data-settings-section-nav]")).map(
        (item) => item.dataset.settingsSectionNav ?? "",
      );
    });
    expect(groupSections).not.toBeNull();
    expect(groupSections?.[0]).toBe("systemPrompt");
    expect(groupSections?.[1]).toBe("personalization");
  });

  it("SP-01: 默认进入列表，内置模板启用中且只能复制", async () => {
    await openSettingsSection("systemPrompt");
    await row("zcode-builtin").waitForDisplayed({ timeout: 15000 });

    expect(await $(sel(testId(TID_SETTINGS_SYSTEM_PROMPT_TOGGLE, "zcode-builtin"))).getAttribute(
      "aria-checked",
    )).toBe("true");

    await clickTestIdByDom(testId(TID_SETTINGS_SYSTEM_PROMPT_MENU, "zcode-builtin"), {
      timeout: 15000,
    });
    const menuText = await browser.execute(() => document.body.innerText);
    expect(menuText).toMatch(/复制|Duplicate/u);
    expect(menuText).not.toMatch(/删除|Delete/u);
  });

  it("SP-02: 新建模板并启用后落盘，且互斥停用内置", async () => {
    await openSettingsSection("systemPrompt");
    await clickTestIdByDom(TID_SETTINGS_SYSTEM_PROMPT_NEW, { timeout: 15000 });

    const name = $(sel(TID_SETTINGS_SYSTEM_PROMPT_NAME));
    await name.waitForDisplayed({ timeout: 15000 });
    await name.setValue("E2E_简洁回复");
    await $(sel(TID_SETTINGS_SYSTEM_PROMPT_DESCRIPTION)).setValue("E2E 说明");
    await $(sel(TID_SETTINGS_SYSTEM_PROMPT_BODY)).setValue("You are a terse assistant.");
    await clickTestIdByDom(TID_SETTINGS_SYSTEM_PROMPT_SAVE, { timeout: 15000 });

    await browser.waitUntil(
      async () => {
        const document = await readDocument();
        return document?.templates.some((item) => item.name === "E2E_简洁回复") === true;
      },
      { timeout: 15000, timeoutMsg: "保存后没有把模板写入 system-prompts.json" },
    );

    const created = (await readDocument())!.templates.find(
      (item) => item.name === "E2E_简洁回复",
    )!;
    await row(created.id).waitForDisplayed({ timeout: 15000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SYSTEM_PROMPT_TOGGLE, created.id), {
      timeout: 15000,
    });

    await browser.waitUntil(
      async () => (await readDocument())?.activeTemplateId === created.id,
      { timeout: 15000, timeoutMsg: "启用模板后 activeTemplateId 没有指向它" },
    );
    expect(
      await $(sel(testId(TID_SETTINGS_SYSTEM_PROMPT_TOGGLE, "zcode-builtin"))).getAttribute(
        "aria-checked",
      ),
    ).toBe("false");
  });

  it("SP-03: 启用中的模板不可删除，停用后可以删除", async () => {
    const templateId = "tpl-e2e-active";
    await writeDocument({
      version: 1,
      activeTemplateId: templateId,
      templates: [
        {
          id: templateId,
          name: "E2E 启用中",
          description: "",
          body: "You are active.",
          sections: allSectionsEnabled(),
          updatedAt: 1,
        },
      ],
    });

    await openSettingsSection("systemPrompt");
    await row(templateId).waitForDisplayed({ timeout: 15000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SYSTEM_PROMPT_MENU, templateId), {
      timeout: 15000,
    });
    const deleteDisabled = await browser.execute(() => {
      const items = Array.from(
        document.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-item"]'),
      );
      const target = items.find((item) => /删除|Delete/u.test(item.textContent ?? ""));
      return target?.getAttribute("aria-disabled") === "true" || target?.hasAttribute("disabled");
    });
    expect(deleteDisabled).toBe(true);
    await browser.keys(["Escape"]);

    await clickTestIdByDom(testId(TID_SETTINGS_SYSTEM_PROMPT_TOGGLE, templateId), {
      timeout: 15000,
    });
    await browser.waitUntil(async () => (await readDocument())?.activeTemplateId === null, {
      timeout: 15000,
      timeoutMsg: "关闭启用后没有回落内置模板",
    });

    await clickTestIdByDom(testId(TID_SETTINGS_SYSTEM_PROMPT_MENU, templateId), {
      timeout: 15000,
    });
    const deleteButton = await $(
      '//*[@data-slot="dropdown-menu-item"][contains(., "删除") or contains(., "Delete")]',
    );
    await deleteButton.waitForClickable({ timeout: 15000 });
    await deleteButton.click();
    await clickTestIdByDom(TID_CONFIRM_DIALOG_CONFIRM, { timeout: 15000 });

    await browser.waitUntil(
      async () => {
        const document = await readDocument();
        return document?.templates.some((item) => item.id === templateId) === false;
      },
      { timeout: 15000, timeoutMsg: "删除后模板仍在文件里" },
    );
  });

  it("SP-04: 复制内置模板预填内置正文，身份开关保存后落盘", async () => {
    await rm(systemPromptFile(), { force: true });
    await openSettingsSection("systemPrompt");
    await row("zcode-builtin").waitForDisplayed({ timeout: 15000 });

    await clickTestIdByDom(testId(TID_SETTINGS_SYSTEM_PROMPT_MENU, "zcode-builtin"), {
      timeout: 15000,
    });
    const duplicate = await $(
      '//*[@data-slot="dropdown-menu-item"][contains(., "复制") or contains(., "Duplicate")]',
    );
    await duplicate.waitForClickable({ timeout: 15000 });
    await duplicate.click();

    const body = $(sel(TID_SETTINGS_SYSTEM_PROMPT_BODY));
    await body.waitForDisplayed({ timeout: 15000 });
    expect(await body.getValue()).toContain(
      "You are an agent working with the user toward their goals",
    );

    await $(sel(TID_SETTINGS_SYSTEM_PROMPT_NAME)).setValue("E2E 匿名身份");
    // 关闭「产品身份声明」段落：新模板默认全开，这里验证开关能落盘。
    await clickTestIdByDom(
      testId(TID_SETTINGS_SYSTEM_PROMPT_SECTION_TOGGLE, "productIdentity"),
      { timeout: 15000 },
    );
    await clickTestIdByDom(TID_SETTINGS_SYSTEM_PROMPT_SAVE, { timeout: 15000 });

    await browser.waitUntil(
      async () => {
        const document = await readDocument();
        return (
          document?.templates.some(
            (item) => item.name === "E2E 匿名身份" && item.sections?.productIdentity?.enabled === false,
          ) === true
        );
      },
      { timeout: 15000, timeoutMsg: "身份开关没有随模板落盘" },
    );
  });

  it("SP-05: 正文编辑框内 Ctrl+F 打开内联查找条，不触发对话查找", async () => {
    await openSettingsSection("systemPrompt");
    await clickTestIdByDom(TID_SETTINGS_SYSTEM_PROMPT_NEW, { timeout: 15000 });
    const body = $(sel(TID_SETTINGS_SYSTEM_PROMPT_BODY));
    await body.waitForDisplayed({ timeout: 15000 });
    // 长 padding 让第 3 处 "alpha" 落在滚动视口下方，验证切到它时页面级滚动发生。
    const filler = Array.from({ length: 40 }, (_, i) => `filler line ${i} for scroll`).join("\n");
    await body.setValue(`alpha beta alpha\n${filler}\nfinal alpha end`);

    // 聚焦正文编辑框后派发 Ctrl/Cmd+F，等同真实按键路径。
    await browser.execute(() => {
      const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="settings-system-prompt-body"]');
      textarea?.focus();
      const isApple = /Mac|iPhone|iPad|iPod/.test(`${navigator.platform} ${navigator.userAgent}`);
      textarea?.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          code: "KeyF",
          key: "f",
          metaKey: isApple,
          ctrlKey: !isApple,
        }),
      );
    });

    // 内联查找条出现；对话查找浮层（placeholder 为 quickPick.find.placeholder.*）不能出现。
    const findInput = $(sel(TID_FORM_FIND_INPUT));
    await findInput.waitForDisplayed({ timeout: 15000 });
    expect(
      await browser.execute(
        (placeholders) =>
          Array.from(document.querySelectorAll<HTMLInputElement>("input")).some((input) =>
            placeholders.includes(input.placeholder),
          ),
        ["搜索消息...", "Search messages...", "搜索文件变更...", "Search file changes..."],
      ),
    ).toBe(false);

    // 输入即搜：1/3；镜像层渲染当前命中 mark 并展示首个命中词。
    await findInput.setValue("alpha");
    await browser.waitUntil(
      () => browser.execute(() => document.body.innerText.includes("1/3")),
      { timeout: 15000, timeoutMsg: "计数没有出现 1/3" },
    );
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const mark = document.querySelector<HTMLElement>('[data-testid="form-find-active"]');
          return mark !== null && mark.textContent === "alpha";
        }),
      { timeout: 15000, timeoutMsg: "镜像层当前命中 mark 没有出现" },
    );
    // Enter → 2/3；Shift+Enter → 回到 1/3。
    await browser.keys("Enter");
    await browser.waitUntil(
      () => browser.execute(() => document.body.innerText.includes("2/3")),
      { timeout: 15000, timeoutMsg: "Enter 没有切到 2/3" },
    );
    await browser.keys(["Shift", "Enter"]);
    await browser.waitUntil(
      () => browser.execute(() => document.body.innerText.includes("1/3")),
      { timeout: 15000, timeoutMsg: "Shift+Enter 没有回到 1/3" },
    );

    // 当前命中词在原生 textarea 里被选中：第 1 处 alpha 区间 [0,5)。
    const selection = await browser.execute(() => {
      const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="settings-system-prompt-body"]');
      return textarea ? [textarea.selectionStart, textarea.selectionEnd] : null;
    });
    expect(selection).toEqual([0, 5]);

    // 切到页面底部的第 3 处命中：3/3 计数出现，镜像 mark 跟随切换。
    await browser.keys("Enter");
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const mark = document.querySelector<HTMLElement>('[data-testid="form-find-active"]');
          if (mark === null) return false;
          return document.body.innerText.includes("3/3") && mark.textContent === "alpha";
        }),
      { timeout: 15000, timeoutMsg: "Enter 没有切到第 3 处命中" },
    );
    // 等待 smooth 滚动落定：命中 mark 进入滚动容器视口。
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const mark = document.querySelector<HTMLElement>('[data-testid="form-find-active"]');
          if (mark === null) return false;
          // 向上找设置页的滚动容器（overflow-y-auto 的 main 或其祖先）。
          let ancestor: HTMLElement | null = mark.parentElement;
          while (ancestor !== null && ancestor.scrollHeight <= ancestor.clientHeight + 1) {
            ancestor = ancestor.parentElement;
          }
          if (ancestor === null) return false;
          const rect = mark.getBoundingClientRect();
          const containerRect = ancestor.getBoundingClientRect();
          return rect.top >= containerRect.top && rect.bottom <= containerRect.bottom;
        }),
      { timeout: 15000, timeoutMsg: "第 3 处命中没有滚动进入视口" },
    );
    // 滚动后 sticky 查找条仍钉在视口内（不被滚出画面）。
    const findBarVisible = await browser.execute(() => {
      const findBar = document.querySelector<HTMLElement>('[data-testid="form-find-input"]');
      if (findBar === null) return false;
      const rect = findBar.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= window.innerHeight;
    });
    expect(findBarVisible).toBe(true);

    // Esc 关闭查找条，焦点回到正文编辑框；再按 Ctrl+F 仍在设置页（不切走工作区）。
    await findInput.click();
    await browser.keys("Escape");
    await findInput.waitForDisplayed({ timeout: 15000, reverse: true });
    const active = await browser.execute(
      () =>
        document.querySelector<HTMLTextAreaElement>(
          '[data-testid="settings-system-prompt-body"]',
        ) === document.activeElement,
    );
    expect(active).toBe(true);
    expect(await $(sel(TID_SETTINGS_PAGE)).isDisplayed()).toBe(true);
  });
});

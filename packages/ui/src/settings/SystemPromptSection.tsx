import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { LoaderCircle, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import type { ISettingService } from "@zcode/services";
import {
  BUILT_IN_SYSTEM_PROMPT_BODY,
  BUILT_IN_SYSTEM_PROMPT_TEMPLATE_ID,
  createDefaultSystemPromptSections,
  SYSTEM_PROMPT_TEMPLATE_BODY_MAX_BYTES,
  type SystemPromptSections,
  type SystemPromptTemplate,
  type SystemPromptTemplatesDocument,
} from "@zcode/shared";
import {
  TID_SETTINGS_SYSTEM_PROMPT_BODY,
  TID_SETTINGS_SYSTEM_PROMPT_CANCEL,
  TID_SETTINGS_SYSTEM_PROMPT_DESCRIPTION,
  TID_SETTINGS_SYSTEM_PROMPT_LIST,
  TID_SETTINGS_SYSTEM_PROMPT_MENU,
  TID_SETTINGS_SYSTEM_PROMPT_NAME,
  TID_SETTINGS_SYSTEM_PROMPT_NEW,
  TID_SETTINGS_SYSTEM_PROMPT_ROW,
  TID_SETTINGS_SYSTEM_PROMPT_SAVE,
  TID_SETTINGS_SYSTEM_PROMPT_TOGGLE,
  testId,
} from "@zcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.js";
import { Input } from "@/components/ui/input.js";
import { Switch } from "@/components/ui/switch.js";
import { toast } from "@/components/ui/toast.js";
import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { SettingsBreadcrumbReporter } from "@/settings/SettingsHeaderBreadcrumb.js";
import { SettingsFormActions } from "@/settings/SettingsFormActions.js";
import { SettingsFormTextarea } from "@/settings/SettingsFormTextarea.js";
import { SettingsResourceGroupHeader, SettingsResourceList } from "@/settings/SettingsResourceGroup.js";
import { SystemPromptSectionsEditor } from "@/settings/SystemPromptSectionsEditor.js";

type SystemPromptSettingService = Pick<
  ISettingService,
  "getSystemPromptTemplates" | "saveSystemPromptTemplates"
>;

/** 新建 / 编辑表单的草稿；复制内置模板时预填内置正文。 */
interface TemplateDraft {
  /** null = 新建；否则是被编辑模板的 id。 */
  editingId: string | null;
  name: string;
  description: string;
  body: string;
  sections: SystemPromptSections;
}

const NAME_MAX_LENGTH = 80;
const DESCRIPTION_MAX_LENGTH = 200;

function countUtf8Bytes(content: string): number {
  return new TextEncoder().encode(content).length;
}

function formatUpdatedAt(timestamp: number, locale: string): string {
  return new Date(timestamp).toLocaleString(locale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function createTemplateId(): string {
  // 模板 id 只用于本地文件关联，时间戳 + 随机后缀足够避免同机碰撞。
  return `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 系统提示词模板管理页。唯一事实源是 `~/.zcode/system-prompts.json`，CLI 创建会话时读取同一文件
 * （spec：docs/ui/settings-system-prompt.md）。列表默认进入，内置模板恒在首行且只读；启停互斥。
 * 仅桌面本地入口可编辑：手机远控的 base services 可能归属远程 Source，编辑会写错机器。
 */
export function SystemPromptSection({
  settingService,
  isDesktop = false,
}: {
  settingService: SystemPromptSettingService;
  isDesktop?: boolean;
}) {
  const { intl } = useZCodeIntl();
  if (!isDesktop) {
    return (
      <p className="text-ui-base leading-6 text-foreground-subtle">
        {intl.formatMessage({ id: "settings.systemPrompt.localOnly" })}
      </p>
    );
  }
  return <DesktopSystemPromptManager settingService={settingService} />;
}

function DesktopSystemPromptManager({
  settingService,
}: {
  settingService: SystemPromptSettingService;
}) {
  const { intl, locale } = useZCodeIntl();
  const confirmDialog = useConfirmDialog();
  const [document, setDocument] = useState<SystemPromptTemplatesDocument | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<TemplateDraft | null>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const result = await settingService.getSystemPromptTemplates();
      setDocument(result.document);
    } catch (error) {
      // 读取失败不能当空文档：否则用户看到的是「没有模板」，保存会覆盖已有内容。
      logger.warn("[SystemPromptSection] 读取系统提示词模板失败", {
        error: error instanceof Error ? error.message : String(error),
      });
      setLoadFailed(true);
    }
  }, [settingService]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 所有动作都整份写回：单 Host 单写者，与个性化「整份内容读写」同一取舍。 */
  const commit = useCallback(
    async (next: SystemPromptTemplatesDocument, successMessageId: string) => {
      setSaving(true);
      try {
        await settingService.saveSystemPromptTemplates(next);
        setDocument(next);
        toast(intl.formatMessage({ id: successMessageId }));
        return true;
      } catch (error) {
        logger.warn("[SystemPromptSection] 保存系统提示词模板失败", {
          error: error instanceof Error ? error.message : String(error),
        });
        toast(intl.formatMessage({ id: "settings.systemPrompt.saveFailed" }));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [intl, settingService],
  );

  const templates = document?.templates ?? [];
  const activeTemplateId = document?.activeTemplateId ?? null;
  const builtInActive = activeTemplateId === null;

  const handleToggle = useCallback(
    (templateId: string, enabled: boolean) => {
      if (!document) return;
      // 启用互斥：打开一个即停用其他；关闭当前启用回落内置（activeTemplateId = null）。
      const next: SystemPromptTemplatesDocument = {
        ...document,
        activeTemplateId: enabled ? templateId : null,
      };
      void commit(
        next,
        enabled ? "settings.systemPrompt.enabled" : "settings.systemPrompt.disabled",
      );
    },
    [commit, document],
  );

  const handleDelete = useCallback(
    async (template: SystemPromptTemplate) => {
      if (!document) return;
      if (document.activeTemplateId === template.id) {
        // 启用中的模板不支持删除：UI 已置灰，这里再兜一层防止其他入口绕过。
        toast(intl.formatMessage({ id: "settings.systemPrompt.deleteActiveBlocked" }));
        return;
      }
      const confirmed = await confirmDialog({
        confirmVariant: "destructive",
        title: intl.formatMessage({ id: "settings.systemPrompt.deleteTitle" }),
        description: intl.formatMessage(
          { id: "settings.systemPrompt.deleteDescription" },
          { name: template.name },
        ),
        confirmLabel: intl.formatMessage({ id: "settings.systemPrompt.delete" }),
      });
      if (!confirmed) return;
      await commit(
        {
          ...document,
          templates: document.templates.filter((item) => item.id !== template.id),
        },
        "settings.systemPrompt.saved",
      );
    },
    [commit, confirmDialog, document, intl],
  );

  const handleEdit = useCallback((template: SystemPromptTemplate) => {
    setDraft({
      editingId: template.id,
      name: template.name,
      description: template.description,
      body: template.body,
      sections: template.sections,
    });
  }, []);

  const handleDuplicate = useCallback((template: SystemPromptTemplate) => {
    setDraft({
      editingId: null,
      name: `${template.name} 2`,
      description: template.description,
      body: template.body,
      sections: template.sections,
    });
  }, []);

  const handleDuplicateBuiltIn = useCallback(() => {
    setDraft({
      editingId: null,
      name: intl.formatMessage({ id: "settings.systemPrompt.builtinName" }),
      description: intl.formatMessage({ id: "settings.systemPrompt.builtinDescription" }),
      body: BUILT_IN_SYSTEM_PROMPT_BODY,
      sections: createDefaultSystemPromptSections(),
    });
  }, [intl]);

  const handleNew = useCallback(() => {
    setDraft({
      editingId: null,
      name: "",
      description: "",
      body: "",
      sections: createDefaultSystemPromptSections(),
    });
  }, []);

  const handleSaveDraft = useCallback(async () => {
    if (!document || !draft) return;
    const name = draft.name.trim();
    if (!name) return;
    const now = Date.now();
    const nextTemplate: SystemPromptTemplate = {
      id: draft.editingId ?? createTemplateId(),
      name,
      description: draft.description.trim(),
      body: draft.body,
      sections: draft.sections,
      updatedAt: now,
    };
    const exists = document.templates.some((item) => item.id === nextTemplate.id);
    const next: SystemPromptTemplatesDocument = {
      ...document,
      templates: exists
        ? document.templates.map((item) => (item.id === nextTemplate.id ? nextTemplate : item))
        : [...document.templates, nextTemplate],
    };
    if (await commit(next, "settings.systemPrompt.saved")) {
      setDraft(null);
    }
  }, [commit, document, draft]);

  if (loadFailed) {
    return (
      <div className="space-y-2">
        <p className="text-ui-base text-foreground-subtle">
          {intl.formatMessage({ id: "settings.systemPrompt.loadFailed" })}
        </p>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          {intl.formatMessage({ id: "common.retry" })}
        </Button>
      </div>
    );
  }

  if (!document) {
    return (
      <div className="flex items-center gap-2 text-ui-base text-foreground-subtle">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        {intl.formatMessage({ id: "common.loading" })}
      </div>
    );
  }

  if (draft) {
    return (
      <TemplateForm
        draft={draft}
        saving={saving}
        onChange={setDraft}
        onCancel={() => setDraft(null)}
        onSave={() => void handleSaveDraft()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-ui-base leading-6 text-foreground-subtle">
        {intl.formatMessage({ id: "settings.systemPrompt.description" })}
      </p>
      <SettingsResourceGroupHeader
        title={intl.formatMessage({ id: "settings.systemPrompt.title" })}
        count={templates.length + 1}
        actions={
          <Button size="sm" onClick={handleNew} data-testid={TID_SETTINGS_SYSTEM_PROMPT_NEW}>
            <Plus className="size-4" aria-hidden="true" />
            {intl.formatMessage({ id: "settings.systemPrompt.new" })}
          </Button>
        }
      />
      <div data-testid={TID_SETTINGS_SYSTEM_PROMPT_LIST}>
        <SettingsResourceList
          items={[
            { kind: "builtin" as const },
            ...templates.map((template) => ({ kind: "custom" as const, template })),
          ]}
          getKey={(item) => (item.kind === "builtin" ? BUILT_IN_SYSTEM_PROMPT_TEMPLATE_ID : item.template.id)}
          renderItem={(item) =>
            item.kind === "builtin" ? (
              <TemplateRow
                rowId={BUILT_IN_SYSTEM_PROMPT_TEMPLATE_ID}
                name={intl.formatMessage({ id: "settings.systemPrompt.builtinName" })}
                description={intl.formatMessage({
                  id: "settings.systemPrompt.builtinDescription",
                })}
                active={builtInActive}
                updatedLabel={null}
                // 内置模板是回落态：启用中时不能再关（否则没有任何提示词生效）。
                toggleDisabled={saving || builtInActive}
                onToggle={() => {
                  void commit(
                    { ...document, activeTemplateId: null },
                    "settings.systemPrompt.enabled",
                  );
                }}
                menu={
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={intl.formatMessage({ id: "settings.systemPrompt.more" })}
                        data-testid={testId(TID_SETTINGS_SYSTEM_PROMPT_MENU, BUILT_IN_SYSTEM_PROMPT_TEMPLATE_ID)}
                        className="flex size-7 items-center justify-center rounded-lg text-foreground-subtle outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-input-border-focused/30"
                      >
                        <MoreHorizontal className="size-4" aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onSelect={handleDuplicateBuiltIn}>
                        {intl.formatMessage({ id: "settings.systemPrompt.duplicate" })}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                }
              />
            ) : (
              <TemplateRow
                rowId={item.template.id}
                name={item.template.name}
                description={item.template.description}
                active={activeTemplateId === item.template.id}
                updatedLabel={intl.formatMessage(
                  { id: "settings.systemPrompt.updatedAt" },
                  { time: formatUpdatedAt(item.template.updatedAt, locale) },
                )}
                toggleDisabled={saving}
                onToggle={(enabled) => handleToggle(item.template.id, enabled)}
                menu={
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={intl.formatMessage({ id: "settings.systemPrompt.more" })}
                        data-testid={testId(TID_SETTINGS_SYSTEM_PROMPT_MENU, item.template.id)}
                        className="flex size-7 items-center justify-center rounded-lg text-foreground-subtle outline-none transition-colors hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-input-border-focused/30"
                      >
                        <MoreHorizontal className="size-4" aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onSelect={() => handleEdit(item.template)}>
                        {intl.formatMessage({ id: "settings.systemPrompt.edit" })}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => handleDuplicate(item.template)}>
                        {intl.formatMessage({ id: "settings.systemPrompt.duplicate" })}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={activeTemplateId === item.template.id || saving}
                        title={
                          activeTemplateId === item.template.id
                            ? intl.formatMessage({
                                id: "settings.systemPrompt.deleteActiveBlocked",
                              })
                            : undefined
                        }
                        onSelect={() => void handleDelete(item.template)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        {intl.formatMessage({ id: "settings.systemPrompt.delete" })}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                }
              />
            )
          }
        />
      </div>
      {templates.length === 0 ? (
        <p className="text-ui-base text-foreground-subtle">
          {intl.formatMessage({ id: "settings.systemPrompt.empty" })}
        </p>
      ) : null}
    </div>
  );
}

function TemplateRow({
  rowId,
  name,
  description,
  active,
  updatedLabel,
  toggleDisabled,
  onToggle,
  menu,
}: {
  rowId: string;
  name: string;
  description: string;
  active: boolean;
  updatedLabel: string | null;
  toggleDisabled: boolean;
  onToggle: (enabled: boolean) => void;
  menu: ReactNode;
}) {
  const { intl } = useZCodeIntl();
  return (
    <div
      data-testid={testId(TID_SETTINGS_SYSTEM_PROMPT_ROW, rowId)}
      className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3"
    >
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate text-ui-base font-medium text-foreground">{name}</span>
          <span className="rounded-sm bg-tag px-1.5 py-0.5 text-ui-xs text-foreground-subtle">
            {intl.formatMessage({
              id: active ? "settings.systemPrompt.active" : "settings.systemPrompt.inactive",
            })}
          </span>
        </div>
        <p className="mt-0.5 line-clamp-2 text-ui-sm text-foreground-subtle">{description}</p>
        {updatedLabel ? (
          <p className="mt-0.5 text-ui-sm tabular-nums text-foreground-subtlest">{updatedLabel}</p>
        ) : null}
      </div>
      <Switch
        checked={active}
        disabled={toggleDisabled}
        onCheckedChange={onToggle}
        data-testid={testId(TID_SETTINGS_SYSTEM_PROMPT_TOGGLE, rowId)}
      />
      {menu}
    </div>
  );
}

function TemplateForm({
  draft,
  saving,
  onChange,
  onCancel,
  onSave,
}: {
  draft: TemplateDraft;
  saving: boolean;
  onChange: (draft: TemplateDraft) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { intl } = useZCodeIntl();
  const bodyBytes = useMemo(() => countUtf8Bytes(draft.body), [draft.body]);
  const overLimit = bodyBytes > SYSTEM_PROMPT_TEMPLATE_BODY_MAX_BYTES;
  const canSave = draft.name.trim().length > 0 && !overLimit && !saving;

  return (
    <div className="space-y-4">
      <SettingsBreadcrumbReporter
        items={[
          {
            label: intl.formatMessage({
              id: draft.editingId
                ? "settings.systemPrompt.formEditTitle"
                : "settings.systemPrompt.formNewTitle",
            }),
          },
        ]}
        onSectionSelect={onCancel}
      />
      <div className="space-y-1">
        <h3 className="text-ui-xl font-semibold text-foreground">
          {intl.formatMessage({
            id: draft.editingId
              ? "settings.systemPrompt.formEditTitle"
              : "settings.systemPrompt.formNewTitle",
          })}
        </h3>
        <p className="text-ui-base text-foreground-subtle">
          {intl.formatMessage({ id: "settings.systemPrompt.formDescription" })}
        </p>
      </div>
      <div className="space-y-3 rounded-xl border border-border p-4">
        <div className="space-y-1.5">
          <label className="mb-1 block text-ui-base font-medium text-foreground-subtle">
            {intl.formatMessage({ id: "settings.systemPrompt.nameLabel" })}
          </label>
          <Input
            size="lg"
            value={draft.name}
            maxLength={NAME_MAX_LENGTH}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
            placeholder={intl.formatMessage({ id: "settings.systemPrompt.namePlaceholder" })}
            data-testid={TID_SETTINGS_SYSTEM_PROMPT_NAME}
          />
        </div>
        <div className="space-y-1.5">
          <label className="mb-1 block text-ui-base font-medium text-foreground-subtle">
            {intl.formatMessage({ id: "settings.systemPrompt.descriptionLabel" })}
          </label>
          <Input
            size="lg"
            value={draft.description}
            maxLength={DESCRIPTION_MAX_LENGTH}
            onChange={(event) => onChange({ ...draft, description: event.target.value })}
            placeholder={intl.formatMessage({
              id: "settings.systemPrompt.descriptionPlaceholder",
            })}
            data-testid={TID_SETTINGS_SYSTEM_PROMPT_DESCRIPTION}
          />
        </div>
        <div className="space-y-1.5">
          <label className="mb-1 block text-ui-base font-medium text-foreground-subtle">
            {intl.formatMessage({ id: "settings.systemPrompt.bodyLabel" })}
          </label>
          <SettingsFormTextarea
            value={draft.body}
            onChange={(event) => onChange({ ...draft, body: event.target.value })}
            spellCheck={false}
            className="min-h-64 w-full text-ui-base"
            placeholder={intl.formatMessage({ id: "settings.systemPrompt.bodyPlaceholder" })}
            data-testid={TID_SETTINGS_SYSTEM_PROMPT_BODY}
          />
          <p
            className={`text-right text-ui-sm ${overLimit ? "text-destructive" : "text-foreground-subtlest"}`}
          >
            {bodyBytes} / {SYSTEM_PROMPT_TEMPLATE_BODY_MAX_BYTES}
          </p>
        </div>
      </div>
      <div className="rounded-xl border border-border p-4">
        <SystemPromptSectionsEditor
          sections={draft.sections}
          disabled={saving}
          onChange={(sections) => onChange({ ...draft, sections })}
        />
      </div>
      <SettingsFormActions>
        <Button
          size="lg"
          disabled={!canSave}
          onClick={onSave}
          data-testid={TID_SETTINGS_SYSTEM_PROMPT_SAVE}
        >
          {intl.formatMessage({ id: "common.save" })}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          disabled={saving}
          onClick={onCancel}
          data-testid={TID_SETTINGS_SYSTEM_PROMPT_CANCEL}
        >
          {intl.formatMessage({ id: "common.cancel" })}
        </Button>
      </SettingsFormActions>
    </div>
  );
}

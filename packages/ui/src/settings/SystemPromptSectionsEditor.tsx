import { RotateCcw } from "lucide-react";
import {
  ACTION_CAUTION_PROMPT,
  COMMUNICATION_PROMPT,
  CONTEXT_MANAGEMENT_PROMPT,
  ACT_DONT_REDERIVE_PROMPT,
  FINISHING_WORK_PROMPT,
  MEMORY_NOTES_PROMPT,
  PRODUCT_IDENTITY_PROMPT,
  PRONOUNS_PROMPT,
  type SystemPromptSections,
} from "@zcode/shared";
import {
  TID_SETTINGS_SYSTEM_PROMPT_SECTION_RESET,
  TID_SETTINGS_SYSTEM_PROMPT_SECTION_TEXT,
  TID_SETTINGS_SYSTEM_PROMPT_SECTION_TOGGLE,
  testId,
} from "@zcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import { Switch } from "@/components/ui/switch.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { SettingsFormTextarea } from "@/settings/SettingsFormTextarea.js";

/** 可编辑段落：默认文案来自 @zcode/shared，与 CLI 拼接时用的是同一份。 */
export const EDITABLE_SECTION_DEFAULTS = {
  productIdentity: PRODUCT_IDENTITY_PROMPT,
  codeStyle: COMMUNICATION_PROMPT,
  pronouns: PRONOUNS_PROMPT,
  actionCaution: ACTION_CAUTION_PROMPT,
  contextManagement: [CONTEXT_MANAGEMENT_PROMPT, ACT_DONT_REDERIVE_PROMPT].join("\n\n"),
  finishingWork: FINISHING_WORK_PROMPT,
  memoryNotes: MEMORY_NOTES_PROMPT,
} as const;

export type EditableSectionKey = keyof typeof EDITABLE_SECTION_DEFAULTS;
type ToggleSectionKey = "sessionGuidance" | "memory" | "desktopContext";

const EDITABLE_SECTION_ORDER: readonly EditableSectionKey[] = [
  "productIdentity",
  "codeStyle",
  "pronouns",
  "actionCaution",
  "contextManagement",
  "finishingWork",
  "memoryNotes",
];

const TOGGLE_SECTION_ORDER: readonly ToggleSectionKey[] = [
  "sessionGuidance",
  "memory",
  "desktopContext",
];

/**
 * 自定义正文之后的「默认提示词段落」配置。可编辑段落提供开关 + 文本 + 还原默认；
 * 带运行时插值的段落（技能列表、memoryRoot、Gen UI 目录）只有开关。
 * text 为 null 表示用默认文案，不另存一份副本。
 */
export function SystemPromptSectionsEditor({
  sections,
  disabled,
  onChange,
}: {
  sections: SystemPromptSections;
  disabled: boolean;
  onChange: (sections: SystemPromptSections) => void;
}) {
  const { intl } = useZCodeIntl();
  const label = (key: string, field: "label" | "description") =>
    intl.formatMessage({ id: `settings.systemPrompt.section.${key}.${field}` });

  return (
    <div className="space-y-1">
      <div className="text-ui-base font-medium text-foreground">
        {intl.formatMessage({ id: "settings.systemPrompt.sectionsTitle" })}
      </div>
      <p className="text-ui-sm text-foreground-subtle">
        {intl.formatMessage({ id: "settings.systemPrompt.sectionsDescription" })}
      </p>
      <div className="divide-y divide-border">
        {EDITABLE_SECTION_ORDER.map((key) => {
          const section = sections[key];
          const defaultText = EDITABLE_SECTION_DEFAULTS[key];
          return (
            <div key={key} className="py-3" data-section-key={key}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-ui-base font-medium text-foreground">
                    {label(key, "label")}
                  </div>
                  <p className="mt-1 text-ui-sm text-foreground-subtle">
                    {label(key, "description")}
                  </p>
                </div>
                <Switch
                  checked={section.enabled}
                  disabled={disabled}
                  onCheckedChange={(enabled) =>
                    onChange({ ...sections, [key]: { ...section, enabled } })
                  }
                  data-testid={testId(TID_SETTINGS_SYSTEM_PROMPT_SECTION_TOGGLE, key)}
                />
              </div>
              {section.enabled ? (
                <div className="mt-2 space-y-1.5">
                  <SettingsFormTextarea
                    value={section.text ?? defaultText}
                    disabled={disabled}
                    spellCheck={false}
                    className={`min-h-32 w-full text-ui-base${section.text === null ? " text-foreground-subtle" : ""}`}
                    onChange={(event) =>
                      onChange({
                        ...sections,
                        [key]: { ...section, text: event.target.value },
                      })
                    }
                    data-testid={testId(TID_SETTINGS_SYSTEM_PROMPT_SECTION_TEXT, key)}
                  />
                  <div className="flex justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled || section.text === null}
                      onClick={() => onChange({ ...sections, [key]: { ...section, text: null } })}
                      data-testid={testId(TID_SETTINGS_SYSTEM_PROMPT_SECTION_RESET, key)}
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      {intl.formatMessage({ id: "settings.systemPrompt.sectionReset" })}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
        {TOGGLE_SECTION_ORDER.map((key) => {
          const section = sections[key];
          return (
            <div
              key={key}
              className="flex items-start justify-between gap-3 py-3"
              data-section-key={key}
            >
              <div className="min-w-0">
                <div className="text-ui-base font-medium text-foreground">
                  {label(key, "label")}
                </div>
                <p className="mt-1 text-ui-sm text-foreground-subtle">
                  {label(key, "description")}
                </p>
              </div>
              <Switch
                checked={section.enabled}
                disabled={disabled}
                onCheckedChange={(enabled) => onChange({ ...sections, [key]: { enabled } })}
                data-testid={testId(TID_SETTINGS_SYSTEM_PROMPT_SECTION_TOGGLE, key)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import {
  TID_FORM_FIND_CLOSE,
  TID_FORM_FIND_INPUT,
  TID_FORM_FIND_NEXT,
  TID_FORM_FIND_PREVIOUS,
} from "@zcode/shared/test-ids";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Textarea } from "@/components/ui/textarea.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { matchesPrimaryShortcut } from "@/lib/keyboardShortcuts.js";
import { resolveConversationFindNavigationDirection } from "@/quickpick/conversationFindSearch.js";

type SettingsFormTextareaProps = ComponentProps<typeof Textarea>;

interface MatchRange {
  start: number;
  end: number;
}

/** 大小写不敏感、非重叠的文本命中区间；与对话查找（conversationFindIndex）同语义。 */
function findMatchRanges(text: string, query: string): MatchRange[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) {
    return [];
  }
  const haystack = text.toLocaleLowerCase();
  const ranges: MatchRange[] = [];
  let from = 0;
  for (;;) {
    const found = haystack.indexOf(needle, from);
    if (found === -1) {
      break;
    }
    ranges.push({ start: found, end: found + needle.length });
    from = found + needle.length;
  }
  return ranges;
}

/**
 * 镜像层需要的 textarea 排版属性：克隆给镜像后软换行与折行逐像素一致。
 * textarea 无影响折行的特有默认；高度用 rect 显式拷贝（field-sizing-content 与
 * resize-y/max-h 两种消费形态都覆盖），宽度回退为 100%（镜像是 absolute 定位，
 * 需用 boxSizing + 像素宽度对齐 border-box）。
 */
const MIRROR_COMPUTED_PROPERTIES = [
  "borderColor",
  "borderStyle",
  "borderTopWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderRightWidth",
  "borderRadius",
  "boxSizing",
  "fontFamily",
  "fontSize",
  "fontStyle",
  "fontWeight",
  "fontVariant",
  "letterSpacing",
  "lineHeight",
  "paddingBottom",
  "paddingLeft",
  "paddingRight",
  "paddingTop",
  "tabSize",
  "textIndent",
  "textRendering",
  "textTransform",
  "whiteSpace",
  "wordBreak",
  "wordSpacing",
] as const;

/** 把 textarea 的排版与几何克隆到镜像层，并同步内部滚动（max-h + overflow 场景）。 */
function syncMirrorStyle(textarea: HTMLElement, mirror: HTMLElement) {
  const computed = getComputedStyle(textarea);
  const style = mirror.style;
  for (const property of MIRROR_COMPUTED_PROPERTIES) {
    // as unknown：CSSStyleDeclaration 的字符串索引签名在 noUncheckedIndexedAccess 下不可达，
    // 这批属性均为字符串型 CSS 值，经 unknown 双向断言读写。
    const value = (computed as unknown as Record<string, string>)[property];
    if (value !== undefined) {
      (style as unknown as Record<string, string>)[property] = value;
    }
  }
  // 显式像素宽高（boxSizing 已克隆为 border-box），不依赖镜像自身 width/height 类。
  style.width = `${textarea.getBoundingClientRect().width}px`;
  style.height = `${textarea.getBoundingClientRect().height}px`;
  // max-h + overflow-y-auto 的 textarea 内部滚动时，镜像同步可视窗口（overflow hidden 可编程滚动）。
  style.overflow = "hidden";
  mirror.scrollTop = textarea.scrollTop;
}

/** 把文本按命中区间切成「普通文本 / mark」序列；当前命中的 <mark> 挂 ref 供滚动定位。 */
function renderMirrorParts(
  text: string,
  matches: MatchRange[],
  activeMatchIndex: number,
  activeMarkRef: Ref<HTMLElement>,
): ReactNode[] {
  const parts: ReactNode[] = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.start > cursor) {
      parts.push(text.slice(cursor, match.start));
    }
    const active = index === activeMatchIndex;
    parts.push(
      active ? (
        // 当前命中：CSS 系统选区色（Highlight/HighlightText），与用户在该输入框拖选文本的
        // 原生颜色一致——OS 已保证两色对比可读，浅/深主题与各平台无需单独调色。
        <mark
          key={match.start}
          ref={activeMarkRef}
          data-testid="form-find-active"
          style={{ background: "Highlight", color: "HighlightText" }}
        >
          {text.slice(match.start, match.end)}
        </mark>
      ) : (
        // 普通命中：系统选区色 32% 混透明的覆盖层，让真实文字透出——镜像层叠在编辑框
        // 上方，实心底色会遮住底层 textarea 的文字。当前命中（上一个分支）才画到 100%。
        <mark
          key={match.start}
          className="rounded-[2px] text-transparent"
          style={{
            background: "color-mix(in srgb, Highlight 32%, transparent)",
          }}
        >
          {text.slice(match.start, match.end)}
        </mark>
      ),
    );
    cursor = match.end;
  });
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

/** 把当前命中滚动到最近可滚动祖先的视口中央；不存在滚动溢出时不动作。 */
function centerActiveMarkInScrollAncestor(element: HTMLElement) {
  let ancestor: HTMLElement | null = element.parentElement;
  while (ancestor) {
    if (ancestor.scrollHeight > ancestor.clientHeight + 1) {
      const elementTop = element.getBoundingClientRect().top;
      const ancestorRect = ancestor.getBoundingClientRect();
      const targetOffset =
        elementTop - ancestorRect.top + ancestor.scrollTop - ancestor.clientHeight / 2;
      ancestor.scrollTo({ top: Math.max(0, targetOffset), behavior: "smooth" });
      return;
    }
    ancestor = ancestor.parentElement;
  }
}

function FindIconButton({
  label,
  disabled,
  onClick,
  "data-testid": dataTestId,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  "data-testid"?: string;
  children: ReactNode;
}) {
  return (
    <ControlHintTooltip title={label} side="bottom">
      <span className="inline-flex">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          data-testid={dataTestId}
        >
          {children}
        </Button>
      </span>
    </ControlHintTooltip>
  );
}

/**
 * 设置表单多行文本框：焦点内按 Cmd/Ctrl+F 打开内联查找条，查找当前编辑文本（spec：
 * docs/ui/settings-form-textarea-find.md）。外层声明 data-shortcut-owner 让全局 findInTask
 * 让位，避免回到对话页打开对话查找。
 *
 * 命中呈现采用镜像层：原生 textarea 只有聚焦时才绘制选区，而查找时焦点在查找框，编辑框
 * 内没有可见高亮；因此查找打开时叠一层排版与编辑框逐像素一致的透明镜像文本，全部命中画
 * <mark> 底色、当前命中用高亮色（与对话查找同色板）。滚动以 <mark> 的真实几何驱动——
 * textarea 高度跟随内容自身无滚动条，滚动目标是最外层可滚动祖先（设置页 / 弹窗容器）。
 */
export function SettingsFormTextarea({ className, ref, ...props }: SettingsFormTextareaProps) {
  const { intl } = useZCodeIntl();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mirrorRef = useRef<HTMLDivElement | null>(null);
  const activeMarkRef = useRef<HTMLElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const text = props.value;
  // 受控约定：非受控或 disabled 时不提供查找，避免读不到完整文本或打断只读表单。
  const findEnabled = !props.disabled && typeof text === "string";

  const matches = useMemo(
    () => (findOpen && findEnabled ? findMatchRanges(text, query) : []),
    [findOpen, findEnabled, query, text],
  );
  const activeMatchIndex = matches.length
    ? Math.min(Math.max(activeIndex, 0), matches.length - 1)
    : -1;

  // 查询词变化后回到第一处命中；关闭时保留 query，重新打开可直接继续上次查找。
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // 镜像排版几何在每次渲染（文本变化 / resize / 主题字体变化）后同步；无依赖数组是有意的：
  // useLayoutEffect 每帧成本只有一次 getComputedStyle + 字符串赋值，换来任何布局变化都不失配。
  useLayoutEffect(() => {
    if (textareaRef.current && mirrorRef.current) {
      syncMirrorStyle(textareaRef.current, mirrorRef.current);
    }
  });

  // 当前命中 <mark> 切换后滚动到可视区中央；镜像高亮随渲染生效，这里只负责滚动。
  useLayoutEffect(() => {
    if (!findOpen || activeMatchIndex < 0 || !activeMarkRef.current) return;
    centerActiveMarkInScrollAncestor(activeMarkRef.current);
  }, [findOpen, activeMatchIndex, matches.length, text, query]);

  // 外部 ref 每次 render 身份都可能变化（内联函数/对象）；经 ref 中转保证传给
  // Textarea 的 ref 回调稳定，否则每次 render 都会 detach/attach 原生 textarea 导致失焦。
  const externalRefRef = useRef<Ref<HTMLTextAreaElement>>(ref);
  externalRefRef.current = ref;
  const mergeRef = useCallback((element: HTMLTextAreaElement | null) => {
    textareaRef.current = element;
    const external = externalRefRef.current;
    if (typeof external === "function") {
      external(element);
    } else if (external) {
      external.current = element;
    }
  }, []);

  const keepTextareaSelectionOnMatch = useCallback((match: MatchRange) => {
    // 保留原生选区（可复制、E2E 可断言），焦点仍在查找框；视觉高亮由镜像层负责。
    textareaRef.current?.setSelectionRange(match.start, match.end);
  }, []);

  const closeFind = useCallback(() => {
    setFindOpen(false);
    // 关闭后焦点还给编辑框，当前选区保持可见、可继续编辑。
    textareaRef.current?.focus({ preventScroll: true });
  }, []);

  const openFind = useCallback(() => {
    if (!findEnabled) {
      return;
    }
    setFindOpen(true);
    window.requestAnimationFrame(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    });
  }, [findEnabled]);

  // Ctrl+F 在包裹层统一处理：焦点落在编辑框或查找条任意子元素（含图标按钮）时都接管。
  const handleContainerKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.defaultPrevented) {
        return;
      }
      // 内联查找固定 Cmd/Ctrl+F（mac ⌘F / win·linux Ctrl+F）：
      // shortcut: 不跟随 findInTask 改键，避免共享组件依赖 useSettings/ServiceProvider；
      // 若用户把其他命令显式绑到 Ctrl+F，两者会同时响应，需要时改为读取生效快捷键表。
      if (matchesPrimaryShortcut(event, "f")) {
        event.preventDefault();
        if (findOpen) {
          // 查找条已打开时再次按下：焦点回查找输入框并全选查询，便于直接重输。
          window.requestAnimationFrame(() => {
            findInputRef.current?.focus();
            findInputRef.current?.select();
          });
        } else {
          openFind();
        }
      }
    },
    [findOpen, openFind],
  );

  const navigate = useCallback(
    (direction: "previous" | "next") => {
      if (matches.length === 0) {
        return;
      }
      const current = Math.min(Math.max(activeIndex, 0), matches.length - 1);
      const delta = direction === "next" ? 1 : -1;
      const nextIndex = (current + delta + matches.length) % matches.length;
      setActiveIndex(nextIndex);
      const match = matches[nextIndex];
      // noUncheckedIndexedAccess：nextIndex 已在 [0, matches.length) 内，命中必存在。
      if (match) {
        keepTextareaSelectionOnMatch(match);
      }
    },
    [activeIndex, matches, keepTextareaSelectionOnMatch],
  );

  const handleFindKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      const direction = resolveConversationFindNavigationDirection(event.key, event.shiftKey);
      if (direction) {
        // form 内（命令/子代理表单）Enter 默认提交表单，必须拦截后才做导航。
        event.preventDefault();
        navigate(direction);
        return;
      }
      if (event.key === "Escape") {
        // stopPropagation：Esc 只关查找条，不冒泡关闭外层 Popover/Dialog（工作流保存/启动弹窗）。
        event.preventDefault();
        event.stopPropagation();
        closeFind();
      }
    },
    [closeFind, navigate],
  );

  const mirrorParts =
    findOpen && typeof text === "string"
      ? renderMirrorParts(text, matches, activeMatchIndex, activeMarkRef)
      : null;

  return (
    <div
      className="flex w-full min-w-0 flex-col"
      // 焦光在本组件（含查找条）内时，Cmd/Ctrl+F 由本地查找处理，全局 findInTask 让位。
      data-shortcut-owner="findInTask"
      onKeyDown={handleContainerKeyDown}
    >
      {findOpen ? (
        <div
          role="search"
          aria-label={intl.formatMessage({
            id: "settings.form.find.placeholder",
          })}
          // sticky 悬浮：编辑框随页面滚动而滚动时（命中驱动滚动、用户手动滚动），
          // 查找条钉在滚动容器顶部保持可见，与对话查找浮层的常驻可见语义一致。
          // 不透明底色：钉住后下方内容从它底下经过时不能透出文字。
          // mb-2 与下方编辑框拉开间距；外层容器无 gap，查找条关闭时不改变消费方布局。
          className="sticky top-0 z-20 mb-2 flex h-7 items-center gap-1.5 rounded-md border border-input-border bg-input px-2 shadow-md"
        >
          <Search className="size-3.5 shrink-0 text-foreground-subtle" aria-hidden="true" />
          <input
            ref={findInputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleFindKeyDown}
            placeholder={intl.formatMessage({
              id: "settings.form.find.placeholder",
            })}
            data-testid={TID_FORM_FIND_INPUT}
            className="min-w-0 flex-1 bg-transparent text-ui-base text-foreground outline-none placeholder:text-foreground-subtlest"
          />
          <span className="w-10 shrink-0 text-center text-ui-xs text-foreground-subtle tabular-nums">
            {matches.length > 0 ? `${activeMatchIndex + 1}/${matches.length}` : "0/0"}
          </span>
          <div className="flex shrink-0 items-center gap-0.5">
            <FindIconButton
              label={intl.formatMessage({ id: "quickPick.find.previous" })}
              disabled={matches.length === 0}
              onClick={() => navigate("previous")}
              data-testid={TID_FORM_FIND_PREVIOUS}
            >
              <ArrowUp className="size-3.5" />
            </FindIconButton>
            <FindIconButton
              label={intl.formatMessage({ id: "quickPick.find.next" })}
              disabled={matches.length === 0}
              onClick={() => navigate("next")}
              data-testid={TID_FORM_FIND_NEXT}
            >
              <ArrowDown className="size-3.5" />
            </FindIconButton>
            <FindIconButton
              label={intl.formatMessage({ id: "common.close" })}
              onClick={closeFind}
              data-testid={TID_FORM_FIND_CLOSE}
            >
              <X className="size-3.5" />
            </FindIconButton>
          </div>
        </div>
      ) : null}
      {/* 层叠容器：镜像层以 absolute 覆盖在编辑框原位，宽高/排版逐帧克隆（syncMirrorStyle）。 */}
      <div className="relative w-full">
        {mirrorParts ? (
          <div
            ref={mirrorRef}
            aria-hidden="true"
            data-testid="form-find-mirror"
            className="pointer-events-none absolute top-0 left-0 z-10 rounded-lg whitespace-pre-wrap break-words [color:transparent]"
            style={{ boxSizing: "border-box" } as CSSProperties}
          >
            {mirrorParts}
          </div>
        ) : null}
        <Textarea
          ref={mergeRef}
          className={cn(
            "rounded-lg border border-input-border bg-input px-2 py-2 text-ui-base shadow-none placeholder:text-foreground-subtlest hover:border-input-border-hover focus-visible:border-input-border-focused focus-visible:bg-input-focused focus-visible:ring-0",
            className,
          )}
          {...props}
        />
      </div>
    </div>
  );
}

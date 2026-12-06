# 设置表单多行文本框内联查找（Cmd/Ctrl+F）

## 背景

在「设置 → 系统提示词」编辑正文时按 Cmd/Ctrl+F，会退回对话页并打开对话查找浮层，而不是查找当前正在编辑的文本。

根因：`Cmd/Ctrl+F` 全局绑定为 `findInTask`（`packages/shared/src/shortcutCommands.ts`），由 `useAppKeyboard` 在 window capture 阶段消费；`App.tsx` 的 `handleOpenTaskFind` 外包了 `runWorkspaceVisibleCommand`，设置页不可见时先切回工作区再打开对话查找。

## 方案：共享组件内联查找

查找能力统一加在 `SettingsFormTextarea`（`packages/ui/src/settings/SettingsFormTextarea.tsx`）上，所有使用该组件的多行输入框生效：系统提示词正文与默认段落、个性化、命令、Hook、MCP、子代理、工作流保存/启动。这些页面除「个性化」的 Ctrl+S 外没有本地快捷键，统一提供不冲突。

### 命令委派契约

- 组件的包裹层声明 `data-shortcut-owner="findInTask"`；`useAppKeyboard` 在处理 window 通道命令前读取事件目标（沿 DOM 向上最近的 `data-shortcut-owner`）的声明集合（`readOwnedShortcutCommandIds`，`packages/ui/src/shortcuts/bindings.ts`），命中即让位、不再分发该命令。
- 全局分发对 owned 命令只让位、**不 `preventDefault`**：capture 阶段先于元素自身的 onKeyDown，提前标记 `defaultPrevented` 会让声明者的处理函数拿不到这次按键。
- 让位范围只覆盖「焦点在声明元素内」时：焦点移到同表单的单行输入框（名称/说明）时，Ctrl+F 仍是对话查找。这是有意收窄，不干扰单行输入的浏览器行为。
- 声明者自己 `preventDefault` 并处理按键。

### 交互

- 焦点在编辑框或查找条内按 Cmd/Ctrl+F（mac ⌘F / win·linux Ctrl+F）打开内联查找条，输入框聚焦并全选。
- 查找条 `sticky top-0` 悬浮在编辑框上方（搜索图标 + 输入框 + `n/总数` 计数 + 上一个 / 下一个 / 关闭，带 tooltip）：命中驱动页面滚动、或用户手动滚动后，查找条钉在滚动容器顶部保持可见，与对话查找浮层的常驻可见语义一致；不透明底色防止钉住时下方文字透出。
- 输入即搜（大小写不敏感、非重叠，与会话查找 `conversationFindIndex` 同语义）；查询变化回到第一处命中。
- Enter / ↓ 下一个，Shift+Enter / ↑ 上一个；`Enter` 在 form 内先 `preventDefault` 防止提交表单。
- 切换命中：textarea 保留原生选区（可复制、E2E 可断言），可见呈现由镜像层负责。
- Esc 关闭查找条并把焦点还给编辑框，当前选区保持可见可编辑；Esc 同时 `stopPropagation`，不冒泡关闭外层 Popover/Dialog。
- 查找条已打开时再按 Cmd/Ctrl+F：焦点回输入框并全选查询词。

### 命中呈现：镜像层

原生 `<textarea>` 只有聚焦时才绘制选区，而查找时焦点在查找框，编辑框内没有可见高亮。因此查找打开时在编辑框原位叠一层透明镜像文本（`pointer-events-none`，鼠标事件仍落在真实编辑框上）：

- 镜像层每次渲染后从 textarea 克隆排版与几何（`syncMirrorStyle`：字体、行高、white-space、word-break、padding、边框、像素宽高），折行逐像素一致——textarea 是 `field-sizing-content`（高度跟随内容、无自有滚动条），对齐恰恰因此简化。
- 全部命中画 `<mark>`：当前命中用 CSS 系统选区色 `Highlight` / `HighlightText`——与用户在该输入框拖选文本的原生颜色完全一致，OS 保证亮暗主题下的对比可读，不需要主题单独调色；普通命中用 `color-mix(in srgb, Highlight 32%, transparent)` 半透明覆盖，真实文字透出（镜像层叠在编辑框上方，非透明的实心底色会遮住底层文字，当前命中区域由 HighlightText 实色文字承担可读性）。
- 滚动以当前命中 `<mark>` 的真实几何驱动：向上找到第一个 `scrollHeight > clientHeight` 的祖先（设置页 main / 弹窗内容区）滚动到视口中央——textarea 自身无滚动条，`scrollTop` 永远无效，滚动目标必是页面级容器。
- `max-h + overflow-y-auto` 的消费方（子代理表单）textarea 内部滚动时，镜像同步 `scrollTop`（镜像 `overflow: hidden` 可编程滚动）。

### 取舍

- 固定 Cmd/Ctrl+F，不跟随 `findInTask` 改键（共享组件不依赖 `useSettings`/`ServiceProvider`）。用户把其他命令显式绑到 Ctrl+F 时两者会同时响应；需要时改为读取生效快捷键表。
- 受控约定：`value` 非字符串或 `disabled` 时不提供查找。

## 验证

E2E（`packages/desktop/test/e2e/settings/agent/settings-system-prompt.test.ts`）覆盖：设置页内 Ctrl+F 打开内联查找条且对话查找浮层不出现、计数与上下导航、选区落在命中区间、Esc 关闭回焦、不触发工作区切换。手动回归各消费页面与深浅主题。

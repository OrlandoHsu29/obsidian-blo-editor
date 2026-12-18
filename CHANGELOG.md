# Changelog

## 0.3.4 — 2026-12-18

### 中文

- 新建评论即时划线预览与失焦撤销：划选文段发起评论后，正文（含连续跨行内代码与行内公式）立即呈现对应的划线评论样式，并在切换「疑问 / 注释」类型时实时同步颜色；点击评论框外区域、失焦或取消时自动关闭草稿并清除临时划线。
- 注释卡片支持「复制此条给 AI」并优化提示词策略：
  - 为「注释」卡片提供单条「复制此条给 AI」按钮，采用面向批注/修改意见的独立提示词模板（`**批注／修改意见**`，去掉多题编号），方便将修改或补充意见直接发给 AI。
  - 优化单条疑问与批量疑问的提示词：单条疑问去掉「逐条」与 `#1` 编号；取消强制禁止通读整篇笔记的限制，改为引导 AI 优先读取行号附近上下文、按需展开阅读。
- 优化评论卡片头部空间：默认让章节与行号铺满整行，悬停或操作时顶部按钮以带左侧渐变遮罩的浮层覆盖在右侧。

### English

- Live comment draft preview and dismiss-on-blur: starting a comment from a selection immediately previews the comment underline/highlight in the editor (including continuous inline code and inline math) and updates color live when switching between Question and Note; clicking outside the draft card, blurring out, or cancelling automatically discards the draft and clears the preview decoration.
- Single-note AI quotes and progressive-reading prompts:
  - Enable the per-card **Copy for AI** button on **Note** cards with a revision-oriented prompt (`**Note / Instruction**`, without multi-question numbering) for sending passage edit/expansion instructions to AI.
  - Refine single-question prompts to omit multi-item numbering and replace the strict "do not read the entire note" prohibition with concise progressive-reading guidance.
- Maximize comment card header width: display the full section/line header by default and overlay action buttons on hover/focus with a subtle left fade into the card background.


## 0.3.3 — 2026-12-17

### 中文

- 合并工具栏缩进按钮：将「增加缩进」与「减少缩进」合并为单个下拉项并移至「清除格式」左侧，二级菜单以分割线分隔 2 项缩进与 2 项回退操作。
- 新增外部 Markdown 文件排除设置（默认开启）：在「编辑范围」中新增「打开外部 Markdown 时不使用 Blo Editor」，在 Obsidian 中打开笔记库外的 `.md` 文件时默认保持原生编辑器打开；同时移除左侧边栏冗余的 Blo Editor 图标及视图右上角重复的「打开评论面板」按钮，并在视图右上角 `...` 折叠菜单中提供「用 Blo Editor 打开」/「用原生编辑器打开」双向切换（手动切换自动放行，不弹回）。
- 评论与下划线连贯视觉升级：
  - 评论划线接入连续行内测量机制，横跨行内代码与行内公式时保持连贯不断开，并改为宽松虚线样式（`1.5px` 虚线、保留疑问琥珀色与注释蓝色配色），与笔记正文样式清晰区分且支持与高亮/删除线叠加。
  - 常规下划线统一改为 `1.5px` 跟随字色的底部边框，与行内代码、行内公式齐平衔接。
- 修复表格块跳转闪烁高亮多出外框一圈的问题，仅高亮表格本体。
- 补充 README 中英文划线评论与章节 Q&A 介绍及最新截图。

### English

- Merge toolbar indent & outdent into a single dropdown button positioned before **Clear formatting**, with a divider separating the two indent actions and two outdent actions.
- Exclude external Markdown files from Blo Editor by default: add **Do not open external Markdown files in Blo Editor** (enabled by default) under **Editing scope** so `.md` files outside the vault stay in Obsidian's native editor. Remove the left ribbon icon and redundant header comment-panel button, and add **Open in Blo Editor** / **Open in native editor** to the view's `...` More options menu with manual override support.
- Continuous comment highlights & unified underline styling:
  - Extend the continuous inline-mark band measurement to inline comments across inline code and inline math, styled with a breathable `1.5px` dashed underline (amber for questions, blue for notes) that composes cleanly with note highlights and strikethrough.
  - Unify standard text underline on a `1.5px` `currentColor` bottom border aligned seamlessly across text, inline code, and inline math.
- Scope table block jump-flash highlighting to the inner table instead of an outer wrapper halo.
- Document inline comments and section Q&A in both English and Chinese READMEs with an updated screenshot.


## 0.3.2 — 2026-12-17

### 中文

- 评论工作流重构为「疑问 / 注释」双标签与单轨正文 Q&A：
  - 侧边栏改为 `所有 / 注释 / 疑问` 三栏分类（暖琥珀色「疑问」与蓝色「注释」清晰区分，旧版 `resolved` 字段自动兼容迁移）；新建和编辑评论支持左下角二选一图标切换及 `Tab` 快捷键切换类型；「所有 / 注释」顶栏采用居中紧凑分页器与两侧留白分割线。
  - 评论正文支持 Obsidian 原生 Markdown 富文本渲染（加粗、列表、代码、表格、公式与内部双链），长内容自动折叠并带底部渐隐遮罩。
  - 移除侧边栏独立回复编辑区，统一在正文 Blo 编辑器中撰写和修改回答：「疑问」卡片右下角提供「回复至 Q&A」（自动跳入缩进空行聚焦）与「粘贴剪贴板内容并整理至 Q&A」（支持网页 HTML 表格/公式转换、LaTeX 定界符规范化与多级标题转缩进列表）；导出笔记勾选包含评论时保留已整理的 Q&A，未整理的注释自动按 `关于“<划线内容>”` + 注释正文整理，未整理的疑问自动补入未解答占位提示。
  - AI 批量引用自动过滤已整理入 Q&A 的疑问；支持在正文中对划线文段或行内公式 `Ctrl/Cmd+点击` 直达对应评论；悬浮角标按疑问/注释自动配色，并修复表格选格未编辑态下悬停角标被屏蔽的问题。
- 表格悬浮工具栏零滞后滚动优化：将表格悬浮工具栏迁入 `[data-wysimark-shell]` 改用指令式 `position: absolute` 定位并缓存面板尺寸，随浏览器合成线程同步滚动，消除滚动滞后并减少滚动期 React 重渲染。
- 优化表格单元格指针反馈：编辑模式下未进入文字编辑态的表格单元格（含内部链接与行内公式）显示常规箭头指针，仅在进入编辑态的单元格内显示工字型光标。

### English

- Redesign inline comments around **Question / Note** tags and a single-track Q&A workflow:
  - Replace the archive model with **All / Note / Question** tabs (warm amber questions vs. blue notes, migrating legacy `resolved` metadata automatically), bottom-left icon tag pickers with `Tab` shortcut switching during create/edit, and a centered compact pager flanked by inset divider lines on **All / Note**.
  - Render comment bodies with Obsidian's native Markdown renderer (bold, lists, code, tables, LaTeX math, and clickable internal wikilinks) with `max-height` clamping and a bottom fade mask.
  - Remove redundant sidebar reply editors so the main Blo editor is the single editing surface: **Question** cards offer **Reply in Q&A** (inserts an indented blank line and focuses the caret) and **Paste clipboard and organize into Q&A** (converts clipboard HTML tables/math, normalizes LaTeX delimiters, and turns multi-level headings into indented lists). Exporting with comments keeps organized Q&A intact, formats unorganized notes as `About "<quote>"` with the note body underneath, and adds an unanswered placeholder for unorganized questions.
  - Exclude questions already organized into Q&A from AI batch prompts; add `Ctrl/Cmd+Click` jump on commented text and inline math; match floating comment badge colors to Question/Note; and allow hover badges inside selected non-editing table cells.
- Eliminate table floating toolbar scroll lag while reducing CPU cost: portal the toolbar into `[data-wysimark-shell]` with imperative `position: absolute` positioning, cached panel sizing, and viewport reuse so the browser compositor scrolls it in lockstep without React re-renders.
- Show the default arrow cursor on non-editing table cells (including links and inline formulas inside them) in edit mode, switching to the text I-beam only inside the actively edited cell.


## 0.3.1 — 2026-12-16

### 中文

- 新增划线评论与章节 Q&A 整理：
  - 支持在编辑器内对选中文本发起划线评论（工具栏、右键菜单及快捷键），并在右侧边栏按「未归档 / 已归档」分页浏览与管理；正文中悬停或定位划线区域时右上角显示评论角标，点击自动定位并高亮对应评论卡片。
  - 支持「复制本页评论为 AI 引用」及单条复制，按精简标题路径、锚点与行号分批喂给 AI；评论元数据以 `blo-comments:v1` 区块保存在笔记末尾，导出笔记可选包含评论，PDF 导出自动隐藏评论装饰线。
  - 支持将含回复的已归档评论「智能整理为 Q&A」或通过卡片右上角 `Q&A` 按钮单条整理至所属上级标题末尾（H5 有序子标题 + 末尾原文块链接图标 + 多级标题自动转多级列表）；已整理条目在侧边栏锁定归档状态并提供正文跳转预览，在正文中删除或撤销对应 Q&A 块后即时解锁恢复。
- 新增表格横向溢出固定标题列与行句柄：设置标题列的宽表格横向滚动时，标题列固定在左侧，行操作按钮移出横向滚动容器避免错位或被表格内容遮挡。
- 新增带列表样式的 H5 子标题层级竖线，与普通有序/无序列表的视觉层级引导保持一致。
- 修复与体验改进：
  - 连续高亮、删除线和下划线横跨行内代码与行内公式时，保存重载后保持连贯不断开，折行或切换演示模式时自动平滑回退为多行高亮背景。
  - 修复仅含单个链接的块整块选中后无法按 `Backspace` / `Delete` 删除的问题，以及异步挂载后原生大纲漏标题的问题。
  - 修复阅读与演示模式下 Callout 渲染及焦点残留、Mermaid 预览拖选跳滚、任务列表项起点拖选漏选首行，以及加粗与多样式叠加/标点边界解析问题。
- 性能优化：忽略 `content-visibility: auto` 离屏分块触发的 `0×0` `ResizeObserver` 回调，减少长笔记滚动时的重复测算；连续行内标记改为文档级 4 阶段批处理与几何缓存；隔离评论装饰与侧边栏订阅，无评论笔记零额外开销；拖选期间仅对活动浮层启用指针穿透。

### English

- Add inline comments sidebar and section Q&A organizing:
  - Create anchored inline comments from the toolbar, selection context menu, or shortcut, and browse them in the right sidebar across **Open** and **Archived** tabs with persistent pagination; a floating badge at the top-right of commented text jumps directly to the matching sidebar card across pages.
  - Copy the current page of open comments (or a single comment) as compact AI references with heading paths and line anchors; persist comment metadata cleanly in a `blo-comments:v1` block at the end of the note, with optional comment inclusion in note exports and clean PDF exports.
  - Smart-organize archived comments with replies (individually via the card header `Q&A` action or in batch) into a `Q&A` section at the end of the parent heading as ordered H5 subtitles with an inline source-link icon and nested list conversion; organized cards lock their archive toggle and link directly to the note block, unlocking immediately if the Q&A block is deleted or undone.
- Pin table header columns during horizontal overflow and move table row handles outside the horizontal scroll container so controls never drift or get covered by cell content.
- Draw vertical list guide lines for list-styled H5 subtitles to match regular ordered and unordered lists.
- Fixes & polish:
  - Preserve continuous highlight, underline, and strikethrough spans across inline code and inline math through Markdown serialization/reload and across multi-line wraps in presentation or narrow viewports.
  - Fix whole-block `Backspace`/`Delete` removal on link-only blocks and refresh the native Outline after async editor mount while preserving numbered headings.
  - Fix read-only and presentation-mode Callout rendering and stale focus, Mermaid preview stability and upward scroll jumps during drag selection, task-list drag selection from the marker/gap, and bold parsing across stacked marks and punctuation boundaries.
- Performance: ignore offscreen `0×0` `ResizeObserver` entries from `content-visibility: auto` chunks during long-document scrolling; batch continuous inline mark layout measurement with geometry caching; isolate comment decorations and skip store subscriptions when a note has no comments; scope pointer passthrough to active overlays during drag selection.


## 0.3.0 — 2026-12-06

### 中文

- 全局性能优化：优化 Slate 订阅与 `rootCache` 单块编辑快路径，合并文档级观察器与表格全局监听，自动保存改为系统空闲防抖；引入窗口/侧边栏缩放门控，缩放期间暂缓非关键布局测算、锚点解析与画板 SVG 重绘；列表折叠/展开改为零回流 GPU 渐隐/渐显动效，移除高频 `:has()` 选择器并将块句柄对齐改为按需计算。
- 新增统一加载蒙版：打开或切换 Blo 笔记（含 Glimmer Memo 浮窗）以及进入/退出演示模式时提供平滑的主题适配加载过渡，避免长文档切换闪现源码或卡顿。
- 演示模式激光笔轨迹全面对齐 Excalidraw（速度感知笔触粗细与平滑渐隐）。
- 行内代码与行内公式共享连贯基线绘制机制，高亮、删除线和下划线可连续横跨行内代码而不中断。
- 改进表格与公式交互：选中表格单元格应用高亮、样式与字体颜色时同步作用于格内行内公式；未进入编辑态的单元格单击优先选格而非触发公式；改进单元格内行内代码点击定位、双击选词与拖选；行内公式编辑框内拖选严格限制在输入框内。
- 复制块链接时以可读正文前缀（自动截断省略）或图片名作为显示别名，替代原始块 ID。
- 修复引用内粘贴普通引用展平、标题与有序列表转换、引用包裹整条列表项以及有序标题带选区回车拆分异常。

### English

- Major performance overhaul: reduce Slate re-renders and add a single-block `rootCache` fast-path; share document-level observers and consolidate table listeners into one hub; defer autosave serialization to idle debounce; add a document-wide resize gate that pauses non-essential layout probes, CSS anchor resolution, offscreen table work, and drawing SVG repaints during active resizing; switch list fold/expand to zero-reflow GPU fade transitions, remove costly `:has()` selectors, and align block handles on demand.
- Add unified, theme-aware loading overlays when opening or switching Blo notes (workspace and Glimmer Memo) and when entering or exiting presentation mode.
- Align presentation mode laser pointer trails with Excalidraw's velocity-aware tapered strokes and smooth fade-out.
- Unify continuous highlight, underline, and strikethrough rendering across inline code and inline math so decorations never break at inline-code borders or margins.
- Improve table and formula editing: apply cell-level marks, highlight, and text colors to inline formulas; select the cell first before activating formulas; refine inline-code caret placement, double-click word selection, and drag selection inside edited cells; keep drag selections confined inside inline math inputs.
- Use readable truncated text previews or image filenames as display aliases when copying block links instead of raw block IDs.
- Fix blockquote paste flattening, heading-list conversions, quote-wrapping whole list items, and numbered heading splits when pressing Enter with an expanded selection.


## 0.2.17 — 2026-12-04

### 中文

- 重构附件管理为「自动管理」与「Obsidian 原生」两种模式，直接跟随 Obsidian 的附件存放位置与删除设置；自动管理模式支持目标目录内 SHA-256 精确去重，以及撤销安全的延迟回收（笔记打开期间永不删盘，关闭后保留 10 分钟剪切保护窗口，重启后接续清理无引用孤儿附件）。
- 跨笔记复制或剪切图片时精准重算相对路径并取消待回收标记；单独复制图片时保留系统位图且不混入纯文本占位。
- 重构引用块缩进与退格逻辑：引用内支持单行及父子子树缩进，引用竖线与块层级始终跟随最小缩进；紧贴竖线的行按 `Shift+Tab` 同步回退整个引用块；引用内任意行行首按 `Backspace` 先取消引用竖线并保留缩进。
- 统一正文行首 `Backspace` 行为：无论通过拖动、Tab、回车切行还是取消列表/引用产生的缩进，有内容或空白段落都在行首按 `Backspace` 逐级回退缩进后再合并。
- 支持侧边栏全文搜索跳转高亮与块闪烁，兼容长文档分块懒渲染、折叠块及跨格式匹配。
- 允许小标题（H5）使用行内公式，禁止跨多个表格单元格插入公式；改进标题连续编号、拖动自动滚动、拖选覆盖撤销分批与文档末尾编辑留白。

### English

- Rework attachment management into **Auto-managed** and **Obsidian native** modes following Obsidian's own attachment folder and delete settings. Auto-managed deduplicates new files by SHA-256 within the target folder and defers orphan cleanup safely (never deleting while the note is open, with a 10-minute cut/paste grace window after closing and restart-safe recovery).
- Rebase local attachment URLs accurately on cross-note copy/paste using exact vault paths; standalone image copies keep the OS bitmap without injecting plain-text placeholders.
- Redesign blockquote indentation and Backspace: support per-line and subtree indentation with the quote bar and block depth always tracking the minimum indent; pressing `Shift+Tab` on a flush line outdents the whole quote synchronously; pressing `Backspace` at the start of any quoted line strips the quote bar first while preserving indentation.
- Unify block-start `Backspace` outdenting for all indented paragraphs (empty or populated, whether dragged, tabbed, or split with Enter) after list markers and quote bars.
- Highlight and locate Obsidian sidebar search results in Blo views with support for folded sections, lazy-rendered long-document chunks, and theme accent colors.
- Allow inline math in H5 subtitles, guard against multi-cell table math insertion, and refine heading sequential numbering, drag auto-scroll, selection-replacement undo batches, and bottom editor breathing room.


## 0.2.16 — 2026-11-25

### 中文

- 修复含空引用的笔记打开后只显示空白页的问题。
- 双击嵌入画板进入 Excalidraw 全屏编辑。画布缩放留白后淡入，按 Esc 保存并返回原笔记。
- 改进行内代码和列表标记附近的拖选。表格内起拖时选区留在原表格内，从正文拖进表格仍会选中整表。
- 多行粘贴继承空段落或空列表项的缩进。选中单张图片时，新粘贴的图片排在右侧。
- 拖动有序列表项后更新连续编号。Ctrl+Backspace 按词删除连续中文。
- 空行间公式失焦后保留组件和提示。移除蓝色插入条和「更多工具」菜单右侧的多余空位。

### English

- Fix a blank editor when opening notes containing empty blockquotes.
- Double-click an embedded drawing to open Excalidraw fullscreen. The canvas fades in after fitting with margins, and Esc saves and returns to the note.
- Improve drag selection near inline code and list markers. Drags that start in a table stay inside it, while drags from body text still select the entire table.
- Multiline paste inherits indentation from an empty paragraph or list item. An image pasted over a selected standalone image is placed to its right.
- Update sequential numbering after reordering list items. Ctrl+Backspace deletes Chinese text by word.
- Keep the placeholder for empty display formulas after editing. Remove the blue insertion bar and excess space in the More Tools menu.


## 0.2.15 — 2026-11-22

### 中文

- 在行内或行间公式上按住鼠标拖动时，现在会像正文一样实时拖选，并可跨过公式继续选到后面的文字；单击公式仍然只选中公式本身。
- 编辑表格单元格时，拖选始终限制在该单元格内：拖到格子外不会选中相邻格子或正文，选区按指针相对本格文字的左右位置计算，全程无闪烁。
- 编辑单元格内容后不再重复执行一次表格宽度重排，消除表格上半部分每次输入后的轻微抖动。

### English

- Pressing and dragging on an inline or display formula now extends the text selection live and can continue past the formula; a plain click still selects only the formula itself.
- While editing a table cell, text drags stay inside that cell: pointer positions outside no longer select neighbouring cells or body text, and the selection follows the pointer's horizontal position within the cell without flashing.
- Editing a cell no longer triggers a redundant table width pass, removing the slight jitter in the upper half of the table after each keystroke.


## 0.2.14 — 2026-11-22

### 中文

- 修复把公式和文字一起选中后转成公式时被当成只选中公式的问题，现在按选区内容合并成一个公式。
- 修复行间公式切回行内时，段落上残留 LaTeX 属性的问题。
- 复制时纯文本目标只得到可见文字，保留列表序号与缩进、公式用 LaTeX 源码；不再带上 Markdown 标记和 Blo 的块元数据注释，富文本目标仍保留样式。

### English

- Fix a mixed selection of text and formulas being treated as only the formula when merging it into one formula; the selection now combines into a single formula.
- Fix a stale LaTeX property left on the paragraph when a display formula switches back inline.
- Plain-text targets now receive only the visible text with list numbers, indentation and LaTeX sources instead of Markdown tokens or Blo block metadata; rich-text targets keep their styling.


## 0.2.13 — 2026-11-22

### 中文

- 行内公式可以像正文一样设置字体颜色、高亮、下划线、删除线和斜体/加粗。样式随 Markdown 以 HTML 标签保存，下划线、删除线与高亮按正文基线连续绘制，在编辑、富文本复制和 Obsidian 原生阅读视图中都能正确显示。
- 公式工具拆成「行内公式」和「行间公式」两个图标。行间公式新增快捷键 Ctrl+Alt+M（macOS ⌘⌥M），并支持两者互相切换：选中行内公式按 Ctrl+Alt+M 变为居中的行间公式，选中行间公式按 Ctrl+Shift+M 回到正文。原「独立公式」更名为「行间公式」。
- 导出与复制保留公式样式：Markdown、HTML 和 PDF 中公式的样式保持完整；复制到云文档时公式图片内烘焙了字体颜色、下划线和删除线；从网页或 LaTeX 粘贴的 `\(...\)`、`\[...\]` 与 MathML 公式会保留为可编辑公式。
- 修复在无序列表圆点与文字之间的空白处按下鼠标或拖选时选区跳到行尾的问题，现在会从该行开头开始选择。
- 修复导出的笔记丢失公式渲染结果的问题，导出时公式以图片形式保留。

### English

- Inline formulas now take text color, highlight, underline, strikethrough and italic/bold like body text. Styles round-trip as HTML tags, and underline, strikethrough and highlight follow the surrounding text baseline, so they render correctly in the editor, rich copies and Obsidian's own reading view.
- The formula tool is split into **Inline formula** and **Display formula** with distinct icons. Display formulas get Ctrl+Alt+M (⌘⌥M on macOS) and switch both ways: Ctrl+Alt+M turns a selected inline formula into a centered display formula, Ctrl+Shift+M brings a display formula back into the text flow. **Standalone formula** is renamed to **Display formula**.
- Exports and copies keep formula styling: Markdown, HTML and PDF retain it; formulas copied to cloud documents bake the color, underline and strikethrough into the image; LaTeX pasted from the web as `\(...\)`, `\[...\]` or MathML stays an editable formula.
- Clicking or dragging in the gap between an unordered list marker and its text now starts the selection at the beginning of that line instead of jumping to its end.
- Fix exported notes losing rendered formulas; exports now keep them as images.

## 0.2.12 — 2026-11-22

### 中文

- 选中文字后按 Ctrl+Shift+C（macOS 上按 ⌘⇧C）即可复制为 AI 引用。可在 Obsidian 的「快捷键」设置中修改，当前绑定会显示在右键菜单的快捷键栏。
- 标题列表菜单为 H1～H4 分别提供无序和有序两排按钮。同级标题混用两种样式时，两边都会高亮，点击可统一该级样式。默认 H1～H3 使用无序列表，H4 不使用列表。段落样式中的 H5 改称「小标题」。
- 缩窄链接和附件菜单。网页链接的显示文字留空时会尝试获取网页标题，失败时提示并保留原链接。本地库链接留空时使用链接地址。
- 普通引用文字以 80% 不透明度显示，保留手动设置的字色；在引用内清除列表标记时，保留引用和其他块的缩进。
- 拖选同时包含正文和表格时，选中的表格按整块处理。撤销删除会恢复整表选中状态，点击表格外的空白仍可正常定位光标和开始拖选。

### English

- Press Ctrl+Shift+C (⌘⇧C on macOS) with text selected to copy an AI quote. Change the binding in Obsidian’s Hotkeys settings. The active binding appears in the context menu’s shortcut column.
- Heading lists offer separate unordered and ordered buttons for H1–H4. Both reflect mixed styles at a level. Click a button to apply one style across that level. H1–H3 default to unordered lists and H4 has no list prefix. H5 is labeled Subheading.
- Narrow the link and attachment menus. A blank web link label triggers a title lookup. If it fails, the editor shows a notice and keeps the original link. A blank vault link label uses the link address.
- Render ordinary quote text at 80% opacity and preserve custom text colors. Removing a list marker inside a quote preserves indentation for the quote and its other blocks.
- Treat selected tables as whole blocks when a drag selection also includes body text. Undo restores whole-table selection, and clicks in gaps outside tables can place the caret or start a drag.

## 0.2.11 — 2026-11-21

### 中文

- 新增「复制为 AI 引用」。从右键菜单复制精简 Markdown 文段、本机笔记路径和引用位置，可粘贴到任意 AI 客户端。在设置的「AI 协作」中可查看用法和笔记 Skill 的安装说明。
- 扩充笔记 Skill 的样式、排版与画板示例。可先用普通 Markdown 起稿，再按需添加 Blo 的块结构、表格样式和画板。
- 修复拖选时选区偶发被清除的问题。移动所选文字现在可以单独撤销。
- 引用内按 Tab 只缩进光标所在或拖选涉及的块，竖线跟随缩进最少的块。在缩进空行粘贴单行文字或一张图片会保留缩进，多行内容使用自身的缩进。
- 拖选整张表格时显示整表选中样式，按 Backspace 可删除整张表，并可撤销。
- 长笔记滚动时，重新进入视口的块直接显示，避免淡入造成的空白。

### English

- Copy a Markdown excerpt, local note path, and quote location from the context menu with **Copy as AI quote**. Paste the result into any AI client. Find usage and note Skill setup in **AI collaboration** settings.
- The note Skill now includes more examples of styling, layout, and drawings. Draft in plain Markdown and add Blo block structure, table styles, and drawings as needed.
- Preserve text selection when releasing the mouse after a drag. Moving selected text can now be undone as a single edit.
- In quotes, Tab indents the current block or the blocks touched by the selection. The quote bar follows the least-indented block. Pasting a single line or image into an indented blank keeps its indentation. Multiline content keeps its own indentation.
- Dragging across a complete table highlights it as a block. Backspace deletes the table in one undoable edit.
- Blocks returning to view in long notes appear immediately, avoiding blank space caused by the fade-in.

## 0.2.10 — 2026-11-20

### 中文

- 浏览器粘贴保留代码语言、缩进和换行，并去掉列表到正文之间多出的空行。
- 现有标题中的行内公式保留并显示在大纲中。标题禁止新建行内公式，粘贴或转换时保留 LaTeX 原文。在正文中再次按行内公式快捷键，或对选中的公式清除格式，可恢复为普通文字。
- 在分割线下方的空行按 Backspace，会先删除空行并选中分割线。再按一次才删除分割线。
- 共同功能跟随 Obsidian 原生快捷键，任务列表等 Blo 专用快捷键继续独立配置。
- 缩小代码语言菜单，去掉语言按钮的悬浮提示。
- 新建代码块沿用当前笔记中上一次手动选择的语言。重新打开笔记时，默认语言恢复为 `text`。

### English

- Preserve code language, indentation, and line breaks when pasting from a browser. Remove extra blank rows between lists and the following prose.
- Existing inline formulas in headings remain visible in the outline. New formulas in headings are disabled, and pasted or converted headings preserve the LaTeX as text. Toggle a selected inline formula in the body or clear its formatting to restore its source as text.
- Backspace on an empty line below a divider removes the line and selects the divider. Press again to delete the divider.
- Follow Obsidian's native hotkeys for shared commands. Blo-specific shortcuts such as task-list formatting remain configurable separately.
- Make the code language menu more compact and remove the language button tooltip.
- New code blocks use the last language manually selected in the current note. Reopening the note resets the default to `text`.

## 0.2.9 — 2026-11-20

### 中文

- 修复纯图标链接右侧的光标和正文输入。带标题的链接可以在图标和标题之间落下光标并从第一个字开始输入，左右方向键经过这个位置。Backspace 先选中整个链接，再按一次删除。
- 标题清除自身标记后可以向上合并。标题和正文合并到空标题或列表项时，保留上一行的标题级别或列表符号。
- 演示激光笔在持续绘制时限制轨迹点数，短暂停留后可接着画，松开时轨迹逐渐变细并消失。

### English

- Fix the caret and plain-text input after icon-only links. For titled links, click or use the arrow keys to reach the gap between the icon and title and type at the start of the title. Backspace selects the link first and deletes it on the next press.
- Backspace can join a heading to the preceding line after clearing its own marker. Joining a heading or paragraph into an empty heading or a list item keeps the preceding heading level or list marker.
- Bound the laser pointer trail during long presentation gestures, let drawing resume after a pause, and taper the trail smoothly on release.

## 0.2.8 — 2026-11-19

### 中文

- 同格拖动文字时显示可放置，离开原单元格后显示禁止。表格外的内容也不能拖进单元格覆盖文字。
- 表格与嵌入内容共用一个笔记级滚动监听。行列插入按钮仅在等待显示或已显示时监听滚动，减少长笔记的滚动开销。

### English

- Show a move cursor over the source cell and block drops elsewhere. Content dragged from outside the table cannot overwrite a cell.
- Share one scroll listener between tables and embeds in each note. Listen for scrolling to dismiss table insertion controls only while they are pending or visible.

## 0.2.7 — 2026-11-19

### 中文

- 支持粘贴或拖动多张图片到同一行。图片可单独调整尺寸，拖出到块间时用居中的工字线标出零缩进的插入位置。
- 支持在并排图片之间移动光标、按回车拆行和逐张删除。删除后保留其余图片的显示尺寸及下方块间距。
- 在引用末尾新建的空行按 Backspace，可退出该行的引用样式。缩进子菜单为当前块和包含子项的操作使用不同图标。
- 复制单元格内选中的文字时只携带纯文本。拖动文字可在原单元格内调整词序。

### English

- Paste or drag multiple images into one row and resize them individually. When dragging an image out of a row, a centered drop marker shows where it will become a standalone, unindented block.
- Move the caret between images, split an image row with Enter, and delete images individually. Remaining images keep their displayed size and spacing below the block.
- Backspace exits the quote style on an empty line created at the end of a quote. Indentation menus use distinct icons for single-block and subtree operations.
- Copy text selected inside a cell as plain text. Drag it within the same cell to reorder the text.

## 0.2.6 — 2026-11-18

### 中文

- 修复拖动文字后撤销可能导致表格标题行和标题列失去样式的问题。载入 Markdown 时直接生成单元格坐标，初始化不进入撤销历史。
- 窗口仅改变高度时保留已显示的表格。宽度变化时，仍在尺寸稳定后恢复表格测量。
- 链接预览小窗中的任务列表只显示勾选状态，嵌入笔记中的原生任务复选框也不可切换。

### English

- Preserve table header styling when undoing a text drag. Compute cell coordinates while parsing Markdown and keep initialization out of undo history.
- Keep fitted tables visible during height-only window resizes. Resume table measurement after width changes settle.
- Show task completion status without allowing changes in link previews, including native task checkboxes in embedded notes.

## 0.2.5 — 2026-11-17

### 中文

- 进入和退出演示模式时保持当前阅读位置；打开独立的 Glimmer Memo 窗口不再退出演示。
- 分块淡入仅用于离屏内容恢复，转换列表样式不再重复播放加载动画。
- 查找定位会展开折叠内容并唤醒离屏分块；改进查找替换图标，默认收起替换栏，Ctrl+F 支持打开和关闭，提示跟随自定义快捷键。
- 二级菜单正常定位并显示在查找替换面板上层，不再为其预留整段空白。
- 调整窗口尺寸时暂停表格内部布局并取消测量，尺寸稳定后才恢复适配，减少遮罩期间的计算。
- 可展开工具在鼠标按下时打开菜单；重复按下保持同一菜单，颜色与高亮样式切换仍正常生效。

### English

- Preserve the current reading position when entering or leaving presentation mode, and keep presentations active when an independent Glimmer Memo window opens.
- Fade chunks in only when returning from offscreen; list conversions no longer replay loading animations.
- Reveal folded and offscreen search results. Improve find/replace icons, collapse replacement by default, toggle Find with Ctrl+F, and display customized shortcuts.
- Position transient menus normally above the find panel without reserving a full-width gap.
- Suspend table subtree layout and cancel fitting during window resizing; resume after dimensions settle to reduce work behind placeholders.
- Open expandable tools on mouse-down and retain the same menu on repeated presses, while preserving color and highlight toggles.

Validation: type checking, 885 automated tests and production packaging passed. Targeted Obsidian checks verified table resize suspension and menu identity across repeated presses.

## 0.2.4 — 2026-11-17

### 中文

- Ctrl+] / Ctrl+[ 仅缩进或回退当前块；Tab / Shift+Tab 保留子树操作。工具栏提供两种范围菜单，Glimmer Memo 默认显示缩进工具。
- 工具栏展开菜单仅点击切换，不再悬停自动切换。
- 长文档按分组缓存真实高度，允许离屏内容跳过布局与绘制；恢复显示使用轻量淡入，保留原生选区与复制逻辑。
- PDF 和画板按视口延迟加载，滚动停稳约 80ms 后优先处理当前可见区域；复用已加载预览，离屏暂停 PDF 队列，保留页码和缩放。
- 表格优先适配当前视口，暂停期间使用定时唤醒而非逐帧空转；忽略离屏零宽度，避免缓存表格反复进入占位状态。
- 复用首行位置测量，减少浮层对无关滚动的响应；导出会补齐离屏画板并正确显示待恢复分组。

### English

- Ctrl+] / Ctrl+[ indent or outdent only the current block; Tab / Shift+Tab keep subtree behavior. Toolbar menus expose both scopes, with indentation tools visible by default in Glimmer Memo.
- Switch expandable toolbar menus on click instead of hover.
- Cache real chunk heights so offscreen content can skip layout and painting, with lightweight fade-in and preserved native selection and clipboard behavior.
- Load PDFs and drawings near the viewport after about 80ms of scroll inactivity, prioritize visible content and reuse loaded previews. Pause offscreen PDF rendering without resetting page or zoom.
- Prioritize visible table fitting and sleep on timers instead of polling every frame. Ignore offscreen zero-width reports to avoid remasking cached tables.
- Reuse first-line measurements, avoid unrelated overlay scroll measurements, and include deferred drawings and hidden chunks in exports.


## 0.2.3 — 2026-11-17

### 中文

- 引用竖线跟随已有缩进，引用子项保留连续的列表层级竖线。
- Backspace 依次移除列表、引用，再让空行退缩进；只退当前空块，子项保持原缩进。Shift+Tab 继续带整个子树一起退缩进。
- 简化只读预览：隐藏画板编辑按钮，使用轻量表格边缘渐隐，并修复画板 SVG 被卡片图标样式缩小的问题。

### English

- Align quote borders with existing indentation and preserve list hierarchy guides through quoted children.
- Remove list and quote prefixes before outdenting empty blocks. Backspace changes only the current empty block; Shift+Tab retains subtree indentation.
- Simplify read-only previews, hide drawing edit controls and fix drawing SVG dimensions inside link cards.

Validation: type checking, 838 automated tests and production packaging passed, with live Obsidian checks for quote/list behavior and preview layout.

## 0.2.2 — 2026-11-17

### 中文

- 父任务完成样式延伸到子项，保留子任务勾选状态。
- 统一媒体 Shift 连续选择、Ctrl/Cmd 多选及边缘拖选；修复表格上下边缘的选区跳动和原生文字高亮闪烁。
- 跨块选中表格时仅保留高亮，隐藏对齐及行列控件；修复演示控制栏空白处光标消失。
- 设置页新增 GitHub 入口并居中操作控件；刷新中英文 README 和演示、任务截图。

### English

- Inherit completed parent-task styling without changing child checkbox states.
- Unify media Shift ranges, Ctrl/Cmd multiselection and edge dragging; fix table-gutter selection jumps and native text-selection flashes.
- Hide table action controls for cross-block ranges while retaining highlights, and restore the cursor over presentation toolbar gaps.
- Add a GitHub settings link, center action controls and refresh both READMEs and presentation/task screenshots.

Validation: type checking, 821 automated tests, production packaging and targeted live Obsidian checks passed.

## 0.1.33 — 2026-11-13

### 中文

- 有序列表在正文、标题和小标题之间切换时保留编号；小标题序号使用统一的紫色。
- 链接文字支持直接定位光标和编辑。选满文字后输入会保留链接地址；点击图标或拖选经过图标才能选中整条链接，剪切不再残留图标。
- 所有链接统一显示图标；仅图标的空白链接可编辑，并保留第一次退格选中、第二次删除的行为。多个空格统一保存为一个空白标签。
- 链接弹窗增加靠右的浅灰提示，显示文字留空时使用链接地址；开启自动标题时优先获取网页标题。
- 新增默认开启的「Alt+A 分级选择」：先选当前块及子块，已完整选中时再按选中全文。可在设置中即时关闭。
- 保留此前列表、任务框和引用的视觉位置，缩窄左侧遮挡区域，让拖动与折叠按钮完整显示；主窗口与 Glimmer Memo 保持正文位置及右边距不变。

### English

- Preserve ordered-list numbering when switching body, heading and subheading styles; use the same accent color for subheading numbers.
- Edit link text directly with a visible caret. Replacing the entire label preserves its destination; click or drag across the icon to select and cut the complete link without leaving an orphan icon.
- Show a consistent icon on all links. Editable icon-only blank links retain two-step Backspace selection/deletion, and whitespace-only labels persist as one blank label.
- Add right-aligned display-text hints to link dialogs. Empty labels use the link address, or a fetched page title when automatic titles are enabled.
- Add **Progressive selection with Alt+A**, enabled by default: select the current block and its children, then select the document on the next press. Disable it immediately in settings.
- Preserve the established visual alignment of lists, task boxes and quotes. Expose clipped left-side drag/fold controls without moving note content or its right edge in the main editor and Glimmer Memo.

Validation: type checking, 442 automated tests and production packaging passed. Live Obsidian checks covered block/document selection, the setting toggle, link-label replacement, full-link cutting, hint alignment and main/memo control visibility.

Installation: extract `blo-editor-0.1.33.zip` into the vault's `.obsidian/plugins/`, preserving an existing `data.json`. Requires desktop Obsidian 1.8.7 or later.

## 0.1.32 — 2026-11-13

### 中文

- 移除设置中的工具栏图标显隐配置及相关订阅、图标渲染与样式；旧的隐藏配置不再影响工具栏，窄窗口继续自动收纳。
- 主窗口和 Glimmer Memo 共用工具优先级与收纳逻辑。主窗口先从右到左收纳画板、缩进、分割线、行内公式等非必要工具，全部收纳后再从右到左收纳必要工具，保留主栏原有顺序。
- Glimmer Memo 保留精简主栏，其余工具放进「三点」菜单；窗口继续变窄时，放不下的必要工具也收进同一菜单。按分组整理分割线，避免遗漏或重复工具。
- 展开栏沿用主栏的图标、按钮尺寸、间距、圆角和阴影，不再套用速记弹窗的小尺寸缩放。主栏与展开栏共用居中的短细分割线，深浅色保持一致。
- 工具栏按布局像素计算宽度，修正缩放窗口中的收纳预算；保留已有过渡动画和减少动态效果设置。
- 工具栏和列表标记、块柄在尺寸观察回调中完成测量，减少额外等待下一帧；避免屏幕外块和未显示块柄进入测量队列，移除重复的窗口级测量扫描，保留内容与字体变化后的定位更新。

### English

- Remove manual toolbar visibility settings and their subscriptions, settings icon rendering and styles. Legacy hidden-button preferences no longer hide tools; narrow windows still collect overflowing controls automatically.
- Share overflow priorities between the main editor and Glimmer Memo. Collect optional tools from right to left before collecting primary tools, preserving the order of controls that remain visible.
- Keep Glimmer Memo's compact primary row and expose all additional tools through the three-dot menu. Narrower windows collect primary controls into the same menu without dropping or duplicating tools.
- Match expanded toolbar buttons, icons, spacing, corners and shadows to the main row instead of applying the smaller quick-memo dialog scale. Reuse centered, short dividers in both rows and themes.
- Fit controls using layout pixels in scaled windows while preserving toolbar transitions and reduced-motion support.
- Measure toolbar fit and list-marker/block-handle positions directly in resize observation callbacks. Skip offscreen blocks and inactive handles, remove duplicate window-wide measurement sweeps, and retain alignment updates after content and font changes.

Validation: type checking, 394 automated tests and production packaging passed.
Live checks covered priority overflow while narrowing and widening the editor,
menu completeness, matching toolbar metrics in both themes, and the same
559-block note in the main editor and Glimmer Memo. Native memo resizing caused
no repeated settings writes or ResizeObserver loop errors. Occasional native
window long frames remain; these changes do not claim to eliminate all stutter.

Installation: extract `blo-editor-0.1.32.zip` into the vault's
`.obsidian/plugins/`, preserving an existing `data.json`. Requires desktop
Obsidian 1.8.7 or later.

## 0.1.31 — 2026-11-13

### 中文

- 随插件提供完整的 Blo 笔记 Skill，在设置中查看或复制安装／更新提示词；路径随实际安装位置生成。可手动在编辑范围生成或更新 AGENTS.md，仅维护 Blo 规则段，保留已有个人规则。
- 块柄菜单新增「复制块链接」，为正文、列表、引用、表格和代码等块保存原生 Obsidian 块 ID；支持跨笔记跳转与目标块预览，拆分、粘贴和转换时保护引用标识。
- 粘贴表格时从单格或选区左上角逐格填入，按需扩展行列，保留目标区域外的内容并支持整次撤销；兼容 Blo、HTML、Markdown 和制表符表格。标题行、标题列默认居中。
- 工具栏隐藏图标与收纳时增加过渡动画，支持减少动态效果设置，结束或卸载时清理动画与临时节点；动画期间避免重复计算溢出范围。
- 修复 Mermaid 滚动条误触代码编辑、绘制完成后仍显示加载状态、预览切换源码时页面跳动，以及过期异步绘制影响新图表的问题。
- 修复链接预览在小数尺寸和缩放下反复变化、闪烁抖动的问题；折叠列表末尾回车在隐藏子块之后新建同级块，空正文退格返回可见父项，保留撤销／重做。
- 编辑回调与保存检查共享未变化内容的 Markdown 转换结果；切换笔记时仅在初始化或遗漏的后台变更后扫描远程图片，保留下载重试逻辑。

### English

- Bundle the complete Blo note-writing Skill, with settings to preview or copy an installation/update prompt using the actual plugin path. Generate directory AGENTS.md rules on demand while preserving existing personal instructions.
- Add **Copy block link** to block menus using native Obsidian block IDs, with cross-note navigation and targeted previews. Preserve IDs through splitting, pasting and conversion.
- Paste table grids from the selected cell or selection's top-left corner, expanding rows and columns as needed and supporting one-step undo. Support Blo, HTML, Markdown and tab-separated tables. Center header rows and columns by default.
- Animate toolbar visibility and overflow transitions, respect reduced motion, clean up animation resources, and skip redundant overflow measurements during width animations.
- Fix Mermaid scrollbar clicks entering source editing, stuck loading indicators, viewport jumps when entering source, and stale asynchronous renders affecting newer diagrams.
- Stabilize link previews at fractional sizes and zoom levels. Keep hidden list descendants folded when pressing Enter or Backspace, with undo/redo preserved.
- Share Markdown serialization across unchanged-content callbacks and saves; avoid repeated full-document image scans on tab activation while recovering background changes and interrupted downloads.

Validation: type checking, 381 automated tests and production packaging passed.
Live Obsidian checks used a 2,000-paragraph note to verify toolbar animation,
overflow resizing, unchanged Markdown, and cleanup after transitions.

Installation: extract `blo-editor-0.1.31.zip` into the vault's
`.obsidian/plugins/`, preserving an existing `data.json`. Requires desktop
Obsidian 1.8.7 or later.

## 0.1.21 — 2026-10-26

- Connect to Glimmer Memo using its renamed plugin ID, window marker and GitHub
  repository, avoiding the unrelated Flash Memo plugin in the community directory.
- Guide manual installation of the complete Glimmer Memo ZIP, detect an installed
  but disabled plugin, and offer to enable it before turning on the integration.
- Identify quick memo windows by their explicit marker instead of their file path;
  adopt newly attached windows and respect integration changes during pending saves
  without stealing focus from another tab.
- Press Backspace on an indented empty text block to remove one indentation level
  before deleting the line, with undo/redo and the same subtree rules as Shift+Tab.
- Refresh both READMEs with optional integration setup, slash-command search and
  empty-block indentation shortcuts.

## 0.1.20 — 2026-10-26

- Show quick memo notes from Glimmer Memo with Blo Editor: hide the duplicated
  file name, keep a compact toolbar at the top, save before the panel hides, and
  focus the editor so typing starts immediately. Turning the integration off
  returns the memo note to the native editor.
- Enable optional integrations automatically when Image Toolkit, Excalidraw or
  Glimmer Memo is already enabled, and remember switches turned off manually.
- Fix focus, the slash menu, table menus, link/image dialogs and find highlights
  inside popout windows by measuring against the editor's own window.
- Fix the blank editor caused by conditional block quote hooks when the
  selection or focus changed.
- Keep every enabled toolbar button on one row without a horizontal scrollbar,
  always show table/link/image, and separate clear formatting from undo.

## 0.1.18 — 2026-10-24

- Drag multiple selected blocks together, preserving child blocks and undo/redo.
  Show rounded block highlights and fade the original blocks during dragging.
- Use cell background highlights for tables selected together with other blocks,
  without text-selection backgrounds or highlighted borders.
- Avoid synthetic empty header rows when pasting tables from Yuque and other
  HTML editors, while retaining genuine empty rows and header formatting.
- Preserve explicitly typed ordered-list numbers and create a separate paragraph
  when pressing Enter at the end of a numbered heading. Split numbered headings
  and body text into separate list items on Enter within text, preserving formatting,
  indentation and undo/redo; unify list spacing and refine quote indentation.
- Fix moving the caret outside trailing inline code with arrow keys or deletion.
- Show the opening note's name while loading.

## 0.1.17 — 2026-10-24

- Add optional image viewer and drawing integrations that install and enable their
  dependencies on demand, without uninstalling them when an integration is disabled.
- Optionally replace the originating drawing reference after saving a copy;
  preserve dimensions and original files, with undo/redo and drawing-window support.
- Keep source cards aligned during resizing and dismiss them before drawing actions.
- Improve floating return controls and media toolbar theme styling and sizing.
- Refine table cell selection and link-card behavior across rows.
- Enlarge the document title spacing and allow deleting an empty first paragraph.
- Keep floating block controls behind the editor toolbar and menus above it.

## 0.1.16 — 2026-10-24

- Auto-scroll at editor edges during block dragging, preserving subtree moves and undo.
- Show source details and reference actions for media outside the attachment folder;
  dismiss link cards on page scroll until the object is selected again.
- Embed existing vault media without copying files; resolve vault paths and links,
  and open internal links with Ctrl/Cmd-click in editing mode or a click in reading mode.
- Add resizable video blocks with native controls, atomic selection, proportional
  dimensions, presets, persistence and undo/redo.
- Save drawing copies from embedded previews and full drawing views, using
  vault-relative paths and collision-safe filenames.
- Unify optional embedded attachment cleanup. Protect files outside the attachment
  folder and shared references; retain trash recovery and undo preview refresh.
  The new setting defaults off, including when migrating old per-type toggles.
- Insert a leading body paragraph on Enter at the end of the title; restore
  existing Blo-formatted notes outside the automatic editing scope while
  preserving an explicit choice to use the native editor.

## 0.1.15 — 2026-10-20

- Export rendered notes directly to PDF with paper size, landscape orientation,
  margins, title, and page numbers. Keep code highlighting, tables, images, and
  drawing previews. Export from the header, command palette, or file explorer
  context menu; temporary read-only previews return to the original tab.
  Large documents no longer fail with ERR_INVALID_URL.
- Download imported Markdown and Yuque HTML images into the configured attachment
  folder. Preserve image widths, reuse downloads, keep failed links, and leave
  code examples literal. Bind async saves to the original note and folder.
- Configure toolbar visibility with shared icons and checkboxes. Keep paragraph
  style, clear formatting, undo, redo, text color, and find/replace always visible;
  fixed settings stay checked, gray, and disabled. Changes apply across open tabs.
- Add slash commands for 3×3 tables, checkboxes, links, and images. Reuse the
  toolbar insertion dialogs even when their buttons are hidden, with bilingual,
  alias, and pinyin-initial search.
- Improve editing-folder scope, restored-tab behavior, and grouped settings.
- Recover block metadata mixed with ordinary Markdown, isolate invalid metadata,
  and preserve literal code and existing table metadata.
- Refresh the bilingual README header and document PDF export and image imports.

## 0.1.10 — 2026-10-19

- Add optional Excalidraw integration with content-fitting inline previews,
  proportional resizing, atomic selection, external caret navigation, and a
  save-and-return action from full-size drawing tabs.
- Store images and drawings in one configurable vault-relative attachment folder.
  Save pasted/dropped images, audio, video, PDFs, and other files before inserting
  their previews or links at the original position.
- Add separate, disabled-by-default image/drawing attachment cleanup settings.
  Protect shared references, move unused files to trash, and restore files and
  previews on undo without requiring the image to be selected.
- Separate table cell selection from editing: click to select, Enter/Space or
  double-click to edit, type to replace, Tab to move, and Shift+arrows to extend
  a complete rectangle with the same text highlighting as mouse selection.
  Clear cell contents without removing cells; preserve row/column deletion controls.
- Improve code indentation, searchable language selection, block boundary
  navigation, image handles and spacing, and clicking below the document to
  focus or create a trailing empty paragraph.
- Continue same-level ordered numbering across intervening content, retaining
  manual restarts and hierarchical heading numbers in the outline.
- Update both READMEs with drawing/attachment workflows and a public drawing
  example and screenshot. Excalidraw remains an optional dependency.

## 0.1.5 — 2026-10-18

- Add hierarchical ordered headings with cached numbering in the native outline.
- Show indentation levels while dragging blocks; improve paragraph-style toggles,
  list numbering boundaries, divider selection, and table/code boundary navigation.
- Improve table cell/row/column selection, floating formatting controls, insertion,
  deletion previews, and default header styles.
- Preserve web HTML formatting on paste and export portable rich HTML on copy.
- Improve Yuque imports combining font colors, bold, underline, lists, and inline
  code; preserve formatting after saving and reopening, and keep fenced code literal.
- Map imported colors to the editor palette; use theme colors for near-black/white
  text and neutral backgrounds.
- Improve slash-command search and menu placement, and use regular Consolas-first
  code typography without extra bold syntax tokens.
- Refresh bilingual documentation with two overview previews, four separate
  feature screenshots, and public sample notes.

## 0.1.0 — 2026-10-17

- Introduce Blo Editor, a Yuque-inspired block editor for Obsidian.
- Build on Wysimark Editor 1.3.2 and Slate, preserving upstream MIT attribution.
- Support parent/child block dragging, indentation, selection, deletion, and undo.
- Include rich-text formatting, theme-aware colors, lists, quotes, tables,
  code highlighting, images, find and replace, and slash commands.
- Integrate native outline navigation, Markdown storage, and automatic saving.
- Include the project logo, bilingual documentation, and reproducible packaging.

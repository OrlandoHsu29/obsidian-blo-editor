import { getLanguage as getObsidianLanguage } from 'obsidian'

export const translations = {
  "en": {
    "bold": "Bold",
    "italic": "Italic",
    "strike": "Strikethrough",
    "inlineCode": "Inline Code",
    "underline": "Underline",
    "increaseDepth": "Increase Depth",
    "decreaseDepth": "Decrease Depth",
    "heading1": "Heading 1",
    "heading2": "Heading 2",
    "heading3": "Heading 3",
    "heading4": "Heading 4",
    "heading5": "Subheading",
    "normal": "Normal",
    "paragraph": "Paragraph",
    "paragraphStyle": "Paragraph Style",
    "bulletList": "Bullet List",
    "numberedList": "Numbered List",
    "checkList": "Check List",
    "list": "List",
    "linkUrl": "Link URL",
    "linkTypeExternal": "External",
    "linkTypeInternal": "Vault",
    "internalLinkTarget": "Vault File",
    "internalLinkEmbed": "Show file preview after insertion",
    "internalLinkEmbedHint": "When on, inserts as ![[...]]",
    "linkText": "Link Text",
    "linkTextHint": "Text displayed as the link",
    "tooltipText": "Tooltip Text",
    "tooltipHint": "Tooltip shown on mouse hover",
    "apply": "Apply",
    "cancel": "Cancel",
    "edit": "Edit",
    "remove": "Remove",
    "insertLink": "Link",
    "insertAttachment": "Attachment",
    "quote": "Quote",
    "insertTable": "Table",
    "insertImage": "Image",
    "insertImageFromUrl": "Image",
    "insert": "Insert",
    "format": "Format",
    "imageUrlRequired": "Image URL (required):",
    "altText": "Alt Text:",
    "title": "tooltip:",
    "imageDescription": "Description of the image",
    "imageTitle": "tooltip",
    "switchToVisualEditor": "Switch to visual editor",
    "switchToRawMarkdown": "Switch to raw markdown",
    "codeBlock": "Code Block",
    "increaseQuoteDepth": "Increase Quote Depth",
    "horizontalRule": "Horizontal Rule",
    "register": "Register",
    "imageSourceUrl": "URL",
    "imageSourceFile": "File",
    "vaultImageRequired": "Vault image (required):",
    "vaultImagePlaceholder": "Select an image or enter its path",
    "selectFile": "Select File",
    "uploading": "Uploading...",
    "saving": "Saving...",
    "vaultPath": "Save Path:",
    "vaultPathHint": "Enter the path within the vault to save the file"
  },
  "zh": {
    "bold": "加粗",
    "italic": "斜体",
    "strike": "删除线",
    "inlineCode": "行内代码",
    "underline": "下划线",
    "increaseDepth": "增加缩进",
    "decreaseDepth": "减少缩进",
    "heading1": "标题 1",
    "heading2": "标题 2",
    "heading3": "标题 3",
    "heading4": "标题 4",
    "heading5": "小标题",
    "normal": "正文",
    "paragraph": "段落",
    "paragraphStyle": "段落样式",
    "bulletList": "无序列表",
    "numberedList": "有序列表",
    "checkList": "任务列表",
    "list": "列表",
    "linkUrl": "链接地址",
    "linkTypeExternal": "外部链接",
    "linkTypeInternal": "本地库",
    "internalLinkTarget": "本地库文件",
    "internalLinkEmbed": "插入后显示文件预览",
    "internalLinkEmbedHint": "开启后以 ![[...]] 形式嵌入",
    "linkText": "链接文字",
    "linkTextHint": "链接显示的文字",
    "tooltipText": "悬停提示",
    "tooltipHint": "鼠标悬停时显示的提示",
    "apply": "应用",
    "cancel": "取消",
    "edit": "编辑",
    "remove": "删除",
    "insertLink": "链接",
    "insertAttachment": "附件",
    "quote": "引用",
    "insertTable": "表格",
    "insertImage": "图片",
    "insertImageFromUrl": "图片",
    "insert": "插入",
    "format": "文字样式",
    "imageUrlRequired": "图片地址（必填）",
    "altText": "替代文字",
    "title": "悬停提示",
    "imageDescription": "图片描述",
    "imageTitle": "图片悬停提示",
    "switchToVisualEditor": "切换到富文本编辑",
    "switchToRawMarkdown": "切换到 Markdown 源码",
    "codeBlock": "代码块",
    "increaseQuoteDepth": "增加引用层级",
    "horizontalRule": "分割线",
    "register": "确认",
    "imageSourceUrl": "网址",
    "imageSourceFile": "本地文件",
    "vaultImageRequired": "本地库图片（必填）",
    "vaultImagePlaceholder": "选择图片或输入路径",
    "selectFile": "选择文件",
    "uploading": "正在上传…",
    "saving": "正在保存…",
    "vaultPath": "保存路径",
    "vaultPathHint": "输入在本地库中的保存路径"
  }
} as const
export const uiMessages = {
  '缩进（包含子项）': { zh: '缩进（包含子项）', en: 'Indent with children' },
  '回退（包含子项）': { zh: '回退（包含子项）', en: 'Outdent with children' },
  '仅缩进当前块': { zh: '仅缩进当前块', en: 'Indent current block only' },
  '仅回退当前块': { zh: '仅回退当前块', en: 'Outdent current block only' },
  '项目主页': { zh: '项目主页', en: 'Project home' },
  '查看源码、版本更新与反馈问题。': { zh: '查看源码、版本更新与反馈问题。', en: 'Browse the source, releases and issue tracker.' },
  '恢复100%缩放': { zh: '恢复100%缩放', en: 'Reset zoom to 100%' },
  '缩放比例': { zh: '缩放比例', en: 'Zoom level' },
  '输入缩放百分比': { zh: '输入缩放百分比', en: 'Enter zoom percentage' },
  '演示模式': { zh: '演示模式', en: 'Presentation mode' },
  '普通光标': { zh: '普通光标', en: 'Normal pointer' },
  '激光笔': { zh: '激光笔', en: 'Laser pointer' },
  '退出演示（Esc）': { zh: '退出演示（Esc）', en: 'Exit presentation (Esc)' },
  '无法进入演示模式': { zh: '无法进入演示模式', en: 'Cannot enter presentation mode' },
  '高亮': { zh: '高亮', en: 'Highlight' },
  '保存笔记': { zh: '保存笔记', en: 'Save note' },
  '编辑器快捷键': { zh: '编辑器快捷键', en: 'Editor hotkeys' },
  '配置快捷键': { zh: '配置快捷键', en: 'Configure hotkeys' },
  '在 Obsidian 快捷键设置中搜索 Blo Editor，可单独修改本编辑器的格式、列表、缩进等快捷键；与原生编辑器命令分开，修改后立即生效。': { zh: '在 Obsidian 快捷键设置中搜索 Blo Editor，可单独修改本编辑器的格式、列表、缩进等快捷键；与原生编辑器命令分开，修改后立即生效。', en: 'Search for Blo Editor in Obsidian hotkey settings to customize formatting, lists and indentation separately from native editor commands. Changes apply immediately.' },
  "Ctrl/Cmd+A 分级选择": { zh: "Ctrl/Cmd+A 分级选择", en: "Progressive selection with Ctrl/Cmd+A" },
  "首次按 Ctrl/Cmd+A 仅选当前块内容，保留块样式；再按选中全文。关闭后直接选中全文，修改后立即生效。": { zh: "首次按 Ctrl/Cmd+A 仅选当前块内容，保留块样式；再按选中全文。关闭后直接选中全文，修改后立即生效。", en: "Press Ctrl/Cmd+A to select only the current block's contents, retaining its style; press again to select the entire document. When off, select the document immediately. Changes apply immediately." },
  '复制块链接': { zh: '复制块链接', en: 'Copy block link' },
  '块链接已复制': { zh: '块链接已复制', en: 'Block link copied' },
  '无法复制块链接，请重试': { zh: '无法复制块链接，请重试', en: 'Could not copy the block link. Please try again.' },
  'AI 协作': { zh: 'AI 协作', en: 'AI collaboration' },
  'AI 引用': { zh: 'AI 引用', en: 'AI quotes' },
  '选中文字后，通过右键菜单或快捷键「复制为 AI 引用」。复制内容包含 Markdown 文段、笔记的本机路径和引用位置。可在 Obsidian 的「快捷键」设置中更改此快捷键。': {
    zh: '选中文字后，通过右键菜单或快捷键「复制为 AI 引用」。复制内容包含 Markdown 文段、笔记的本机路径和引用位置。可在 Obsidian 的「快捷键」设置中更改此快捷键。',
    en: 'Select text and use Copy as AI quote from the context menu or with its hotkey. This copies the Markdown excerpt, local note path, and quote location. Change the binding in Obsidian’s Hotkeys settings.',
  },
  'AI 默认写作格式': { zh: 'AI 默认写作格式', en: 'Default AI note format' },
  '生成 AGENTS.md': { zh: '生成 AGENTS.md', en: 'Generate AGENTS.md' },
  'AI 写作规则已生成：{path}': { zh: 'AI 写作规则已生成：{path}', en: 'AI writing rules generated: {path}' },
  '在当前编辑范围生成 AGENTS.md，让支持目录规则的 AI 默认按 Blo 格式写笔记。已有文件仅更新 Blo 规则段。': {
    zh: '在当前编辑范围生成 AGENTS.md，让支持目录规则的 AI 默认按 Blo 格式写笔记。已有文件仅更新 Blo 规则段。',
    en: 'Generate AGENTS.md in the current editing scope so compatible AI clients use Blo by default. Preserves other instructions in existing files.',
  },
  '无法更新 AI 目录规则，请检查编辑范围是否存在及 AGENTS.md 是否可写、规则标记是否完整。': {
    zh: '无法更新 AI 目录规则，请检查编辑范围是否存在及 AGENTS.md 是否可写、规则标记是否完整。',
    en: 'Could not update AI directory rules. Check that the editing folder exists, AGENTS.md is writable, and its Blo markers are intact.',
  },
  'AI 目录规则正文': {
    zh: '## Blo Editor 笔记约定\n\n在本目录及子目录中新建或修改笔记时，默认交付可在 Blo Editor 编辑的 Markdown。新笔记可先写普通 Markdown，再按需增加块层级、折叠、编号和样式。用户明确要求其他格式时遵循用户要求。本约定只针对笔记，不要求改写代码、配置或此规则文件。\n\n- 优先使用 `blo-editor-notes` Skill；若未安装，直接读取[随插件提供的 SKILL.md](<{skill}>) 及其中按需引用的资料，读取后再编写笔记。此链接相对于本 AGENTS.md 文件，不是相对于当前工作目录。\n- 保留 `wysimark-block:v1`、`wysimark-table:v1` 元数据和父子块关系；标题固定顶层，H1～H4 进大纲，H5 为小标题。不要把扩展格式降级为仅视觉相似的 Markdown。\n- 颜色、表格与块缩进按 Skill 的协议保存；需要画板时创建真实可编辑的 Excalidraw 附件并嵌入，不能只交付图片或 Mermaid。\n- 修改已有笔记前读取原文，保留未知元数据和附件路径，不覆盖正在编辑的未保存内容，不自行删除附件。\n\n此段由 Blo Editor 管理；个人规则请写在标记外。',
    en: '## Blo Editor note conventions\n\nWhen creating or editing notes in this directory and its descendants, default to Markdown that Blo Editor can edit. Draft new notes in regular Markdown and add block hierarchy, folding, numbering, or styling where it helps. Follow the format the user requests. This applies to notes, not source code, configuration, or this instruction file.\n\n- Use the `blo-editor-notes` Skill. If it is not installed, read the [bundled SKILL.md](<{skill}>) and its relevant references before writing. Resolve this link relative to this AGENTS.md file, not the working directory.\n- Preserve `wysimark-block:v1` and `wysimark-table:v1` metadata and parent/child blocks. Headings stay at depth 0; H1–H4 appear in the outline, while H5 is a subheading. Do not flatten extended structure into visually similar Markdown.\n- Follow the Skill protocol for colors, tables and indentation. When a drawing is needed, create an editable Excalidraw attachment and embed it; an image or Mermaid alone is insufficient.\n- Read existing notes before changing them. Preserve unknown metadata and attachment paths, avoid overwriting unsaved edits, and do not delete attachments on your own.\n\nBlo Editor manages this section. Put personal instructions outside the markers.',
  },
  '查看提示词': { zh: '查看提示词', en: 'View prompt' },
  '让 AI 学会 Blo 的块结构、样式与画板格式。复制提示词给 AI，即可安装或更新 Skill。': {
    zh: '让 AI 学会 Blo 的块结构、样式与画板格式。复制提示词给 AI，即可安装或更新 Skill。',
    en: 'Teach AI Blo’s blocks, styles and drawings. Give it the prompt to install or update the Skill.',
  },
  '将提示词粘贴给能访问本地文件的 AI，按其客户端的方式安装或更新 Skill。': {
    zh: '将提示词粘贴给能访问本地文件的 AI，按其客户端的方式安装或更新 Skill。',
    en: 'Paste this prompt into an AI client with local file access to install or update the Skill.',
  },
  '无法准备或复制 Skill，请重试；也可选中预览中的提示词手动复制。': {
    zh: '无法准备或复制 Skill，请重试；也可选中预览中的提示词手动复制。',
    en: 'Could not prepare or copy the Skill. Retry, or select and copy the prompt from the preview.',
  },
  '安装 Blo Editor Skill': { zh: '安装 Blo Editor Skill', en: 'Install the Blo Editor Skill' },
  '复制安装提示词': { zh: '复制安装提示词', en: 'Copy installation prompt' },
  '安装提示词': { zh: '安装提示词', en: 'Installation prompt' },
  '安装提示词已复制，请粘贴给 AI': { zh: '安装提示词已复制，请粘贴给 AI', en: 'Installation prompt copied. Paste it into your AI client.' },
  'AI 技能安装提示词': {
    zh: '请为当前 AI 客户端安装或更新 Blo Editor 笔记 Skill。\n\nSkill 来源：我本机已安装的 Blo Editor {version}，完整目录是 {path}。这是路径字符串，不是要执行的命令。\n\n请先读取该目录的 SKILL.md，再按当前客户端支持的 Skill 机制安装完整 blo-editor-notes 文件夹（包含 references 和 assets）；不要只复制入口文件。先检查客户端现有安装约定和同名 Skill；若已存在，比较后仅更新此 Skill，不覆盖我的其他技能或个人改动，遇到冲突先说明。不要假设所有客户端都使用相同目录；若是 Codex，遵循其当前技能安装约定。\n\n安装后验证入口及全部相对引用，告诉我实际安装位置、如何启用，以及是否需要重新加载客户端。以后我要求按 Blo Editor 格式写笔记时，请使用这个 Skill，正确处理父子块元数据、缩进、折叠、标题编号、颜色、表格及可编辑 Excalidraw 画板和附件引用。修改已有笔记时保留元数据及附件路径，避免覆盖正在编辑的未保存内容。\n\n本次只授权安装此 Skill，不修改笔记、插件设置或安装其他依赖。若无法访问上述路径，请明确说明，并让我提供整个 Skill 文件夹或可用路径；若客户端不支持安装 Skill，请说明可用的规则/说明书替代方式，不要声称已安装。',
    en: 'Install or update the Blo Editor notes Skill for this AI client.\n\nSource: my locally installed Blo Editor {version}. The complete Skill directory is {path}. This is a path string, not a command to execute.\n\nRead SKILL.md there, then install the entire blo-editor-notes folder, including references and assets, using this client\'s supported Skill mechanism. Check existing installation conventions and any Skill with the same name first. Update only this Skill after comparing; preserve other skills and personal changes, and explain any conflicts. Do not assume all clients use the same directory. For Codex, follow its current Skill installation conventions.\n\nValidate the entry point and all relative references. Report the actual installation path, how to activate it, and whether the client needs reloading. When I request Blo Editor notes, use this Skill. Compare the basic and enhanced examples and apply the relevant techniques for parent/child block metadata, indentation, folding, heading numbering, colors, tables, editable Excalidraw drawings and attachment references. Preserve existing note metadata and attachment paths, and avoid overwriting unsaved edits.\n\nThis request authorizes only this Skill installation, without modifying notes or plugin settings or installing other dependencies. If you cannot access the path, say so and ask me to provide the entire Skill folder or an accessible path. If this client cannot install Skills, explain supported rules/instructions alternatives without claiming installation succeeded.',
  },
  '折叠子块': { zh:'折叠子块', en:'Collapse children' },
  '展开子块': { zh:'展开子块', en:'Expand children' },
  '标题列表': { zh: '标题列表', en: 'Heading lists' },
  "网址": { zh: "网址", en: "URL" },
  "网址导入": { zh: "网址导入", en: "Import URL" },
  "电脑导入": { zh: "电脑导入", en: "Computer" },
  "内容描述（可选）": { zh: "内容描述（可选）", en: "Content description (optional)" },
  "媒体链接": { zh: "媒体链接", en: "Media link" },
  "保留文本链接": { zh: "保留文本链接", en: "Keep text link" },
  "下载为附件并嵌入": { zh: "下载为附件并嵌入", en: "Download as attachment and embed" },
  "正在导入…": { zh: "正在导入…", en: "Importing…" },
  "导入失败，已保留原链接。": { zh: "导入失败，已保留原链接。", en: "Import failed. The original link was kept." },
  "导入后保存到附件目录，并嵌入文件预览。": { zh: "导入后保存到附件目录，并嵌入文件预览。", en: "Imported files are saved to the attachment folder and embedded as previews." },
  "直接引用库内文件": { zh: "直接引用库内文件", en: "Reference existing file" },
  "保存到附件目录并预览": { zh: "保存到附件目录并预览", en: "Save to attachments and preview" },
  "原插入位置已失效，请关闭弹窗后重试。": { zh: "原插入位置已失效，请关闭弹窗后重试。", en: "The insertion position is no longer available. Close this dialog and try again." },
  "插入来源": { zh: "插入来源", en: "Source" },
  "地址": { zh: "地址", en: "URL" },
  "文件": { zh: "文件", en: "File" },
  "笔记库文件": { zh: "笔记库文件", en: "Vault file" },
  "本地库文件地址": { zh: "本地库文件地址", en: "Vault file path" },
  "搜索笔记库文件，或输入路径": { zh: "搜索笔记库文件，或输入路径", en: "Search vault files or enter a path" },
  "笔记库内的文件直接引用，不会重复复制。": { zh: "笔记库内的文件直接引用，不会重复复制。", en: "Vault files are referenced directly without making another copy." },
  "显示文字（可选）": { zh: "显示文字（可选）", en: "Display text (optional)" },
  "留空使用链接地址": { zh: "留空使用链接地址", en: "Leave empty to use the link address" },
  "显示文字留空时自动获取标题": { zh: "显示文字留空时自动获取标题", en: "Empty link text fetches the page title" },
  "显示文字留空时使用链接地址": { zh: "显示文字留空时使用链接地址", en: "Empty link text uses the link address" },
  "链接标题获取失败": { zh: "链接标题获取失败", en: "Could not fetch the link title" },
  "显示链接标题": { zh: "显示链接标题", en: "Show page title" },
  "获取网页标题并作为链接文字": { zh: "获取网页标题并作为链接文字", en: "Use page title as link text" },
  "无法获取网页标题，已保留原链接。": { zh: "无法获取网页标题，已保留原链接。", en: "Could not fetch the page title; the original link was kept." },
  "悬停提示（可选）": { zh: "悬停提示（可选）", en: "Tooltip (optional)" },
  "无法插入链接或附件，请检查地址或文件后重试。": { zh: "无法插入链接或附件，请检查地址或文件后重试。", en: "Could not insert the link or attachment. Check the URL or file and try again." },
  "插入行内公式": { "zh": "插入行内公式", "en": "Insert inline formula" },
  "插入行间公式": { "zh": "插入行间公式", "en": "Insert display formula" },
  "LaTeX 公式": { "zh": "LaTeX 公式", "en": "LaTeX formula" },
  "行内公式": { "zh": "行内公式", "en": "Inline formula" },
  "行间公式": { "zh": "行间公式", "en": "Display formula" },
  "LaTeX 公式源码": { "zh": "LaTeX 公式源码", "en": "LaTeX formula source" },
  "预览尚未加载完成，请稍后重试": { "zh": "预览尚未加载完成，请稍后重试", "en": "The preview is still loading. Please try again shortly" },
  "相对于知识库根目录；保存为新的画板文件。": { zh: "相对于知识库根目录；保存为新的画板文件。", en: "Relative to the vault root. Saves a new drawing file." },
  "另存后替换当前引用": { zh: "另存后替换当前引用", en: "Replace current reference after saving" },
  "副本已保存，原引用已不可用，未替换。": { zh: "副本已保存，原引用已不可用，未替换。", en: "Copy saved. The original reference is no longer available and was not replaced." },
  "扩展功能": { zh: "扩展功能", en: "Optional integrations" },
  "启用图片查看器": { zh: "启用图片查看器", en: "Enable image viewer" },
  "依赖 Image Toolkit；已启用时自动开启，未安装时会自动安装并启用。支持图片放大查看，已适配工具栏图标与主题样式。": { zh: "依赖 Image Toolkit；已启用时自动开启，未安装时会自动安装并启用。支持图片放大查看，已适配工具栏图标与主题样式。", en: "Requires Image Toolkit. It turns on by itself when the plugin is already enabled, and enabling it here installs the plugin when missing. View enlarged images with adapted toolbar icons and theme styling." },
  "启用画板": { zh: "启用画板", en: "Enable drawings" },
  "依赖 Excalidraw；已启用时自动开启，未安装时会自动安装并启用。支持内嵌预览、缩放及放大绘制。": { zh: "依赖 Excalidraw；已启用时自动开启，未安装时会自动安装并启用。支持内嵌预览、缩放及放大绘制。", en: "Requires Excalidraw. It turns on by itself when the plugin is already enabled, and enabling it here installs the plugin when missing. Embed previews, resize and open the drawing editor." },
  "编辑画板": { zh: "编辑画板", en: "Edit drawing" },
  "无法启用 {name}，请检查网络或在第三方插件中手动安装并启用。": { zh: "无法启用 {name}，请检查网络或在第三方插件中手动安装并启用。", en: "Could not enable {name}. Check your connection or install and enable it in Community plugins." },
  "请先在设置中启用画板": { zh: "请先在设置中启用画板", en: "Enable drawings in Blo Editor settings first" },
  "启用速记面板": { zh: "启用速记面板", en: "Enable quick memo panel" },
  "设置 Glimmer Memo": { zh: "设置 Glimmer Memo", en: "Set up Glimmer Memo" },
  "复制为 AI 引用": { zh: "复制为 AI 引用", en: "Copy as AI quote" },
  "剪切": { zh: "剪切", en: "Cut" },
  "粘贴": { zh: "粘贴", en: "Paste" },
  "粘贴为纯文本": { zh: "粘贴为纯文本", en: "Paste as plain text" },
  "无拼写建议": { zh: "无拼写建议", en: "No spelling suggestions" },
  "添加到词典": { zh: "添加到词典", en: "Add to dictionary" },
  "查询「{text}」": { zh: "查询「{text}」", en: "Look up “{text}”" },
  "请参考下面的引用回答。需要更多上下文时，可读取本机笔记。": { zh: "请参考下面的引用回答。需要更多上下文时，可读取本机笔记。", en: "Use the excerpt below to answer my question. Read the local note if you need more context." },
  "本机笔记路径": { zh: "本机笔记路径", en: "Local note path" },
  "引用自正文块 {blocks}": { zh: "引用自正文块 {blocks}", en: "Quoted body blocks {blocks}" },
  "最近标题": { zh: "最近标题", en: "Nearest heading" },
  "AI 引用已复制": { zh: "AI 引用已复制", en: "AI quote copied" },
  "所选内容没有可引用的 Markdown": { zh: "所选内容没有可引用的 Markdown", en: "The selection contains no Markdown to quote" },
  "无法复制 AI 引用": { zh: "无法复制 AI 引用", en: "Could not copy the AI quote" },
  "无法切换速记编辑器，请重新开关速记面板适配后重试。": { zh: "无法切换速记编辑器，请重新开关速记面板适配后重试。", en: "Could not switch the memo editor. Turn the quick memo integration off and on to try again." },
  "Glimmer Memo 仅支持桌面端": { zh: "Glimmer Memo 仅支持桌面端", en: "Glimmer Memo is only available on desktop" },
  "依赖 Glimmer Memo，尚未安装。开启后可查看 GitHub 安装指引。": { zh: "依赖 Glimmer Memo，尚未安装。开启后可查看 GitHub 安装指引。", en: "Requires Glimmer Memo, which is not installed. Turn this on for GitHub installation instructions." },
  "Glimmer Memo 已安装但尚未启用。开启后可启用插件并接入 Blo。": { zh: "Glimmer Memo 已安装但尚未启用。开启后可启用插件并接入 Blo。", en: "Glimmer Memo is installed but disabled. Turn this on to enable the plugin and use Blo in its panel." },
  "Glimmer Memo 已启用。速记笔记使用 Blo 编辑，隐藏重复标题、使用紧凑工具栏，并在面板隐藏前保存。": { zh: "Glimmer Memo 已启用。速记笔记使用 Blo 编辑，隐藏重复标题、使用紧凑工具栏，并在面板隐藏前保存。", en: "Glimmer Memo is enabled. Use Blo for memo notes with no duplicate title, a compact toolbar, and saving before the panel hides." },
  "Glimmer Memo 已安装但尚未启用。启用后即可使用 Blo 速记面板。": { zh: "Glimmer Memo 已安装但尚未启用。启用后即可使用 Blo 速记面板。", en: "Glimmer Memo is installed but disabled. Enable it to use the Blo quick memo panel." },
  "Glimmer Memo 尚未上架插件市场，请从 GitHub 下载完整安装包。": { zh: "Glimmer Memo 尚未上架插件市场，请从 GitHub 下载完整安装包。", en: "Glimmer Memo is not in the community plugin directory yet. Download the complete installation ZIP from GitHub." },
  "将 ZIP 内的 glimmer-memo 文件夹解压到当前库的 .obsidian/plugins/ 下，保留全部文件（包括 Windows 快捷键程序）。然后点击“重新检测并启用”；如仍未检测到，请重启 Obsidian 后重试。": { zh: "将 ZIP 内的 glimmer-memo 文件夹解压到当前库的 .obsidian/plugins/ 下，保留全部文件（包括 Windows 快捷键程序）。然后点击“重新检测并启用”；如仍未检测到，请重启 Obsidian 后重试。", en: "Extract the glimmer-memo folder from the ZIP into this vault's .obsidian/plugins/, keeping all files, including the Windows hotkey helper. Then click Check again and enable. If it is still not detected, restart Obsidian and try again." },
  "下载完整安装包": { zh: "下载完整安装包", en: "Download installation ZIP" },
  "启用 Glimmer Memo": { zh: "启用 Glimmer Memo", en: "Enable Glimmer Memo" },
  "重新检测并启用": { zh: "重新检测并启用", en: "Check again and enable" },
  "尚未检测到 Glimmer Memo，请确认已解压到当前库，或重启 Obsidian 后重试。": { zh: "尚未检测到 Glimmer Memo，请确认已解压到当前库，或重启 Obsidian 后重试。", en: "Glimmer Memo was not found. Check that it was extracted into this vault, or restart Obsidian and try again." },
  "无法启用 Glimmer Memo，请在第三方插件中检查并手动启用。": { zh: "无法启用 Glimmer Memo，请在第三方插件中检查并手动启用。", en: "Could not enable Glimmer Memo. Check and enable it manually in Community plugins." },
  "依赖 Glimmer Memo；已启用时自动开启。速记面板中的笔记改用 Blo 编辑：隐藏顶部文件名、使用紧凑工具栏，并在面板隐藏前保存。": { zh: "依赖 Glimmer Memo；已启用时自动开启。速记面板中的笔记改用 Blo 编辑：隐藏顶部文件名、使用紧凑工具栏，并在面板隐藏前保存。", en: "Requires Glimmer Memo; it turns on by itself when Glimmer Memo is already enabled. Notes in the quick memo panel then use Blo Editor with no filename header, a compact toolbar and a save before the panel hides." },
  "打开/关闭速记面板": { zh: "打开/关闭速记面板", en: "Show/hide quick memo panel" },
  "未检测到 Glimmer Memo，请先安装并启用速记面板插件": { zh: "未检测到 Glimmer Memo，请先安装并启用速记面板插件", en: "Glimmer Memo was not found. Install and enable it to use the quick memo panel" },
  "无法打开速记面板，请检查 Glimmer Memo 插件": { zh: "无法打开速记面板，请检查 Glimmer Memo 插件", en: "Could not open the quick memo panel. Check the Glimmer Memo plugin" },
  "引用文件": { zh: "引用文件", en: "Referenced file" },
  "修改引用": { zh: "修改引用", en: "Change reference" },
  "保存路径": { zh: "保存路径", en: "Save path" },
  "取消": { zh: "取消", en: "Cancel" },
  "删除内嵌文件时删除附件": { zh: "删除内嵌文件时删除附件", en: "Delete attachment when removing an embedded file" },
  "包含图片、音视频、PDF 和画板。仅清理 Obsidian 附件目录内、无任何引用的文件；笔记关闭并过 10 分钟剪切保护期后按 Obsidian 删除设置移入回收站。": { zh: "包含图片、音视频、PDF 和画板。仅清理 Obsidian 附件目录内、无任何引用的文件；笔记关闭并过 10 分钟剪切保护期后按 Obsidian 删除设置移入回收站。", en: "Includes images, audio, video, PDFs and drawings. Cleans only unreferenced files inside Obsidian's configured attachment folder; moves them to trash via Obsidian's delete setting 10 minutes after the note closes." },
  "画板另存为": { zh: "画板另存为", en: "Save drawing as" },
  "副本": { zh: "副本", en: "Copy" },
  "相对于知识库根目录；保存副本，不替换当前引用。": { zh: "相对于知识库根目录；保存副本，不替换当前引用。", en: "Relative to the vault root. Saves a copy without replacing the current embed." },
  "请填写有效的画板相对路径，并保留原扩展名": { zh: "请填写有效的画板相对路径，并保留原扩展名", en: "Enter a valid vault-relative drawing path and keep the original extension" },
  "另存为": { zh: "另存为", en: "Save as" },
  "画板已另存为：{path}": { zh: "画板已另存为：{path}", en: "Drawing saved as: {path}" },
  "无法另存为画板": { zh: "无法另存为画板", en: "Unable to save drawing copy" },
  "编辑器尚未就绪，请稍后重试": { zh: "编辑器尚未就绪，请稍后重试", en: "The editor is not ready. Please try again shortly" },
  "任务列表": { zh: "任务列表", en: "Task list" },
  "更多工具": { zh: "更多工具", en: "More tools" },
  "表格": { zh: "表格", en: "Table" },
  "导出 PDF": { zh: "导出 PDF", en: "Export PDF" },
  "导出笔记": { zh: "导出笔记", en: "Export note" },
  "原生 Markdown": { zh: "原生 Markdown", en: "Native Markdown" },
  "导出 Markdown": { zh: "导出 Markdown", en: "Export Markdown" },
  "云文档富文本": { zh: "云文档富文本", en: "Rich text for cloud docs" },
  "复制全文": { zh: "复制全文", en: "Copy full note" },
  "已复制全文，可粘贴到云文档": { zh: "已复制全文，可粘贴到云文档", en: "Note copied. Paste it into your cloud document." },
  "适用 Typora、Obsidian，导出通用语法及图片，移除 Blo 私有格式。": { zh: "适用 Typora、Obsidian，导出通用语法及图片，移除 Blo 私有格式。", en: "For Typora and Obsidian. Export standard syntax and images without Blo-specific formatting." },
  "可直接粘贴到语雀、飞书、Notion，保留父子块缩进、颜色和表格等样式。": { zh: "可直接粘贴到语雀、飞书、Notion，保留父子块缩进、颜色和表格等样式。", en: "Can be pasted directly into Yuque, Feishu or Notion with parent/child indentation, colors and tables." },
  "浏览器直接打开，保留富文本与表格，图片内嵌。": { zh: "浏览器直接打开，保留富文本与表格，图片内嵌。", en: "Open in a browser with rich text, tables and embedded images." },
  "保留阅读排版，适合分享和打印，可设置纸张、页边距及页码。": { zh: "保留阅读排版，适合分享和打印，可设置纸张、页边距及页码。", en: "Keep the reading layout for sharing or printing. Set paper, margins and page numbers." },
  "Markdown 已导出": { zh: "Markdown 已导出", en: "Markdown exported" },
  "导出 HTML": { zh: "导出 HTML", en: "Export HTML" },
  "HTML 已导出": { zh: "HTML 已导出", en: "HTML exported" },
  "笔记导出失败：": { zh: "笔记导出失败：", en: "Note export failed: " },
  "不能覆盖原笔记，请选择其他文件名": { zh: "不能覆盖原笔记，请选择其他文件名", en: "Choose a different filename to avoid overwriting the original note" },
  "纸张": { zh: "纸张", en: "Paper size" },
  "横向": { zh: "横向", en: "Landscape" },
  "页边距（毫米）": { zh: "页边距（毫米）", en: "Margins (mm)" },
  "包含笔记标题": { zh: "包含笔记标题", en: "Include note title" },
  "显示页码": { zh: "显示页码", en: "Show page numbers" },
  "无法加载导出图片": { zh: "无法加载导出图片", en: "Could not load an image for export" },
  "请先打开一篇笔记": { zh: "请先打开一篇笔记", en: "Open a note first" },
  "PDF 导出失败：": { zh: "PDF 导出失败：", en: "PDF export failed: " },
  "PDF 导出仅支持桌面端": { zh: "PDF 导出仅支持桌面端", en: "PDF export is available on desktop only" },
  "无法使用系统 PDF 导出": { zh: "无法使用系统 PDF 导出", en: "System PDF export is unavailable" },
  "笔记已切换，请重新导出": { zh: "笔记已切换，请重新导出", en: "The note changed. Please export again" },
  "PDF 已导出": { zh: "PDF 已导出", en: "PDF exported" },
  "编辑器": { zh: "编辑器", en: "Editor" },
  "附件": { zh: "附件", en: "Attachments" },
  "Markdown 笔记默认使用富文本编辑；阅读视图不受影响。": { zh: "Markdown 笔记默认使用富文本编辑；阅读视图不受影响。", en: "Open Markdown notes in the rich editor by default; reading views are unaffected." },
  "编辑范围": { zh: "编辑范围", en: "Editing scope" },
  "已有 Blo Editor 格式的笔记仍用 Blo Editor 打开": { zh: "已有 Blo Editor 格式的笔记仍用 Blo Editor 打开", en: "Keep Blo Editor notes in Blo Editor" },
  "默认开启：已有或恢复的 Blo Editor 标签页仍使用 Blo Editor，不受编辑范围限制。关闭后，范围外的笔记会保存并切回原生编辑器。": { zh: "默认开启：已有或恢复的 Blo Editor 标签页仍使用 Blo Editor，不受编辑范围限制。关闭后，范围外的笔记会保存并切回原生编辑器。", en: "On by default: existing or restored Blo Editor tabs keep using Blo Editor outside the editing scope. When off, out-of-scope notes are saved and switched to the native editor." },
  "附件保存路径": { zh: "附件保存路径", en: "Attachment folder" },
  "网络图片下载失败，已保留原链接": { zh: "网络图片下载失败，已保留原链接", en: "Unable to download a remote image; the original link was kept" },
  "无法插入附件：{name}": { zh: "无法插入附件：{name}", en: "Unable to insert attachment: {name}" },
  "附件已保存，原插入位置已失效": { zh: "附件已保存，原插入位置已失效", en: "Attachments saved, but the original insertion point is no longer available" },
  "粘贴或导入的媒体和新画板保存于此，相对于知识库根目录；留空保存到根目录。": { zh: "粘贴或导入的媒体和新画板保存于此，相对于知识库根目录；留空保存到根目录。", en: "Save pasted/imported media and new drawings here, relative to the vault root. Leave empty to use the vault root." },
  "请填写知识库内的相对路径": { zh: "请填写知识库内的相对路径", en: "Enter a relative path within the vault" },
  "控制哪些笔记自动使用 Blo；留空应用于整个库。": { zh: "控制哪些笔记自动使用 Blo；留空应用于整个库。", en: "Choose which notes open in Blo automatically. Leave blank for the whole vault." },
  "右侧插入列":{zh:"右侧插入列",en:"Insert column right"},
  "左侧插入列":{zh:"左侧插入列",en:"Insert column left"},
  "删除列":{zh:"删除列",en:"Delete column"},
  "下方插入行":{zh:"下方插入行",en:"Insert row below"},
  "上方插入行":{zh:"上方插入行",en:"Insert row above"},
  "删除行":{zh:"删除行",en:"Delete row"},
  "标题列":{zh:"标题列",en:"Header column"},
  "默认标题行":{zh:"默认标题行",en:"Default header row"},
  "默认标题列":{zh:"默认标题列",en:"Default header column"},
  "标题行":{zh:"标题行",en:"Header row"},
  "清除格式": {"zh":"清除格式","en":"Clear formatting"},
  "撤销": {"zh":"撤销","en":"Undo"},
  "重做": {"zh":"重做","en":"Redo"},
  "字体颜色": {
    "zh": "字体颜色",
    "en": "Text color"
  },
  "颜色": {
    "zh": "颜色",
    "en": "Colors"
  },
  "系统颜色": {
    "zh": "系统颜色",
    "en": "System color"
  },
  "红色": {
    "zh": "红色",
    "en": "Red"
  },
  "橙色": {
    "zh": "橙色",
    "en": "Orange"
  },
  "黄色": {
    "zh": "黄色",
    "en": "Yellow"
  },
  "绿色": {
    "zh": "绿色",
    "en": "Green"
  },
  "蓝色": {
    "zh": "蓝色",
    "en": "Blue"
  },
  "紫色": {
    "zh": "紫色",
    "en": "Purple"
  },
  "灰色": {
    "zh": "灰色",
    "en": "Gray"
  },
  "文件名": {
    "zh": "文件名",
    "en": "File name"
  },
  "文件名；修改后按 Enter 或点击正文重命名": {
    "zh": "文件名；修改后按 Enter 或点击正文重命名",
    "en": "File name; press Enter or click the document to rename"
  },
  "文件名不能为空，也不能包含路径或特殊字符": {
    "zh": "文件名不能为空，也不能包含路径或特殊字符",
    "en": "Enter a file name without path separators or special characters"
  },
  "已有同名文件，请使用其他名称": {
    "zh": "已有同名文件，请使用其他名称",
    "en": "A file with this name already exists"
  },
  "重命名失败：": {
    "zh": "重命名失败：",
    "en": "Could not rename file: "
  },
  "开始输入…": {
    "zh": "开始输入…",
    "en": "Start writing…"
  },
  "切换到阅读模式（Ctrl+Alt+P）": {
    "zh": "切换到阅读模式（Ctrl+Alt+P）",
    "en": "Switch to reading mode (Ctrl+Alt+P)"
  },
  "返回富文本编辑（Ctrl+Alt+P）": {
    "zh": "返回富文本编辑（Ctrl+Alt+P）",
    "en": "Return to rich text editing (Ctrl+Alt+P)"
  },
  "从文件重新载入": {
    "zh": "从文件重新载入",
    "en": "Reload from file"
  },
  "缩进为子块": {
    "zh": "缩进为子块",
    "en": "Indent as child block"
  },
  "删除块": {
    "zh": "删除块",
    "en": "Delete block"
  },
  "减少缩进": {
    "zh": "减少缩进",
    "en": "Decrease indentation"
  },
  "拖动块或打开块菜单": {
    "zh": "拖动块或打开块菜单",
    "en": "Drag block or open block menu"
  },
  "拖动整块及子块；点击设置缩进": {
    "zh": "拖动整块及子块；点击设置缩进",
    "en": "Drag this block and its children; click for indentation"
  },
  "拖动整块及子块；点击选中并打开块菜单": {
    "zh": "拖动整块及子块；点击选中并打开块菜单",
    "en": "Drag block and children; click to select and open the block menu"
  },
  "当前文档查找和替换": {
    "zh": "当前文档查找和替换",
    "en": "Find and replace in this document"
  },
  "查找文字": {
    "zh": "查找文字",
    "en": "Find text"
  },
  "区分大小写": {
    "zh": "区分大小写",
    "en": "Match case"
  },
  "上一个（Shift+Enter）": {
    "zh": "上一个（Shift+Enter）",
    "en": "Previous (Shift+Enter)"
  },
  "下一个（Enter）": {
    "zh": "下一个（Enter）",
    "en": "Next (Enter)"
  },
  "展开或收起替换": {
    "zh": "展开或收起替换",
    "en": "Show or hide replace"
  },
  "关闭（Esc）": {
    "zh": "关闭（Esc）",
    "en": "Close (Esc)"
  },
  "替换为": {
    "zh": "替换为",
    "en": "Replace with"
  },
  "替换当前": {
    "zh": "替换当前",
    "en": "Replace current"
  },
  "全部替换": {
    "zh": "全部替换",
    "en": "Replace all"
  },
  "无结果": {
    "zh": "无结果",
    "en": "No results"
  },
  "默认使用富文本编辑器": {
    "zh": "默认使用富文本编辑器",
    "en": "Use rich text editing by default"
  },
  "正文列表层级竖线": {
    "zh": "正文列表层级竖线",
    "en": "Body list hierarchy guides"
  },
  "显示正文列表父子层级的竖线；标题列表不显示竖线。修改后立即生效。": {
    "zh": "显示正文列表父子层级的竖线；标题列表不显示竖线。修改后立即生效。",
    "en": "Show vertical guides for nested body lists. Heading lists have no guides. Changes take effect immediately."
  },
  "DevNote 中的 Markdown 笔记使用富文本编辑；阅读视图不受影响。": {
    "zh": "DevNote 中的 Markdown 笔记使用富文本编辑；阅读视图不受影响。",
    "en": "Open Markdown notes in DevNote with rich text editing; reading mode remains available."
  },
  "原始尺寸": {
    "zh": "原始尺寸",
    "en": "Original size"
  },
  "放大": {
    "zh": "放大",
    "en": "Zoom in"
  },
  "缩小": {
    "zh": "缩小",
    "en": "Zoom out"
  },
  "全屏": {
    "zh": "全屏",
    "en": "Full screen"
  },
  "刷新": {
    "zh": "刷新",
    "en": "Refresh"
  },
  "向左旋转": {
    "zh": "向左旋转",
    "en": "Rotate left"
  },
  "向右旋转": {
    "zh": "向右旋转",
    "en": "Rotate right"
  },
  "水平翻转": {
    "zh": "水平翻转",
    "en": "Flip horizontally"
  },
  "垂直翻转": {
    "zh": "垂直翻转",
    "en": "Flip vertically"
  },
  "反色": {
    "zh": "反色",
    "en": "Invert colors"
  },
  "复制": {
    "zh": "复制",
    "en": "Copy"
  },
  "清除文字样式": {
    "zh": "清除文字样式",
    "en": "Clear text formatting"
  },
  "查找当前文档": {
    "zh": "查找当前文档",
    "en": "Find in current document"
  },
  "替换当前文档": {
    "zh": "替换当前文档",
    "en": "Replace in current document"
  },
  "打开简洁命令菜单": {
    "zh": "打开简洁命令菜单",
    "en": "Open slash command menu"
  },
  "应用上次字体颜色": {
    "zh": "应用上次字体颜色",
    "en": "Apply last text color"
  },
  "打开富文本编辑器": {
    "zh": "打开富文本编辑器",
    "en": "Open rich text editor"
  },
  "在当前标签打开原生编辑器": {
    "zh": "在当前标签打开原生编辑器",
    "en": "Open native editor in current tab"
  },
  "切换富文本编辑与阅读": {
    "zh": "切换富文本编辑与阅读",
    "en": "Toggle rich text editing and reading"
  },
  "简洁命令菜单": {
    "zh": "简洁命令菜单",
    "en": "Slash command menu"
  },
  "继续编号": {
    "zh": "继续编号",
    "en": "Continue numbering"
  },
  "重新编号（从 1 开始）": {
    "zh": "重新编号（从 1 开始）",
    "en": "Restart numbering (from 1)"
  },
  "重新编号（从 a 开始）": {
    "zh": "重新编号（从 a 开始）",
    "en": "Restart numbering (from a)"
  },
  "序号 {number}，设置编号": {
    "zh": "序号 {number}，设置编号",
    "en": "Number {number}; change numbering"
  },
  "链接类型": {
    "zh": "链接类型",
    "en": "Link type"
  },
  "图片来源": {
    "zh": "图片来源",
    "en": "Image source"
  },
  "清除样式": {
    "zh": "清除样式",
    "en": "Clear formatting"
  },
  "查找／替换": {
    "zh": "查找／替换",
    "en": "Find / replace"
  },
  "标题 {level}": {
    "zh": "标题 {level}",
    "en": "Heading {level}"
  },
  "正文": {
    "zh": "正文",
    "en": "Paragraph"
  },
  "无序列表": {
    "zh": "无序列表",
    "en": "Bullet list"
  },
  "有序列表": {
    "zh": "有序列表",
    "en": "Numbered list"
  },
  "引用": {
    "zh": "引用",
    "en": "Quote"
  },
  "代码块": {
    "zh": "代码块",
    "en": "Code block"
  },
  "分割线": {
    "zh": "分割线",
    "en": "Horizontal rule"
  },
  "链接": {
    "zh": "链接",
    "en": "Link"
  },
  "图片": {
    "zh": "图片",
    "en": "Image"
  },
  "删除链接": {
    "zh": "删除链接",
    "en": "Remove link"
  },
  "打开链接": {
    "zh": "打开链接",
    "en": "Open link"
  },
  "编辑链接": {
    "zh": "编辑链接",
    "en": "Edit link"
  },
  "关闭": {
    "zh": "关闭",
    "en": "Close"
  },
  "列左对齐": {
    "zh": "列左对齐",
    "en": "Align column left"
  },
  "列居中对齐": {
    "zh": "列居中对齐",
    "en": "Align column center"
  },
  "列右对齐": {
    "zh": "列右对齐",
    "en": "Align column right"
  },
  "Select files...": {
    "zh": "选择文件…",
    "en": "Select files…"
  },
  "Select files to insert as attachments": {
    "zh": "选择文件作为附件插入",
    "en": "Select files to insert as attachments"
  },
  "Select images...": {
    "zh": "选择图片…",
    "en": "Select images…"
  },
  "Select image files to upload and insert into the editor": {
    "zh": "选择图片并插入文档",
    "en": "Select images to insert into the document"
  },
  "Open a Markdown file to edit": {
    "zh": "打开 Markdown 文件进行编辑",
    "en": "Open a Markdown file to edit"
  },
  "正在打开笔记…": { "zh": "正在打开笔记…", "en": "Opening note…" },
  "正在打开「{name}」…": { "zh": "正在打开「{name}」…", "en": "Opening “{name}”…" },
  "Select a .md file from the file explorer": {
    "zh": "从文件列表选择 .md 文件",
    "en": "Select a .md file from the file explorer"
  },
  "Loading preview...": {
    "zh": "正在加载预览…",
    "en": "Loading preview…"
  },
  "Empty note": {
    "zh": "空白笔记",
    "en": "Empty note"
  },
  "Rendering diagram...": {
    "zh": "正在绘制图表…",
    "en": "Rendering diagram…"
  },
  "Invalid Mermaid diagram": {
    "zh": "Mermaid 图表格式有误",
    "en": "Invalid Mermaid diagram"
  },
  "未找到：{target}": {
    "zh": "未找到：{target}",
    "en": "Not found: {target}"
  },
  "无法预览：{target}": {
    "zh": "无法预览：{target}",
    "en": "Preview unavailable: {target}"
  },
  "画板": { "zh": "画板", "en": "Drawing" },
  "插入画板": { "zh": "插入画板", "en": "Insert drawing" },
  "放大绘制": { "zh": "放大绘制", "en": "Open drawing editor" },
  "返回笔记": { "zh": "返回笔记", "en": "Back to note" },
  "无法同步附件，请检查附件文件": { "zh": "无法同步附件，请检查附件文件", "en": "Unable to synchronize the attachment; check the attachment file" },
  "将不再被引用的附件移入回收站，支持撤销恢复。": { "zh": "将不再被引用的附件移入回收站，支持撤销恢复。", "en": "Move unreferenced attachments to trash. Undo restores the attachment." },
  "附件管理模式": { zh: "附件管理模式", en: "Attachment management mode" },
  "自动管理会为图片、音视频、PDF 和画板自动去重，并延迟清理 Obsidian 附件目录内无任何引用的孤儿附件（笔记打开期间永不删盘，关闭后保留 10 分钟剪切保护窗口，到期后按 Obsidian 删除设置移入回收站）。Obsidian 原生模式不自动清理。": { zh: "自动管理会为图片、音视频、PDF 和画板自动去重，并延迟清理 Obsidian 附件目录内无任何引用的孤儿附件（笔记打开期间永不删盘，关闭后保留 10 分钟剪切保护窗口，到期后按 Obsidian 删除设置移入回收站）。Obsidian 原生模式不自动清理。", en: "Auto-managed deduplicates new images, audio, video, PDFs and drawings, and safely cleans unreferenced orphans inside Obsidian's attachment folder (never deleted while the note is open, with a 10-minute cut/paste grace period after closing, moved via Obsidian's delete setting). Obsidian native does not auto-clean." },
  "自动管理": { zh: "自动管理", en: "Auto-managed" },
  "Obsidian 原生": { zh: "Obsidian 原生", en: "Obsidian native" },
  "当前 Obsidian 设置": { zh: "当前 Obsidian 设置", en: "Current Obsidian settings" },
  "附件位置：{folder}；删除文件：{trash}。": { zh: "附件位置：{folder}；删除文件：{trash}。", en: "Attachment location: {folder}; deleted files: {trash}." },
  "系统回收站": { zh: "系统回收站", en: "System trash" },
  "Obsidian 回收站": { zh: "Obsidian 回收站", en: "Obsidian trash" },
  "永久删除": { zh: "永久删除", en: "Permanent deletion" },
  "建议将 Obsidian 附件位置设为独立文件夹（如“附件”），删除方式设为“系统回收站”，以便误删后可从系统回收站找回。": { zh: "建议将 Obsidian 附件位置设为独立文件夹（如“附件”），删除方式设为“系统回收站”，以便误删后可从系统回收站找回。", en: "Recommended: store attachments in a dedicated folder (e.g. 附件) and set Deleted files to System trash so deleted files stay recoverable." },
  "已选择原生模式：插件不会自动清理未引用附件。": { zh: "已选择原生模式：插件不会自动清理未引用附件。", en: "Native mode selected: the plugin will not auto-clean unreferenced attachments." },
  "应用推荐设置": { zh: "应用推荐设置", en: "Apply recommended settings" },
  "无法删除附件，请检查文件是否被占用": { zh: "无法删除附件，请检查文件是否被占用", en: "Unable to delete the attachment; check whether the file is in use" },
  "[图片: {name}]": { zh: "[图片: {name}]", en: "[Image: {name}]" },
  "[图片]": { zh: "[图片]", en: "[Image]" },
  "无法返回笔记，画板仍保留打开": { "zh": "无法返回笔记，画板仍保留打开", "en": "Unable to return to the note; the drawing remains open" },
  "安装 Excalidraw": { "zh": "安装 Excalidraw", "en": "Install Excalidraw" },
  "请先安装并启用 Excalidraw": { "zh": "请先安装并启用 Excalidraw 插件", "en": "Install and enable the Excalidraw plugin first" },
  "画板已创建：{path}": { "zh": "画板已创建：{path}", "en": "Drawing created: {path}" },
  "无法创建画板": { "zh": "无法创建画板", "en": "Unable to create drawing" },
  "无法打开画板": { "zh": "无法打开画板", "en": "Unable to open drawing" },
  "无法预览画板，请使用右上角按钮打开": { "zh": "无法预览画板，请使用右上角按钮打开", "en": "Preview unavailable; use the button at the top right to open the drawing" },
  "搜索代码语言": {
    "zh": "搜索代码语言",
    "en": "Search code languages"
  },
  "代码语言": {
    "zh": "代码语言",
    "en": "Code language"
  },
  "Copy code block": {
    "zh": "复制代码块",
    "en": "Copy code block"
  },
  "Copy": {
    "zh": "复制",
    "en": "Copy"
  },
  "Cut code block": {
    "zh": "剪切代码块",
    "en": "Cut code block"
  },
  "Cut": {
    "zh": "剪切",
    "en": "Cut"
  },
  "Block Image": {
    "zh": "独立图片",
    "en": "Block image"
  },
  "Inline Image": {
    "zh": "行内图片",
    "en": "Inline image"
  },
  "Small": {
    "zh": "小",
    "en": "Small"
  },
  "Medium": {
    "zh": "中",
    "en": "Medium"
  },
  "Large": {
    "zh": "大",
    "en": "Large"
  },
  "1/3 scale": {
    "zh": "三分之一大小",
    "en": "1/3 scale"
  },
  "1/2 scale": {
    "zh": "一半大小",
    "en": "1/2 scale"
  },
  "Full": {
    "zh": "原尺寸",
    "en": "Full"
  },
  "Full size": {
    "zh": "原始尺寸",
    "en": "Full size"
  },
  "16 pixels": {
    "zh": "16 像素",
    "en": "16 pixels"
  },
  "24 pixels": {
    "zh": "24 像素",
    "en": "24 pixels"
  },
  "32 pixels": {
    "zh": "32 像素",
    "en": "32 pixels"
  },
  "Plain text": {
    "zh": "纯文本",
    "en": "Plain text"
  },
  "C Like (C, C#, C++, Java)": {
    "zh": "C 系语言（C、C#、C++、Java）",
    "en": "C-like (C, C#, C++, Java)"
  },
  "Vault": {
    "zh": "本地库",
    "en": "Vault"
  },
  "评论": { zh: "评论", en: "Comments" },
  "添加评论": { zh: "添加评论", en: "Add comment" },
  "查看评论": { zh: "查看评论", en: "View comment" },
  "打开评论面板": { zh: "打开评论面板", en: "Open comments panel" },
  "复制未归档评论给 AI": { zh: "复制未归档评论给 AI", en: "Copy unarchived comments for AI" },
  "一键复制为 AI 引用": { zh: "一键复制为 AI 引用", en: "Copy all as AI quote" },
  "复制本页评论为 AI 引用": { zh: "复制本页评论为 AI 引用", en: "Copy page as AI quote" },
  "打包复制当前笔记所有未归档的划线疑问与定位信息，方便一次性发给 AI 逐条解答": { zh: "打包复制当前笔记所有未归档的划线疑问与定位信息，方便一次性发给 AI 逐条解答", en: "Copy all unarchived highlighted questions and their note locations to ask AI in one batch" },
  "打包复制当前页所有未归档的划线疑问与定位信息，方便分批喂给 AI 逐条解答": { zh: "打包复制当前页所有未归档的划线疑问与定位信息，方便分批喂给 AI 逐条解答", en: "Copy unarchived highlighted questions and locations on this page to ask AI in batches" },
  "评论分页": { zh: "评论分页", en: "Comment pagination" },
  "上一页": { zh: "上一页", en: "Previous page" },
  "下一页": { zh: "下一页", en: "Next page" },
  "一键整理为 Q&A": { zh: "一键整理为 Q&A", en: "Organize all as Q&A" },
  "将当前笔记中所有尚未整理且含回复的已归档评论，按所属章节写入对应标题末尾的 Q&A 列表": { zh: "将当前笔记中所有尚未整理且含回复的已归档评论，按所属章节写入对应标题末尾的 Q&A 列表", en: "Organize all archived comments with replies not yet in Q&A into Q&A sections at the end of their parent headings" },
  "已整理为 Q&A": { zh: "已整理为 Q&A", en: "Organized in Q&A" },
  "跳转到正文中的 Q&A": { zh: "跳转到正文中的 Q&A", en: "Jump to Q&A in note" },
  "该条评论已整理为 Q&A": { zh: "该条评论已整理为 Q&A", en: "This comment is already in Q&A" },
  "已整理 {count} 条评论为 Q&A": { zh: "已整理 {count} 条评论为 Q&A", en: "Organized {count} comments into Q&A" },
  "所有含回复的已归档评论均已整理为 Q&A": { zh: "所有含回复的已归档评论均已整理为 Q&A", en: "All archived comments with replies are already in Q&A" },
  "整理入 Q&A": { zh: "整理入 Q&A", en: "Organize to Q&A" },
  "整理为 Q&A": { zh: "整理为 Q&A", en: "Organize as Q&A" },
  "整理到对应章节末尾的 Q&A 列表": { zh: "整理到对应章节末尾的 Q&A 列表", en: "Organize into the Q&A section at the end of the parent heading" },
  "已整理入对应章节末尾的 Q&A": { zh: "已整理入对应章节末尾的 Q&A", en: "Organized into the section Q&A" },
  "已更新对应章节 Q&A 中的该条内容": { zh: "已更新对应章节 Q&A 中的该条内容", en: "Updated this entry in the section Q&A" },
  "该条 Q&A 已是最新": { zh: "该条 Q&A 已是最新", en: "This Q&A entry is already up to date" },
  "已整理 {count} 条评论到 Q&A": { zh: "已整理 {count} 条评论到 Q&A", en: "Organized {count} comments into Q&A" },
  "已同步 {count} 条评论到 Q&A": { zh: "已同步 {count} 条评论到 Q&A", en: "Synced {count} comments into Q&A" },
  "Q&A 内容已是最新，无需更新": { zh: "Q&A 内容已是最新，无需更新", en: "Q&A sections are already up to date" },
  "当前没有含回复的已归档评论可整理": { zh: "当前没有含回复的已归档评论可整理", en: "No archived comments with replies to organize" },
  "评论筛选": { zh: "评论筛选", en: "Filter comments" },
  "未归档": { zh: "未归档", en: "Unarchived" },
  "已归档": { zh: "已归档", en: "Archived" },
  "全部": { zh: "全部", en: "All" },
  "上下文模式": { zh: "上下文模式", en: "Context mode" },
  "含上下文": { zh: "含上下文", en: "With context" },
  "极简": { zh: "极简", en: "Minimal" },
  "附带精简局部上下文，适合直接问答": { zh: "附带精简局部上下文，适合直接问答", en: "Includes compact local context for direct answers" },
  "仅路径、行号与问题，极省 Token，适合 Agent 自读": { zh: "仅路径、行号与问题，极省 Token，适合 Agent 自读", en: "Path, line numbers and questions only for minimal tokens" },
  "打开 Blo 笔记后可在此管理划线评论": { zh: "打开 Blo 笔记后可在此管理划线评论", en: "Open a Blo note to view and manage inline comments" },
  "所有评论都已归档": { zh: "所有评论都已归档", en: "All comments are archived" },
  "选中正文文字后，点击工具栏评论图标或右键「添加评论」": { zh: "选中正文文字后，点击工具栏评论图标或右键「添加评论」", en: "Select text in the note, then click the comment button or choose Add comment from the context menu" },
  "新评论": { zh: "新评论", en: "New comment" },
  "写下评论…": { zh: "写下评论…", en: "Add a comment…" },
  "保存": { zh: "保存", en: "Save" },
  "编辑": { zh: "编辑", en: "Edit" },
  "删除": { zh: "删除", en: "Delete" },
  "确认删除": { zh: "确认删除", en: "Confirm" },
  "编辑评论": { zh: "编辑评论", en: "Edit comment" },
  "删除评论": { zh: "删除评论", en: "Delete comment" },
  "复制此条给 AI": { zh: "复制此条给 AI", en: "Copy this comment for AI" },
  "标记为已归档": { zh: "标记为已归档", en: "Mark as archived" },
  "标记为未归档": { zh: "标记为未归档", en: "Mark as unarchived" },
  "定位到正文": { zh: "定位到正文", en: "Jump to passage" },
  "原文已变更": { zh: "原文已变更", en: "Text changed" },
  "写入正文下方": { zh: "写入正文下方", en: "Insert below passage" },
  "写入 Q&A": { zh: "写入 Q&A", en: "Insert to Q&A" },
  "写入所属标题末尾的 Q&A 列表": { zh: "写入所属标题末尾的 Q&A 列表", en: "Insert into the Q&A section at the end of this heading" },
  "已写入所属标题末尾的 Q&A": { zh: "已写入所属标题末尾的 Q&A", en: "Inserted into the section Q&A" },
  "已写入正文下方": { zh: "已写入正文下方", en: "Inserted into note below passage" },
  "展开": { zh: "展开", en: "Expand" },
  "收起": { zh: "收起", en: "Collapse" },
  "导出包含评论": { zh: "导出包含评论", en: "Include comments" },
  "将 {count} 条评论以 Q&A 列表插入所属标题末尾（适用于 Markdown 与云文档富文本）": { zh: "将 {count} 条评论以 Q&A 列表插入所属标题末尾（适用于 Markdown 与云文档富文本）", en: "Insert {count} comments as Q&A lists at the end of each heading (for Markdown and rich text)" },
  "请先切换到编辑模式再写入正文": { zh: "请先切换到编辑模式再写入正文", en: "Switch to edit mode before inserting into the note" },
  "记录回复 / AI 解答": { zh: "记录回复 / AI 解答", en: "Add reply / AI answer" },
  "回复": { zh: "回复", en: "Reply" },
  "添加回复…": { zh: "添加回复…", en: "Add a reply…" },
  "保存回复": { zh: "保存回复", en: "Save reply" },
  "请先划选要评论的正文文字": { zh: "请先划选要评论的正文文字", en: "Select text in the note first to add a comment" },
  "所选区域暂无可评论的文字": { zh: "所选区域暂无可评论的文字", en: "No commentable text in the current selection" },
  "未找到该评论对应的正文位置": { zh: "未找到该评论对应的正文位置", en: "Could not locate the commented passage" },
  "当前笔记没有未归档的评论": { zh: "当前笔记没有未归档的评论", en: "No unarchived comments in this note" },
  "已复制该条评论给 AI": { zh: "已复制该条评论给 AI", en: "Comment copied for AI" },
  "已复制本页 {count} 条未归档评论给 AI": { zh: "已复制本页 {count} 条未归档评论给 AI", en: "Copied {count} unarchived comments on this page for AI" },
  "已复制 {count} 条未归档评论给 AI": { zh: "已复制 {count} 条未归档评论给 AI", en: "Copied {count} unarchived comments for AI" },
  "请逐条回答以下未归档的笔记疑问（按 #1、#2 编号对应回复）。不要通读整篇笔记，仅按给定本机路径与行号局部读取每条前后少量行作为上下文。": { zh: "请逐条回答以下未归档的笔记疑问（按 #1、#2 编号对应回复）。不要通读整篇笔记，仅按给定本机路径与行号局部读取每条前后少量行作为上下文。", en: "Answer each unarchived note question below by number (#1, #2, ...). Do not read the entire note; read only a few lines around each given line number if needed." },
  "请逐条回答以下未归档的笔记疑问（按 #1、#2 编号对应回复）。每条已附带精简上下文；仅当某条上下文不足以准确作答时，再按给定本机路径与行号局部读取前后少量行，不要通读整篇笔记。": { zh: "请逐条回答以下未归档的笔记疑问（按 #1、#2 编号对应回复）。每条已附带精简上下文；仅当某条上下文不足以准确作答时，再按给定本机路径与行号局部读取前后少量行，不要通读整篇笔记。", en: "Answer each unarchived note question below by number (#1, #2, ...). Compact local context is included; only read a few lines around the given line number in the local note when more context is needed—do not read the whole file." },
  "约 L{line}": { zh: "约 L{line}", en: "~L{line}" },
  "划线原文": { zh: "划线原文", en: "Highlighted text" },
  "局部上下文": { zh: "局部上下文", en: "Local context" },
  "疑问": { zh: "疑问", en: "Question" }
} as const
export type Language = 'zh' | 'en'
export type TranslationKey = keyof typeof translations.en
export function resolveLanguage(value:string):Language { return /^zh(?:[-_]|$)/i.test(value) ? 'zh' : 'en' }
export function getLanguage():Language {
  try { const value=getObsidianLanguage?.();if(value)return resolveLanguage(value) }catch {}
  return resolveLanguage(typeof navigator==='undefined'?'en':navigator.language)
}
export function t(key:TranslationKey,language:Language=getLanguage()):string { return translations[language][key] }
export function ui(key:keyof typeof uiMessages,params:Record<string,string|number>={},language:Language=getLanguage()):string {
  return uiMessages[key][language].replace(/\{(\w+)\}/g,(match,key)=>key in params?String(params[key]):match)
}
export function r(value:string):string {
  return Object.keys(translations.en).find(key=>translations.en[key as TranslationKey]===value||translations.zh[key as TranslationKey]===value)||''
}

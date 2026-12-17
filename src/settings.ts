import { normalizeEditingFolder } from './editing-scope'
import { Notice, PluginSettingTab, Setting, SettingGroup } from 'obsidian'
import type BloEditorPlugin from './main'
import { ui } from './wysimark/utils/translations'
import { DEFAULT_TEXT_COLOR } from './wysimark/marks-plugin/methods/text-color'
import { DEFAULT_HIGHLIGHT_COLOR } from './wysimark/marks-plugin/methods/highlight-color'
import { applyRecommendedAttachmentSettings, attachmentSettingsMatch, nativeAttachmentSettings } from './attachments'
import { memoPanelStatus } from './memo-panel'
import { AiSkillPromptModal, copyAiSkillPrompt } from './ai-skill-modal'

export type EditorSettings = {
  preferRichEditing: boolean
  defaultTextColor: string | null
  defaultHighlightColor: string
  richEditingFolder: string
  restrictExistingBloTabs: boolean
  excludeExternalMarkdown: boolean
  /** Recommended: managed attachment dedup & deferred cleanup; native: follow Obsidian only. */
  attachmentMode: 'recommended' | 'native'
  enableImageViewer: boolean
  enableDrawings: boolean
  enableMemoPanel: boolean
  /** Integrations the user turned off on purpose; detection leaves them off. */
  integrationOptOut: string[]
  tableDefaults: { headerRow: boolean; headerColumn: boolean }
  showListGuides: boolean
  blockSelectShortcut: boolean
  nativeShortcutMigrationVersion?: number
}

export const DEFAULT_SETTINGS: EditorSettings = {
  preferRichEditing: true,
  defaultTextColor: DEFAULT_TEXT_COLOR,
  defaultHighlightColor: DEFAULT_HIGHLIGHT_COLOR,
  richEditingFolder: '',
  restrictExistingBloTabs: false,
  excludeExternalMarkdown: true,
  attachmentMode: 'recommended',
  enableImageViewer: false,
  enableDrawings: false,
  enableMemoPanel: false,
  integrationOptOut: [],
  tableDefaults: { headerRow: true, headerColumn: false },
  showListGuides: true,
  blockSelectShortcut: true,
}

export class BloSettingsTab extends PluginSettingTab {
  constructor(private readonly editorPlugin: BloEditorPlugin) {
    super(editorPlugin.app, editorPlugin)
  }

  display() {
    const plugin = this.editorPlugin
    this.containerEl.empty()
    this.containerEl.addClass('blo-settings')
    const project = new Setting(this.containerEl)
      .setClass('blo-settings-centered-control')
      .setName(ui('项目主页'))
      .setDesc(ui('查看源码、版本更新与反馈问题。'))
    project.controlEl.createEl('a', {
      text: 'GitHub', href: 'https://github.com/OrlandoHsu29/obsidian-blo-editor', cls: 'external-link',
      attr: { target: '_blank', rel: 'noopener noreferrer' },
    })
    // A dependency enabled during this session should show up as already on.
    void plugin.enableDetectedIntegrations().then(changed => {
      if (changed && this.containerEl.isConnected) this.display()
    })
    const group = (title: string): HTMLElement => {
      if (typeof SettingGroup === 'function') {
        return new SettingGroup(this.containerEl).setHeading(title).listEl
      }
      new Setting(this.containerEl).setName(title).setHeading()
      return this.containerEl.createDiv()
    }
    const editorGroup = group(ui('编辑器'))
    const scopeGroup = group(ui('编辑范围'))
    const attachmentGroup = group(ui('附件'))
    const integrationGroup = group(ui('扩展功能'))
    const aiGroup = group(ui('AI 协作'))
    new Setting(aiGroup)
      .setName(ui('AI 默认写作格式'))
      .setClass('blo-ai-skill-setting')
      .setDesc(ui('在当前编辑范围生成 AGENTS.md，让支持目录规则的 AI 默认按 Blo 格式写笔记。已有文件仅更新 Blo 规则段。'))
      .addButton(button => button.setButtonText(ui('生成 AGENTS.md')).onClick(async () => {
        button.setDisabled(true)
        try {
          const path = await plugin.generateAiDirectoryRules()
          new Notice(ui('AI 写作规则已生成：{path}', { path }))
        } catch (error) {
          console.error('Blo Editor: could not generate AI directory rules', error)
          new Notice(ui('无法更新 AI 目录规则，请检查编辑范围是否存在及 AGENTS.md 是否可写、规则标记是否完整。'))
        } finally { button.setDisabled(false) }
      }))
    new Setting(aiGroup)
      .setName(ui('安装 Blo Editor Skill'))
      .setClass('blo-ai-skill-setting')
      .setDesc(ui('让 AI 学会 Blo 的块结构、样式与画板格式。复制提示词给 AI，即可安装或更新 Skill。'))
      .addButton(button => button.setButtonText(ui('查看提示词')).onClick(() => new AiSkillPromptModal(plugin).open()))
      .addButton(button => button.setButtonText(ui('复制安装提示词')).onClick(async () => {
        button.setDisabled(true)
        try {
          await copyAiSkillPrompt(plugin)
        } catch (error) {
          console.error('Blo Editor: could not copy AI skill prompt', error)
          new Notice(ui('无法准备或复制 Skill，请重试；也可选中预览中的提示词手动复制。'))
        } finally { button.setDisabled(false) }
      }))
    new Setting(aiGroup)
      .setName(ui('AI 引用'))
      .setDesc(ui('选中文字后，通过右键菜单或快捷键「复制为 AI 引用」。复制内容包含 Markdown 文段、笔记的本机路径和引用位置。可在 Obsidian 的「快捷键」设置中更改此快捷键。'))
    new Setting(editorGroup)
      .setName(ui('默认使用富文本编辑器'))
      .setDesc(ui('Markdown 笔记默认使用富文本编辑；阅读视图不受影响。'))
      .addToggle(toggle => toggle
        .setValue(plugin.settings.preferRichEditing)
        .onChange(async value => {
          plugin.settings.preferRichEditing = value
          await plugin.saveData(plugin.settings)
        }))
    new Setting(editorGroup)
      .setName(ui('正文列表层级竖线'))
      .setDesc(ui('显示正文列表父子层级的竖线；标题列表不显示竖线。修改后立即生效。'))
      .addToggle(toggle => toggle.setValue(plugin.settings.showListGuides).onChange(async value => {
        plugin.setListGuidesVisible(value)
        await plugin.saveData(plugin.settings)
      }))
    new Setting(editorGroup)
      .setName(ui('Ctrl/Cmd+A 分级选择'))
      .setDesc(ui('首次按 Ctrl/Cmd+A 仅选当前块内容，保留块样式；再按选中全文。关闭后直接选中全文，修改后立即生效。'))
      .addToggle(toggle => toggle.setValue(plugin.settings.blockSelectShortcut).onChange(async value => {
        plugin.settings.blockSelectShortcut = value
        await plugin.saveData(plugin.settings)
      }))
    new Setting(editorGroup)
      .setName(ui('编辑器快捷键'))
      .setClass('blo-settings-centered-control')
      .setDesc(ui('在 Obsidian 快捷键设置中搜索 Blo Editor，可单独修改本编辑器的格式、列表、缩进等快捷键；与原生编辑器命令分开，修改后立即生效。'))
      .addButton(button => button.setButtonText(ui('配置快捷键')).onClick(() => {
        const setting = (this.app as any).setting
        setting.open()
        setting.openTabById('hotkeys')
        setting.activeTab?.setQuery('Blo Editor')
      }))
    for (const [feature, key, name, description] of [
      ['imageViewer', 'enableImageViewer', '启用图片查看器', '依赖 Image Toolkit；已启用时自动开启，未安装时会自动安装并启用。支持图片放大查看，已适配工具栏图标与主题样式。'],
      ['drawings', 'enableDrawings', '启用画板', '依赖 Excalidraw；已启用时自动开启，未安装时会自动安装并启用。支持内嵌预览、缩放及放大绘制。'],
    ] as const) {
      new Setting(integrationGroup).setName(ui(name)).setDesc(ui(description)).addToggle(toggle => toggle
        .setValue(plugin.settings[key]).onChange(async value => {
          toggle.setDisabled(true)
          try { toggle.setValue(await plugin.setOptionalIntegration(feature, value)) }
          finally { toggle.setDisabled(false) }
        }))
    }
    const memoStatus = memoPanelStatus(plugin.app)
    const memoDescription = {
      unsupported: 'Glimmer Memo 仅支持桌面端',
      missing: '依赖 Glimmer Memo，尚未安装。开启后可查看 GitHub 安装指引。',
      disabled: 'Glimmer Memo 已安装但尚未启用。开启后可启用插件并接入 Blo。',
      enabled: 'Glimmer Memo 已启用。速记笔记使用 Blo 编辑，隐藏重复标题、使用紧凑工具栏，并在面板隐藏前保存。',
    } as const
    new Setting(integrationGroup).setName(ui('启用速记面板')).setDesc(ui(memoDescription[memoStatus]))
      .addToggle(toggle => toggle.setValue(memoStatus === 'enabled' && plugin.settings.enableMemoPanel)
        .setDisabled(memoStatus === 'unsupported').onChange(async value => {
          toggle.setDisabled(true)
          try { await plugin.setOptionalIntegration('memoPanel', value) }
          finally { this.display() }
        }))
    new Setting(scopeGroup)
      .setName(ui('编辑范围'))
      .setDesc(ui('控制哪些笔记自动使用 Blo；留空应用于整个库。'))
      .addText(text => text
        .setValue(plugin.settings.richEditingFolder)
        .onChange(async value => {
          plugin.settings.richEditingFolder = normalizeEditingFolder(value)
          await plugin.saveData(plugin.settings)
          await plugin.enforceEditingScope(undefined, true)
        }))
    new Setting(scopeGroup)
      .setName(ui('已有 Blo Editor 格式的笔记仍用 Blo Editor 打开'))
      .setDesc(ui('默认开启：已有或恢复的 Blo Editor 标签页仍使用 Blo Editor，不受编辑范围限制。关闭后，范围外的笔记会保存并切回原生编辑器。'))
      .addToggle(toggle => toggle
        .setValue(!plugin.settings.restrictExistingBloTabs)
        .onChange(async value => {
          plugin.settings.restrictExistingBloTabs = !value
          await plugin.saveData(plugin.settings)
          await plugin.enforceEditingScope(undefined, true)
        }))
    new Setting(scopeGroup)
      .setName(ui('打开外部 Markdown 时不使用 Blo Editor'))
      .setDesc(ui('默认开启：在 Obsidian 中打开笔记库外的 Markdown 文件时，保持使用原生编辑器；关闭后按当前编辑范围与默认编辑器规则打开。'))
      .addToggle(toggle => toggle
        .setValue(plugin.settings.excludeExternalMarkdown)
        .onChange(async value => {
          plugin.settings.excludeExternalMarkdown = value
          await plugin.saveData(plugin.settings)
          await plugin.enforceEditingScope(undefined, true)
        }))
    const nativeState = nativeAttachmentSettings(plugin.app)
    const settingsMatch = attachmentSettingsMatch(plugin.app)
    const recommended = plugin.settings.attachmentMode !== 'native'
    const trashLabel = nativeState.trash === 'system' ? ui('系统回收站')
      : nativeState.trash === 'obsidian' ? ui('Obsidian 回收站')
        : nativeState.trash === 'none' ? ui('永久删除') : nativeState.trash
    new Setting(attachmentGroup)
      .setClass('blo-settings-centered-control')
      .setName(ui('附件管理模式'))
      .setDesc(ui('自动管理会为图片、音视频、PDF 和画板自动去重，并延迟清理 Obsidian 附件目录内无任何引用的孤儿附件（笔记打开期间永不删盘，关闭后保留 10 分钟剪切保护窗口，到期后按 Obsidian 删除设置移入回收站）。Obsidian 原生模式不自动清理。'))
      .addDropdown(dropdown => dropdown
        .addOption('recommended', ui('自动管理'))
        .addOption('native', ui('Obsidian 原生'))
        .setValue(plugin.settings.attachmentMode)
        .onChange(async value => {
          plugin.settings.attachmentMode = value === 'native' ? 'native' : 'recommended'
          await plugin.saveData(plugin.settings)
          this.display()
        }))
    const status = new Setting(attachmentGroup)
      .setClass('blo-settings-centered-control')
      .setName(ui('当前 Obsidian 设置'))
      .setDesc(ui('附件位置：{folder}；删除文件：{trash}。', { folder: nativeState.folder || '/', trash: trashLabel }))
    if (recommended && !settingsMatch) {
      status.descEl.createDiv({ cls: 'blo-attachment-warning',
        text: ui('建议将 Obsidian 附件位置设为独立文件夹（如“附件”），删除方式设为“系统回收站”，以便误删后可从系统回收站找回。') })
      status.addButton(button => button.setButtonText(ui('应用推荐设置')).onClick(() => {
        applyRecommendedAttachmentSettings(plugin.app)
        plugin.settings.attachmentMode = 'recommended'
        void plugin.saveData(plugin.settings).then(() => this.display())
      }))
    } else if (!recommended) {
      status.descEl.createDiv({ cls: 'blo-attachment-warning',
        text: ui('已选择原生模式：插件不会自动清理未引用附件。') })
    }
  }
}

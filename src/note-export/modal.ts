import { ButtonComponent, Modal, Notice, Setting, TFile, setIcon } from 'obsidian'
import type { BloView } from '../BloView'
import { findOrganizedQaBlock, mergeCommentsIntoDocument } from '../comments/qa-builder'
import { getEditorComments } from '../comments/store'
import { PdfExportModal } from '../pdf-export'
import { ui } from '../wysimark/utils/translations'
import { exportContent } from './content'
import { htmlDocument, richContent } from './rich-content'

export class NoteExportModal extends Modal {
  private readonly file: TFile | null
  private busy = false
  private closed = false
  private transferred = false
  private includeComments = false
  private buttons: ButtonComponent[] = []
  constructor(private view: BloView, private afterClose?: () => void) {
    super(view.app)
    this.file = view.currentFile
  }
  onOpen() {
    this.closed = false
    this.modalEl.addClass('blo-note-export-modal')
    this.titleEl.setText(ui('导出笔记'))
    const comments = this.view.editor ? getEditorComments(this.view.editor) : []
    const unorganizedCount = this.view.editor
      ? comments.filter(c => !findOrganizedQaBlock(this.view.editor!, c)).length
      : 0
    if (unorganizedCount > 0) {
      const option = new Setting(this.contentEl)
        .setName(ui('导出包含评论'))
        .setDesc(ui('将 {count} 条尚未整理的评论以 Q&A 列表插入所属标题末尾（适用于 Markdown 与云文档富文本）', { count: unorganizedCount }))
        .addToggle(toggle => toggle
          .setValue(this.includeComments)
          .onChange(value => { this.includeComments = value }))
      option.settingEl.addClass('blo-export-comment-option')
    }
    const grid = this.contentEl.createDiv({ cls: 'blo-export-cards' })
    const card = (icon: string, title: string, description: string) => {
      const element = grid.createDiv({ cls: 'blo-export-card' })
      const main = element.createDiv({ cls: 'blo-export-card-main' })
      setIcon(main.createDiv({ cls: 'blo-export-card-icon' }), icon)
      const details = main.createDiv({ cls: 'blo-export-card-details' })
      details.createEl('h3', { text: title })
      details.createEl('p', { cls: 'blo-export-card-description', text: description })
      return element.createDiv({ cls: 'blo-export-card-actions' })
    }
    const button = (host: HTMLElement, label: string, action: () => Promise<void>, cta = false) => {
      const control = new ButtonComponent(host).setButtonText(label).onClick(() => { void this.run(action) })
      if (cta) control.setCta()
      this.buttons.push(control)
    }
    const markdown = card('file-code', ui('原生 Markdown'), ui('适用 Typora、Obsidian，导出通用语法及图片，移除 Blo 私有格式。'))
    button(markdown, ui('导出 Markdown'), () => this.exportMarkdown(), true)
    const cloud = card('clipboard-copy', ui('云文档富文本'), ui('可直接粘贴到语雀、飞书、Notion，保留父子块缩进、颜色和表格等样式。'))
    button(cloud, ui('复制全文'), async () => {
      const content = await richContent(this.view, this.file!, this.exportNodes())
      if (this.closed) return
      this.assertCurrent()
      require('electron').clipboard.write(content)
      new Notice(ui('已复制全文，可粘贴到云文档'))
    }, true)
    const html = card('file-code-2', 'HTML', ui('浏览器直接打开，保留富文本与表格，图片内嵌。'))
    button(html, ui('导出 HTML'), () => this.exportHtml(), true)
    const pdf = card('file-text', 'PDF', ui('保留阅读排版，适合分享和打印，可设置纸张、页边距及页码。'))
    button(pdf, ui('导出 PDF'), async () => {
      this.assertCurrent()
      this.transferred = true
      const modal = new PdfExportModal(this.view, () => this.finish())
      this.close()
      try { modal.open() } catch (error) { this.finish(); throw error }
    }, true)
  }
  private assertCurrent() {
    if (!this.file || this.view.currentFile !== this.file) throw new Error(ui('笔记已切换，请重新导出'))
    if (!this.view.editor) throw new Error(ui('编辑器尚未就绪，请稍后重试'))
  }
  private async run(action: () => Promise<void>) {
    if (this.busy || this.closed) return
    this.busy = true; this.buttons.forEach(button => button.setDisabled(true))
    try { this.assertCurrent(); await action() }
    catch (error) {
      const message = String(error instanceof Error ? error.message : error).replace(/data:[^\s'"]+/gi, '[embedded content]').slice(0, 300)
      new Notice(ui('笔记导出失败：') + message)
    } finally { this.busy = false; this.buttons.forEach(button => button.setDisabled(false)) }
  }
  private async destination(title: string, extension: string, name: string) {
    const remote = require('electron').remote
    const result = await remote.dialog.showSaveDialog(remote.getCurrentWindow(), {
      title, defaultPath: this.file!.basename + '.' + extension,
      filters: [{ name, extensions: [extension] }],
    })
    if (result.canceled || !result.filePath || this.closed) return
    this.assertCurrent()
    const nodeRequire = require
    const path = nodeRequire('node:path') as typeof import('node:path')
    const fs = nodeRequire('node:fs/promises') as typeof import('node:fs/promises')
    const basePath = (this.app.vault.adapter as { basePath?: string }).basePath
    if (basePath) {
      const source = path.resolve(basePath, this.file!.path)
      const target = path.resolve(result.filePath)
      const normalize = (value: string) => process.platform === 'win32' ? value.toLowerCase() : value
      let same = normalize(source) === normalize(target)
      if (!same) {
        try {
          const [a, b] = await Promise.all([fs.stat(source), fs.stat(target)])
          same = a.dev === b.dev && a.ino === b.ino
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
      }
      if (same) throw new Error(ui('不能覆盖原笔记，请选择其他文件名'))
    }
    if (this.closed) return
    this.assertCurrent()
    return result.filePath as string
  }
  private exportNodes() {
    const editor = this.view.editor!
    if (!this.includeComments) return editor.children
    const comments = getEditorComments(editor)
    return comments.length ? mergeCommentsIntoDocument(editor, comments, this.file?.basename) : editor.children
  }
  private async exportMarkdown() {
    const destination = await this.destination(ui('导出笔记'), 'md', 'Markdown')
    if (!destination) return
    const nodeRequire = require
    const path = nodeRequire('node:path') as typeof import('node:path')
    const content = await exportContent(this.view, this.file!, this.exportNodes(), destination)
    if (this.closed) return
    this.assertCurrent()
    const fs = nodeRequire('node:fs/promises') as typeof import('node:fs/promises')
    if (content.images.length) {
      const folder = path.join(path.dirname(destination), content.assetFolder)
      await fs.mkdir(folder, {recursive: true})
      for (const image of content.images) await fs.writeFile(path.join(folder, image.name), new Uint8Array(image.data))
    }
    await fs.writeFile(destination, content.markdown, 'utf8')
    new Notice(ui('Markdown 已导出'))
  }
  private async exportHtml() {
    const destination = await this.destination(ui('导出 HTML'), 'html', 'HTML')
    if (!destination) return
    const nodeRequire = require
    const html = await htmlDocument(this.view, this.file!, this.view.editor!.children)
    if (this.closed) return
    this.assertCurrent()
    const fs = nodeRequire('node:fs/promises') as typeof import('node:fs/promises')
    await fs.writeFile(destination, html, 'utf8')
    new Notice(ui('HTML 已导出'))
  }
  private finish() { const callback = this.afterClose; this.afterClose = undefined; callback?.() }
  onClose() {
    this.closed = true; this.contentEl.empty(); this.buttons = []
    if (!this.transferred) this.finish()
  }
}

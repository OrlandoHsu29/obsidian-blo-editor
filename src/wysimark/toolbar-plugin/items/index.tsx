import { MenuItemData } from '../../shared-overlays'
import { t, ui } from '../../utils/translations'
import { Drawing, Formula, FormulaBlock, FormulaInline } from '../icons'
import { canInsertBlockMath, canInsertMath } from '../../math-plugin'
import { compactBlockItems } from './block-items'
import { dialogItems } from './dialogItems'
import { expandedMarkItems } from './mark-items'
import { listItems } from './list-items'
import { headingPrefixItem } from './heading-items'
import { expandedQuoteItems } from './quote-items'
import { blockIndentItems, clearStyleItem, historyItems, utilityItems } from './utility-items'

// Keep these tools visible longer when resizing, and show them by default in quick memo.
const primaryToolbarButtons = new Set(['paragraph-style', 'heading-prefix', 'clear-formatting', 'undo', 'redo', 'text-color', 'highlight', 'outdent', 'indent', 'inline-math', 'table', 'link', 'attachment'])

function pick(items:MenuItemData[],title:string):Exclude<MenuItemData,'divider'> {
  const item=items.find(item=>item!=='divider'&&item.title===title)
  if(!item||item==='divider')throw new Error('Missing toolbar item: '+title)
  return item
}
type ToolbarEntry = { id: string; item: Exclude<MenuItemData, 'divider'> }
function entry(id: string, item: MenuItemData): ToolbarEntry {
  if (item === 'divider') throw new Error('Toolbar entry must be a button');
  return { id, item };
}
/** Stable IDs identify compact-window tools independently of language. */
export const toolbarGroups: ToolbarEntry[][] = [
  [entry('paragraph-style',pick(compactBlockItems,t('paragraphStyle'))),
    entry('heading-prefix',headingPrefixItem),
    entry('clear-formatting',clearStyleItem)],
  [entry('undo',historyItems[0]),entry('redo',historyItems[1])],
  [entry('text-color',expandedMarkItems[0]),entry('highlight',pick(expandedMarkItems,ui('高亮'))),entry('bold',pick(expandedMarkItems,t('bold'))),
    entry('italic',pick(expandedMarkItems,t('italic'))),entry('underline',pick(expandedMarkItems,t('underline'))),
    entry('strike',pick(expandedMarkItems,t('strike'))),
    entry('numbered-list',pick(listItems,t('numberedList'))),entry('bullet-list',pick(listItems,t('bulletList'))),
    entry('check-list',pick(listItems,t('checkList'))),
    entry('quote',pick(expandedQuoteItems,t('quote'))),entry('code-block',pick(expandedQuoteItems,t('codeBlock'))),
    entry('inline-math', { title: ui('LaTeX 公式'), icon: Formula, more: true, disabled: editor => !canInsertMath(editor), children: [
      { title: ui('行内公式'), icon: FormulaInline, hotkey: 'mod+shift+m', focusEditor: false, disabled: editor => !canInsertMath(editor), action: editor => { editor.math.insertInline(true) } },
      { title: ui('行间公式'), icon: FormulaBlock, hotkey: 'mod+alt+m', focusEditor: false, disabled: editor => !canInsertBlockMath(editor), action: editor => { editor.math.insertBlock() } },
    ] }),
    entry('horizontal-rule',pick(dialogItems,t('horizontalRule')))],
  [entry('outdent',blockIndentItems[0]),entry('indent',blockIndentItems[1])],
  [entry('table',pick(dialogItems,t('insertTable'))),
    entry('link',pick(dialogItems,t('insertLink'))),
    entry('attachment',pick(dialogItems,t('insertAttachment'))),
    entry('drawing',{ title: ui('插入画板'), icon: Drawing, show: editor => editor.wysimark.integrationPreferences?.getSnapshot().drawings ?? true, action: editor => { void editor.wysimark.insertDrawing?.() } })],
  [entry('add-comment',utilityItems[0]),entry('find-replace',utilityItems[1])],
];
export function visibleToolbarItems(show: (item: ToolbarEntry['item']) => boolean = () => true, fixedOnly = false): MenuItemData[] {
  const result: MenuItemData[] = [];
  for (const group of toolbarGroups) {
    const visible = group.filter(entry => (!fixedOnly || primaryToolbarButtons.has(entry.id)) && show(entry.item));
    if (!visible.length) continue;
    if (result.length) result.push('divider');
    result.push(...visible.map(entry => entry.item));
  }
  return result;
}
export function toolbarItemLayout(show: (item: ToolbarEntry['item']) => boolean, compact = false) {
  const all = visibleToolbarItems(show);
  const primary = visibleToolbarItems(show, true), primaryItems = new Set(primary);
  const secondary: MenuItemData[] = [];
  for (const item of all) {
    if (item === 'divider') {
      if (secondary.length && secondary[secondary.length - 1] !== 'divider') secondary.push(item);
    } else if (!primaryItems.has(item)) secondary.push(item);
  }
  while (secondary[secondary.length - 1] === 'divider') secondary.pop();
  const items = compact ? secondary.length ? [...primary, ...(primary.length ? ['divider' as const] : []), ...secondary] : primary : all;
  const buttons = items.flatMap((item, index) => item === 'divider' ? [] : [index]).reverse();
  const collapseOrder = [...buttons.filter(index => !primaryItems.has(items[index])),
    ...buttons.filter(index => primaryItems.has(items[index]))];
  return { items, primaryCount: compact ? primary.length : items.length, collapseOrder };
}
export const items = visibleToolbarItems();
// Preserve upstream exports without maintaining different button orders.
export const largeItems=items,mediumItems=items,smallItems=items,initialItems=items
export const itemSets=[items]

import { ui } from "../../utils/translations"
import { MenuItemData } from '../../shared-overlays'
import { clearFormatting } from '../../marks-plugin/methods/clear-formatting'
import * as Icon from '../icons'
import { HistoryEditor } from 'slate-history'
import { Editor, Range } from 'slate'
import { blockDepth, canIndentBlock, currentRootBlock, indentCurrentBlock, indentSelectedBlocks, selectedRootBlocks } from '../../../blocks/model'
function selectedDepths(editor:Editor) {
  const nodes=selectedRootBlocks(editor).map(({node})=>node)
  return nodes.some(node=>!canIndentBlock(node))?[]:nodes.map(blockDepth)
}
function indentActions(delta:1|-1):Exclude<MenuItemData,'divider'>[] {
  const icon=delta===1?Icon.IncreaseDepth:Icon.DecreaseDepth
  const hotkey=delta===1?'tab':'shift+tab'
  return [
    {title:ui(delta===1?'缩进（包含子项）':'回退（包含子项）'),icon,hotkey,
      disabled:editor=>{const depths=selectedDepths(editor);return editor.wysimark.readOnly||!depths.length||(delta===1?depths.some(depth=>depth>=32):!depths.some(depth=>depth>0))},
      action:editor=>{indentSelectedBlocks(editor,delta)}},
    {title:ui(delta===1?'仅缩进当前块':'仅回退当前块'),icon:delta===1?Icon.IncreaseBlockDepth:Icon.DecreaseBlockDepth,hotkey:delta===1?'mod+]':'mod+[',
      disabled:editor=>{const current=currentRootBlock(editor);return editor.wysimark.readOnly||!current||!canIndentBlock(current.node)||(delta===1?blockDepth(current.node)>=32:blockDepth(current.node)===0)},
      action:editor=>{indentCurrentBlock(editor,delta)}},
  ]
}
const increaseIndentActions=indentActions(1)
const decreaseIndentActions=indentActions(-1)
const allIndentActions=[...increaseIndentActions,...decreaseIndentActions]
export const blockIndentItem:Exclude<MenuItemData,'divider'>={
  title:ui('缩进'),icon:Icon.IncreaseDepth,more:true,
  children:[...increaseIndentActions,'divider',...decreaseIndentActions],
  disabled:editor=>allIndentActions.every(item=>item.disabled?.(editor)),
}
export const clearStyleItem:MenuItemData={title:ui("清除格式"),icon:Icon.ClearFormatting,action:editor=>clearFormatting(editor)}
export const historyItems:MenuItemData[]=[
  {title:ui('撤销'),icon:Icon.Undo,hotkey:'mod+z',disabled:editor=>!HistoryEditor.isHistoryEditor(editor)||!editor.history.undos.length,action:editor=>{if(HistoryEditor.isHistoryEditor(editor)&&editor.history.undos.length)editor.undo()}},
  {title:ui('重做'),icon:Icon.Redo,hotkey:'mod+shift+z',disabled:editor=>!HistoryEditor.isHistoryEditor(editor)||!editor.history.redos.length,action:editor=>{if(HistoryEditor.isHistoryEditor(editor)&&editor.history.redos.length)editor.redo()}},
]
export const utilityItems:MenuItemData[]=[
  {title:ui("添加评论"),icon:Icon.Comment,hotkey:'mod+alt+n',focusEditor:false,
    disabled:editor=>!!editor.wysimark.readOnly||!editor.selection||Range.isCollapsed(editor.selection),
    action:editor=>editor.wysimark.startComment?.()},
  {title:ui("查找／替换"),icon:Icon.FindReplace,hotkey:'mod+f',focusEditor:false,action:editor=>editor.wysimark.openSearch?.(false)},
]

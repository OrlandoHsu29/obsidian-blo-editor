const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const Module = require('node:module');
const { createEditor, Editor, Node, Transforms } = require('slate');
const { withHistory } = require('slate-history');

const loaded = new Module('comments-suite.cjs');
loaded.require = id => (id === 'obsidian' ? { getLanguage: () => 'zh' } : require(id));
loaded._compile(
  buildSync({
    stdin: {
      contents: `
        export * from './src/comments/codec';
        export * from './src/comments/anchor';
        export * from './src/comments/store';
        export * from './src/comments/ai-export';
        export * from './src/comments/qa-builder';
        export { portableDocument, portableMarkdown } from './src/note-export/portable-document';
        export { parse, serialize } from './src/wysimark/convert';
        export { selectBlockContents, deleteWholeBlockSelection } from './src/blocks/selection';
        export { handleLinkKey } from './src/wysimark/anchor-plugin/link-keyboard';
      `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['obsidian', 'slate', 'slate-history'],
    write: false,
  }).outputFiles[0].text,
  'comments-suite.cjs',
);

const {
  extractCommentsFromMarkdown,
  appendCommentsToMarkdown,
  captureCommentDraft,
  resolveCommentInEditor,
  buildResolvedCommentMap,
  findOrganizedQaBlock,
  insertCommentIntoQa,
  insertCommentsIntoQa,
  convertReplyMarkdownToQaChildren,
  mergeCommentsIntoDocument,
  portableDocument,
  portableMarkdown,
  getEditorComments,
  setEditorComments,
  setEditorCommentsPersistHandler,
  subscribeEditorComments,
  syncQaBlockPresence,
  addEditorComment,
  updateEditorComment,
  buildCommentsAiPrompt,
  parse,
  serialize,
  selectBlockContents,
  deleteWholeBlockSelection,
  handleLinkKey,
} = loaded.exports;

function makeEditor(children) {
  const editor = withHistory(createEditor());
  editor.wysimark = { readOnly: false };
  editor.isInline = n => n.type === 'inline-code' || n.type === 'math-inline' || n.type === 'anchor';
  editor.isVoid = n => n.type === 'math-inline' || n.type === 'math-block';
  editor.children = children;
  editor.getMarkdown = () => serialize(editor.children);
  return editor;
}

test('comment footer round-trips UTF-8 JSON, escapes --, ignores code fences, and leaves empty notes clean', () => {
  const body = '# 标题\n\n第一段包含关键概念 ^blo-abc123\n\n```markdown\n<!-- blo-comments:v1\n{"v":1,"items":[]}\n-->\n```\n';
  assert.equal(appendCommentsToMarkdown(body, []), body);
  assert.deepEqual(extractCommentsFromMarkdown(body), { body, comments: [] });

  const comments = [
    {
      id: 'c-1',
      block: 'blo-abc123',
      quote: '关键概念',
      pre: '包含',
      body: '为什么这里需要 -- 注释保护？',
      resolved: false,
      replies: [{ id: 'r-1', body: '已解答 -- 验证通过' }],
    },
  ];
  const saved = appendCommentsToMarkdown(body, comments);
  const footerStart = saved.lastIndexOf('<!-- blo-comments:v1');
  const payload = saved.slice(footerStart + '<!-- blo-comments:v1'.length, saved.lastIndexOf('-->')).trim();
  assert.ok(footerStart >= 0);
  assert.ok(!payload.includes('--'));
  const parsed = extractCommentsFromMarkdown(saved);
  assert.equal(parsed.body, body);
  assert.equal(parsed.comments.length, 1);
  assert.equal(parsed.comments[0].line, 3);
  assert.equal(parsed.comments[0].body, '为什么这里需要 -- 注释保护？');
  assert.equal(parsed.comments[0].replies[0].body, '已解答 -- 验证通过');
  // parse() strips trailing blo-comments:v1 so it never renders as an html-block.
  const nodes = parse(saved);
  assert.equal(nodes.some(n => n.type === 'html-block'), false);
});

test('disambiguates repeated quotes with pre/suf and supports inline code + inline math + table cells', () => {
  const editor = makeEditor([
    {
      type: 'paragraph',
      children: [
        { text: '重复词 前面用 ' },
        { type: 'inline-code', children: [{ text: 'ILIM' }] },
        { text: ' 公式 ' },
        { type: 'math-inline', latex: 'R_{ILIM}=1.1k', children: [{ text: '' }] },
        { text: ' 以及 重复词 结束' },
      ],
    },
    {
      type: 'table',
      headerRow: true,
      columns: [{ align: 'left' }, { align: 'left' }],
      children: [
        {
          type: 'table-row',
          children: [
            { type: 'table-cell', x: 0, y: 0, children: [{ type: 'table-content', children: [{ text: '芯片' }] }] },
            { type: 'table-cell', x: 1, y: 0, children: [{ type: 'table-content', children: [{ text: '说明' }] }] },
          ],
        },
        {
          type: 'table-row',
          children: [
            { type: 'table-cell', x: 0, y: 1, children: [{ type: 'table-content', children: [{ text: 'BQ24074' }] }] },
            {
              type: 'table-cell',
              x: 1,
              y: 1,
              children: [
                {
                  type: 'table-content',
                  children: [
                    { text: '支持 ' },
                    { type: 'inline-code', children: [{ text: 'Power Path' }] },
                    { text: ' 动态管理' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ]);

  // 1) Span across inline-code and inline-math
  const mixedDraft = captureCommentDraft(editor, {
    anchor: { path: [0, 1, 0], offset: 0 },
    focus: { path: [0, 4], offset: 3 },
  });
  assert.ok(mixedDraft);
  assert.ok(mixedDraft.block);
  assert.equal(mixedDraft.quote, 'ILIM 公式 R_{ILIM}=1.1k 以及');

  // 2) Second occurrence of '重复词'
  const secondDup = captureCommentDraft(editor, {
    anchor: { path: [0, 4], offset: 4 },
    focus: { path: [0, 4], offset: 7 },
  });
  assert.equal(secondDup.quote, '重复词');
  assert.ok(secondDup.pre.endsWith('以及 '));

  // 3) Table cell with inline-code
  const cellDraft = captureCommentDraft(editor, {
    anchor: { path: [1, 1, 1, 0, 1, 0], offset: 0 },
    focus: { path: [1, 1, 1, 0, 2], offset: 5 },
  });
  assert.deepEqual(cellDraft.cell, [1, 1]);
  assert.equal(cellDraft.quote, 'Power Path 动态管理');

  const c1 = addEditorComment(editor, mixedDraft, '这里的公式和引脚是什么关系？');
  const c2 = addEditorComment(editor, secondDup, '确认第二次出现');
  const c3 = addEditorComment(editor, cellDraft, 'Power Path 切换延迟多少？');

  const map = buildResolvedCommentMap(editor, [c1, c2, c3], null);
  const r1 = map.resolved.get(c1.id);
  const r2 = map.resolved.get(c2.id);
  const r3 = map.resolved.get(c3.id);
  assert.equal(r1.mathPaths.length, 1);
  assert.deepEqual(r1.mathPaths[0], [0, 3]);
  assert.equal(map.byMath.size, 1);
  assert.equal(r2.range.anchor.path[1], 4);
  assert.equal(r3.range.anchor.path[1], 1);
  assert.equal(r3.range.anchor.path[2], 1);

  // Resolved comments continue rendering their body underline/highlight even when not active.
  updateEditorComment(editor, c1.id, { resolved: true });
  const afterResolve = buildResolvedCommentMap(editor, [{ ...c1, resolved: true }, c2, c3], null);
  assert.equal(afterResolve.byMath.size, 1);
  assert.equal(afterResolve.byBlock.get(editor.children[0]).length, 2);
  const activeResolved = buildResolvedCommentMap(editor, [{ ...c1, resolved: true }, c2, c3], c1.id);
  assert.equal(activeResolved.byMath.size, 1);
  assert.equal(activeResolved.byMath.get(editor.children[0].children[3]).active, true);
});

test('AI batch export filters out resolved items, slices table context, and supports standard/minimal modes', () => {
  const editor = makeEditor([
    { type: 'heading', level: 2, children: [{ text: '模块四：核心稳压' }] },
    { type: 'paragraph', __blockId: 'blo-p1', children: [{ text: 'AMS1117 压差高达 1.1V 导致掉压。' }] },
    {
      type: 'table',
      __blockId: 'blo-t1',
      headerRow: true,
      columns: [{ align: 'left' }, { align: 'left' }],
      children: [
        {
          type: 'table-row',
          children: [
            { type: 'table-cell', x: 0, y: 0, children: [{ type: 'table-content', children: [{ text: '器件' }] }] },
            { type: 'table-cell', x: 1, y: 0, children: [{ type: 'table-content', children: [{ text: '特性' }] }] },
          ],
        },
        {
          type: 'table-row',
          children: [
            { type: 'table-cell', x: 0, y: 1, children: [{ type: 'table-content', children: [{ text: '无关行芯片' }] }] },
            { type: 'table-cell', x: 1, y: 1, children: [{ type: 'table-content', children: [{ text: '不该出现在上下文里' }] }] },
          ],
        },
        {
          type: 'table-row',
          children: [
            { type: 'table-cell', x: 0, y: 2, children: [{ type: 'table-content', children: [{ text: 'TPS63802' }] }] },
            { type: 'table-cell', x: 1, y: 2, children: [{ type: 'table-content', children: [{ text: '四开关升降压' }] }] },
          ],
        },
      ],
    },
  ]);

  const comments = [
    { id: 'c-done', block: 'blo-p1', quote: '压差高达 1.1V', body: '已搞懂', resolved: true },
    { id: 'c-open-1', block: 'blo-p1', quote: '导致掉压', body: '满电也会掉压吗？', resolved: false },
    { id: 'c-open-2', block: 'blo-t1', cell: [2, 1], quote: '四开关升降压', body: '效率大概多少？', resolved: false },
  ];
  setEditorComments(editor, comments);

  const standard = buildCommentsAiPrompt({
    editor,
    notePath: 'E:/Vault/电源系统搭建.md',
    comments,
    mode: 'standard',
  });
  assert.ok(standard.includes('E:/Vault/电源系统搭建.md'));
  assert.ok(standard.includes('### 模块四：核心稳压'));
  assert.ok(standard.includes('#### #1'));
  assert.ok(standard.includes('#### #2'));
  assert.ok(!standard.includes('已搞懂'), 'resolved comments must be excluded');
  assert.ok(standard.includes('TPS63802'));
  assert.ok(!standard.includes('无关行芯片'), 'unrelated table rows must be omitted to save tokens');

  const minimal = buildCommentsAiPrompt({
    editor,
    notePath: 'E:/Vault/电源系统搭建.md',
    comments,
    mode: 'minimal',
  });
  assert.ok(minimal.length < standard.length);
  assert.ok(!minimal.includes('局部上下文'));
  assert.ok(minimal.includes('满电也会掉压吗？'));
});

test('organizing comments into Q&A places Q&A at the parent heading end (e.g. H3 under H2), combines sibling H3 comments into one Q&A, strips inner dividers, and supports single-step batch organize', () => {
  const editor = makeEditor([
    { type: 'heading', level: 2, children: [{ text: '模块二' }] },
    { type: 'heading', level: 3, children: [{ text: '决断 1' }] },
    { type: 'paragraph', __blockId: 'blo-p1', children: [{ text: '第一段有疑问' }] },
    { type: 'heading', level: 3, children: [{ text: '决断 2' }] },
    { type: 'paragraph', __blockId: 'blo-p2', children: [{ text: '第二段也有疑问' }] },
    { type: 'horizontal-rule', children: [{ text: '' }] },
    { type: 'heading', level: 2, children: [{ text: '模块三' }] },
    { type: 'paragraph', __blockId: 'blo-p3', children: [{ text: '模块三正文' }] },
  ]);

  const c1 = {
    id: 'c-1',
    block: 'blo-p1',
    quote: '第一段有疑问',
    body: '为什么需要这样设计？',
    resolved: true,
    replies: [{ id: 'r-1', body: '因为要兼顾功耗与成本。\n\n---\n\n- 功耗更低\n- 成本可控' }],
  };
  const c2 = {
    id: 'c-2',
    block: 'blo-p2',
    quote: '第二段也有疑问',
    body: '第二个疑问是什么？',
    resolved: true,
    replies: [{ id: 'r-2', body: '1. 先看参数\n2. 再看封装' }],
  };
  setEditorComments(editor, [c1, c2]);

  // Single organize of c1 (under H2 -> H3 决断 1) creates H3 Q&A at the end of H2 模块二 (above ---) and binds qaBlock.
  assert.deepEqual(insertCommentIntoQa(editor, c1, '电源笔记'), { added: 1, skipped: 0 });
  const qaIdx = editor.children.findIndex(n => n.type === 'heading' && Node.string(n) === 'Q&A');
  const hrIdx = editor.children.findIndex(n => n.type === 'horizontal-rule');
  const mod3Idx = editor.children.findIndex(n => n.type === 'heading' && Node.string(n) === '模块三');
  assert.ok(qaIdx > 4 && qaIdx < hrIdx && hrIdx < mod3Idx, 'H3 Q&A must sit at the end of H2 模块二 above ---');
  assert.equal(editor.children[qaIdx].level, 3);

  // Question is an ordered-list H5 subtitle (a.) carrying a valid __blockId bound on the comment,
  // with an icon-only source block link appended to its end (and no extra quote block below).
  const q1 = editor.children[qaIdx + 1];
  assert.equal(q1.type, 'ordered-list-item');
  assert.equal(q1.depth, 0);
  assert.equal(q1.blockChildren, true);
  assert.equal(q1.children[0].type, 'heading');
  assert.equal(q1.children[0].level, 5);
  assert.equal(Node.string(q1).trim(), '为什么需要这样设计？');
  assert.ok(q1.__blockId);
  const anchor = q1.children[0].children.find(n => n.type === 'anchor');
  assert.ok(anchor, 'question heading should end with an icon-only source link');
  assert.equal(Node.string(anchor), ' ');
  assert.ok(decodeURIComponent(anchor.href).includes('电源笔记#^blo-p1| '));
  const storedC1 = getEditorComments(editor).find(c => c.id === 'c-1');
  assert.equal(storedC1.qaBlock, q1.__blockId);
  const qaInfo = findOrganizedQaBlock(editor, storedC1);
  assert.ok(qaInfo);
  assert.equal(qaInfo.blockId, q1.__blockId);
  assert.ok(qaInfo.preview.includes('因为要兼顾功耗与成本'));

  // Answer starts directly below the question heading without an intermediate quote block.
  assert.equal(editor.children[qaIdx + 2].type, 'paragraph');
  assert.equal(editor.children[qaIdx + 2].__blockDepth, 1);

  // Inner --- from reply 1 was stripped.
  assert.equal(editor.children.filter(n => n.type === 'horizontal-rule').length, 1);

  // Organizing c2 (from sibling H3 决断 2 under the same H2 模块二) appends into the SAME H3 Q&A.
  assert.deepEqual(insertCommentIntoQa(editor, c2, '电源笔记'), { added: 1, skipped: 0 });
  assert.equal(editor.children.filter(n => n.type === 'heading' && Node.string(n) === 'Q&A').length, 1);
  const q2Idx = editor.children.findIndex(n => n.type === 'ordered-list-item' && Node.string(n).trim() === '第二个疑问是什么？');
  assert.ok(q2Idx > qaIdx + 1);
  assert.equal(editor.children[q2Idx].children[0].level, 5);
  assert.equal(editor.children[q2Idx + 1].type, 'ordered-list-item');
  assert.equal(editor.children[q2Idx + 1].depth, 1);

  // Re-running on already-organized comments skips them cleanly (single source of truth in note; zero new undo entries).
  const undoCountBeforeSkip = editor.history.undos.length;
  const currentComments = getEditorComments(editor);
  assert.deepEqual(insertCommentsIntoQa(editor, currentComments, '电源笔记'), { added: 0, skipped: 2 });
  assert.equal(editor.history.undos.length, undoCountBeforeSkip);

  // Export merge also skips already-organized comments so exported Markdown never duplicates Q&A.
  assert.equal(mergeCommentsIntoDocument(editor, currentComments, '电源笔记').length, editor.children.length);

  // Batch organize on a fresh document handles both sibling H3s and another H2 chapter in one undo batch.
  const batchEditor = makeEditor([
    { type: 'heading', level: 2, children: [{ text: '模块二' }] },
    { type: 'heading', level: 3, children: [{ text: '决断 1' }] },
    { type: 'paragraph', __blockId: 'blo-p1', children: [{ text: '第一段有疑问' }] },
    { type: 'heading', level: 3, children: [{ text: '决断 2' }] },
    { type: 'paragraph', __blockId: 'blo-p2', children: [{ text: '第二段也有疑问' }] },
    { type: 'horizontal-rule', children: [{ text: '' }] },
    { type: 'heading', level: 2, children: [{ text: '模块三' }] },
    { type: 'paragraph', __blockId: 'blo-p3', children: [{ text: '模块三正文' }] },
  ]);
  const c3 = { id: 'c-3', block: 'blo-p3', quote: '模块三正文', body: '模块三的问题', resolved: true, replies: [{ id: 'r-3', body: '模块三解答' }] };
  setEditorComments(batchEditor, [c1, c2, c3]);
  const res = insertCommentsIntoQa(batchEditor, [c1, c2, c3], '电源笔记');
  assert.deepEqual(res, { added: 3, skipped: 0 });
  assert.equal(batchEditor.history.undos.length, 1);
  const batchQaHeadings = batchEditor.children.filter(n => n.type === 'heading' && Node.string(n) === 'Q&A');
  assert.equal(batchQaHeadings.length, 2, 'one H3 Q&A for 模块二 (combining 决断 1 & 2) and one H3 Q&A for 模块三');
  assert.equal(batchQaHeadings[0].level, 3);
  assert.equal(batchQaHeadings[1].level, 3);

  // Undoing batch organize removes Q&A from note; findOrganizedQaBlock immediately returns null so sidebar restores reply.
  batchEditor.undo();
  assert.equal(batchEditor.children.length, 8);
  const batchStoredC1 = getEditorComments(batchEditor).find(c => c.id === 'c-1');
  assert.equal(findOrganizedQaBlock(batchEditor, batchStoredC1), null);
});

test('multi-level headings in replies convert to nested multi-level lists with indented content while keeping original list styles and dropping single-reply dividers', () => {
  const reply = [
    '先给结论。',
    '',
    '---',
    '',
    '## 一、核心原理',
    '利用压差自动切换。',
    '',
    '### 1.1 静态功耗',
    '来自下拉电阻。',
    '- 一般选 100k',
    '- 漏电流很小',
    '',
    '## 二、选型建议',
    '1. 看导通电阻',
    '2. 看耐压余量',
  ].join('\n');

  const nodes = convertReplyMarkdownToQaChildren(reply, 1);
  const summary = nodes.map(n => [n.type, n.__blockDepth ?? n.depth ?? 0, Node.string(n)]);
  assert.deepEqual(summary, [
    ['paragraph', 1, '先给结论。'],
    ['unordered-list-item', 1, '一、核心原理'],
    ['paragraph', 2, '利用压差自动切换。'],
    ['unordered-list-item', 2, '1.1 静态功耗'],
    ['paragraph', 3, '来自下拉电阻。'],
    ['unordered-list-item', 3, '一般选 100k'],
    ['unordered-list-item', 3, '漏电流很小'],
    ['unordered-list-item', 1, '二、选型建议'],
    ['ordered-list-item', 2, '看导通电阻'],
    ['ordered-list-item', 2, '看耐压余量'],
  ]);
});

test('mergeCommentsIntoDocument places Q&A sections at each parent heading end with quote block-links and respects horizontal rules on export without mutating editor', () => {
  const editor = makeEditor([
    { type: 'heading', level: 2, children: [{ text: '章节 A' }] },
    { type: 'heading', level: 3, children: [{ text: '小节 A1' }] },
    { type: 'paragraph', __blockId: 'blo-a1', children: [{ text: '小节 A1 正文' }] },
    { type: 'heading', level: 3, children: [{ text: '小节 A2' }] },
    { type: 'paragraph', __blockId: 'blo-a2', children: [{ text: '小节 A2 正文' }] },
    { type: 'horizontal-rule', children: [{ text: '' }] },
    { type: 'heading', level: 2, children: [{ text: '章节 B' }] },
    { type: 'heading', level: 3, children: [{ text: '章节 B 子项' }] },
    { type: 'heading', level: 4, children: [{ text: '章节 B 细节' }] },
    { type: 'paragraph', __blockId: 'blo-b2', children: [{ text: '细节正文' }] },
  ]);

  const comments = [
    {
      id: 'c-a1',
      block: 'blo-a1',
      quote: '小节 A1',
      body: '问题 A1',
      resolved: true,
      replies: [{ id: 'r-1', body: '### 要点\n回答 A1' }],
    },
    {
      id: 'c-a2',
      block: 'blo-a2',
      quote: '小节 A2',
      body: '问题 A2',
      resolved: false,
      replies: [{ id: 'r-2', body: '回答 A2' }],
    },
    {
      id: 'c-b2',
      block: 'blo-b2',
      quote: '细节',
      body: '问题 B2',
      resolved: false,
      replies: [{ id: 'r-3', body: '回答 B2' }],
    },
  ];
  setEditorComments(editor, comments);

  const beforeLen = editor.children.length;
  const merged = mergeCommentsIntoDocument(editor, comments, '演示笔记');
  assert.equal(editor.children.length, beforeLen, 'live editor must not be mutated');

  const md = portableMarkdown(portableDocument(merged));
  const qaAIdx = md.indexOf('### Q&A');
  const hrIdx = md.indexOf('\n---\n');
  const headingBIdx = md.indexOf('## 章节 B');
  assert.ok(qaAIdx > 0 && qaAIdx < hrIdx && hrIdx < headingBIdx, 'shared H3 Q&A for H2 章节 A must sit before --- and before H2 章节 B');
  assert.ok(md.includes('a. 问题 A1'));
  assert.ok(md.includes('b. 问题 A2'));
  assert.ok(md.includes('电源笔记#^blo-a1') || md.includes('演示笔记#^blo-a1'));
  assert.ok(md.includes('**要点**'));
  assert.ok(md.includes('回答 A1'));
  // H3 -> H4 comment creates H4 Q&A at the end of H3 章节 B 子项.
  assert.ok(md.includes('#### Q&A'));
  assert.ok(md.includes('a. 问题 B2'));
});

test('syncQaBlockPresence notifies immediately on Q&A block delete/undo/re-organize and ignores unrelated edits', () => {
  const editor = makeEditor([
    { type: 'heading', level: 2, children: [{ text: '章节' }] },
    { type: 'paragraph', __blockId: 'blo-src', children: [{ text: '源段落内容' }] },
  ]);
  const comment = {
    id: 'c-sync1',
    block: 'blo-src',
    quote: '源段落',
    body: '同步测试问题',
    resolved: true,
    replies: [{ id: 'r-1', body: '同步测试回答' }],
  };
  setEditorComments(editor, [comment]);

  let notifications = 0;
  let persists = 0;
  subscribeEditorComments(editor, () => { notifications++; });
  setEditorCommentsPersistHandler(editor, () => { persists++; });

  const res1 = insertCommentIntoQa(editor, getEditorComments(editor)[0], '测试笔记');
  assert.deepEqual(res1, { added: 1, skipped: 0 });
  assert.ok(findOrganizedQaBlock(editor, getEditorComments(editor)[0]));
  const notifAfterInsert = notifications;
  const persistAfterInsert = persists;

  // Unrelated edit must NOT trigger sidebar notification.
  Transforms.insertText(editor, '补充', { at: Editor.end(editor, [1]) });
  syncQaBlockPresence(editor);
  assert.equal(notifications, notifAfterInsert);

  // Deleting the organized Q&A block immediately notifies sidebar.
  const qaInfo = findOrganizedQaBlock(editor, getEditorComments(editor)[0]);
  Transforms.removeNodes(editor, { at: [qaInfo.index] });
  syncQaBlockPresence(editor);
  assert.equal(notifications, notifAfterInsert + 1);
  assert.equal(findOrganizedQaBlock(editor, getEditorComments(editor)[0]), null);

  // Re-organizing with the exact same qaBlock ID must still emit & persist.
  const res2 = insertCommentIntoQa(editor, getEditorComments(editor)[0], '测试笔记');
  assert.deepEqual(res2, { added: 1, skipped: 0 });
  assert.ok(findOrganizedQaBlock(editor, getEditorComments(editor)[0]));
  assert.equal(notifications, notifAfterInsert + 2);
  assert.equal(persists, persistAfterInsert + 1);

  // Undoing the re-insert immediately notifies sidebar again.
  editor.undo();
  syncQaBlockPresence(editor);
  assert.equal(notifications, notifAfterInsert + 3);
  assert.equal(findOrganizedQaBlock(editor, getEditorComments(editor)[0]), null);
});

test('whole-block selection on a quote-link block lets deleteWholeBlockSelection remove the entire block instead of link-only Backspace', () => {
  const editor = makeEditor([
    { type: 'heading', level: 2, children: [{ text: '章节' }] },
    {
      type: 'block-quote',
      __blockDepth: 1,
      children: [
        {
          type: 'paragraph',
          children: [
            { text: '' },
            { type: 'anchor', href: 'wysimark:wiki-link:test%23%5Eblo-q1%7CNTC', markdownSyntax: 'wiki', children: [{ text: 'NTC' }] },
            { text: '' },
          ],
        },
      ],
    },
  ]);
  editor.isMaster = () => false;
  const quoteIdx = 1;

  // Selecting the quote block via block handle must NOT be intercepted by handleLinkKey.
  selectBlockContents(editor, quoteIdx);
  assert.equal(handleLinkKey(editor, 'Backspace'), false);
  assert.equal(handleLinkKey(editor, 'Delete'), false);
  assert.equal(deleteWholeBlockSelection(editor), true);
  assert.equal(editor.children.some(n => n.type === 'block-quote'), false);
});

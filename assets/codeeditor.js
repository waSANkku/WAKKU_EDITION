'use strict';
// Code editor for the HTML post kind: CodeMirror 5 (cdnjs), loaded lazily. Syntax colors/tag closing/bracket matching,
// so typing stays smooth even for big documents (a plain <textarea> + live DOM is what made it laggy).
//   const ed = await NHCode.create(hostEl, { value, onChange(code) });   ed.getValue() / setValue() / focus() / refresh()
(function () {
  const CM = 'https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/';
  const cache = {};
  const script = src => cache[src] || (cache[src] = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete cache[src]; no(new Error('load ' + src)); }; document.head.append(s);
  }));
  let ready = null;
  function load() {
    return ready || (ready = (async () => {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CM + 'codemirror.min.css'; document.head.append(l);
      await script(CM + 'codemirror.min.js');
      await Promise.all(['xml/xml', 'javascript/javascript', 'css/css'].map(m => script(`${CM}mode/${m}.min.js`)));
      await script(CM + 'mode/htmlmixed/htmlmixed.min.js');
      await Promise.all(['edit/closetag', 'edit/closebrackets', 'edit/matchbrackets', 'selection/active-line', 'edit/matchtags', 'fold/xml-fold']
        .map(a => script(`${CM}addon/${a}.min.js`)));
    })().catch(e => { ready = null; throw e; }));
  }

  // Pretty-printer (js-beautify), optional: if the CDN fails the editor still works, just without auto-format.
  const BEAUTIFY = 'https://cdnjs.cloudflare.com/ajax/libs/js-beautify/1.15.1/';
  let fmtReady = null;
  const loadFmt = () => fmtReady || (fmtReady = Promise.all(['beautify.min.js', 'beautify-css.min.js'].map(f => script(BEAUTIFY + f)))
    .then(() => script(BEAUTIFY + 'beautify-html.min.js')).then(() => true, () => false));
  const pretty = code => window.html_beautify(code, {
    indent_size: 2, indent_inner_html: true, preserve_newlines: true, max_preserve_newlines: 1,
    inline: [], // every tag on its own line (default keeps span/a/b/... glued into one long line)
    wrap_line_length: 90, wrap_attributes: 'auto', // only attributes that overflow 90 cols wrap
    content_unformatted: ['pre', 'textarea'], unformatted: [], indent_scripts: 'normal'
  });

  async function create(host, opts) {
    const o = Object.assign({ value: '', onChange: null }, opts);
    await load();
    const fmtOk = await loadFmt();
    const cm = CodeMirror(host, {
      value: o.value, mode: 'htmlmixed', theme: 'wakku', lineNumbers: true, lineWrapping: true, tabSize: 2, indentUnit: 2,
      indentWithTabs: false, autoCloseTags: true, autoCloseBrackets: true, matchBrackets: true, matchTags: { bothTags: true },
      styleActiveLine: true, viewportMargin: 30,
      extraKeys: {
        Tab: c => c.somethingSelected() ? c.indentSelection('add') : c.replaceSelection('  ', 'end'),
        'Shift-Tab': c => c.indentSelection('subtract'),
        'Alt-Shift-F': c => format(c)
      }
    });
    // Whole-doc format, keeps undo history (Ctrl+Z restores the original).
    const format = c => {
      if (!fmtOk) return;
      const last = c.lastLine();
      c.replaceRange(pretty(c.getValue()), { line: 0, ch: 0 }, { line: last, ch: c.getLine(last).length });
    };
    // Any paste → re-format the whole doc (after the paste lands; Ctrl+Z undoes it).
    if (fmtOk) cm.on('change', (c, ch) => { if (ch.origin === 'paste') setTimeout(() => format(c), 0); });
    if (o.onChange) cm.on('change', () => o.onChange(cm.getValue()));
    // Existing content with no indentation at all (minified / pasted flat) → format on open.
    if (fmtOk && /\S/.test(o.value) && !/^[ \t]+\S/m.test(o.value)) format(cm);
    return { cm, getValue: () => cm.getValue(), setValue: v => cm.setValue(v), format: () => format(cm), focus: () => cm.focus(), refresh: () => cm.refresh() };
  }

  window.NHCode = { create };
})();

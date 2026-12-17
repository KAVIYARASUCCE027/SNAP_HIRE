import React, { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { indentUnit } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import '../../styles/code.css';

interface Props {
  value: string;
  /** python, java, cpp or javascript (anything else gets plain text). */
  language: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  /** Ctrl/Cmd + ' */
  onRun?: () => void;
  /** Ctrl/Cmd + Enter */
  onSubmit?: () => void;
  /**
   * Proctored exams forbid the clipboard. A plain textarea obeyed the page's document-level block,
   * but CodeMirror handles paste itself, so it has to refuse here too (the event still reaches the
   * document, which reports it).
   */
  blockClipboard?: boolean;
  height?: string;
  minHeight?: string;
  ariaLabel?: string;
}

const languageExtension = (language: string): Extension => {
  switch (language) {
    case 'python': return python();
    case 'java': return java();
    case 'cpp': return cpp();
    case 'javascript': return javascript();
    default: return [];
  }
};

const refuse = (event: Event) => {
  event.preventDefault();
  return true;
};

const CodeEditor: React.FC<Props> = ({
  value, language, onChange, readOnly = false, onRun, onSubmit, blockClipboard = false, height = '100%', minHeight, ariaLabel = 'Code editor',
}) => {
  const extensions = useMemo(() => {
    const list: Extension[] = [
      languageExtension(language),
      indentUnit.of('    '),
      EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
    ];
    if (blockClipboard) {
      list.push(EditorView.domEventHandlers({ paste: refuse, copy: refuse, cut: refuse, drop: refuse }));
    }
    return list;
  }, [language, blockClipboard, ariaLabel]);

  // Run / submit shortcuts, caught before CodeMirror sees the key (its own Mod-Enter inserts a line).
  const handleShortcut = (event: React.KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    const action = event.key === "'" ? onRun : event.key === 'Enter' ? onSubmit : undefined;
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  };

  return (
    <CodeMirror
      onKeyDownCapture={handleShortcut}
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      editable={!readOnly}
      theme="dark"
      height={height}
      minHeight={minHeight}
      extensions={extensions}
      basicSetup={{ tabSize: 4, foldGutter: true, highlightActiveLine: !readOnly, highlightActiveLineGutter: !readOnly }}
      className="code-editor"
    />
  );
};

export default CodeEditor;

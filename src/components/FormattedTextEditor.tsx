import React, { useEffect, useRef, useState } from 'react';
import { Bold, Italic, List, ListOrdered, Underline } from '@/components/VadivamIcons';
import { parseFormattedText } from '@/lib/examTypes';

interface FormattedTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  dir?: 'ltr' | 'rtl';
  style?: React.CSSProperties;
  multiline?: boolean;
  className?: string;
  editorClassName?: string;
}

function escapeEntities(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function toEditableHtml(stored: string): string {
  if (!stored) return '';
  const runs = parseFormattedText(stored);
  return runs
    .map((run) => {
      let html = escapeEntities(run.text).replace(/\n/g, '<br>');
      if (run.underline) html = `<u>${html}</u>`;
      if (run.italic) html = `<i>${html}</i>`;
      if (run.bold) html = `<b>${html}</b>`;
      return html;
    })
    .join('');
}

function serializeNode(node: Node, isRoot = false): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeEntities(node.nodeValue || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (tag === 'BR') {
    return '\n';
  }

  let inner = '';
  el.childNodes.forEach((child, index) => {
    if (
      !isRoot &&
      child.nodeType === Node.ELEMENT_NODE &&
      ['DIV', 'P'].includes((child as HTMLElement).tagName.toUpperCase()) &&
      index > 0
    ) {
      inner += '\n';
    }
    inner += serializeNode(child, false);
  });

  if (isRoot) {
    // Handle top-level divs/p created by Enter key in contentEditable
    const parts: string[] = [];
    el.childNodes.forEach((child, idx) => {
      const childTag =
        child.nodeType === Node.ELEMENT_NODE
          ? (child as HTMLElement).tagName.toUpperCase()
          : '';
      const content = serializeNode(child, false);
      if (idx > 0 && (childTag === 'DIV' || childTag === 'P')) {
        parts.push('\n' + content.replace(/\n$/, ''));
      } else {
        parts.push(content);
      }
    });
    return parts.join('').replace(/\n+$/, (m) => (m.length > 1 ? '\n' : m));
  }

  const isBold =
    tag === 'B' ||
    tag === 'STRONG' ||
    el.style.fontWeight === 'bold' ||
    Number(el.style.fontWeight) >= 600;
  const isItalic = tag === 'I' || tag === 'EM' || el.style.fontStyle === 'italic';
  const isUnderline =
    tag === 'U' || (el.style.textDecorationLine || el.style.textDecoration || '').includes('underline');

  let out = inner;
  if (isUnderline) out = `<u>${out}</u>`;
  if (isItalic) out = `<i>${out}</i>`;
  if (isBold) out = `<b>${out}</b>`;
  return out;
}

export default function FormattedTextEditor({
  value,
  onChange,
  placeholder = '',
  dir = 'ltr',
  style,
  multiline = true,
  className = '',
  editorClassName = '',
}: FormattedTextEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastSerializedRef = useRef<string>(value);
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
  });
  const [isFocused, setIsFocused] = useState(false);

  // Sync external value changes (e.g. switching exams, shuffling options, or reset)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastSerializedRef.current) {
      el.innerHTML = toEditableHtml(value);
      lastSerializedRef.current = value;
    }
  }, [value]);

  // Initial mount populate
  useEffect(() => {
    const el = editorRef.current;
    if (el) {
      el.innerHTML = toEditableHtml(value);
      lastSerializedRef.current = value;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshActiveFormats = () => {
    try {
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
      });
    } catch {
      // ignore when selection is outside
    }
  };

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    let serialized = serializeNode(el, true);
    if (!multiline) {
      serialized = serialized.replace(/\n/g, ' ');
    }
    // Treat single empty <br> as empty string
    if (serialized === '\n' && el.innerText.trim() === '') {
      serialized = '';
    }
    lastSerializedRef.current = serialized;
    onChange(serialized);
    refreshActiveFormats();
  };

  const applyFormat = (cmd: 'bold' | 'italic' | 'underline') => {
    editorRef.current?.focus();
    document.execCommand(cmd, false);
    emitChange();
  };

  const insertListPrefix = (kind: 'bullet' | 'number') => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();

    let prefix = '• ';
    if (kind === 'number') {
      const existingLines = serializeNode(el, true).split('\n');
      let nextNum = 1;
      for (let i = existingLines.length - 1; i >= 0; i--) {
        const m = existingLines[i].trim().match(/^(\d+)\.\s+/);
        if (m) {
          nextNum = parseInt(m[1], 10) + 1;
          break;
        }
      }
      prefix = `${nextNum}. `;
    }

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      const selectedText = range.toString();
      if (selectedText && selectedText.includes('\n')) {
        const lines = selectedText.split('\n');
        let num = 1;
        const formatted = lines
          .map((line) => {
            const clean = line.trim();
            if (!clean) return '';
            return kind === 'bullet' ? `• ${clean}` : `${num++}. ${clean}`;
          })
          .join('\n');
        document.execCommand('insertText', false, formatted);
        emitChange();
        return;
      }
      // If cursor is not at start of a line, add newline first unless current text is empty
      const beforeRange = range.cloneRange();
      beforeRange.selectNodeContents(el);
      beforeRange.setEnd(range.startContainer, range.startOffset);
      const textBefore = beforeRange.toString();
      const needsNewLine = textBefore.length > 0 && !textBefore.endsWith('\n');
      document.execCommand('insertText', false, (needsNewLine ? '\n' : '') + prefix);
    } else {
      const hasContent = (el.textContent || '').trim().length > 0;
      document.execCommand('insertText', false, (hasContent ? '\n' : '') + prefix);
    }
    emitChange();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!multiline && e.key === 'Enter') {
      e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b' || k === 'i' || k === 'u') {
        e.preventDefault();
        const cmd = k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline';
        applyFormat(cmd);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    const clean = multiline ? text : text.replace(/[\r\n]+/g, ' ');
    document.execCommand('insertText', false, clean);
    emitChange();
  };

  const isEmpty = !value || value.replace(/<\/?(?:b|i|u)>/gi, '').trim() === '';

  return (
    <div className={`relative ${className}`}>
      {/* Toolbar */}
      {multiline ? (
        <div className="flex items-center gap-1 px-2 py-1 bg-slate-50 border border-b-0 border-slate-200 rounded-t-lg">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('bold');
            }}
            title="Tebal / Bold (Ctrl+B)"
            className={`p-1.5 rounded text-xs transition-colors cursor-pointer ${
              activeFormats.bold && isFocused
                ? 'bg-[#5A29D6] text-white'
                : 'text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('italic');
            }}
            title="Miring / Italic (Ctrl+I)"
            className={`p-1.5 rounded text-xs transition-colors cursor-pointer ${
              activeFormats.italic && isFocused
                ? 'bg-[#5A29D6] text-white'
                : 'text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('underline');
            }}
            title="Garis Bawah / Underline (Ctrl+U)"
            className={`p-1.5 rounded text-xs transition-colors cursor-pointer ${
              activeFormats.underline && isFocused
                ? 'bg-[#5A29D6] text-white'
                : 'text-slate-600 hover:bg-slate-200/80'
            }`}
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-4 bg-slate-300 mx-0.5" />
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              insertListPrefix('bullet');
            }}
            title="Sisipkan Poin (•)"
            className="p-1.5 rounded text-xs text-slate-600 hover:bg-slate-200/80 transition-colors cursor-pointer"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              insertListPrefix('number');
            }}
            title="Sisipkan Poin Bernomor (1. 2. 3.)"
            className="p-1.5 rounded text-xs text-slate-600 hover:bg-slate-200/80 transition-colors cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <span className="ml-auto text-[10px] text-slate-400 hidden sm:inline">
            Blok teks lalu klik B / I / U / Poin
          </span>
        </div>
      ) : null}

      <div className={`relative flex items-center ${!multiline ? 'w-full' : ''}`}>
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          dir={dir}
          style={style}
          onInput={emitChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onFocus={() => {
            setIsFocused(true);
            refreshActiveFormats();
          }}
          onBlur={() => setIsFocused(false)}
          onKeyUp={refreshActiveFormats}
          onMouseUp={refreshActiveFormats}
          className={`w-full focus:outline-none ${
            multiline
              ? 'min-h-[68px] rounded-b-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:ring-2 focus:ring-[#5A29D6]'
              : 'min-h-[30px] bg-transparent px-1.5 py-1 text-sm text-slate-800 pr-16'
          } ${editorClassName}`}
        />

        {isEmpty && placeholder && (
          <div
            dir={dir}
            className={`pointer-events-none absolute text-slate-400 select-none truncate ${
              multiline
                ? 'top-2 left-3 right-3 text-sm'
                : 'top-1/2 -translate-y-1/2 left-1.5 right-16 text-sm'
            }`}
          >
            {placeholder}
          </div>
        )}

        {/* Compact inline B/I/U buttons for single-line PG options */}
        {!multiline && (
          <div className="flex items-center gap-0.5 shrink-0 pr-1">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyFormat('bold');
              }}
              title="Bold (Ctrl+B)"
              className={`p-1 rounded text-[11px] transition-colors cursor-pointer ${
                activeFormats.bold && isFocused
                  ? 'bg-[#5A29D6] text-white'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Bold className="w-3 h-3" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyFormat('italic');
              }}
              title="Italic (Ctrl+I)"
              className={`p-1 rounded text-[11px] transition-colors cursor-pointer ${
                activeFormats.italic && isFocused
                  ? 'bg-[#5A29D6] text-white'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Italic className="w-3 h-3" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyFormat('underline');
              }}
              title="Underline (Ctrl+U)"
              className={`p-1 rounded text-[11px] transition-colors cursor-pointer ${
                activeFormats.underline && isFocused
                  ? 'bg-[#5A29D6] text-white'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Underline className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

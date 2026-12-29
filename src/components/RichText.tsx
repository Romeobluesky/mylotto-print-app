import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { ipc } from '@/ipc/client';
import { cn } from '@/lib/utils';

/**
 * AI 답변용 아주 단순한 마크다운: **굵게**, `코드`, 줄머리 '- ' 목록, ``` 코드블록
 */

/** 기본 고정폭 글꼴은 한글이 굴림체로 나와서 한글만 맑은 고딕으로 쓴다 */
const CODE_FONT = "font-[Consolas,'Malgun_Gothic',monospace]";

type Block = { kind: 'text'; lines: string[] } | { kind: 'code'; lang: string; lines: string[] };

/** 답변을 글과 코드블록으로 나눈다. 답변이 오는 중이라 닫는 ``` 가 아직 없으면 끝까지 코드로 본다 */
export function splitBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let code: { fence: string; indent: number; lines: string[] } | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (code) {
      const close = line.match(/^\s*(`{3,})\s*$/);
      if (close && close[1].length >= code.fence.length) {
        code = null;
        continue;
      }
      // 목록 안에서 들여 쓴 코드블록은 여는 ``` 만큼 들여쓰기를 뺀다
      const lead = line.length - line.trimStart().length;
      code.lines.push(line.slice(Math.min(lead, code.indent)));
      continue;
    }
    const open = line.match(/^(\s*)(`{3,})\s*([^`]*)$/);
    if (open) {
      code = { fence: open[2], indent: open[1].length, lines: [] };
      blocks.push({ kind: 'code', lang: open[3].trim(), lines: code.lines });
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last?.kind === 'text') last.lines.push(line);
    else blocks.push({ kind: 'text', lines: [line] });
  }
  return blocks;
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => {
        if (p.length > 4 && p.startsWith('**') && p.endsWith('**')) {
          return (
            <b key={i}>
              <Inline text={p.slice(2, -2)} />
            </b>
          );
        }
        if (p.length > 2 && p.startsWith('`') && p.endsWith('`')) {
          return (
            <code key={i} className={cn('rounded bg-muted px-1.5 py-0.5 text-[13px]', CODE_FONT)}>
              {p.slice(1, -1)}
            </code>
          );
        }
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    await ipc.copyText(code);
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="!my-2 overflow-hidden rounded-lg border bg-background">
      <div className="flex select-none items-center justify-between border-b bg-muted/50 py-1 pl-3 pr-1.5 text-xs text-muted-foreground">
        <span>{lang || '코드'}</span>
        <button
          type="button"
          onClick={() => void copy()}
          disabled={!code.trim()}
          title="이 블록만 복사"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
          {copied ? '복사됨' : '복사'}
        </button>
      </div>
      <pre className="overflow-x-auto whitespace-pre px-3 py-2.5 text-[13px] leading-relaxed">
        <code className={CODE_FONT}>{code}</code>
      </pre>
    </div>
  );
}

function TextLine({ line }: { line: string }) {
  if (line.trim() === '') return <div className="h-1" />;
  if (!/^\s*[-•]\s+/.test(line)) {
    return (
      <div>
        <Inline text={line} />
      </div>
    );
  }
  return (
    <div className="flex gap-1.5 pl-1">
      <span className="text-muted-foreground">•</span>
      <span className="min-w-0">
        <Inline text={line.replace(/^\s*[-•]\s+/, '')} />
      </span>
    </div>
  );
}

export function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-1 whitespace-pre-wrap break-words text-sm leading-relaxed">
      {splitBlocks(text).map((b, i) =>
        b.kind === 'code' ? (
          <CodeBlock key={i} lang={b.lang} code={b.lines.join('\n')} />
        ) : (
          b.lines.map((line, j) => <TextLine key={`${i}-${j}`} line={line} />)
        ),
      )}
    </div>
  );
}

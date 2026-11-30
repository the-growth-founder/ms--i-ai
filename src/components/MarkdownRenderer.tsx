import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { parseMarkdown, type InlineToken } from '../utils/markdown';

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
}

const InlineTokens: React.FC<{ tokens: InlineToken[] }> = ({ tokens }) => (
  <>
    {tokens.map((tok, idx) => {
      if (tok.type === 'bold') {
        return (
          <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
            {tok.text}
          </strong>
        );
      }
      if (tok.type === 'italic') {
        return (
          <em key={idx} className="italic">
            {tok.text}
          </em>
        );
      }
      if (tok.type === 'code') {
        return (
          <code
            key={idx}
            className="font-mono text-[13px] px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-white/10 text-slate-900 dark:text-[#F3F4F6]"
          >
            {tok.text}
          </code>
        );
      }
      if (tok.type === 'link') {
        return (
          <a
            key={idx}
            href={tok.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#F25420] underline underline-offset-2 hover:text-[#ff7043] transition-colors"
          >
            {tok.text}
          </a>
        );
      }
      return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
    })}
  </>
);

const CodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#17181B]">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-white/8 text-xs text-slate-500 dark:text-[#8E8E93]">
        <span className="font-mono">{language}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code block"
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-[#A1A1AA] transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono text-slate-800 dark:text-[#E5E7EB]">
        <code>{code}</code>
      </pre>
    </div>
  );
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  isStreaming = false,
}) => {
  const blocks = parseMarkdown(content);

  if (blocks.length === 0 && isStreaming) {
    return (
      <span
        aria-hidden="true"
        className="inline-block w-2.5 h-5 align-middle bg-[#E9531E] rounded-[2px] ms-cursor-blink"
      />
    );
  }

  return (
    <div className="space-y-3 text-[15.5px] leading-[1.65] tracking-[0.005em] text-slate-800 dark:text-[#E8E8EC]">
      {blocks.map((block, idx) => {
        const isLast = idx === blocks.length - 1;
        const cursor =
          isStreaming && isLast ? (
            <span
              aria-hidden="true"
              className="inline-block w-2.5 h-[19px] ml-0.5 align-text-bottom bg-[#E9531E] rounded-[2px] ms-cursor-blink"
            />
          ) : null;

        if (block.type === 'heading') {
          const headingSize =
            block.level === 1
              ? 'text-xl font-semibold'
              : block.level === 2
              ? 'text-lg font-semibold'
              : 'text-base font-semibold';
          return (
            <h3 key={idx} className={`${headingSize} font-display text-slate-900 dark:text-white pt-1`}>
              <InlineTokens tokens={block.tokens} />
              {cursor}
            </h3>
          );
        }

        if (block.type === 'bullet-list') {
          return (
            <ul key={idx} className="space-y-2 pl-1">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-[9px] w-1.5 h-1.5 rounded-full bg-slate-500 dark:bg-[#D1D5DB] shrink-0"
                  />
                  <span className="flex-1">
                    <InlineTokens tokens={item} />
                    {isLast && itemIdx === block.items.length - 1 ? cursor : null}
                  </span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ordered-list') {
          return (
            <ol key={idx} className="space-y-2 pl-5 list-decimal marker:text-slate-500 dark:marker:text-[#8E8E93]">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="pl-1">
                  <InlineTokens tokens={item} />
                  {isLast && itemIdx === block.items.length - 1 ? cursor : null}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'code-block') {
          return (
            <React.Fragment key={idx}>
              <CodeBlock language={block.language} code={block.code} />
              {cursor}
            </React.Fragment>
          );
        }

        return (
          <p key={idx} className="whitespace-pre-wrap">
            <InlineTokens tokens={block.tokens} />
            {cursor}
          </p>
        );
      })}
    </div>
  );
};

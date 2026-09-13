import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeKatex from 'rehype-katex';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { useSyntaxTheme } from '@/utils/useSyntaxTheme';
import Mermaid from './Mermaid';
import 'katex/dist/katex.min.css';

interface MarkdownProps {
  content: string;
}

const Markdown: React.FC<MarkdownProps> = ({ content }) => {
  const syntaxTheme = useSyntaxTheme();
  // Define markdown components
  const MarkdownComponents: React.ComponentProps<typeof ReactMarkdown>['components'] = {
    p({ children, ...props }: { children?: React.ReactNode }) {
      return <p className="mb-4 text-base leading-[1.7] text-[var(--text-primary)]" {...props}>{children}</p>;
    },
    h1({ children, ...props }: { children?: React.ReactNode }) {
      return <h1 className="text-[26px] md:text-[30px] leading-[1.25] tracking-[-0.02em] font-semibold mt-8 mb-4 text-[var(--text-primary)]" {...props}>{children}</h1>;
    },
    h2({ children, ...props }: { children?: React.ReactNode }) {
      // Special styling for ReAct headings
      if (children && typeof children === 'string') {
        const text = children.toString();
        if (text.includes('Thought') || text.includes('Action') || text.includes('Observation') || text.includes('Answer')) {
          return (
            <h2
              className={`text-base font-semibold mt-5 mb-3 px-3 py-2 rounded ${
                text.includes('Thought') ? 'bg-[var(--surface-2)] text-[var(--text-primary)] border-l-2 border-[var(--border-strong)]' :
                text.includes('Action') ? 'bg-[var(--surface-2)] text-[var(--success)] border-l-2 border-[var(--success)]' :
                text.includes('Observation') ? 'bg-[var(--surface-2)] text-[var(--warning)] border-l-2 border-[var(--warning)]' :
                text.includes('Answer') ? 'bg-[var(--primary-soft)] text-[var(--primary)] border-l-2 border-[var(--primary)]' :
                'text-[var(--text-primary)]'
              }`}
              {...props}
            >
              {children}
            </h2>
          );
        }
      }
      return <h2 className="text-2xl leading-8 tracking-[-0.02em] font-semibold mt-10 mb-3 pb-2 border-b border-[var(--border)] text-[var(--text-primary)]" {...props}>{children}</h2>;
    },
    h3({ children, ...props }: { children?: React.ReactNode }) {
      return <h3 className="text-[19px] leading-[27px] font-semibold mt-8 mb-2 text-[var(--text-primary)]" {...props}>{children}</h3>;
    },
    h4({ children, ...props }: { children?: React.ReactNode }) {
      return <h4 className="text-base leading-6 font-semibold mt-6 mb-2 text-[var(--text-primary)]" {...props}>{children}</h4>;
    },
    ul({ children, ...props }: { children?: React.ReactNode }) {
      return <ul className="list-disc pl-6 mb-4 text-base leading-[1.7] text-[var(--text-primary)] space-y-1.5 marker:text-[var(--text-secondary)]" {...props}>{children}</ul>;
    },
    ol({ children, ...props }: { children?: React.ReactNode }) {
      return <ol className="list-decimal pl-6 mb-4 text-base leading-[1.7] text-[var(--text-primary)] space-y-1.5 marker:text-[var(--text-secondary)]" {...props}>{children}</ol>;
    },
    li({ children, ...props }: { children?: React.ReactNode }) {
      return <li className="text-base leading-[1.7]" {...props}>{children}</li>;
    },
    a({ children, href, ...props }: { children?: React.ReactNode; href?: string }) {
      return (
        <a
          href={href}
          className="text-[var(--primary)] underline underline-offset-2 decoration-[var(--border-strong)] hover:decoration-[var(--primary)] break-words"
          target="_blank"
          rel="noopener noreferrer"
          {...props}
        >
          {children}
        </a>
      );
    },
    blockquote({ children, ...props }: { children?: React.ReactNode }) {
      return (
        <blockquote
          className="border-l-2 border-[var(--border-strong)] pl-4 py-1 text-[var(--text-secondary)] my-4 text-base"
          {...props}
        >
          {children}
        </blockquote>
      );
    },
    table({ children, ...props }: { children?: React.ReactNode }) {
      return (
        <div className="overflow-x-auto my-6 rounded-lg border border-[var(--border)]" tabIndex={0}>
          <table className="min-w-full text-sm border-collapse" {...props}>
            {children}
          </table>
        </div>
      );
    },
    thead({ children, ...props }: { children?: React.ReactNode }) {
      return <thead className="bg-[var(--surface-2)]" {...props}>{children}</thead>;
    },
    tbody({ children, ...props }: { children?: React.ReactNode }) {
      return <tbody className="divide-y divide-[var(--border)]" {...props}>{children}</tbody>;
    },
    tr({ children, ...props }: { children?: React.ReactNode }) {
      return <tr className="hover:bg-[var(--surface-2)]" {...props}>{children}</tr>;
    },
    th({ children, ...props }: { children?: React.ReactNode }) {
      return (
        <th
          className="px-4 py-2.5 text-left font-semibold text-[var(--text-primary)]"
          {...props}
        >
          {children}
        </th>
      );
    },
    td({ children, ...props }: { children?: React.ReactNode }) {
      return <td className="px-4 py-2.5 text-[var(--text-primary)] align-top" {...props}>{children}</td>;
    },
    code(props: {
      inline?: boolean;
      className?: string;
      children?: React.ReactNode;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      [key: string]: any; // Using any here as it's required for ReactMarkdown components
    }) {
      const { inline, className, children, ...otherProps } = props;
      const match = /language-(\w+)/.exec(className || '');
      const codeContent = children ? String(children).replace(/\n$/, '') : '';

      // Handle Mermaid diagrams
      if (!inline && match && match[1] === 'mermaid') {
        return (
          <div className="my-8">
            <Mermaid
              chart={codeContent}
              className="w-full max-w-full"
              zoomingEnabled={true}
            />
          </div>
        );
      }

      // Handle code blocks
      if (!inline && match) {
        return (
          <div className="my-6 rounded-lg overflow-hidden text-sm border border-[var(--border)]">
            <div className="bg-[var(--surface-2)] text-[var(--text-secondary)] border-b border-[var(--border)] px-4 py-1.5 text-xs font-mono flex justify-between items-center">
              <span>{match[1]}</span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(codeContent);
                }}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1 rounded"
                title="Copy code"
                aria-label="Copy code"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.75}
                    d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                  />
                </svg>
              </button>
            </div>
            <SyntaxHighlighter
              language={match[1]}
              style={syntaxTheme}
              className="!text-sm"
              customStyle={{ margin: 0, borderRadius: 0, padding: '1rem', background: 'var(--code-bg)', fontSize: '0.8125rem', lineHeight: 1.6 }}
              codeTagProps={{ style: { fontFamily: 'var(--font-mono)' } }}
              showLineNumbers={true}
              wrapLines={true}
              wrapLongLines={true}
              {...otherProps}
            >
              {codeContent}
            </SyntaxHighlighter>
          </div>
        );
      }

      // Handle inline code
      return (
        <code
          className={`${className ?? ''} font-mono bg-[var(--surface-3)] text-[var(--text-primary)] px-1.5 py-0.5 rounded text-[0.875em] [overflow-wrap:anywhere]`}
          {...otherProps}
        >
          {children}
        </code>
      );
    },
  };

  return (
    <div className="max-w-none py-2">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeRaw, rehypeKatex]}
        components={MarkdownComponents}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};

export default Markdown;

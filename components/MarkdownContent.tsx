"use client";

import type { ReactNode } from "react";
import { safeHttpUrl } from "@/lib/format";
import { normalizeMarkdownMapLinks } from "@/lib/maps";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function MarkdownContent({
  content,
  streaming = false,
}: {
  content: string;
  streaming?: boolean;
}) {
  return (
    <div className="md-prose">
      <ReactMarkdown
        remarkPlugins={[[remarkGfm, { singleTilde: false }]]}
        components={{
          a({ href, children }) {
            const safe = safeHttpUrl(href);
            if (!safe) return <span>{children}</span>;
            return (
              <a href={safe} target="_blank" rel="noreferrer">
                {children}
              </a>
            );
          },
          table({ children }: { children?: ReactNode }) {
            return (
              <div className="md-table-wrap">
                <table>{children}</table>
              </div>
            );
          },
        }}
      >
        {normalizeMarkdownMapLinks(content)}
      </ReactMarkdown>
      {streaming ? <span className="md-cursor" aria-hidden="true" /> : null}
    </div>
  );
}

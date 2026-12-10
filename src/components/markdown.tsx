"use client";

import { isValidElement, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeBlock } from "./code-block";
import { Diagram } from "./diagram";

type Props = {
  children: string;
  /** Render custom content for "## " headings (e.g. a sub-topic checkbox). */
  renderH2?: (title: string) => ReactNode;
  className?: string;
};

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

export function Markdown({ children, renderH2, className = "" }: Props) {
  const components: Components = {
    pre({ children: preChildren }) {
      const codeEl = Array.isArray(preChildren) ? preChildren[0] : preChildren;
      if (isValidElement<{ className?: string; children?: ReactNode }>(codeEl)) {
        const lang = /language-([\w-]+)/.exec(codeEl.props.className ?? "")?.[1];
        const code = textOf(codeEl.props.children);
        if (lang === "diagram") return <Diagram source={code} />;
        return <CodeBlock code={code} lang={lang ?? "text"} />;
      }
      return <pre>{preChildren}</pre>;
    },
    a({ href, children: linkChildren }) {
      const external = href?.startsWith("http");
      return (
        <a href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
          {linkChildren}
        </a>
      );
    },
    ...(renderH2 ? { h2: ({ children: h }) => <>{renderH2(textOf(h))}</> } : {}),
  };

  return (
    <div className={`prose-dev ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

import { cn } from "@/lib/utils";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const components: Components = {
  p: ({ node, ...props }) => <p className="leading-relaxed" {...props} />,
  strong: ({ node, ...props }) => <strong className="font-semibold" {...props} />,
  ul: ({ node, ...props }) => <ul className="list-disc space-y-1 pl-5" {...props} />,
  ol: ({ node, ...props }) => <ol className="list-decimal space-y-1 pl-5" {...props} />,
  h1: ({ node, ...props }) => <h3 className="text-base font-semibold" {...props} />,
  h2: ({ node, ...props }) => <h3 className="text-sm font-semibold" {...props} />,
  h3: ({ node, ...props }) => <h4 className="text-sm font-semibold" {...props} />,
  a: ({ node, ...props }) => (
    <a className="underline underline-offset-2" target="_blank" rel="noreferrer" {...props} />
  ),
  code: ({ node, className, ...props }) => (
    <code className={cn("rounded bg-background/60 px-1 font-mono text-xs", className)} {...props} />
  ),
  pre: ({ node, ...props }) => (
    <pre className="overflow-x-auto rounded-md bg-background/60 p-2 text-xs" {...props} />
  ),
  table: ({ node, ...props }) => (
    <div className="overflow-x-auto rounded-md border bg-background/40">
      <table className="w-full border-collapse text-xs tabular-nums" {...props} />
    </div>
  ),
  th: ({ node, ...props }) => (
    <th className="border-b px-2 py-1 text-left font-medium whitespace-nowrap" {...props} />
  ),
  td: ({ node, ...props }) => <td className="border-b px-2 py-1 align-top" {...props} />,
};

export function Markdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-2 [overflow-wrap:anywhere]">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

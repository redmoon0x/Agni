import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { Streamdown } from "streamdown";
import { cn } from "@/lib/utils";
import type { AttachedBlock } from "@/modules/agent-ui/lib/folderContext";
import { splitStreamingMarkdown } from "@/modules/agent-ui/lib/incrementalMarkdown";
import {
  InlineCode,
  MarkdownCodeBlock,
} from "@/modules/markdown/MarkdownCodeBlock";

const markdownComponents = { code: InlineCode, pre: MarkdownCodeBlock };

export function AgentUserMessage({
  text,
  attached,
  actions,
  children,
}: {
  text: string;
  /** Send-time context, folded so the bubble reads as what the user said. */
  attached?: AttachedBlock[];
  /** Copy / edit, revealed on hover so the bubble stays quiet. */
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const hasAttached = (attached?.length ?? 0) > 0;
  return (
    <div className="group flex justify-end pl-8">
      <div className="max-w-[85%] rounded-2xl rounded-br-lg bg-foreground/[0.07] px-4 py-3 text-[15px] leading-[1.6] whitespace-pre-wrap select-text">
        {text}
        {hasAttached ? (
          <div className="mt-2.5 border-t border-border/40 pt-2">
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              className="text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Attached context · {attached?.length} folder
              {(attached?.length ?? 0) === 1 ? "" : "s"}
              <span className="ml-1">{open ? "-" : "+"}</span>
            </button>
            {open ? (
              <div className="mt-1.5 space-y-2">
                {attached?.map((block) => (
                  <div key={block.path}>
                    <div className="truncate font-mono text-[10.5px] text-muted-foreground/80">
                      {block.path}
                    </div>
                    <pre className="mt-0.5 max-h-48 overflow-auto rounded-md bg-background/60 p-2 font-mono text-[10.5px] leading-relaxed whitespace-pre text-muted-foreground">
                      {block.body}
                    </pre>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {children}
        {actions ? (
          <div className="mt-1 flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AgentAssistantMessage({
  text,
  children,
  className,
  streaming = false,
  actions,
}: {
  text: string;
  children?: ReactNode;
  className?: string;
  streaming?: boolean;
  actions?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const split = streaming
    ? splitStreamingMarkdown(text)
    : { stable: "", tail: text };

  // The sealed prefix only changes at fence/paragraph boundaries, so memoizing
  // it skips reparsing the whole message on every token.
  const stableMarkdown = useMemo(
    () =>
      split.stable ? (
        <Streamdown
          className="prose-sm min-w-0"
          components={markdownComponents}
        >
          {split.stable}
        </Streamdown>
      ) : null,
    [split.stable],
  );

  const copy = () => {
    if (!text) return;
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <div className={cn("group/message relative min-w-0", className)}>
      <div className="min-w-0 text-[15px] leading-[1.65] select-text [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
        {stableMarkdown}
        {split.tail ? (
          <Streamdown
            className="prose-sm min-w-0"
            components={markdownComponents}
          >
            {split.tail}
          </Streamdown>
        ) : null}
        {children}
      </div>
      {text || actions ? (
        <div className="absolute -top-2 right-1 flex items-center gap-1 opacity-0 transition-opacity group-hover/message:opacity-100 focus-within:opacity-100">
          {actions}
          {text ? (
            <button
              type="button"
              onClick={copy}
              title={copied ? "Copied" : "Copy message"}
              aria-label={copied ? "Copied" : "Copy message"}
              className="rounded-md border border-border/50 bg-popover/95 p-1.5 text-muted-foreground shadow-sm backdrop-blur transition-colors hover:text-foreground"
            >
              <HugeiconsIcon
                icon={copied ? Tick02Icon : Copy01Icon}
                size={12}
                strokeWidth={1.8}
              />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

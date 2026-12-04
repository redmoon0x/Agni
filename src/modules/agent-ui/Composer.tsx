import { ArrowUp02Icon, Square01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  type ButtonHTMLAttributes,
  type ComponentProps,
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useRef,
} from "react";
import { cn } from "@/lib/utils";

export function AgentSuggestions({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "absolute inset-x-2 bottom-full z-10 mb-2 max-h-80 min-w-64 overflow-y-auto rounded-xl border border-border/70 bg-popover p-1 shadow-xl ring-1 ring-black/5",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function AgentSuggestionItem({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px]",
        active
          ? "bg-foreground/[0.07] text-foreground"
          : "text-foreground/85 hover:bg-foreground/[0.04]",
      )}
    >
      {children}
    </button>
  );
}

export function AgentComposerFrame({
  suggestions,
  attachments,
  input,
  toolbar,
  send,
  hint,
}: {
  suggestions?: ReactNode;
  attachments?: ReactNode;
  input: ReactNode;
  toolbar: ReactNode;
  send: ReactNode;
  hint?: string;
}) {
  return (
    <div className="panda-composer relative mx-auto w-full max-w-[980px] shrink-0 px-4 pb-4">
      {suggestions}
      <div className="panda-composer-card rounded-2xl border border-border/60 bg-background/85 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.05)] transition-[border-color,box-shadow] focus-within:border-border focus-within:ring-[3px] focus-within:ring-primary/10">
        {attachments}
        {input}
        <div className="flex items-end gap-2 px-2.5 pb-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {toolbar}
          </div>
          {send}
        </div>
      </div>
      {hint ? (
        <p className="mt-1.5 px-1 text-[11.5px] text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function AgentComposerTextarea({
  className,
  autoSize = true,
  onInput,
  ref,
  ...props
}: ComponentProps<"textarea"> & { autoSize?: boolean }) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);

  const resize = useCallback(() => {
    const element = innerRef.current;
    if (!element || !autoSize) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(180, Math.max(76, element.scrollHeight))}px`;
  }, [autoSize]);

  useLayoutEffect(() => {
    resize();
  }, [resize, props.value]);

  const assignRef = (node: HTMLTextAreaElement | null) => {
    innerRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref)
      (ref as { current: HTMLTextAreaElement | null }).current = node;
  };

  return (
    <textarea
      ref={assignRef}
      rows={3}
      onInput={(event) => {
        resize();
        onInput?.(event);
      }}
      className={cn(
        "block max-h-[180px] min-h-[76px] w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-[1.6] outline-none placeholder:text-muted-foreground disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function AgentComposerChip({
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "max-w-44 truncate rounded-md px-2 py-1 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-40",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function AgentComposerIconButton({
  label,
  className,
  children,
  ...props
}: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-40",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function AgentComposerSendButton({
  streaming,
  disabled,
  onClick,
}: {
  streaming: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={streaming ? "Stop" : "Send"}
      disabled={disabled}
      onClick={onClick}
      className="ml-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-35"
    >
      <HugeiconsIcon
        icon={streaming ? Square01Icon : ArrowUp02Icon}
        size={15}
        strokeWidth={2.2}
      />
    </button>
  );
}

export function AgentAttachmentRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-1.5 px-3.5 pt-2.5">{children}</div>;
}

export function AgentAttachmentChip({
  name,
  preview,
  badge,
  onRemove,
}: {
  name: string;
  preview?: ReactNode;
  badge?: string;
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      title={`Remove ${name}`}
      onClick={onRemove}
      className="flex max-w-40 items-center gap-1.5 rounded-md bg-foreground/[0.06] px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/[0.1] hover:text-foreground"
    >
      {preview ??
        (badge ? (
          <span className="rounded-sm bg-foreground/[0.08] px-1 text-[9.5px] uppercase">
            {badge}
          </span>
        ) : null)}
      <span className="truncate">{name}</span>
    </button>
  );
}

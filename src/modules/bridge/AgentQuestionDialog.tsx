import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type AgentQuestion = {
  id: number;
  question: string;
  options: string[];
};

/**
 * Renders `agni_ask_user` requests one at a time. The agent blocks until the
 * user answers or dismisses, so cancelling must always resolve.
 */
export function AgentQuestionDialog({
  question,
  onAnswer,
}: {
  question: AgentQuestion | null;
  onAnswer: (answer: string | null) => void;
}) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const id = question?.id ?? null;

  useEffect(() => {
    setValue("");
    if (id !== null) inputRef.current?.focus();
  }, [id]);

  const submit = (answer: string) => {
    const trimmed = answer.trim();
    if (!trimmed) return;
    onAnswer(trimmed);
  };

  return (
    <Dialog
      open={question !== null}
      onOpenChange={(open) => {
        if (!open) onAnswer(null);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Agent question</DialogTitle>
          <DialogDescription className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
            {question?.question}
          </DialogDescription>
        </DialogHeader>
        {question && question.options.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            {question.options.map((option) => (
              <Button
                key={option}
                type="button"
                variant="outline"
                className="h-auto justify-start px-2.5 py-1.5 text-left text-[12px] whitespace-normal"
                onClick={() => submit(option)}
              >
                {option}
              </Button>
            ))}
          </div>
        ) : null}
        <Input
          ref={inputRef}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit(value);
            }
          }}
          placeholder="Type an answer"
        />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onAnswer(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!value.trim()}
            onClick={() => submit(value)}
          >
            Answer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

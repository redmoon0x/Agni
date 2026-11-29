export type ApprovalRun = {
  runGeneration?: number;
  promptId?: number | null;
};

/**
 * An answer is only valid for the process generation and prompt that raised
 * the request. Unstamped entries predate the guard and stay answerable.
 */
export function isStaleApproval(
  entry: ApprovalRun,
  current: { generation: number; promptId: number | null },
): boolean {
  return (
    (entry.runGeneration !== undefined &&
      entry.runGeneration !== current.generation) ||
    (entry.promptId !== undefined && entry.promptId !== current.promptId)
  );
}

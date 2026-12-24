export type PendingQuizAnswers = Record<number, string | null>;

export function parsePendingQuizAnswers(raw: string | null): PendingQuizAnswers {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([index, value]) =>
        /^\d+$/.test(index) &&
        (value === null || (typeof value === "string" && /^[A-E]$/.test(value))),
      ).map(([index, value]) => [Number(index), value as string | null]),
    );
  } catch {
    return {};
  }
}

export function mergeQuizAnswers(
  serverAnswers: Record<number, string | null>,
  pendingAnswers: PendingQuizAnswers,
): Record<number, string | null> {
  return { ...serverAnswers, ...pendingAnswers };
}

export function removeSyncedQuizAnswer(
  pendingAnswers: PendingQuizAnswers,
  questionIndex: number,
  syncedOption: string | null,
): PendingQuizAnswers {
  const next = { ...pendingAnswers };
  if (next[questionIndex] === syncedOption) delete next[questionIndex];
  return next;
}

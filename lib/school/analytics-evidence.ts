/** Only recorded numeric evidence contributes to school preparation statistics.
 * A real 0% is meaningful; absent, invalid and unbounded values are not.
 */
export function recordedPreparationScore(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) return null
  return Math.round(value)
}

export function averageRecordedPreparation(values: readonly (number | null)[]): number | null {
  const recorded = values.filter((value): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100)
  return recorded.length
    ? Math.round(recorded.reduce((sum, value) => sum + value, 0) / recorded.length)
    : null
}

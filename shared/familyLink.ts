/**
 * Which family group a link should land in, and which groups it absorbs.
 *
 * Ticket 0146, Lauren 04/12/2026: "Billy is with Chloe - but they arent
 * linked". The board puts dogs together only when they share a family group
 * (shared/familyWorkflowGrouping.ts). Linking used to reuse the group of
 * whichever chosen dog it happened to read first. When the chosen dogs were
 * already in two different groups, they all moved to that one and the rest
 * of the other family stayed behind: linked on the dog's page, apart on the
 * board.
 *
 * Linking is a merge now. Every group any chosen dog is in is folded into
 * one, so every dog already in any of those families comes along. The
 * oldest (lowest id) group is kept, so a family's id is stable.
 */
export function planFamilyLink(selected: ReadonlyArray<{ id: number; familyGroupId: number | null | undefined }>): {
  /** The group everything lands in; null means create a new one. */
  keepGroupId: number | null;
  /** Other groups whose dogs move into keepGroupId. */
  absorbGroupIds: number[];
} {
  const groups = Array.from(new Set(selected.map((p) => p.familyGroupId).filter((g): g is number => typeof g === "number" && g > 0))).sort((a, b) => a - b);
  if (groups.length === 0) return { keepGroupId: null, absorbGroupIds: [] };
  return { keepGroupId: groups[0], absorbGroupIds: groups.slice(1) };
}

/**
 * After a dog leaves a family: a family of one is not a family. The dog
 * left behind is unlinked too, so no group lingers holding a single dog.
 */
export function strandedAfterUnlink(remainingInGroup: ReadonlyArray<{ id: number }>): number[] {
  return remainingInGroup.length === 1 ? [remainingInGroup[0].id] : [];
}

/**
 * Extras and shop products that have been picked on a booking but not
 * yet added with their own Add button.
 *
 * Fix desk 0151, Lauren, 08/12/2026: "I tried adding a retail product and
 * it wouldn't save the price, kept closing the box and when I went back in
 * it wasn't added again." The product was chosen in the picker and then
 * Save Changes was pressed, which is the obvious button. Save closed the
 * panel and the pick went with it: nothing reached the server, twice.
 *
 * So each box registers what it is holding here, and Save Changes adds it
 * before closing. Choosing a product and pressing Save now does what it
 * looks like it does.
 */

/** Adds the held item. Resolves false when it could not (the box has already said why). */
export type PendingFlush = () => Promise<boolean>;

export class PendingExtras {
  private readonly entries = new Map<string, PendingFlush>();

  set(key: string, flush: PendingFlush): void {
    this.entries.set(key, flush);
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  get size(): number {
    return this.entries.size;
  }

  /**
   * Adds everything held, together. True only if every one was added, so
   * the caller can keep the panel open when one was not.
   */
  async flushAll(): Promise<boolean> {
    const flushes = Array.from(this.entries.values());
    const results = await Promise.all(
      flushes.map(flush => flush().catch(() => false))
    );
    return results.every(Boolean);
  }
}

// Opaque keyset cursors for "newest first" lists: base64url of
// "<createdAt ISO>|<id>". Ties on createdAt are broken by id, so paging never
// skips or repeats a row even when several share a timestamp.

export type Cursor = { createdAt: Date; id: string };

export const encodeCursor = (row: { createdAt: Date; id: string }) =>
  Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString("base64url");

export const decodeCursor = (value: string | undefined): Cursor | undefined => {
  if (!value) return undefined;
  const [iso, id] = Buffer.from(value, "base64url").toString().split("|");
  const createdAt = new Date(iso ?? "");
  if (!id || Number.isNaN(createdAt.getTime())) throw new Error("INVALID_CURSOR");
  return { createdAt, id };
};

// Callers fetch limit + 1 rows; the extra row only says whether there is more.
export const page = <T extends { createdAt: Date; id: string }>(rows: T[], limit: number) => {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return { items, nextCursor: rows.length > limit && last ? encodeCursor(last) : null };
};

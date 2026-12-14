/**
 * Blogartikel schreiben/bearbeiten/löschen (Admin: alle; Gast mit `can_post`: nur eigene –
 * Logik-Regel 5). DB-gebunden ohne Request; Rechte werden HIER erneut geprüft.
 */
import "server-only";
import { and, desc, eq, like, or } from "drizzle-orm";
import { households, photos, posts, type PostStatus } from "@/db/schema";
import { hasPermission, type DbOrTx, type Viewer } from "@/lib/dal-core";

export const TITLE_MAX = 140;
export const EXCERPT_MAX = 300;
export const BODY_MAX = 50_000;
export const SLUG_MAX = 80;

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/** „Schöne Grüße!“ → „schoene-gruesse“ (nur a–z, 0–9, Bindestriche). */
export function slugify(input: string): string {
  const s = input
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => UMLAUTS[c] ?? c)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, "");
  return s || "beitrag";
}

/** Slugs, die mit festen Routen unter /blog kollidieren würden. */
const RESERVED_SLUGS = ["neu"];

/** Eindeutiger Slug: „titel“, sonst „titel-2“, „titel-3“ … (eigener Artikel ausgenommen). */
export async function uniqueSlug(db: DbOrTx, base: string, excludeId?: number): Promise<string> {
  const root = slugify(base).slice(0, SLUG_MAX - 4).replace(/-+$/g, "") || "beitrag";
  const rows = await db
    .select({ id: posts.id, slug: posts.slug })
    .from(posts)
    .where(or(eq(posts.slug, root), like(posts.slug, `${root}-%`)));
  const taken = new Set([...RESERVED_SLUGS, ...rows.filter((r) => r.id !== excludeId).map((r) => r.slug)]);
  if (!taken.has(root)) return root;
  for (let n = 2; ; n++) {
    const candidate = `${root}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Darf der Viewer diesen Artikel bearbeiten/löschen? */
export function canEditPost(
  viewer: Viewer,
  post: { authorKind: string; authorHouseholdId: number | null },
): boolean {
  if (viewer.kind === "admin") return true;
  if (!hasPermission(viewer, "post")) return false;
  return post.authorKind === "household" && post.authorHouseholdId === viewer.householdId;
}

export type PostInput = {
  title: string;
  slug?: string;
  excerpt: string | null;
  bodyMd: string;
  coverPhotoId: number | null;
  status: PostStatus;
};

export type PostWriteResult =
  | { ok: true; id: number; slug: string }
  | { ok: false; reason: "forbidden" | "missing" | "cover" };

/** Titelbild nur aus freigegebenen Fotos. */
async function validCover(db: DbOrTx, id: number | null): Promise<boolean> {
  if (id === null) return true;
  const row = await db.select({ id: photos.id }).from(photos).where(and(eq(photos.id, id), eq(photos.status, "freigegeben"))).get();
  return Boolean(row);
}

export async function createPost(db: DbOrTx, viewer: Viewer, input: PostInput, now: Date = new Date()): Promise<PostWriteResult> {
  if (!hasPermission(viewer, "post")) return { ok: false, reason: "forbidden" };
  if (!(await validCover(db, input.coverPhotoId))) return { ok: false, reason: "cover" };
  const slug = await uniqueSlug(db, input.slug?.trim() || input.title);
  const [row] = await db
    .insert(posts)
    .values({
      title: input.title,
      slug,
      excerpt: input.excerpt,
      bodyMd: input.bodyMd,
      coverPhotoId: input.coverPhotoId,
      status: input.status,
      publishedAt: input.status === "veröffentlicht" ? now.toISOString() : null,
      authorKind: viewer.kind === "admin" ? "admin" : "household",
      authorAdminId: viewer.kind === "admin" ? viewer.adminId : null,
      authorHouseholdId: viewer.kind === "guest" ? viewer.householdId : null,
    })
    .returning({ id: posts.id, slug: posts.slug });
  return { ok: true, id: row.id, slug: row.slug };
}

export async function updatePost(
  db: DbOrTx,
  viewer: Viewer,
  id: number,
  input: PostInput,
  now: Date = new Date(),
): Promise<PostWriteResult> {
  const existing = await db
    .select({ id: posts.id, authorKind: posts.authorKind, authorHouseholdId: posts.authorHouseholdId, publishedAt: posts.publishedAt, slug: posts.slug })
    .from(posts)
    .where(eq(posts.id, id))
    .get();
  if (!existing) return { ok: false, reason: "missing" };
  if (!canEditPost(viewer, existing)) return { ok: false, reason: "forbidden" };
  if (!(await validCover(db, input.coverPhotoId))) return { ok: false, reason: "cover" };
  const wanted = input.slug?.trim();
  const slug = wanted && slugify(wanted) !== existing.slug ? await uniqueSlug(db, wanted, id) : existing.slug;
  await db
    .update(posts)
    .set({
      title: input.title,
      slug,
      excerpt: input.excerpt,
      bodyMd: input.bodyMd,
      coverPhotoId: input.coverPhotoId,
      status: input.status,
      // Erstes Veröffentlichen setzt das Datum; Zurück auf Entwurf behält es (für erneutes Veröffentlichen).
      publishedAt: input.status === "veröffentlicht" ? (existing.publishedAt ?? now.toISOString()) : existing.publishedAt,
    })
    .where(eq(posts.id, id));
  return { ok: true, id, slug };
}

export async function deletePost(db: DbOrTx, viewer: Viewer, id: number): Promise<{ ok: boolean; reason?: "forbidden" | "missing" }> {
  const existing = await db
    .select({ authorKind: posts.authorKind, authorHouseholdId: posts.authorHouseholdId })
    .from(posts)
    .where(eq(posts.id, id))
    .get();
  if (!existing) return { ok: false, reason: "missing" };
  if (!canEditPost(viewer, existing)) return { ok: false, reason: "forbidden" };
  await db.delete(posts).where(eq(posts.id, id));
  return { ok: true };
}

export type EditablePost = {
  id: number;
  title: string;
  slug: string;
  excerpt: string | null;
  bodyMd: string;
  coverPhotoId: number | null;
  status: PostStatus;
  publishedAt: string | null;
  updatedAt: string;
  authorLabel: string;
};

const editableColumns = {
  id: posts.id,
  title: posts.title,
  slug: posts.slug,
  excerpt: posts.excerpt,
  bodyMd: posts.bodyMd,
  coverPhotoId: posts.coverPhotoId,
  status: posts.status,
  publishedAt: posts.publishedAt,
  updatedAt: posts.updatedAt,
  authorKind: posts.authorKind,
  authorHouseholdId: posts.authorHouseholdId,
  householdName: households.displayName,
};

/** Artikel, die der Viewer bearbeiten darf (Admin: alle; Gast: eigene). */
export async function listEditablePosts(db: DbOrTx, viewer: Viewer): Promise<EditablePost[]> {
  const query = db.select(editableColumns).from(posts).leftJoin(households, eq(households.id, posts.authorHouseholdId));
  const rows = await (viewer.kind === "admin"
    ? query
    : query.where(and(eq(posts.authorKind, "household"), eq(posts.authorHouseholdId, viewer.householdId)))
  ).orderBy(desc(posts.updatedAt), desc(posts.id));
  return rows.map(toEditable);
}

/** Einzelner Artikel zum Bearbeiten – null, wenn nicht vorhanden ODER nicht erlaubt. */
export async function loadEditablePost(db: DbOrTx, viewer: Viewer, by: { id: number } | { slug: string }): Promise<EditablePost | null> {
  const row = await db
    .select(editableColumns)
    .from(posts)
    .leftJoin(households, eq(households.id, posts.authorHouseholdId))
    .where("id" in by ? eq(posts.id, by.id) : eq(posts.slug, by.slug))
    .get();
  if (!row || !canEditPost(viewer, row)) return null;
  return toEditable(row);
}

function toEditable(row: {
  id: number;
  title: string;
  slug: string;
  excerpt: string | null;
  bodyMd: string;
  coverPhotoId: number | null;
  status: PostStatus;
  publishedAt: string | null;
  updatedAt: string;
  authorKind: string;
  authorHouseholdId: number | null;
  householdName: string | null;
}): EditablePost {
  const { authorKind, authorHouseholdId, householdName, ...rest } = row;
  return {
    ...rest,
    authorLabel: authorKind === "admin" ? "Admin" : authorHouseholdId ? (householdName ?? "Gast") : "Gast (gelöscht)",
  };
}

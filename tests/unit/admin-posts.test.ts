/** Blog-Rechte (Logik-Regel 5) und Slugs – gegen Temp-DB. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admins, households, photos, posts } from "@/db/schema";
import { canEditPost, createPost, deletePost, listEditablePosts, loadEditablePost, slugify, uniqueSlug, updatePost, type PostInput } from "@/lib/admin/posts";
import type { AdminViewer, Db, GuestViewer } from "@/lib/dal-core";
import { createTestDb } from "./helpers/test-db";

let db: Db;
let cleanup: () => void;
let writerA: GuestViewer, writerB: GuestViewer, reader: GuestViewer, admin: AdminViewer;

const input = (over: Partial<PostInput> = {}): PostInput => ({
  title: "Anreise-Tipps",
  excerpt: null,
  bodyMd: "Hallo",
  coverPhotoId: null,
  status: "entwurf",
  ...over,
});

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Db;
  cleanup = t.cleanup;
  const mk = async (name: string, canPost: boolean): Promise<GuestViewer> => {
    const [h] = await db.insert(households).values({ displayName: name, codeHash: `hash-${name}`, canPost }).returning({ id: households.id });
    return { kind: "guest", sessionId: "s", householdId: h.id, householdName: name, canPost, canUpload: false };
  };
  writerA = await mk("A", true);
  writerB = await mk("B", true);
  reader = await mk("C", false);
  const [a] = await db.insert(admins).values({ name: "Admin", passwordHash: "x" }).returning({ id: admins.id });
  admin = { kind: "admin", sessionId: "s", adminId: a.id, displayName: "Admin" };
});
afterAll(() => cleanup());

describe("Slugs", () => {
  it("slugify: Umlaute, Sonderzeichen, Länge", () => {
    expect(slugify("Schöne Grüße aus Köln!")).toBe("schoene-gruesse-aus-koeln");
    expect(slugify("  --Été 2027--  ")).toBe("ete-2027");
    expect(slugify("!!!")).toBe("beitrag");
    expect(slugify("a".repeat(200)).length).toBeLessThanOrEqual(80);
  });

  it("uniqueSlug zählt hoch und reserviert „neu“", async () => {
    await createPost(db, admin, input({ title: "Doppelt" }));
    expect(await uniqueSlug(db, "Doppelt")).toBe("doppelt-2");
    expect(await uniqueSlug(db, "neu")).toBe("neu-2");
  });
});

describe("Rechte (Logik-Regel 5)", () => {
  it("Gast ohne can_post darf nicht schreiben", async () => {
    expect(await createPost(db, reader, input())).toEqual({ ok: false, reason: "forbidden" });
  });

  it("Gast bearbeitet/löscht fremden Artikel → verboten; eigenen → erlaubt; Admin → alle", async () => {
    const own = await createPost(db, writerA, input({ title: "Von A" }));
    expect(own.ok).toBe(true);
    if (!own.ok) return;
    expect(await updatePost(db, writerB, own.id, input({ title: "gekapert" }))).toEqual({ ok: false, reason: "forbidden" });
    expect(await deletePost(db, writerB, own.id)).toEqual({ ok: false, reason: "forbidden" });
    expect(await loadEditablePost(db, writerB, { id: own.id })).toBeNull();
    expect(await loadEditablePost(db, writerB, { slug: own.slug })).toBeNull();

    const upd = await updatePost(db, writerA, own.id, input({ title: "Von A, neu", status: "veröffentlicht" }));
    expect(upd.ok).toBe(true);
    const row = await db.select().from(posts).where(eq(posts.id, own.id)).get();
    expect(row).toMatchObject({ title: "Von A, neu", status: "veröffentlicht", authorKind: "household", authorHouseholdId: writerA.householdId });
    expect(row!.publishedAt).not.toBeNull();

    // Recht entzogen → auch eigener Artikel nicht mehr bearbeitbar
    expect(canEditPost({ ...writerA, canPost: false }, row!)).toBe(false);

    expect((await updatePost(db, admin, own.id, input({ title: "Admin war hier" }))).ok).toBe(true);
    expect((await listEditablePosts(db, writerA)).map((p) => p.id)).toEqual([own.id]);
    expect((await listEditablePosts(db, writerB)).map((p) => p.id)).not.toContain(own.id);
    expect((await deletePost(db, writerA, own.id)).ok).toBe(true);
    expect(await db.select().from(posts).where(eq(posts.id, own.id))).toHaveLength(0);
  });

  it("Titelbild nur aus freigegebenen Fotos", async () => {
    const [p] = await db
      .insert(photos)
      .values({ blobPathname: "photos/aaaaaaaa.webp", bytes: 1, contentType: "image/webp", uploaderKind: "admin", status: "ausstehend" })
      .returning({ id: photos.id });
    expect(await createPost(db, admin, input({ coverPhotoId: p.id }))).toEqual({ ok: false, reason: "cover" });
    await db.update(photos).set({ status: "freigegeben" }).where(eq(photos.id, p.id));
    expect((await createPost(db, admin, input({ coverPhotoId: p.id }))).ok).toBe(true);
  });
});

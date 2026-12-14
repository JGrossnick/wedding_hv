import { servePhoto } from "@/lib/photos";

/** Vorschaubild – nur mit Sitzung. */
export async function GET(_request: Request, ctx: RouteContext<"/api/fotos/[id]/thumb">) {
  const { id } = await ctx.params;
  return servePhoto(id, "thumb");
}

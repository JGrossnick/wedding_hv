import { servePhoto } from "@/lib/photos";

/** Foto in voller (bereits verkleinerter) Größe – nur mit Sitzung. */
export async function GET(_request: Request, ctx: RouteContext<"/api/fotos/[id]">) {
  const { id } = await ctx.params;
  return servePhoto(id, "full");
}

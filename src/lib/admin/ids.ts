import { z } from "zod";

/** Positive ID aus URL/Formular (sonst null). */
export function parseId(value: unknown): number | null {
  const parsed = z.coerce.number().int().positive().max(1_000_000_000).safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Design-System-Vorschau (`/designsystem`) nur in der lokalen Entwicklung (`next dev`). */
export function isDesignsystemEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === "development";
}

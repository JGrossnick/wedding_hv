import type { SettingKey } from "@/db/settings-keys";

/** Darstellung der Einstellungen im Formular. */
export const DATETIME_KEYS: SettingKey[] = ["wedding_date", "rsvp_deadline"];
export const BOOL_KEYS: SettingKey[] = ["photo_uploads_enabled", "photos_require_approval"];
export const MB_KEYS: SettingKey[] = ["photo_storage_limit_bytes", "upload_max_bytes"];
/** Werden an anderer Stelle gepflegt (Paarfoto unter „Fotos“). */
export const HIDDEN_KEYS: SettingKey[] = ["hero_photo_id"];

export const SETTING_GROUPS: { title: string; keys: SettingKey[]; hints?: Partial<Record<SettingKey, string>> }[] = [
  {
    title: "Brautpaar und Hochzeit",
    keys: ["partner_1_name", "partner_2_name", "site_title", "wedding_date", "wedding_place"],
    hints: { site_title: "Erscheint im Torbogen auf der Startseite.", wedding_date: "Ortszeit Deutschland" },
  },
  {
    title: "Zusage und Kontakt",
    keys: ["rsvp_deadline", "contact_email"],
    hints: { rsvp_deadline: "Danach können Gäste ihre Antwort nur noch ansehen (Admins können weiter ändern)." },
  },
  {
    title: "Fotos",
    keys: ["photo_uploads_enabled", "photos_require_approval", "photo_storage_limit_bytes", "upload_max_bytes", "photo_max_dimension"],
    hints: {
      photo_storage_limit_bytes: "In MB. Vercel Blob (kostenlos) hat 1000 MB – bitte darunter bleiben.",
      upload_max_bytes: "In MB. Fotos werden vorher im Browser verkleinert; mehr als 4 MB pro Foto sind technisch nicht möglich.",
      photo_max_dimension: "Längste Kante des gespeicherten Fotos (640–2048 px).",
    },
  },
  {
    title: "Technik",
    keys: ["timezone", "public_url"],
    hints: { public_url: "Für QR-Codes, z. B. https://hochzeit.example.org – leer = automatisch." },
  },
];

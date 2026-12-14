import { describe, expect, it } from "vitest";
import {
  coupleNames,
  crossCheckSettings,
  defaultSettingRows,
  parseSetting,
  resolveSettings,
  SETTING_KEYS,
  SETTINGS,
  serializeSetting,
} from "@/db/settings-keys";

describe("settings-keys", () => {
  it("alle Defaults erfüllen ihr Schema und sind fachlich stimmig", () => {
    for (const key of SETTING_KEYS) {
      expect(parseSetting(key, SETTINGS[key].default).success, key).toBe(true);
    }
    const { settings, invalidKeys } = resolveSettings(defaultSettingRows());
    expect(invalidKeys).toEqual([]);
    expect(crossCheckSettings(settings)).toEqual([]);
    expect(coupleNames(settings)).toBe("Viviane & Hannes");
    expect(settings.wedding_date.startsWith("2027-09-18")).toBe(true);
  });

  it("ersetzt fehlende und ungültige Werte durch Defaults", () => {
    const { settings, invalidKeys } = resolveSettings([
      { key: "upload_max_bytes", value: "abc" },
      { key: "photo_uploads_enabled", value: "false" },
      { key: "unbekannt", value: "x" },
    ]);
    expect(invalidKeys).toEqual(["upload_max_bytes"]);
    expect(settings.upload_max_bytes).toBe(15 * 1024 * 1024);
    expect(settings.photo_uploads_enabled).toBe(false);
    expect(settings.partner_1_name).toBe("Viviane");
  });

  it("validiert Eingaben beim Speichern", () => {
    expect(serializeSetting("upload_max_bytes", " 2000000 ")).toEqual({ success: true, value: "2000000" });
    expect(serializeSetting("upload_max_bytes", "").success).toBe(false);
    expect(serializeSetting("wedding_date", "18.09.2027").success).toBe(false);
    expect(serializeSetting("contact_email", "kein-mail").success).toBe(false);
    expect(serializeSetting("timezone", "Mars/Olympus").success).toBe(false);
    expect(serializeSetting("photo_uploads_enabled", "true")).toEqual({ success: true, value: "true" });
  });

  it("meldet Frist nach Hochzeitsdatum", () => {
    const { settings } = resolveSettings([{ key: "rsvp_deadline", value: "2027-10-01T00:00:00+02:00" }]);
    expect(crossCheckSettings(settings)).toHaveLength(1);
  });
});

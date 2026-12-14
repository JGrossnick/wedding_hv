import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { formatDateShort, formatTime } from "@/components/site/format";
import { Card, Heading, SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { settings as settingsTable } from "@/db/schema";
import { SETTINGS, SETTING_KEYS, resolveSettings, type SettingKey } from "@/db/settings-keys";
import { listAdmins } from "@/lib/admin/admins";
import { isoToZonedLocal } from "@/lib/datetime";
import { requireAdmin } from "@/lib/dal";
import { AdminList, ChangePasswordForm, NewAdminForm } from "./AdminForms";
import { DATETIME_KEYS, MB_KEYS } from "./fields";
import { SettingsForm, type SettingFieldValue } from "./SettingsForm";

export const metadata: Metadata = { title: "Einstellungen" };

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader eyebrow="Verwaltung" title="Einstellungen" description="Namen, Datum, Fristen, Foto-Grenzen und Admin-Zugänge." />
      <Suspense fallback={<SkeletonText lines={10} />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

function formValue(key: SettingKey, value: unknown): string {
  if (DATETIME_KEYS.includes(key)) return isoToZonedLocal(String(value));
  if (MB_KEYS.includes(key)) return (Number(value) / 1_000_000).toLocaleString("de-DE", { maximumFractionDigits: 1, useGrouping: false });
  return String(value);
}

async function SettingsContent() {
  const admin = await requireAdmin();
  const rows = await db.select({ key: settingsTable.key, value: settingsTable.value }).from(settingsTable);
  const { settings, invalidKeys } = resolveSettings(rows);
  const values = Object.fromEntries(
    SETTING_KEYS.map((key) => [key, { key, label: SETTINGS[key].label, value: formValue(key, settings[key]) }]),
  ) as Record<SettingKey, SettingFieldValue>;
  const admins = (await listAdmins(db)).map((a) => ({
    id: a.id,
    name: a.name,
    disabled: a.disabled,
    isSelf: a.id === admin.adminId,
    lastLogin: a.lastLoginAt ? `${formatDateShort(a.lastLoginAt)}, ${formatTime(a.lastLoginAt)} Uhr` : null,
  }));

  return (
    <div className="flex max-w-reading flex-col gap-12">
      <section aria-labelledby="website" className="flex flex-col gap-4">
        <Heading level={2} size="md" id="website">
          Website
        </Heading>
        {invalidKeys.length > 0 ? (
          <p className="text-base text-warning">
            {invalidKeys.length} gespeicherte Werte waren ungültig und werden durch Standardwerte ersetzt. Bitte prüfe und speichere.
          </p>
        ) : null}
        <SettingsForm values={values} />
      </section>

      <section aria-labelledby="admins" className="flex flex-col gap-4">
        <Heading level={2} size="md" id="admins">
          Admins
        </Heading>
        <p className="text-base text-ink-muted">Jede Person hat ein eigenes Passwort. Der letzte aktive Admin kann nicht deaktiviert werden.</p>
        <AdminList admins={admins} />
        <Card className="flex flex-col gap-4">
          <Heading level={3} size="sm">
            Weiteren Admin anlegen
          </Heading>
          <NewAdminForm />
        </Card>
        <Card className="flex flex-col gap-4">
          <Heading level={3} size="sm">
            Eigenes Passwort ändern
          </Heading>
          <ChangePasswordForm />
        </Card>
      </section>

      <section aria-labelledby="datenschutz" className="flex flex-col gap-3">
        <Heading level={2} size="md" id="datenschutz">
          Datenschutz
        </Heading>
        <p className="text-base text-ink">
          <Link href="/admin/einstellungen/datenschutz" className="prose-link">
            Daten nach der Hochzeit löschen
          </Link>
        </p>
      </section>
    </div>
  );
}

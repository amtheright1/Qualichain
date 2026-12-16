import { IndustrialForm, IndustrialPanel } from "@/components/industrial-form";
import { Badge } from "@/components/ui";
import type { Locale } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";

type Entry = { id: string; code: string; name: string; updatedAt: Date; archived?: boolean };
export function DirectoryControls({
  row,
  target,
  define,
  archive,
  locale,
}: {
  row: Entry;
  target: "family" | "location" | "resource";
  define: boolean;
  archive: boolean;
  locale: Locale;
}) {
  const fr = locale === "fr",
    tr = industrialLabels(locale);
  if (row.archived) return <Badge>{tr("archived")}</Badge>;
  const hidden = { id: row.id, target, expectedUpdatedAt: row.updatedAt.toISOString() };
  const reason = { name: "reason", label: tr("reason"), required: true };
  return (
    <>
      {define && (
        <IndustrialPanel locale={locale} title={(fr ? "Renommer " : "Rename ") + row.code}>
          <IndustrialForm
            locale={locale}
            operation="directoryEdit"
            hidden={{ ...hidden, action: "rename" }}
            fields={[
              { name: "name", initial: row.name, label: tr("designation"), required: true },
              reason,
            ]}
          />
        </IndustrialPanel>
      )}
      {archive && target !== "resource" && (
        <IndustrialPanel locale={locale} title={(fr ? "Archiver " : "Archive ") + row.code}>
          <p>
            {fr
              ? "Les éléments encore utilisés sont protégés. Cette action est définitive."
              : "Items in use are protected. This action is permanent."}
          </p>
          <IndustrialForm
            locale={locale}
            operation="directoryEdit"
            hidden={{ ...hidden, action: "archive" }}
            destructive
            submitLabel={fr ? "Confirmer l’archivage" : "Confirm archive"}
            fields={[reason]}
          />
        </IndustrialPanel>
      )}
    </>
  );
}

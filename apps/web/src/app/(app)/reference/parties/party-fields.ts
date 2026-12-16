import type { industrialParties } from "@qualichain/db/schema";
import type { IndustrialField } from "@/components/industrial-form";
import type { Locale } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";

export function partyFields(
  locale: Locale,
  party?: typeof industrialParties.$inferSelect,
): IndustrialField[] {
  const tr = industrialLabels(locale);
  const labels = {
    sector: "industry",
    country: "country",
    address: "address",
    qualityContact: "qualityContact",
    qualityEmail: "qualityEmail",
    externalReference: "externalRef",
  } as const;
  return [
    ...(party
      ? []
      : [
          {
            name: "kind",
            label: locale === "fr" ? "Type de partenaire" : "Partner type",
            type: "select" as const,
            required: true,
            options: (["customer", "supplier"] as const).map((value) => ({
              value,
              label: tr(value),
            })),
          },
          { name: "code", label: tr("code"), required: true },
        ]),
    { name: "name", label: tr("companyName"), required: true, initial: party?.name },
    ...Object.entries(labels).map(([name, label]) => ({
      name,
      label: tr(label),
      initial: party?.[name as keyof typeof labels] ?? undefined,
    })),
  ];
}

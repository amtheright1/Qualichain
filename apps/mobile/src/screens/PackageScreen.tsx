import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { parseWorkPackagePayload, type WorkPackageCharacteristic } from "../domain/work-package";
import {
  formatDateTime,
  formatNumber,
  type Locale,
  translate,
  translateError,
} from "../i18n/messages";
import { useOffline } from "../state/offline-store";
import { Card, KeyValueRow, PrimaryButton, SectionTitle } from "../ui/components";
import { colors, radius, spacing } from "../ui/theme";

function shortId(value: string): string {
  return value.length > 18 ? `${value.slice(0, 10)}…${value.slice(-4)}` : value;
}

function limitText(locale: Locale, characteristic: WorkPackageCharacteristic): string {
  if (characteristic.lowerLimit === null && characteristic.upperLimit === null) {
    return translate(locale, "common.notAvailable");
  }
  const lower =
    characteristic.lowerLimit === null ? "—" : formatNumber(locale, characteristic.lowerLimit);
  const upper =
    characteristic.upperLimit === null ? "—" : formatNumber(locale, characteristic.upperLimit);
  return `${lower} – ${upper} ${characteristic.unit ?? ""}`.trim();
}

export function PackageScreen({ locale }: { locale: Locale }) {
  const { ready, error, workPackage, loadDemoPackage } = useOffline();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const payload = workPackage ? parseWorkPackagePayload(workPackage.payload) : null;

  async function handleLoadDemo() {
    setBusy(true);
    setActionError(null);
    try {
      await loadDemoPackage();
    } catch (loadError) {
      setActionError(loadError instanceof Error ? loadError.message : "mobile_storage_error");
    } finally {
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Card>
          <Text style={styles.loading}>{translate(locale, "common.loading")}</Text>
        </Card>
      </ScrollView>
    );
  }

  const displayedError = error ?? actionError;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <SectionTitle
        title={translate(locale, "package.title")}
        hint={translate(locale, "package.subtitle")}
      />

      {displayedError ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorTitle}>{translate(locale, "common.error")}</Text>
          <Text style={styles.errorBody} selectable>
            {translateError(locale, displayedError)}
          </Text>
        </Card>
      ) : null}

      {!payload ? (
        <Card>
          <Text style={styles.emptyTitle}>{translate(locale, "package.emptyTitle")}</Text>
          <Text style={styles.emptyBody}>{translate(locale, "package.emptyBody")}</Text>
          <View style={styles.buttonSpacing}>
            <PrimaryButton
              label={translate(locale, "package.loadDemo")}
              onPress={handleLoadDemo}
              loading={busy}
            />
          </View>
        </Card>
      ) : (
        <>
          <Card>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>{translate(locale, "package.metadata")}</Text>
              <View style={styles.demoChip}>
                <Text style={styles.demoChipText}>{translate(locale, "demo.short")}</Text>
              </View>
            </View>
            <KeyValueRow
              label={translate(locale, "package.project")}
              value={shortId(payload.projectId)}
            />
            <KeyValueRow
              label={translate(locale, "package.site")}
              value={shortId(payload.siteId)}
            />
            <KeyValueRow
              label={translate(locale, "package.workstation")}
              value={payload.workstationId ?? translate(locale, "common.none")}
            />
            <KeyValueRow
              label={translate(locale, "package.phase")}
              value={payload.phaseCode ?? translate(locale, "common.none")}
            />
            <KeyValueRow
              label={translate(locale, "package.planRevision")}
              value={
                payload.planRevisionId
                  ? `${shortId(payload.planRevisionId)} · v${payload.planRevisionVersion ?? "—"}`
                  : translate(locale, "common.none")
              }
            />
            <KeyValueRow
              label={translate(locale, "package.version")}
              value={String(workPackage?.version ?? 1)}
            />
            <KeyValueRow
              label={translate(locale, "package.etag")}
              value={shortId(workPackage?.etag ?? "")}
            />
            <KeyValueRow
              label={translate(locale, "package.generatedAt")}
              value={formatDateTime(locale, workPackage?.fetchedAt ?? "")}
            />
          </Card>

          {payload.notices.map((notice) => (
            <Card key={notice} style={styles.noticeCard}>
              <Text style={styles.noticeLabel}>{translate(locale, "package.notice")}</Text>
              <Text style={styles.noticeText}>{notice}</Text>
            </Card>
          ))}

          <SectionTitle
            title={`${translate(locale, "package.characteristics")} (${payload.characteristics.length})`}
          />
          {payload.characteristics.map((characteristic) => (
            <Card key={characteristic.id} style={styles.itemCard}>
              <View style={styles.itemHeader}>
                <Text style={styles.itemCode}>{characteristic.code}</Text>
                {characteristic.classCode ? (
                  <View style={styles.classChip}>
                    <Text style={styles.classChipText}>{characteristic.classCode}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.itemName}>{characteristic.name}</Text>
              <Text style={styles.itemMeta}>
                {translate(locale, "package.limits")} : {limitText(locale, characteristic)}
              </Text>
            </Card>
          ))}

          <SectionTitle
            title={`${translate(locale, "package.instruments")} (${payload.instruments.length})`}
          />
          {payload.instruments.map((instrument) => (
            <Card key={instrument.id} style={styles.itemCard}>
              <View style={styles.itemHeader}>
                <Text style={styles.itemCode}>{instrument.code}</Text>
                <Text style={styles.itemStatus}>
                  {instrument.status === "active"
                    ? translate(locale, "package.status.active")
                    : instrument.status === "withdrawn"
                      ? translate(locale, "package.status.withdrawn")
                      : instrument.status}
                </Text>
              </View>
              <Text style={styles.itemName}>{instrument.name}</Text>
              <Text style={styles.itemMeta}>
                {translate(locale, "package.resolution")} :{" "}
                {formatNumber(locale, instrument.resolution)} {instrument.unit}
              </Text>
            </Card>
          ))}

          <SectionTitle
            title={`${translate(locale, "package.ruleSets")} (${payload.ruleSets.length})`}
          />
          {payload.ruleSets.map((ruleSet) => (
            <Card key={ruleSet.id} style={styles.itemCard}>
              <Text style={styles.itemCode}>
                {ruleSet.code} · v{ruleSet.version}
              </Text>
              <Text style={styles.itemMeta}>
                {ruleSet.chartKind} ·{" "}
                {ruleSet.validated
                  ? translate(locale, "package.validated")
                  : translate(locale, "package.notValidated")}
              </Text>
            </Card>
          ))}

          <SectionTitle title={`${translate(locale, "package.lines")} (${payload.lines.length})`} />
          {payload.lines.map((line) => (
            <Card key={line.id} style={styles.itemCard}>
              <Text style={styles.itemMeta}>{line.sourceControlText || line.id}</Text>
              {line.measurementMethod ? (
                <Text style={styles.itemMeta}>{line.measurementMethod}</Text>
              ) : null}
              {line.sample || line.frequency ? (
                <Text style={styles.itemMeta}>
                  {[line.sample, line.frequency].filter(Boolean).join(" · ")}
                </Text>
              ) : null}
            </Card>
          ))}

          <Card style={styles.sourceCard}>
            <Text style={styles.sourceLabel}>{translate(locale, "demo.short")}</Text>
            <Text style={styles.sourceText}>{translate(locale, "package.demoSourceNote")}</Text>
            <Text style={styles.sourceText}>{translate(locale, "package.offlineNote")}</Text>
          </Card>

          <View style={styles.buttonSpacing}>
            <PrimaryButton
              label={translate(locale, "package.replaceDemo")}
              onPress={handleLoadDemo}
              loading={busy}
              tone="secondary"
            />
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xl * 2,
    gap: spacing.md,
  },
  loading: {
    color: colors.inkMuted,
    fontSize: 14,
  },
  errorCard: {
    borderColor: colors.redSoft,
    backgroundColor: "#fff5f5",
  },
  errorTitle: {
    color: colors.red,
    fontSize: 13,
    fontWeight: "800",
  },
  errorBody: {
    color: colors.red,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "700",
  },
  emptyBody: {
    color: colors.inkMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  buttonSpacing: {
    marginTop: spacing.md,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  demoChip: {
    backgroundColor: colors.amberSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  demoChipText: {
    color: colors.amber,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  noticeCard: {
    backgroundColor: colors.amberSoft,
    borderColor: colors.amberBorder,
  },
  noticeLabel: {
    color: colors.amber,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  noticeText: {
    color: "#7c4a03",
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 4,
  },
  itemCard: {
    padding: spacing.md,
    gap: 4,
  },
  itemHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  itemCode: {
    color: colors.teal,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  itemName: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "600",
  },
  itemMeta: {
    color: colors.inkMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  itemStatus: {
    color: colors.inkMuted,
    fontSize: 11,
    fontWeight: "700",
  },
  classChip: {
    backgroundColor: colors.tealSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  classChipText: {
    color: colors.teal,
    fontSize: 10,
    fontWeight: "800",
  },
  sourceCard: {
    backgroundColor: "#f8fafc",
  },
  sourceLabel: {
    color: colors.amber,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  sourceText: {
    color: colors.inkMuted,
    fontSize: 11.5,
    lineHeight: 17,
    marginTop: 4,
  },
});

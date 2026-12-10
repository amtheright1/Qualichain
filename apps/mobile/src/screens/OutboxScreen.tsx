import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import {
  countStatuses,
  filterOutbox,
  isSimulated,
  OUTBOX_FILTERS,
  type OutboxFilter,
} from "../domain/outbox";
import { DEMO_WORK_PACKAGE } from "../domain/work-package";
import {
  formatDateTime,
  type Locale,
  type MessageKey,
  translate,
  translateError,
} from "../i18n/messages";
import type { OutboxRecord, SyncStatus } from "../offline/types";
import { useOffline } from "../state/offline-store";
import { Card, PrimaryButton, SectionTitle, StatusPill } from "../ui/components";
import { colors, radius, spacing } from "../ui/theme";

const COUNT_STATUSES: readonly SyncStatus[] = ["pending", "synced", "conflict", "rejected"];

const FILTER_LABEL: Record<OutboxFilter, MessageKey> = {
  all: "outbox.filter.all",
  pending: "outbox.filter.pending",
  synced: "outbox.filter.synced",
  conflict: "outbox.filter.conflict",
  rejected: "outbox.filter.rejected",
};

function shortId(value: string): string {
  return value.length > 18 ? `${value.slice(0, 10)}…${value.slice(-4)}` : value;
}

function textField(record: OutboxRecord, key: string): string {
  const value = record.measurement[key];
  return typeof value === "string" ? value : "";
}

function numericField(record: OutboxRecord, key: string): number | null {
  const value = record.measurement[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function measurementValue(record: OutboxRecord): string {
  const value = numericField(record, "value");
  const unit = textField(record, "unit");
  if (value === null) return "—";
  return `${value}${unit ? ` ${unit}` : ""}`;
}

export function OutboxScreen({ locale }: { locale: Locale }) {
  const {
    ready,
    records,
    pendingCount,
    workPackage,
    lastSimulation,
    simulateFlush,
    syncReal,
    refresh,
  } = useOffline();
  const [filter, setFilter] = useState<OutboxFilter>("all");
  const [simulating, setSimulating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const counts = countStatuses(records);
  const filtered = [...filterOutbox(records, filter)].reverse();
  const demoPackage = workPackage?.etag === DEMO_WORK_PACKAGE.etag;

  async function handleSync() {
    setSyncing(true);
    setError(null);
    setMessage(null);
    try {
      const summary = await syncReal({ baseUrl, tenantId, sessionToken });
      if (!summary || summary.sent === 0) {
        setMessage(translate(locale, summary?.failed ? "outbox.retryPending" : "outbox.noPending"));
      } else {
        setMessage(
          translate(locale, "outbox.syncDone", {
            synced: summary.synced,
            conflict: summary.conflict,
            rejected: summary.rejected,
          }),
        );
      }
    } catch (syncError) {
      setError(
        translateError(
          locale,
          syncError instanceof Error ? syncError.message : "mobile_http_response_invalid",
        ),
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleSimulate() {
    setSimulating(true);
    setError(null);
    setMessage(null);
    try {
      const summary = await simulateFlush();
      if (!summary || summary.sent === 0) {
        setMessage(translate(locale, "outbox.noPending"));
      } else {
        setMessage(
          translate(locale, "outbox.simulationDone", {
            synced: summary.synced,
            conflict: summary.conflict,
            rejected: summary.rejected,
          }),
        );
      }
    } catch (simulationError) {
      setError(
        translateError(
          locale,
          simulationError instanceof Error ? simulationError.message : "mobile_storage_error",
        ),
      );
    } finally {
      setSimulating(false);
    }
  }

  async function handleRefresh() {
    setError(null);
    try {
      await refresh();
    } catch (refreshError) {
      setError(
        translateError(
          locale,
          refreshError instanceof Error ? refreshError.message : "mobile_storage_error",
        ),
      );
    }
  }

  if (!ready) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Card>
          <Text style={styles.muted}>{translate(locale, "common.loading")}</Text>
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <SectionTitle
        title={translate(locale, "outbox.title")}
        hint={translate(locale, "outbox.subtitle")}
      />

      <View style={styles.countGrid}>
        {COUNT_STATUSES.map((status) => (
          <View key={status} style={styles.countCard}>
            <StatusPill locale={locale} status={status} />
            <Text style={styles.countNumber}>{counts[status]}</Text>
          </View>
        ))}
      </View>

      <Card style={styles.syncCard}>
        <Text style={styles.syncNote}>{translate(locale, "outbox.syncConfigNote")}</Text>
        <TextInput
          accessibilityLabel={translate(locale, "outbox.serverUrl")}
          placeholder={translate(locale, "outbox.serverUrl")}
          value={baseUrl}
          onChangeText={setBaseUrl}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextInput
          accessibilityLabel={translate(locale, "outbox.tenantId")}
          placeholder={translate(locale, "outbox.tenantId")}
          value={tenantId}
          onChangeText={setTenantId}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextInput
          accessibilityLabel={translate(locale, "outbox.sessionToken")}
          placeholder={translate(locale, "outbox.sessionToken")}
          value={sessionToken}
          onChangeText={setSessionToken}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <PrimaryButton
          label={translate(locale, "outbox.sync")}
          onPress={handleSync}
          loading={syncing}
          disabled={
            syncing ||
            demoPackage ||
            pendingCount === 0 ||
            !baseUrl.trim() ||
            !tenantId.trim() ||
            !sessionToken.trim()
          }
          accessibilityHint={translate(
            locale,
            demoPackage ? "outbox.demoSyncUnavailable" : "outbox.syncConfigNote",
          )}
        />
        {demoPackage ? (
          <Text style={styles.syncNote}>{translate(locale, "outbox.demoSyncUnavailable")}</Text>
        ) : null}
      </Card>

      <Card style={styles.simulationCard}>
        <Text style={styles.simulationTitle}>{translate(locale, "outbox.simulate")}</Text>
        <Text style={styles.simulationNote}>{translate(locale, "outbox.simulationNote")}</Text>
        <View style={styles.spacedButton}>
          <PrimaryButton
            label={translate(locale, simulating ? "outbox.simulating" : "outbox.simulate")}
            onPress={handleSimulate}
            loading={simulating}
            disabled={pendingCount === 0}
            tone="warning"
          />
        </View>
      </Card>

      {lastSimulation ? (
        <View style={styles.simulatedBanner}>
          <Text style={styles.simulatedBannerTitle}>{translate(locale, "demo.simulation")}</Text>
          <Text style={styles.simulatedBannerBody}>
            {translate(locale, "outbox.simulationDone", {
              synced: lastSimulation.synced,
              conflict: lastSimulation.conflict,
              rejected: lastSimulation.rejected,
            })}{" "}
            · {formatDateTime(locale, lastSimulation.at)}
          </Text>
        </View>
      ) : null}

      {message ? (
        <View style={styles.successBanner}>
          <Text style={styles.successText}>{message}</Text>
        </View>
      ) : null}
      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.filterRow}>
          {OUTBOX_FILTERS.map((entry) => {
            const selected = filter === entry;
            const count = entry === "all" ? records.length : counts[entry];
            return (
              <View key={entry} style={styles.filterItem}>
                <PrimaryButton
                  label={`${translate(locale, FILTER_LABEL[entry])} (${count})`}
                  onPress={() => setFilter(entry)}
                  tone={selected ? "primary" : "secondary"}
                />
              </View>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.listHeader}>
        <Text style={styles.listCount}>
          {translate(locale, FILTER_LABEL[filter])} : {filtered.length}
        </Text>
        <View style={styles.refreshButton}>
          <PrimaryButton
            label={translate(locale, "common.refresh")}
            onPress={handleRefresh}
            tone="secondary"
          />
        </View>
      </View>

      {records.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>{translate(locale, "outbox.empty")}</Text>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>{translate(locale, "outbox.filterEmpty")}</Text>
        </Card>
      ) : (
        filtered.map((record) => (
          <Card key={record.clientMutationId} style={styles.recordCard}>
            <View style={styles.recordHeader}>
              <StatusPill locale={locale} status={record.status} />
              {isSimulated(record) ? (
                <View style={styles.simulatedTag}>
                  <Text style={styles.simulatedTagText}>
                    {translate(locale, "outbox.simulatedTag")}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.recordValue}>{measurementValue(record)}</Text>
            <Text style={styles.recordMeta}>
              {translate(locale, "outbox.lot")} : {textField(record, "lot") || "—"}
            </Text>
            <Text style={styles.recordMeta}>
              {translate(locale, "outbox.createdAt")} : {formatDateTime(locale, record.createdAt)}
            </Text>
            <Text style={styles.recordMeta} selectable>
              {translate(locale, "outbox.clientId")} : {shortId(record.clientMutationId)}
            </Text>
            {record.serverId ? (
              <Text style={styles.recordMeta} selectable>
                {translate(locale, "outbox.serverId")} : {record.serverId}
              </Text>
            ) : null}
            {record.attempts > 0 ? (
              <Text style={styles.recordMeta}>
                {translate(locale, "outbox.attempts", { count: record.attempts })}
              </Text>
            ) : null}
            {record.lastError ? (
              <Text style={styles.recordError}>
                {translate(locale, "outbox.error")} : {translateError(locale, record.lastError)}
              </Text>
            ) : null}
          </Card>
        ))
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
  muted: {
    color: colors.inkMuted,
    fontSize: 14,
  },
  countGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  countCard: {
    flexGrow: 1,
    flexBasis: "46%",
    minWidth: 140,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  countNumber: {
    color: colors.ink,
    fontSize: 26,
    fontWeight: "800",
  },
  syncCard: {
    gap: spacing.sm,
  },
  syncNote: {
    color: colors.inkMuted,
    fontSize: 11.5,
    lineHeight: 17,
  },
  simulationCard: {
    backgroundColor: colors.amberSoft,
    borderColor: colors.amberBorder,
  },
  simulationTitle: {
    color: colors.amber,
    fontSize: 13,
    fontWeight: "800",
  },
  simulationNote: {
    color: "#7c4a03",
    fontSize: 11.5,
    lineHeight: 17,
    marginTop: 4,
  },
  spacedButton: {
    marginTop: spacing.md,
  },
  simulatedBanner: {
    backgroundColor: colors.amberSoft,
    borderWidth: 1,
    borderColor: colors.amberBorder,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  simulatedBannerTitle: {
    color: colors.amber,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  simulatedBannerBody: {
    color: "#7c4a03",
    fontSize: 11.5,
    lineHeight: 17,
    marginTop: 3,
  },
  successBanner: {
    backgroundColor: colors.greenSoft,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  successText: {
    color: colors.green,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "600",
  },
  errorBanner: {
    backgroundColor: colors.redSoft,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  errorText: {
    color: colors.red,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "600",
  },
  filterRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  filterItem: {
    minWidth: 110,
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  listCount: {
    color: colors.inkMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  refreshButton: {
    minWidth: 130,
  },
  emptyText: {
    color: colors.inkMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  recordCard: {
    gap: 5,
  },
  recordHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  recordValue: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: "800",
  },
  recordMeta: {
    color: colors.inkMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  recordError: {
    color: colors.red,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "600",
  },
  simulatedTag: {
    backgroundColor: colors.amberSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  simulatedTagText: {
    color: colors.amber,
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
});

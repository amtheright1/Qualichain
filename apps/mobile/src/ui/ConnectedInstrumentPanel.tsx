import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  INSTRUMENT_PROTOCOLS,
  type InstrumentProtocol,
  type InstrumentReading,
  readingMatchesInstrument,
} from "../domain/instrument";
import type { WorkPackageInstrument } from "../domain/work-package";
import {
  formatDateTime,
  formatNumber,
  type Locale,
  type MessageKey,
  translate,
  translateError,
} from "../i18n/messages";
import { useInstrument } from "../state/instrument-store";
import { Card, PrimaryButton } from "./components";
import { colors, radius, spacing } from "./theme";

const PROTOCOL_LABEL: Record<InstrumentProtocol, MessageKey> = {
  simulated_bluetooth: "instrument.protocol.simulated_bluetooth",
  simulated_usb: "instrument.protocol.simulated_usb",
};

export function ConnectedInstrumentPanel({
  locale,
  instrument,
  expectedUnit,
  onApplyReading,
}: {
  locale: Locale;
  instrument: WorkPackageInstrument | null;
  expectedUnit: string | null;
  onApplyReading: (reading: InstrumentReading) => void;
}) {
  const { protocol, connected, reading, error, setProtocol, pair, disconnect, read, clearError } =
    useInstrument();
  const [applied, setApplied] = useState(false);

  const inScope = !!instrument && connected?.instrumentId === instrument.id;
  const applicable = readingMatchesInstrument(reading, instrument);

  function handlePair() {
    if (!instrument) return;
    pair(instrument);
    setApplied(false);
  }

  function handleRead() {
    read(expectedUnit ? { expectedUnit } : undefined);
    setApplied(false);
  }

  function handleApply() {
    if (!reading || !applicable) return;
    onApplyReading(reading);
    setApplied(true);
  }

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>{translate(locale, "instrument.connectedTitle")}</Text>
        <View style={styles.demoChip}>
          <Text style={styles.demoChipText}>{translate(locale, "demo.short")}</Text>
        </View>
      </View>
      <Text style={styles.hint}>{translate(locale, "instrument.connectedHint")}</Text>

      <Text style={styles.fieldLabel}>{translate(locale, "instrument.protocol")}</Text>
      <View style={styles.protocolRow}>
        {INSTRUMENT_PROTOCOLS.map((entry) => {
          const selected = protocol === entry;
          return (
            <Pressable
              key={entry}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                setProtocol(entry);
                setApplied(false);
                clearError();
              }}
              style={[styles.protocolChip, selected && styles.protocolChipSelected]}
            >
              <Text style={[styles.protocolLabel, selected && styles.protocolLabelSelected]}>
                {translate(locale, PROTOCOL_LABEL[entry])}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.deviceBox}>
        <Text style={styles.deviceState}>
          {connected
            ? translate(locale, "instrument.paired")
            : translate(locale, "instrument.notPaired")}
        </Text>
        {connected ? (
          <>
            <Text style={styles.deviceId}>{connected.deviceId}</Text>
            <Text style={styles.deviceMeta}>
              {connected.code} · {connected.unit} · {formatNumber(locale, connected.resolution)}
            </Text>
            <Text style={styles.deviceMeta}>
              {translate(locale, "instrument.attributed", {
                device: connected.deviceId,
                protocol: translate(locale, PROTOCOL_LABEL[connected.protocol]),
              })}
            </Text>
          </>
        ) : null}
      </View>

      <PrimaryButton
        label={translate(locale, connected ? "instrument.repair" : "instrument.pair")}
        onPress={handlePair}
        disabled={!instrument}
        tone="secondary"
      />
      {connected ? (
        <View style={styles.buttonGap}>
          <PrimaryButton
            label={translate(locale, "instrument.disconnect")}
            onPress={() => {
              disconnect();
              setApplied(false);
            }}
            tone="secondary"
          />
        </View>
      ) : null}

      <View style={styles.buttonGap}>
        <PrimaryButton
          label={translate(locale, "instrument.read")}
          onPress={handleRead}
          disabled={!inScope}
        />
      </View>

      {reading ? (
        <View style={styles.readingBox}>
          <Text style={styles.readingLabel}>{translate(locale, "instrument.reading")}</Text>
          <View style={styles.readingRow}>
            <Text style={styles.readingField}>{translate(locale, "instrument.raw")}</Text>
            <Text style={styles.readingValue} selectable>
              {reading.rawValue} {reading.unit}
            </Text>
          </View>
          <View style={styles.readingRow}>
            <Text style={styles.readingField}>{translate(locale, "instrument.value")}</Text>
            <Text style={styles.readingValue} selectable>
              {formatNumber(locale, reading.value)} {reading.unit}
            </Text>
          </View>
          <View style={styles.readingRow}>
            <Text style={styles.readingField}>{translate(locale, "instrument.device")}</Text>
            <Text style={styles.readingMeta}>{reading.deviceId}</Text>
          </View>
          <View style={styles.readingRow}>
            <Text style={styles.readingField}>{translate(locale, "instrument.readAt")}</Text>
            <Text style={styles.readingMeta}>{formatDateTime(locale, reading.readAt)}</Text>
          </View>
          <View style={styles.buttonGap}>
            <PrimaryButton
              label={translate(locale, "instrument.apply")}
              onPress={handleApply}
              disabled={!applicable}
              tone="warning"
            />
          </View>
          {applied ? (
            <Text style={styles.appliedText}>{translate(locale, "instrument.applied")}</Text>
          ) : null}
        </View>
      ) : null}

      {!inScope && connected ? (
        <Text style={styles.warningText}>{translate(locale, "instrument.scopeMismatch")}</Text>
      ) : null}
      {error ? <Text style={styles.errorText}>{translateError(locale, error)}</Text> : null}

      <Text style={styles.note}>{translate(locale, "instrument.demoNote")}</Text>
      <Text style={styles.note}>{translate(locale, "instrument.manualFallback")}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    backgroundColor: "#f8fafc",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  title: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "800",
    flexShrink: 1,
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
  hint: {
    color: colors.inkMuted,
    fontSize: 11.5,
    lineHeight: 17,
  },
  fieldLabel: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    marginTop: spacing.xs,
  },
  protocolRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  protocolChip: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  protocolChipSelected: {
    borderColor: colors.tealStrong,
    backgroundColor: colors.tealSoft,
  },
  protocolLabel: {
    color: colors.inkSoft,
    fontSize: 12,
    fontWeight: "700",
  },
  protocolLabelSelected: {
    color: colors.teal,
  },
  deviceBox: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 3,
  },
  deviceState: {
    color: colors.inkSoft,
    fontSize: 12,
    fontWeight: "700",
  },
  deviceId: {
    color: colors.teal,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  deviceMeta: {
    color: colors.inkMuted,
    fontSize: 11,
    lineHeight: 15,
  },
  buttonGap: {
    marginTop: spacing.xs,
  },
  readingBox: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.tealSoft,
    padding: spacing.md,
    gap: 4,
  },
  readingLabel: {
    color: colors.teal,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  readingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  readingField: {
    color: colors.inkMuted,
    fontSize: 11.5,
  },
  readingValue: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "right",
    flexShrink: 1,
  },
  readingMeta: {
    color: colors.inkSoft,
    fontSize: 11.5,
    textAlign: "right",
    flexShrink: 1,
  },
  appliedText: {
    color: colors.green,
    fontSize: 11.5,
    fontWeight: "700",
  },
  warningText: {
    color: colors.amber,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "600",
  },
  errorText: {
    color: colors.red,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "600",
  },
  note: {
    color: colors.inkMuted,
    fontSize: 10.5,
    lineHeight: 15,
  },
});

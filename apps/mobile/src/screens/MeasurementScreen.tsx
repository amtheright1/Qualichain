import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import {
  formatReadingForInput,
  type InstrumentReading,
  readingMatchesInstrument,
} from "../domain/instrument";
import {
  applyKeypad,
  buildMeasurementPayload,
  createClientMutationId,
  KEYPAD_KEYS,
  type KeypadKey,
  toggleSign,
} from "../domain/measurement";
import { parseWorkPackagePayload } from "../domain/work-package";
import {
  formatNumber,
  type Locale,
  type MessageKey,
  translate,
  translateError,
} from "../i18n/messages";
import type { MobileTab } from "../navigation";
import { useOffline } from "../state/offline-store";
import { ConnectedInstrumentPanel } from "../ui/ConnectedInstrumentPanel";
import { Card, PrimaryButton, SectionTitle } from "../ui/components";
import { colors, radius, spacing } from "../ui/theme";

const KEYPAD_ROWS: readonly { id: string; keys: readonly KeypadKey[] }[] = [
  { id: "keypad-row-1", keys: KEYPAD_KEYS.slice(0, 3) },
  { id: "keypad-row-2", keys: KEYPAD_KEYS.slice(3, 6) },
  { id: "keypad-row-3", keys: KEYPAD_KEYS.slice(6, 9) },
  { id: "keypad-row-4", keys: KEYPAD_KEYS.slice(9, 12) },
];

export function MeasurementScreen({
  locale,
  onNavigate,
}: {
  locale: Locale;
  onNavigate: (tab: MobileTab) => void;
}) {
  const { ready, workPackage, pendingCount, saveMeasurement } = useOffline();
  const [selectedCharacteristicId, setSelectedCharacteristicId] = useState<string | null>(null);
  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string | null>(null);
  const [rawValue, setRawValue] = useState("");
  const [appliedReading, setAppliedReading] = useState<InstrumentReading | null>(null);
  const [lot, setLot] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const payload = useMemo(
    () => (workPackage ? parseWorkPackagePayload(workPackage.payload) : null),
    [workPackage],
  );
  const characteristics = payload?.characteristics ?? [];
  const instruments = payload?.instruments ?? [];
  const characteristic =
    characteristics.find((row) => row.id === selectedCharacteristicId) ??
    characteristics[0] ??
    null;
  const instrument =
    instruments.find((row) => row.id === selectedInstrumentId) ?? instruments[0] ?? null;
  const decimalSeparator = translate(locale, "measure.decimal");

  function handleKey(key: KeypadKey) {
    setRawValue((current) => applyKeypad(current, key, decimalSeparator));
    setAppliedReading(null);
    setMessage(null);
    setError(null);
  }

  function handleSign() {
    setRawValue((current) => toggleSign(current));
    setAppliedReading(null);
    setMessage(null);
    setError(null);
  }

  function handleClear() {
    setRawValue("");
    setAppliedReading(null);
    setMessage(null);
    setError(null);
  }

  async function handleSave() {
    const connectedReading =
      appliedReading &&
      readingMatchesInstrument(appliedReading, instrument) &&
      rawValue === formatReadingForInput(appliedReading, decimalSeparator)
        ? appliedReading
        : null;
    const outcome = buildMeasurementPayload({
      characteristic,
      instrument,
      rawValue,
      lot,
      deviceId: connectedReading?.deviceId ?? payload?.workstationId ?? "DEVICE-DEMO",
      origin: connectedReading ? "connected" : "manual",
    });
    if (!outcome.ok) {
      const key = `measure.errors.${outcome.error}` as MessageKey;
      setError(translate(locale, key));
      setMessage(null);
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await saveMeasurement(outcome.payload, createClientMutationId());
      setRawValue("");
      setAppliedReading(null);
      setMessage(translate(locale, "measure.saved"));
    } catch (saveError) {
      setError(
        translateError(
          locale,
          saveError instanceof Error ? saveError.message : "mobile_storage_error",
        ),
      );
    } finally {
      setSaving(false);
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

  if (!payload) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <SectionTitle
          title={translate(locale, "measure.title")}
          hint={translate(locale, "measure.subtitle")}
        />
        <Card>
          <Text style={styles.emptyText}>{translate(locale, "measure.noPackage")}</Text>
          <View style={styles.spacedButton}>
            <PrimaryButton
              label={translate(locale, "tabs.package")}
              onPress={() => onNavigate("package")}
            />
          </View>
        </Card>
      </ScrollView>
    );
  }

  const hasLimits = characteristic?.lowerLimit != null || characteristic?.upperLimit != null;
  const unit = characteristic?.unit ?? instrument?.unit ?? "";

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <SectionTitle
        title={translate(locale, "measure.title")}
        hint={translate(locale, "measure.subtitle")}
      />

      <Text style={styles.fieldLabel}>{translate(locale, "measure.characteristic")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.choiceRow}>
          {characteristics.map((row) => {
            const selected = row.id === characteristic?.id;
            return (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  setSelectedCharacteristicId(row.id);
                  setError(null);
                  setMessage(null);
                }}
                style={[styles.choice, selected && styles.choiceSelected]}
              >
                <Text style={[styles.choiceCode, selected && styles.choiceTextSelected]}>
                  {row.code}
                </Text>
                <Text
                  style={[styles.choiceName, selected && styles.choiceTextSelected]}
                  numberOfLines={2}
                >
                  {row.name}
                </Text>
                <Text style={[styles.choiceMeta, selected && styles.choiceMetaSelected]}>
                  {row.unit ?? "—"}
                  {row.classCode ? ` · ${row.classCode}` : ""}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <Text style={styles.fieldLabel}>{translate(locale, "measure.instrument")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.choiceRow}>
          {instruments.map((row) => {
            const selected = row.id === instrument?.id;
            return (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  setSelectedInstrumentId(row.id);
                  setError(null);
                  setMessage(null);
                }}
                style={[styles.choice, selected && styles.choiceSelected]}
              >
                <Text style={[styles.choiceCode, selected && styles.choiceTextSelected]}>
                  {row.code}
                </Text>
                <Text
                  style={[styles.choiceName, selected && styles.choiceTextSelected]}
                  numberOfLines={2}
                >
                  {row.name}
                </Text>
                <Text style={[styles.choiceMeta, selected && styles.choiceMetaSelected]}>
                  {row.unit} · {formatNumber(locale, row.resolution)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {instrument && instrument.status !== "active" ? (
        <View style={styles.warningBanner}>
          <Text style={styles.warningText}>{translate(locale, "measure.inactiveInstrument")}</Text>
        </View>
      ) : null}

      <ConnectedInstrumentPanel
        locale={locale}
        instrument={instrument}
        expectedUnit={characteristic?.unit ?? instrument?.unit ?? null}
        onApplyReading={(connectedReading) => {
          setRawValue(formatReadingForInput(connectedReading, decimalSeparator));
          setAppliedReading(connectedReading);
          setError(null);
          setMessage(null);
        }}
      />

      <Card style={styles.valueCard}>
        <View style={styles.valueHeader}>
          <Text style={styles.valueLabel}>{translate(locale, "measure.value")}</Text>
          <Text style={styles.valueUnit}>{unit}</Text>
        </View>
        <Text style={styles.valueText} numberOfLines={1} adjustsFontSizeToFit>
          {rawValue || "—"}
        </Text>
        {characteristic ? (
          <Text style={styles.limitText}>
            {hasLimits
              ? translate(locale, "measure.limits", {
                  lower:
                    characteristic.lowerLimit === null
                      ? "—"
                      : formatNumber(locale, characteristic.lowerLimit),
                  upper:
                    characteristic.upperLimit === null
                      ? "—"
                      : formatNumber(locale, characteristic.upperLimit),
                  unit: characteristic.unit ?? "",
                })
              : translate(locale, "measure.noLimits")}
          </Text>
        ) : null}
        <View style={styles.valueActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate(locale, "measure.accessibility.sign")}
            onPress={handleSign}
            style={styles.smallAction}
          >
            <Text style={styles.smallActionText}>±</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={handleClear} style={styles.smallAction}>
            <Text style={styles.smallActionText}>{translate(locale, "measure.clear")}</Text>
          </Pressable>
        </View>
      </Card>

      <Card style={styles.keypadCard}>
        {KEYPAD_ROWS.map((row) => (
          <View key={row.id} style={styles.keypadRow}>
            {row.keys.map((key) => {
              const keyLabel =
                key === "decimal"
                  ? decimalSeparator
                  : key === "backspace"
                    ? translate(locale, "measure.backspace")
                    : key;
              const accessibilityLabel =
                key === "decimal"
                  ? translate(locale, "measure.accessibility.decimal")
                  : key === "backspace"
                    ? translate(locale, "measure.accessibility.backspace")
                    : key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={accessibilityLabel}
                  onPress={() => handleKey(key)}
                  style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                >
                  <Text style={styles.keyLabel}>{keyLabel}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>

      <Text style={styles.fieldLabel}>{translate(locale, "measure.lot")}</Text>
      <TextInput
        value={lot}
        onChangeText={(value) => {
          setLot(value);
          setError(null);
          setMessage(null);
        }}
        placeholder={translate(locale, "measure.lotPlaceholder")}
        placeholderTextColor={colors.inkMuted}
        accessibilityLabel={translate(locale, "measure.lot")}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={64}
        style={styles.input}
      />

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      {message ? (
        <View style={styles.successBanner}>
          <Text style={styles.successText}>{message}</Text>
        </View>
      ) : null}

      <PrimaryButton
        label={translate(locale, saving ? "measure.saving" : "measure.save")}
        onPress={handleSave}
        loading={saving}
      />

      <Card style={styles.pendingCard}>
        <Text style={styles.pendingText}>
          {translate(locale, "measure.pendingCount", { count: pendingCount })}
        </Text>
        <View style={styles.spacedButton}>
          <PrimaryButton
            label={translate(locale, "measure.goToOutbox")}
            onPress={() => onNavigate("outbox")}
            tone="secondary"
          />
        </View>
      </Card>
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
  emptyText: {
    color: colors.inkMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  spacedButton: {
    marginTop: spacing.md,
  },
  fieldLabel: {
    color: colors.ink,
    fontSize: 12.5,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  choiceRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingVertical: 2,
  },
  choice: {
    width: 168,
    minHeight: 76,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: spacing.md,
    justifyContent: "center",
    gap: 3,
  },
  choiceSelected: {
    backgroundColor: colors.tealStrong,
    borderColor: colors.tealStrong,
  },
  choiceCode: {
    color: colors.teal,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  choiceName: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 17,
  },
  choiceMeta: {
    color: colors.inkMuted,
    fontSize: 11,
  },
  choiceTextSelected: {
    color: colors.white,
  },
  choiceMetaSelected: {
    color: "#ccfbf1",
  },
  warningBanner: {
    backgroundColor: colors.amberSoft,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.amberBorder,
    padding: spacing.md,
  },
  warningText: {
    color: "#7c4a03",
    fontSize: 12,
    lineHeight: 17,
  },
  valueCard: {
    alignItems: "stretch",
    gap: spacing.sm,
  },
  valueHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  valueLabel: {
    color: colors.inkMuted,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  valueUnit: {
    color: colors.teal,
    fontSize: 13,
    fontWeight: "800",
  },
  valueText: {
    color: colors.ink,
    fontSize: 44,
    fontWeight: "800",
    letterSpacing: -1,
    textAlign: "right",
  },
  limitText: {
    color: colors.inkMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  valueActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  smallAction: {
    minHeight: 48,
    minWidth: 64,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  smallActionText: {
    color: colors.inkSoft,
    fontSize: 15,
    fontWeight: "700",
  },
  keypadCard: {
    gap: spacing.sm,
    padding: spacing.md,
  },
  keypadRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  key: {
    flex: 1,
    minHeight: 64,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
  },
  keyPressed: {
    backgroundColor: colors.tealSoft,
    borderColor: colors.tealStrong,
  },
  keyLabel: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "700",
  },
  input: {
    minHeight: 56,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: spacing.lg,
    color: colors.ink,
    fontSize: 18,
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
  pendingCard: {
    backgroundColor: "#f8fafc",
  },
  pendingText: {
    color: colors.inkSoft,
    fontSize: 13,
    fontWeight: "600",
  },
});

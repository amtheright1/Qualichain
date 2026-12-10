import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { type Locale, type MessageKey, translate } from "../i18n/messages";
import type { SyncStatus } from "../offline/types";
import { colors, radius, spacing } from "./theme";

export function DemoBanner({ locale }: { locale: Locale }) {
  return (
    <View style={styles.demoBanner} accessibilityRole="alert">
      <Text style={styles.demoBadge}>{translate(locale, "demo.badge")}</Text>
      <Text style={styles.demoBody}>{translate(locale, "demo.body")}</Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.sectionTitleBlock}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {hint ? <Text style={styles.sectionHint}>{hint}</Text> : null}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  tone = "primary",
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  tone?: "primary" | "secondary" | "warning";
  accessibilityHint?: string;
}) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      accessibilityHint={accessibilityHint}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        tone === "secondary" && styles.buttonSecondary,
        tone === "warning" && styles.buttonWarning,
        isDisabled && styles.buttonDisabled,
        pressed && !isDisabled && styles.buttonPressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tone === "secondary" ? colors.teal : colors.white} size="small" />
      ) : (
        <Text
          style={[
            styles.buttonLabel,
            tone === "secondary" && styles.buttonLabelSecondary,
            isDisabled && styles.buttonLabelDisabled,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const STATUS_STYLE: Record<
  SyncStatus,
  { backgroundColor: string; color: string; key: MessageKey }
> = {
  pending: {
    backgroundColor: colors.amberSoft,
    color: colors.amber,
    key: "status.pending",
  },
  synced: {
    backgroundColor: colors.greenSoft,
    color: colors.green,
    key: "status.synced",
  },
  conflict: {
    backgroundColor: colors.redSoft,
    color: colors.red,
    key: "status.conflict",
  },
  rejected: {
    backgroundColor: colors.slateSoft,
    color: colors.inkSoft,
    key: "status.rejected",
  },
};

export function StatusPill({ locale, status }: { locale: Locale; status: SyncStatus }) {
  const tone = STATUS_STYLE[status];
  return (
    <View style={[styles.pill, { backgroundColor: tone.backgroundColor }]}>
      <Text style={[styles.pillText, { color: tone.color }]}>{translate(locale, tone.key)}</Text>
    </View>
  );
}

export function KeyValueRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.keyValueRow}>
      <Text style={styles.keyValueLabel}>{label}</Text>
      <Text style={styles.keyValueValue} selectable>
        {value || "—"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  demoBanner: {
    backgroundColor: colors.amberSoft,
    borderBottomWidth: 1,
    borderBottomColor: colors.amberBorder,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  demoBadge: {
    color: colors.amber,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  demoBody: {
    color: "#7c4a03",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  sectionTitleBlock: {
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  sectionHint: {
    color: colors.inkMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  button: {
    minHeight: 56,
    borderRadius: radius.md,
    backgroundColor: colors.tealStrong,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  buttonSecondary: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.tealStrong,
  },
  buttonWarning: {
    backgroundColor: colors.amber,
  },
  buttonDisabled: {
    backgroundColor: colors.disabled,
    borderColor: colors.disabled,
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonLabel: {
    color: colors.white,
    fontSize: 16,
    fontWeight: "700",
  },
  buttonLabelSecondary: {
    color: colors.teal,
  },
  buttonLabelDisabled: {
    color: colors.disabledText,
  },
  pill: {
    alignSelf: "flex-start",
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  keyValueRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: 6,
  },
  keyValueLabel: {
    color: colors.inkMuted,
    fontSize: 12.5,
    flexShrink: 0,
  },
  keyValueValue: {
    color: colors.inkSoft,
    fontSize: 12.5,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
});

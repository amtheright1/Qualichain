import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type Locale, type MessageKey, translate } from "./src/i18n/messages";
import { MOBILE_TABS, type MobileTab } from "./src/navigation";
import { DocumentsScreen } from "./src/screens/DocumentsScreen";
import { MeasurementScreen } from "./src/screens/MeasurementScreen";
import { OutboxScreen } from "./src/screens/OutboxScreen";
import { PackageScreen } from "./src/screens/PackageScreen";
import { DocumentProvider } from "./src/state/document-store";
import { InstrumentProvider } from "./src/state/instrument-store";
import { OfflineProvider } from "./src/state/offline-store";
import { DemoBanner } from "./src/ui/components";
import { colors, radius, spacing } from "./src/ui/theme";

const TAB_LABEL: Record<MobileTab, MessageKey> = {
  package: "tabs.package",
  measure: "tabs.measure",
  documents: "tabs.documents",
  outbox: "tabs.outbox",
};

const LOCALE_LABEL: Record<Locale, MessageKey> = {
  fr: "locale.fr",
  en: "locale.en",
};

const LOCALES: readonly Locale[] = ["fr", "en"];

function AppShell() {
  const [locale, setLocale] = useState<Locale>("fr");
  const [tab, setTab] = useState<MobileTab>("package");

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.mark}>
            <Text style={styles.markText}>{translate(locale, "app.brandInitial")}</Text>
          </View>
          <View style={styles.brandText}>
            <Text style={styles.brand}>{translate(locale, "app.name")}</Text>
            <Text style={styles.tagline}>{translate(locale, "app.subtitle")}</Text>
          </View>
          <View style={styles.localeSwitch}>
            {LOCALES.map((entry) => {
              const selected = locale === entry;
              return (
                <Pressable
                  key={entry}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setLocale(entry)}
                  style={[styles.localeButton, selected && styles.localeButtonActive]}
                >
                  <Text style={[styles.localeLabel, selected && styles.localeLabelActive]}>
                    {translate(locale, LOCALE_LABEL[entry])}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <DemoBanner locale={locale} />

      <View style={styles.body}>
        {tab === "package" ? <PackageScreen locale={locale} /> : null}
        {tab === "measure" ? <MeasurementScreen locale={locale} onNavigate={setTab} /> : null}
        {tab === "documents" ? <DocumentsScreen locale={locale} /> : null}
        {tab === "outbox" ? <OutboxScreen locale={locale} /> : null}
      </View>

      <View style={styles.tabBar}>
        {MOBILE_TABS.map((entry) => {
          const active = tab === entry;
          return (
            <Pressable
              key={entry}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setTab(entry)}
              style={styles.tab}
            >
              <View style={[styles.tabIndicator, active && styles.tabIndicatorActive]} />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {translate(locale, TAB_LABEL[entry])}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <OfflineProvider>
      <InstrumentProvider>
        <DocumentProvider>
          <AppShell />
        </DocumentProvider>
      </InstrumentProvider>
    </OfflineProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  header: {
    backgroundColor: colors.ink,
    paddingTop: 58,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  mark: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.tealStrong,
  },
  markText: {
    color: "#ecfeff",
    fontSize: 21,
    fontWeight: "800",
  },
  brandText: {
    flex: 1,
  },
  brand: {
    color: "#f8fafc",
    fontSize: 19,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  tagline: {
    color: "#94a3b8",
    fontSize: 10.5,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    marginTop: 2,
  },
  localeSwitch: {
    flexDirection: "row",
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "#334155",
    overflow: "hidden",
  },
  localeButton: {
    minWidth: 42,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  localeButtonActive: {
    backgroundColor: colors.tealStrong,
  },
  localeLabel: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  localeLabelActive: {
    color: colors.white,
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingBottom: 16,
    paddingTop: 6,
  },
  tab: {
    flex: 1,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  tabIndicator: {
    width: 26,
    height: 3,
    borderRadius: 2,
    backgroundColor: "transparent",
  },
  tabIndicatorActive: {
    backgroundColor: colors.tealStrong,
  },
  tabLabel: {
    color: colors.inkMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  tabLabelActive: {
    color: colors.teal,
  },
});

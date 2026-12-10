import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type {
  DocumentAccessAction,
  DocumentAttachment,
  DocumentKind,
  WorkstationDocument,
} from "../domain/documents";
import {
  formatDateTime,
  type Locale,
  type MessageKey,
  translate,
  translateError,
} from "../i18n/messages";
import { DEMO_DOCUMENT_ACTOR, useDocuments } from "../state/document-store";
import { Card, KeyValueRow, PrimaryButton, SectionTitle } from "../ui/components";
import { colors, radius, spacing } from "../ui/theme";

const KIND_LABEL: Record<DocumentKind, MessageKey> = {
  work_instruction: "documents.workInstruction",
  visual_standard: "documents.visualStandard",
};

const ACCESS_LABEL: Record<DocumentAccessAction, MessageKey> = {
  view: "documents.access.view",
  open_attachment: "documents.access.open_attachment",
};

export function DocumentsScreen({ locale }: { locale: Locale }) {
  const { ready, error, documentSet, cache, accessEvents, recordAccess, refresh } = useDocuments();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cacheById = useMemo(
    () => new Map(cache.map((entry) => [entry.documentId, entry])),
    [cache],
  );
  const documentsById = useMemo(
    () => new Map(documentSet.documents.map((document) => [document.id, document])),
    [documentSet],
  );
  const selected = selectedId ? (documentsById.get(selectedId) ?? null) : null;

  function openDocument(document: WorkstationDocument) {
    const result = recordAccess(document, "view");
    if (!result) return;
    if (!result.ok) {
      setActionError(result.error);
      setActionMessage(null);
      return;
    }
    setSelectedId(document.id);
    setActionError(null);
    setActionMessage(null);
  }

  function openAttachment(document: WorkstationDocument, attachment: DocumentAttachment) {
    const result = recordAccess(document, "open_attachment", attachment.id);
    if (!result) return;
    if (!result.ok) {
      setActionError(result.error);
      setActionMessage(null);
      return;
    }
    setActionError(null);
    setActionMessage(translate(locale, "documents.attachmentOpened"));
  }

  async function handleRefresh() {
    setBusy(true);
    setActionError(null);
    try {
      await refresh();
    } finally {
      setBusy(false);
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
        title={translate(locale, "documents.title")}
        hint={translate(locale, "documents.subtitle")}
      />

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{translateError(locale, error)}</Text>
        </View>
      ) : null}
      {actionError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{translateError(locale, actionError)}</Text>
        </View>
      ) : null}
      {actionMessage ? (
        <View style={styles.successBanner}>
          <Text style={styles.successText}>{actionMessage}</Text>
        </View>
      ) : null}

      {documentSet.notices.map((notice) => (
        <Card key={notice} style={styles.noticeCard}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Card>
      ))}

      {documentSet.documents.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>{translate(locale, "documents.empty")}</Text>
        </Card>
      ) : (
        documentSet.documents.map((document) => {
          const cacheEntry = cacheById.get(document.id);
          const open = selected?.id === document.id;
          return (
            <Card key={document.id} style={styles.documentCard}>
              <View style={styles.documentHeader}>
                <View style={styles.kindChip}>
                  <Text style={styles.kindChipText}>
                    {translate(locale, KIND_LABEL[document.kind])}
                  </Text>
                </View>
                <View style={styles.versionChip}>
                  <Text style={styles.versionChipText}>
                    {translate(locale, "documents.version")} {document.currentVersion.version}
                  </Text>
                </View>
              </View>
              <Text style={styles.documentCode}>{document.code}</Text>
              <Text style={styles.documentTitle}>{document.title}</Text>
              <Text style={styles.documentMeta}>
                {translate(locale, "documents.publishedAt")} :{" "}
                {document.currentVersion.publishedAt
                  ? formatDateTime(locale, document.currentVersion.publishedAt)
                  : translate(locale, "common.notAvailable")}
              </Text>
              <Text
                style={[styles.cacheState, cacheEntry ? styles.cacheStateOk : styles.cacheStateOff]}
              >
                {cacheEntry
                  ? `${translate(locale, "documents.offlineReady")} · v${cacheEntry.version}`
                  : translate(locale, "documents.offline")}
              </Text>
              {document.pendingVersion ? (
                <Text style={styles.pendingText}>
                  {translate(locale, "documents.pendingVersion", {
                    version: document.pendingVersion,
                  })}
                </Text>
              ) : null}

              <View style={styles.buttonGap}>
                <PrimaryButton
                  label={
                    open
                      ? translate(locale, "documents.close")
                      : translate(locale, "documents.open")
                  }
                  onPress={() => {
                    if (open) {
                      setSelectedId(null);
                    } else {
                      openDocument(document);
                    }
                  }}
                  tone={open ? "secondary" : "primary"}
                />
              </View>

              {open ? (
                <View style={styles.reader}>
                  <Text style={styles.readerLabel}>{translate(locale, "documents.current")}</Text>
                  <Text style={styles.readerBody}>{document.currentVersion.body}</Text>

                  <Text style={styles.readerSection}>
                    {translate(locale, "documents.attachments")}
                  </Text>
                  {document.attachments.map((attachment) => (
                    <View key={attachment.id} style={styles.attachmentCard}>
                      <View style={styles.previewFrame}>
                        <Text style={styles.previewLabel}>
                          {translate(locale, "documents.previewLabel")}
                        </Text>
                      </View>
                      <Text style={styles.attachmentAlt}>{attachment.altText}</Text>
                      <Text style={styles.attachmentMeta}>
                        {translate(locale, "documents.attachmentMeta", {
                          mime: attachment.mimeType,
                          size: Math.round(attachment.sizeBytes / 1024),
                        })}
                      </Text>
                      <Text style={styles.attachmentNote}>
                        {translate(locale, "documents.previewPlaceholder")}
                      </Text>
                      <View style={styles.buttonGap}>
                        <PrimaryButton
                          label={translate(locale, "documents.openAttachment")}
                          onPress={() => openAttachment(document, attachment)}
                          tone="secondary"
                        />
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          );
        })
      )}

      <SectionTitle
        title={translate(locale, "documents.cacheTitle")}
        hint={translate(locale, "documents.cacheHint")}
      />
      <Card>
        {cache.length === 0 ? (
          <Text style={styles.emptyText}>{translate(locale, "documents.offline")}</Text>
        ) : (
          cache.map((entry) => (
            <KeyValueRow
              key={entry.documentId}
              label={`${documentsById.get(entry.documentId)?.code ?? entry.documentId} · v${entry.version}`}
              value={formatDateTime(locale, entry.cachedAt)}
            />
          ))
        )}
      </Card>

      <SectionTitle
        title={translate(locale, "documents.auditTitle")}
        hint={translate(locale, "documents.auditHint")}
      />
      <Card style={styles.auditCard}>
        <Text style={styles.auditActor}>
          {translate(locale, "documents.auditActor")} : {DEMO_DOCUMENT_ACTOR}
        </Text>
        {accessEvents.length === 0 ? (
          <Text style={styles.emptyText}>{translate(locale, "documents.auditEmpty")}</Text>
        ) : (
          accessEvents.map((event) => (
            <View key={event.id} style={styles.auditRow}>
              <Text style={styles.auditAction}>
                {translate(locale, ACCESS_LABEL[event.action])} ·{" "}
                {documentsById.get(event.documentId)?.code ?? event.documentId} · v{event.version}
              </Text>
              <Text style={styles.auditMeta}>
                {event.attachmentId ? `${event.attachmentId} · ` : ""}
                {formatDateTime(locale, event.at)}
              </Text>
            </View>
          ))
        )}
      </Card>

      <Card style={styles.sourceCard}>
        <Text style={styles.sourceLabel}>{translate(locale, "demo.short")}</Text>
        <Text style={styles.sourceText}>{translate(locale, "documents.demoNote")}</Text>
        <Text style={styles.sourceText}>{translate(locale, "documents.attachmentContract")}</Text>
      </Card>

      <View style={styles.buttonGap}>
        <PrimaryButton
          label={translate(locale, "common.refresh")}
          onPress={handleRefresh}
          loading={busy}
          tone="secondary"
        />
      </View>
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
    fontSize: 12.5,
    lineHeight: 18,
  },
  errorBanner: {
    backgroundColor: colors.redSoft,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  errorText: {
    color: colors.red,
    fontSize: 12,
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
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  noticeCard: {
    backgroundColor: colors.amberSoft,
    borderColor: colors.amberBorder,
  },
  noticeText: {
    color: "#7c4a03",
    fontSize: 12,
    lineHeight: 17,
  },
  documentCard: {
    gap: 4,
  },
  documentHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: 2,
  },
  kindChip: {
    backgroundColor: colors.tealSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  kindChipText: {
    color: colors.teal,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  versionChip: {
    backgroundColor: colors.greenSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  versionChipText: {
    color: colors.green,
    fontSize: 10,
    fontWeight: "800",
  },
  documentCode: {
    color: colors.teal,
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  documentTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: "700",
  },
  documentMeta: {
    color: colors.inkMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  cacheState: {
    fontSize: 11,
    fontWeight: "700",
  },
  cacheStateOk: {
    color: colors.green,
  },
  cacheStateOff: {
    color: colors.amber,
  },
  pendingText: {
    color: colors.amber,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "600",
  },
  buttonGap: {
    marginTop: spacing.sm,
  },
  reader: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  readerLabel: {
    color: colors.green,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  readerBody: {
    color: colors.inkSoft,
    fontSize: 12.5,
    lineHeight: 19,
  },
  readerSection: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "800",
    marginTop: spacing.xs,
  },
  attachmentCard: {
    backgroundColor: "#f8fafc",
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 4,
  },
  previewFrame: {
    minHeight: 96,
    borderRadius: radius.sm,
    backgroundColor: colors.tealSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs,
  },
  previewLabel: {
    color: colors.teal,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  attachmentAlt: {
    color: colors.ink,
    fontSize: 12.5,
    fontWeight: "700",
    lineHeight: 17,
  },
  attachmentMeta: {
    color: colors.inkMuted,
    fontSize: 11,
  },
  attachmentNote: {
    color: colors.inkMuted,
    fontSize: 10.5,
    lineHeight: 15,
  },
  auditCard: {
    gap: spacing.sm,
  },
  auditActor: {
    color: colors.inkSoft,
    fontSize: 11.5,
    fontWeight: "700",
  },
  auditRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    gap: 2,
  },
  auditAction: {
    color: colors.ink,
    fontSize: 11.5,
    fontWeight: "700",
  },
  auditMeta: {
    color: colors.inkMuted,
    fontSize: 10.5,
    lineHeight: 15,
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
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
});

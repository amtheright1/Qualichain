// FR/EN messages for the field app. DÉMO — non normatif : aucun libellé
// qualité validé n'est embarqué, seulement l'interface des écrans.
export type Locale = "fr" | "en";

const fr = {
  "app.name": "QualiChain",
  "app.subtitle": "Atelier hors ligne",
  "app.brandInitial": "Q",
  "locale.fr": "FR",
  "locale.en": "EN",

  "tabs.package": "Paquet",
  "tabs.measure": "Mesure",
  "tabs.documents": "Docs",
  "tabs.outbox": "File",

  "demo.badge": "DÉMO — NON PUBLIABLE",
  "demo.short": "DÉMO",
  "demo.body": "Paquet de travail local, aucune publication PDS-05 et aucune valeur normative.",
  "demo.simulation": "Simulation locale DÉMO — aucun serveur contacté.",

  "common.refresh": "Rafraîchir",
  "common.loading": "Chargement…",
  "common.error": "Erreur",
  "common.retry": "Réessayer",
  "common.unit": "Unité",
  "common.status": "Statut",
  "common.none": "Aucun",
  "common.notAvailable": "—",

  "package.title": "Paquet de travail hors ligne",
  "package.subtitle": "Instantané borné au projet et au site, stocké dans SQLite.",
  "package.emptyTitle": "Aucun paquet sur cet appareil",
  "package.emptyBody":
    "Chargez le paquet de démonstration local pour parcourir les écrans. Aucun serveur n'est contacté.",
  "package.loadDemo": "Charger le paquet de démonstration",
  "package.replaceDemo": "Remplacer par le paquet de démonstration",
  "package.metadata": "Métadonnées",
  "package.project": "Projet",
  "package.site": "Site",
  "package.workstation": "Poste",
  "package.version": "Version",
  "package.etag": "ETag",
  "package.generatedAt": "Généré le",
  "package.validUntil": "Valide jusqu'au",
  "package.planRevision": "Révision du plan",
  "package.phase": "Phase",
  "package.validated": "Validé",
  "package.notValidated": "Non validé",
  "package.characteristics": "Caractéristiques",
  "package.instruments": "Instruments",
  "package.ruleSets": "Jeux de règles",
  "package.lines": "Lignes de plan",
  "package.limits": "Limites",
  "package.class": "Classe",
  "package.resolution": "Résolution",
  "package.status.active": "Actif",
  "package.status.withdrawn": "Retiré",
  "package.notice": "Avis du paquet",
  "package.demoSourceNote":
    "Paquet de démonstration local : les identifiants ne correspondent à aucune donnée serveur. Une synchronisation réelle les rejetterait.",
  "package.offlineNote": "Le paquet reste disponible hors ligne jusqu'à son remplacement.",

  "measure.title": "Saisie atelier",
  "measure.subtitle": "Enregistrez la mesure localement avant toute synchronisation.",
  "measure.noPackage": "Chargez d'abord un paquet de travail dans l'onglet Paquet.",
  "measure.characteristic": "Caractéristique",
  "measure.instrument": "Instrument",
  "measure.value": "Valeur mesurée",
  "measure.lot": "Lot",
  "measure.lotPlaceholder": "Saisir le lot",
  "measure.limits": "Limites du paquet : {lower} – {upper} {unit}",
  "measure.noLimits": "Aucune limite renseignée dans le paquet.",
  "measure.decimal": ",",
  "measure.backspace": "⌫",
  "measure.clear": "Effacer",
  "measure.accessibility.decimal": "Virgule décimale",
  "measure.accessibility.backspace": "Effacer le dernier chiffre",
  "measure.accessibility.sign": "Changer le signe",
  "measure.save": "Enregistrer hors ligne",
  "measure.saving": "Enregistrement…",
  "measure.saved": "Mesure enregistrée localement — en attente de synchronisation.",
  "measure.pendingCount": "{count} mesure(s) en attente",
  "measure.goToOutbox": "Voir la file",
  "measure.inactiveInstrument": "Instrument non actif : la synchronisation serveur le refusera.",
  "measure.errors.value_required": "Saisissez une valeur numérique.",
  "measure.errors.lot_required": "Saisissez le lot.",
  "measure.errors.characteristic_required": "Sélectionnez une caractéristique.",
  "measure.errors.instrument_required": "Sélectionnez un instrument.",
  "measure.errors.instrument_inactive": "L'instrument sélectionné n'est pas actif.",
  "measure.errors.unit_mismatch": "L'unité de l'instrument ne correspond pas à la caractéristique.",
  "measure.errors.precision_invalid": "La résolution de l'instrument est invalide.",
  "measure.errors.unknown": "La mesure n'a pas pu être enregistrée.",

  "instrument.connectedTitle": "Instrument connecté (DÉMO)",
  "instrument.connectedHint":
    "Appairage simulé : aucun Bluetooth/USB natif, aucune correction silencieuse de la valeur brute.",
  "instrument.protocol": "Protocole simulé",
  "instrument.protocol.simulated_bluetooth": "Bluetooth simulé",
  "instrument.protocol.simulated_usb": "USB simulé",
  "instrument.pair": "Appairer l'instrument sélectionné",
  "instrument.repair": "Ré-appairer",
  "instrument.disconnect": "Déconnecter",
  "instrument.read": "Lire une mesure",
  "instrument.reading": "Dernière lecture",
  "instrument.raw": "Valeur brute",
  "instrument.value": "Valeur interprétée",
  "instrument.device": "Appareil",
  "instrument.readAt": "Lue le",
  "instrument.apply": "Reprendre cette valeur",
  "instrument.applied": "Valeur reprise dans le pavé numérique.",
  "instrument.manualFallback":
    "Repli manuel toujours disponible : le pavé numérique reste la saisie de référence.",
  "instrument.demoNote":
    "Adaptateur DÉMO marqué : device ID local, valeur brute conservée, aucun protocole natif embarqué.",
  "instrument.paired": "Instrument appairé (DÉMO).",
  "instrument.notPaired": "Aucun instrument appairé.",
  "instrument.scopeMismatch":
    "L'appareil appairé ne correspond pas à l'instrument sélectionné : la lecture reste refusée.",
  "instrument.attributed": "Lecture attribuée à {device} · {protocol}.",

  "documents.title": "Instructions et étalons",
  "documents.subtitle":
    "Versions publiées du poste, cache local des métadonnées et journal d'accès de session.",
  "documents.empty": "Aucun document publié pour ce poste.",
  "documents.workInstruction": "Instruction de travail",
  "documents.visualStandard": "Étalon visuel",
  "documents.version": "Version",
  "documents.publishedAt": "Publiée le",
  "documents.current": "Version courante approuvée",
  "documents.pendingVersion": "Version {version} en préparation — non consultable.",
  "documents.offline": "Cache local DÉMO",
  "documents.offlineReady": "Métadonnées disponibles hors ligne",
  "documents.cached": "Mis en cache le",
  "documents.open": "Ouvrir",
  "documents.close": "Fermer",
  "documents.attachments": "Étalons et pièces jointes",
  "documents.attachmentMeta": "{mime} · {size} Ko",
  "documents.attachmentContract":
    "Métadonnées seules : aucun média binaire n'est embarqué dans cette DÉMO.",
  "documents.openAttachment": "Ouvrir l'étalon",
  "documents.attachmentOpened": "Étalon ouvert — accès journalisé localement (DÉMO).",
  "documents.previewLabel": "Aperçu DÉMO",
  "documents.previewPlaceholder":
    "Aperçu binaire non embarqué : la description accessible ci-dessous fait foi dans cette DÉMO.",
  "documents.cacheTitle": "Cache hors ligne",
  "documents.cacheHint":
    "Seule l'identité de version approuvée est mise en cache ; un changement de version la remplace.",
  "documents.auditTitle": "Journal d'accès (session DÉMO)",
  "documents.auditHint":
    "Journal local de session, non normatif ; aucun audit serveur n'est livré dans cet incrément.",
  "documents.auditEmpty": "Aucun accès enregistré dans cette session.",
  "documents.access.view": "Consultation",
  "documents.access.open_attachment": "Ouverture d'étalon",
  "documents.auditActor": "Acteur",
  "documents.demoNote":
    "Contenus DÉMO — non normatifs ; aucune instruction client validée n'est fournie.",

  "outbox.title": "File de synchronisation",
  "outbox.subtitle": "Chaque mesure reste sur l'appareil jusqu'à un résultat serveur explicite.",
  "outbox.empty": "Aucune mesure dans la file.",
  "outbox.filter.all": "Toutes",
  "outbox.filter.pending": "En attente",
  "outbox.filter.synced": "Synchronisées",
  "outbox.filter.conflict": "Conflits",
  "outbox.filter.rejected": "Rejetées",
  "outbox.count.pending": "En attente",
  "outbox.count.synced": "Synchronisées",
  "outbox.count.conflict": "Conflits",
  "outbox.count.rejected": "Rejetées",
  "outbox.sync": "Synchroniser",
  "outbox.syncUnavailable":
    "La synchronisation réelle nécessite une session active avec quality:write et des identifiants serveur valides.",
  "outbox.syncConfigNote":
    "Transport HTTP : saisir l'URL HTTPS du serveur, l'ID tenant et un jeton de session actif (mémoire uniquement). Aucun secret n'est embarqué ; quality:write et la porte MSA restent obligatoires.",
  "outbox.serverUrl": "URL du serveur (HTTPS)",
  "outbox.tenantId": "ID du tenant",
  "outbox.sessionToken": "Jeton de session (non enregistré)",
  "outbox.demoSyncUnavailable":
    "Le paquet local DÉMO contient de faux identifiants : synchronisation réelle désactivée pour ce paquet. PDS-05 reste fermé.",
  "outbox.syncDone":
    "Réponse serveur : {synced} synchronisée(s), {conflict} conflit(s), {rejected} rejetée(s).",
  "outbox.retryPending":
    "Échec du transport : mesures conservées en attente, réessayez avec une session et une connexion valides.",
  "outbox.simulate": "Simuler la réponse serveur (DÉMO)",
  "outbox.simulating": "Simulation…",
  "outbox.simulationNote":
    "La simulation est locale et ne contacte aucun serveur. Elle sert uniquement à visualiser les états pending, synced, conflict et rejected ; aucune acceptation qualité n'est créée.",
  "outbox.simulationDone":
    "Simulation terminée : {synced} synchronisée(s), {conflict} conflit(s), {rejected} rejetée(s).",
  "outbox.attempts": "Tentatives : {count}",
  "outbox.error": "Dernière erreur",
  "outbox.clientId": "ID client",
  "outbox.serverId": "ID serveur",
  "outbox.lot": "Lot",
  "outbox.value": "Valeur",
  "outbox.createdAt": "Créée le",
  "outbox.simulatedTag": "SIMULÉ",
  "outbox.noPending": "Aucune mesure en attente.",
  "outbox.filterEmpty": "Aucune mesure pour ce filtre.",

  "status.pending": "En attente",
  "status.synced": "Synchronisée",
  "status.conflict": "Conflit",
  "status.rejected": "Rejetée",

  "error.mobile_transport_unavailable": "Aucun serveur de synchronisation configuré.",
  "error.mobile_demo_package_unavailable": "Paquet local DÉMO non synchronisable.",
  "error.mobile_http_url_invalid": "URL HTTPS invalide (HTTP accepté uniquement sur localhost).",
  "error.mobile_http_session_required": "ID tenant et jeton de session requis.",
  "error.mobile_http_unauthorized":
    "Session expirée, tenant inaccessible ou permission quality:write absente.",
  "error.mobile_http_response_invalid": "Réponse serveur invalide : mesures gardées en attente.",
  "error.mobile_storage_error": "Le stockage local SQLite n'est pas disponible.",
  "error.mobile_storage_not_ready": "Le stockage local n'est pas encore prêt.",
  "error.instrument_not_paired": "Appairez un instrument avant de lire.",
  "error.instrument_inactive": "L'instrument n'est pas actif : lecture refusée.",
  "error.instrument_unit_mismatch":
    "L'unité lue ne correspond pas à la caractéristique : aucune conversion silencieuse.",
  "error.instrument_invalid_reading": "Lecture brute invalide : aucune correction appliquée.",
  "error.document_not_published": "Aucune version approuvée : document non consultable.",
  "error.document_workstation_scope": "Document hors du périmètre du poste.",
  "error.document_actor_required": "Acteur requis pour tracer l'accès.",
  "error.document_attachment_missing": "Pièce jointe absente de ce document.",
  "error.document_cache_error": "Le cache local des documents est indisponible.",
  "error.demo_simulation_conflict":
    "Conflit simulé localement (DÉMO) — aucun serveur contacté, aucune donnée écrasée.",
  "error.demo_simulation_rejected": "Rejet simulé localement (DÉMO) — aucun serveur contacté.",
  "error.mobile_payload_mismatch":
    "Clé réutilisée avec un contenu différent : conflit, aucune donnée écrasée.",
  "error.mobile_duplicate_key_in_batch": "Clé dupliquée dans le lot.",
  "error.missing_result": "Le serveur n'a pas renvoyé de résultat pour cette mesure.",
  "error.conflict": "Conflit signalé par le serveur.",
  "error.rejected": "Mesure rejetée par le serveur.",
  "error.spc_instrument_invalid":
    "Instrument non valide pour la SPC (étalonnage ou étude MSA manquante).",
  "error.spc_lot_required": "Lot obligatoire.",
  "error.spc_invalid_value": "Valeur invalide.",
  "error.spc_invalid_precision": "Précision invalide.",
  "error.spc_unit_mismatch": "Unité incohérente.",
  "error.spc_site_mismatch": "Site incohérent.",
  "error.unknown": "Erreur inconnue : {code}",
} as const;

export type MessageKey = keyof typeof fr;

const en: Record<MessageKey, string> = {
  "app.name": "QualiChain",
  "app.subtitle": "Offline shop floor",
  "app.brandInitial": "Q",
  "locale.fr": "FR",
  "locale.en": "EN",

  "tabs.package": "Package",
  "tabs.measure": "Measure",
  "tabs.documents": "Docs",
  "tabs.outbox": "Outbox",

  "demo.badge": "DEMO — NOT PUBLISHABLE",
  "demo.short": "DEMO",
  "demo.body": "Local work package, no PDS-05 publication and no normative value.",
  "demo.simulation": "DEMO local simulation — no server contacted.",

  "common.refresh": "Refresh",
  "common.loading": "Loading…",
  "common.error": "Error",
  "common.retry": "Retry",
  "common.unit": "Unit",
  "common.status": "Status",
  "common.none": "None",
  "common.notAvailable": "—",

  "package.title": "Offline work package",
  "package.subtitle": "Snapshot bounded to the project and site, stored in SQLite.",
  "package.emptyTitle": "No package on this device",
  "package.emptyBody":
    "Load the local demo package to walk through the screens. No server is contacted.",
  "package.loadDemo": "Load demo package",
  "package.replaceDemo": "Replace with demo package",
  "package.metadata": "Metadata",
  "package.project": "Project",
  "package.site": "Site",
  "package.workstation": "Workstation",
  "package.version": "Version",
  "package.etag": "ETag",
  "package.generatedAt": "Generated at",
  "package.validUntil": "Valid until",
  "package.planRevision": "Plan revision",
  "package.phase": "Phase",
  "package.validated": "Validated",
  "package.notValidated": "Not validated",
  "package.characteristics": "Characteristics",
  "package.instruments": "Instruments",
  "package.ruleSets": "Rule sets",
  "package.lines": "Plan lines",
  "package.limits": "Limits",
  "package.class": "Class",
  "package.resolution": "Resolution",
  "package.status.active": "Active",
  "package.status.withdrawn": "Withdrawn",
  "package.notice": "Package notice",
  "package.demoSourceNote":
    "Local demo package: identifiers do not match any server record. A real sync would reject them.",
  "package.offlineNote": "The package stays available offline until it is replaced.",

  "measure.title": "Shop-floor entry",
  "measure.subtitle": "Save the measurement locally before any synchronization.",
  "measure.noPackage": "Load a work package from the Package tab first.",
  "measure.characteristic": "Characteristic",
  "measure.instrument": "Instrument",
  "measure.value": "Measured value",
  "measure.lot": "Lot",
  "measure.lotPlaceholder": "Enter the lot",
  "measure.limits": "Package limits: {lower} – {upper} {unit}",
  "measure.noLimits": "No limit is recorded in the package.",
  "measure.decimal": ".",
  "measure.backspace": "⌫",
  "measure.clear": "Clear",
  "measure.accessibility.decimal": "Decimal separator",
  "measure.accessibility.backspace": "Delete last digit",
  "measure.accessibility.sign": "Toggle sign",
  "measure.save": "Save offline",
  "measure.saving": "Saving…",
  "measure.saved": "Measurement saved locally — waiting for synchronization.",
  "measure.pendingCount": "{count} pending measurement(s)",
  "measure.goToOutbox": "View outbox",
  "measure.inactiveInstrument": "Inactive instrument: the server sync will reject it.",
  "measure.errors.value_required": "Enter a numeric value.",
  "measure.errors.lot_required": "Enter the lot.",
  "measure.errors.characteristic_required": "Select a characteristic.",
  "measure.errors.instrument_required": "Select an instrument.",
  "measure.errors.instrument_inactive": "The selected instrument is not active.",
  "measure.errors.unit_mismatch": "The instrument unit does not match the characteristic.",
  "measure.errors.precision_invalid": "The instrument resolution is invalid.",
  "measure.errors.unknown": "The measurement could not be saved.",

  "instrument.connectedTitle": "Connected instrument (DEMO)",
  "instrument.connectedHint":
    "Simulated pairing: no native Bluetooth/USB, no silent correction of the raw value.",
  "instrument.protocol": "Simulated protocol",
  "instrument.protocol.simulated_bluetooth": "Simulated Bluetooth",
  "instrument.protocol.simulated_usb": "Simulated USB",
  "instrument.pair": "Pair the selected instrument",
  "instrument.repair": "Pair again",
  "instrument.disconnect": "Disconnect",
  "instrument.read": "Read a measurement",
  "instrument.reading": "Last reading",
  "instrument.raw": "Raw value",
  "instrument.value": "Parsed value",
  "instrument.device": "Device",
  "instrument.readAt": "Read at",
  "instrument.apply": "Use this value",
  "instrument.applied": "Value copied into the numeric keypad.",
  "instrument.manualFallback":
    "Manual fallback is always available: the numeric keypad remains the reference entry.",
  "instrument.demoNote":
    "Marked DEMO adapter: local device ID, raw value preserved, no native protocol embedded.",
  "instrument.paired": "Instrument paired (DEMO).",
  "instrument.notPaired": "No instrument paired.",
  "instrument.scopeMismatch":
    "The paired device does not match the selected instrument: reading stays refused.",
  "instrument.attributed": "Reading attributed to {device} · {protocol}.",

  "documents.title": "Instructions and standards",
  "documents.subtitle":
    "Published workstation versions, local metadata cache and session access journal.",
  "documents.empty": "No published document for this workstation.",
  "documents.workInstruction": "Work instruction",
  "documents.visualStandard": "Visual standard",
  "documents.version": "Version",
  "documents.publishedAt": "Published at",
  "documents.current": "Current approved version",
  "documents.pendingVersion": "Version {version} in preparation — not readable.",
  "documents.offline": "Local DEMO cache",
  "documents.offlineReady": "Metadata available offline",
  "documents.cached": "Cached at",
  "documents.open": "Open",
  "documents.close": "Close",
  "documents.attachments": "Standards and attachments",
  "documents.attachmentMeta": "{mime} · {size} KB",
  "documents.attachmentContract": "Metadata only: no binary media is embedded in this DEMO.",
  "documents.openAttachment": "Open the standard",
  "documents.attachmentOpened": "Standard opened — access logged locally (DEMO).",
  "documents.previewLabel": "DEMO preview",
  "documents.previewPlaceholder":
    "Binary preview not embedded: the accessible description below is authoritative in this DEMO.",
  "documents.cacheTitle": "Offline cache",
  "documents.cacheHint":
    "Only the approved version identity is cached; a version change replaces it.",
  "documents.auditTitle": "Access journal (DEMO session)",
  "documents.auditHint":
    "Local session journal, non-normative; no server audit is shipped in this increment.",
  "documents.auditEmpty": "No access recorded in this session.",
  "documents.access.view": "View",
  "documents.access.open_attachment": "Open standard",
  "documents.auditActor": "Actor",
  "documents.demoNote":
    "DEMO content — non-normative; no validated customer instruction is provided.",

  "outbox.title": "Sync outbox",
  "outbox.subtitle": "Every measurement stays on the device until an explicit server result.",
  "outbox.empty": "No measurement in the outbox.",
  "outbox.filter.all": "All",
  "outbox.filter.pending": "Pending",
  "outbox.filter.synced": "Synced",
  "outbox.filter.conflict": "Conflicts",
  "outbox.filter.rejected": "Rejected",
  "outbox.count.pending": "Pending",
  "outbox.count.synced": "Synced",
  "outbox.count.conflict": "Conflicts",
  "outbox.count.rejected": "Rejected",
  "outbox.sync": "Sync",
  "outbox.syncUnavailable":
    "Real sync needs an active session with quality:write and valid server identifiers.",
  "outbox.syncConfigNote":
    "HTTP transport: enter the HTTPS server URL, tenant ID and an active session token (memory only). No secret is bundled; quality:write and the MSA gate still apply.",
  "outbox.serverUrl": "Server URL (HTTPS)",
  "outbox.tenantId": "Tenant ID",
  "outbox.sessionToken": "Session token (not stored)",
  "outbox.demoSyncUnavailable":
    "The local DEMO package uses fake IDs: real sync is disabled for this package. PDS-05 remains closed.",
  "outbox.syncDone": "Server result: {synced} synced, {conflict} conflict(s), {rejected} rejected.",
  "outbox.retryPending":
    "Transport failed: measurements remain pending. Retry with a valid session and connection.",
  "outbox.simulate": "Simulate server response (DEMO)",
  "outbox.simulating": "Simulating…",
  "outbox.simulationNote":
    "The simulation is local and contacts no server. It only shows the pending, synced, conflict and rejected states; no quality acceptance is created.",
  "outbox.simulationDone":
    "Simulation done: {synced} synced, {conflict} conflict(s), {rejected} rejected.",
  "outbox.attempts": "Attempts: {count}",
  "outbox.error": "Last error",
  "outbox.clientId": "Client ID",
  "outbox.serverId": "Server ID",
  "outbox.lot": "Lot",
  "outbox.value": "Value",
  "outbox.createdAt": "Created at",
  "outbox.simulatedTag": "SIMULATED",
  "outbox.noPending": "No pending measurement.",
  "outbox.filterEmpty": "No measurement for this filter.",

  "status.pending": "Pending",
  "status.synced": "Synced",
  "status.conflict": "Conflict",
  "status.rejected": "Rejected",

  "error.mobile_transport_unavailable": "No sync server is configured.",
  "error.mobile_demo_package_unavailable": "The local DEMO package cannot be synced.",
  "error.mobile_http_url_invalid": "Invalid HTTPS URL (HTTP is only allowed on localhost).",
  "error.mobile_http_session_required": "Tenant ID and session token are required.",
  "error.mobile_http_unauthorized":
    "Expired session, inaccessible tenant or missing quality:write.",
  "error.mobile_http_response_invalid": "Invalid server response: measurements kept pending.",
  "error.mobile_storage_error": "Local SQLite storage is unavailable.",
  "error.mobile_storage_not_ready": "Local storage is not ready yet.",
  "error.instrument_not_paired": "Pair an instrument before reading.",
  "error.instrument_inactive": "The instrument is inactive: reading refused.",
  "error.instrument_unit_mismatch":
    "The read unit does not match the characteristic: no silent conversion.",
  "error.instrument_invalid_reading": "Invalid raw reading: no correction applied.",
  "error.document_not_published": "No approved version: document is not readable.",
  "error.document_workstation_scope": "Document outside the workstation scope.",
  "error.document_actor_required": "An actor is required to trace access.",
  "error.document_attachment_missing": "Attachment missing from this document.",
  "error.document_cache_error": "The local document cache is unavailable.",
  "error.demo_simulation_conflict":
    "Locally simulated conflict (DEMO) — no server contacted, no data overwritten.",
  "error.demo_simulation_rejected": "Locally simulated rejection (DEMO) — no server contacted.",
  "error.mobile_payload_mismatch":
    "Key reused with different content: conflict, no data overwritten.",
  "error.mobile_duplicate_key_in_batch": "Duplicate key in the batch.",
  "error.missing_result": "The server returned no result for this measurement.",
  "error.conflict": "Conflict reported by the server.",
  "error.rejected": "Measurement rejected by the server.",
  "error.spc_instrument_invalid": "Instrument invalid for SPC (missing calibration or MSA study).",
  "error.spc_lot_required": "Lot is required.",
  "error.spc_invalid_value": "Invalid value.",
  "error.spc_invalid_precision": "Invalid precision.",
  "error.spc_unit_mismatch": "Inconsistent unit.",
  "error.spc_site_mismatch": "Inconsistent site.",
  "error.unknown": "Unknown error: {code}",
};

export const messages: Record<Locale, Record<MessageKey, string>> = { fr, en };

export type MessageParams = Record<string, string | number>;

export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  const template = messages[locale][key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  );
}

/**
 * Server error codes are shown as-is when unknown: silently inventing an
 * explanation would hide a sync problem from the operator.
 */
export function translateError(locale: Locale, code: string | null | undefined): string {
  if (!code) return "";
  const key = `error.${code}` as MessageKey;
  if (Object.hasOwn(messages[locale], key)) return translate(locale, key);
  return translate(locale, "error.unknown", { code });
}

export function formatDateTime(locale: Locale, value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return date.toLocaleString(locale === "fr" ? "fr-FR" : "en-US");
  } catch {
    return value;
  }
}

export function formatNumber(locale: Locale, value: number): string {
  const text = String(value);
  return locale === "fr" ? text.replace(".", ",") : text;
}

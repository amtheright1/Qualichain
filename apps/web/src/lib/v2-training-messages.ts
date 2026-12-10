export const TRAINING_LOCALES = ["fr", "en", "ar"] as const;
export type TrainingLocale = (typeof TRAINING_LOCALES)[number];

const messages = {
  fr: {
    title: "Formation V2 — cas fil rouge",
    warning:
      "DÉMO — non normatif. Quiz pédagogique fictif, sans certification ni décision qualité.",
    subtitle:
      "Projet fictif RAMAQS : du changement produit à la revue PPAP. Version figée du contenu.",
    back: "Retour au tableau de bord",
    language: "Langue du quiz",
    course: "Cours",
    score: "Réponses correctes",
    history: "Mes tentatives dans ce périmètre",
    empty: "Aucune tentative enregistrée.",
    submit: "Enregistrer ma tentative",
    error: "Tentative refusée : vérifiez les réponses et réessayez.",
    saved: "Tentative enregistrée sans effet sur les données de production.",
    q1: "Une révision produit change dans le projet fictif. Quel geste démontre une traçabilité prudente ?",
    q1a: "Approuver automatiquement tous les documents liés.",
    q1b: "Examiner les impacts et ouvrir les révisions nécessaires à une revue humaine.",
    q1c: "Effacer l'ancienne version.",
    q2: "Une mesure SPC est proposée avec un instrument non validé. Que montre la démo ?",
    q2a: "Enregistrer quand même comme conforme.",
    q2b: "Contourner le contrôle sans trace.",
    q2c: "Refuser par défaut et demander une validation ou dérogation autorisée.",
    q3: "Un changement de site est déclaré après un PSW signé. Que faire dans la démo ?",
    q3a: "Modifier le PSW signé.",
    q3b: "Examiner la proposition puis créer séparément un nouveau dossier si nécessaire.",
    q3c: "Publier automatiquement un nouveau PPAP.",
  },
  en: {
    title: "V2 training — guided scenario",
    warning: "DEMO — not normative. Fictional learning quiz; no certification or quality decision.",
    subtitle:
      "Fictional RAMAQS project: from product change to PPAP review. Versioned frozen content.",
    back: "Back to dashboard",
    language: "Quiz language",
    course: "Course",
    score: "Correct answers",
    history: "My attempts in this scope",
    empty: "No recorded attempt.",
    submit: "Record my attempt",
    error: "Attempt rejected: check your answers and retry.",
    saved: "Attempt recorded without affecting production data.",
    q1: "A product revision changes in the fictional project. Which step demonstrates prudent traceability?",
    q1a: "Automatically approve every linked document.",
    q1b: "Review impacts and open necessary revisions for human review.",
    q1c: "Delete the previous version.",
    q2: "An SPC measurement uses an unvalidated instrument. What does this demo show?",
    q2a: "Record it as compliant anyway.",
    q2b: "Bypass checks without a trace.",
    q2c: "Refuse by default and request validation or an authorized derogation.",
    q3: "A site change is reported after a signed PSW. What should happen in the demo?",
    q3a: "Edit the signed PSW.",
    q3b: "Review the proposal and separately create a new dossier if needed.",
    q3c: "Automatically publish a new PPAP.",
  },
  ar: {
    title: "تدريب النسخة الثانية — حالة توضيحية",
    warning: "تجريبي — غير معياري. اختبار تعليمي افتراضي دون شهادة أو قرار جودة.",
    subtitle: "مشروع RAMAQS افتراضي: من تغيير المنتج إلى مراجعة PPAP. محتوى ثابت الإصدار.",
    back: "العودة إلى لوحة المتابعة",
    language: "لغة الاختبار",
    course: "الدورة",
    score: "الإجابات الصحيحة",
    history: "محاولاتي في هذا النطاق",
    empty: "لا توجد محاولة مسجلة.",
    submit: "تسجيل المحاولة",
    error: "رُفضت المحاولة: تحقق من الإجابات وأعد المحاولة.",
    saved: "سُجلت المحاولة دون تأثير على بيانات الإنتاج.",
    q1: "تغيرت مراجعة المنتج في المشروع الافتراضي. ما الخطوة التي تدعم التتبع الحذر؟",
    q1a: "اعتماد جميع الوثائق المرتبطة تلقائياً.",
    q1b: "فحص التأثيرات وفتح المراجعات اللازمة لمراجعة بشرية.",
    q1c: "حذف الإصدار السابق.",
    q2: "اقتُرح قياس SPC بأداة غير معتمدة. ماذا يوضح هذا المثال؟",
    q2a: "تسجيله مطابقاً على أي حال.",
    q2b: "تجاوز الفحص دون أثر.",
    q2c: "الرفض افتراضياً وطلب تحقق أو استثناء مصرح به.",
    q3: "أُبلغ عن تغيير موقع بعد توقيع PSW. ماذا يحدث في المثال؟",
    q3a: "تعديل PSW الموقع.",
    q3b: "مراجعة المقترح ثم إنشاء ملف جديد بشكل منفصل عند الحاجة.",
    q3c: "نشر PPAP جديد تلقائياً.",
  },
} as const;

export type TrainingKey = keyof typeof messages.fr;
export function trainingText(locale: TrainingLocale, key: TrainingKey): string {
  return messages[locale][key];
}

export function trainingLocale(value: unknown): TrainingLocale {
  return value === "ar" || value === "en" ? value : "fr";
}

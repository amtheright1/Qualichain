import { randomUUID } from "node:crypto";
import { hasPermission } from "@qualichain/domain";
import Link from "next/link";
import { AccessDenied, Alert, Card, PageHeader } from "@/components/ui";
import { createTranslator, getLocale } from "@/lib/i18n";
import { trainingLocale, trainingText } from "@/lib/v2-training-messages";
import { requireRequestContext } from "@/server/session";
import { DEMO_COURSE, listMyTrainingAttempts } from "@/server/v2-training-services";
import { QuizForm } from "./quiz-form";

export default async function TrainingPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const { db, actor } = await requireRequestContext();
  const appLocale = await getLocale(),
    t = createTranslator(appLocale);
  if (!hasPermission(actor.role, "tenant:read"))
    return (
      <AccessDenied
        title={t("common.forbiddenTitle")}
        body={t("common.forbiddenBody")}
        backLabel={t("common.backToDashboard")}
      />
    );
  const { lang } = await searchParams;
  const locale = trainingLocale(lang ?? appLocale);
  const attempts = await listMyTrainingAttempts(db, actor);
  const questions = DEMO_COURSE.questions.map((question) => ({
    id: question.id,
    label: trainingText(locale, question.label),
    options: question.options.map((option) => ({
      id: option.id,
      label: trainingText(locale, option.label),
    })),
  }));
  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <PageHeader
        eyebrow="V2"
        title={trainingText(locale, "title")}
        subtitle={trainingText(locale, "subtitle")}
        actions={
          <Link className="btn btn-secondary" href="/dashboard">
            {trainingText(locale, "back")}
          </Link>
        }
      />
      <Alert tone="warning">{trainingText(locale, "warning")}</Alert>
      <nav aria-label={trainingText(locale, "language")} className="inline-actions">
        <Link href="/v2/training?lang=fr" lang="fr">
          Français
        </Link>
        <Link href="/v2/training?lang=en" lang="en">
          English
        </Link>
        <Link href="/v2/training?lang=ar" lang="ar">
          العربية
        </Link>
      </nav>
      <Card
        title={`${trainingText(locale, "course")} : ${DEMO_COURSE.code} v${DEMO_COURSE.version}`}
      >
        <QuizForm
          locale={locale}
          courseCode={DEMO_COURSE.code}
          courseVersion={DEMO_COURSE.version}
          clientAttemptId={randomUUID()}
          questions={questions}
        />
      </Card>
      <Card title={trainingText(locale, "history")}>
        {attempts.length ? (
          <ul>
            {attempts.map((attempt) => (
              <li key={attempt.id}>
                <time dateTime={attempt.createdAt.toISOString()}>
                  {new Intl.DateTimeFormat(locale === "ar" ? "ar" : locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "Europe/Paris",
                  }).format(attempt.createdAt)}
                </time>
                {" — "}
                {trainingText(locale, "score")} : {attempt.correctCount} / {attempt.questionCount}
                {" · "}v{attempt.courseVersion}
              </li>
            ))}
          </ul>
        ) : (
          <p>{trainingText(locale, "empty")}</p>
        )}
      </Card>
    </section>
  );
}

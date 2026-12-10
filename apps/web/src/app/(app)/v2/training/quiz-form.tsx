"use client";

import { useActionState } from "react";
import { type TrainingFormState, trainingAttemptAction } from "@/actions/v2-training";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { type TrainingLocale, trainingText } from "@/lib/v2-training-messages";

export function QuizForm({
  locale,
  courseCode,
  courseVersion,
  clientAttemptId,
  questions,
}: {
  locale: TrainingLocale;
  courseCode: string;
  courseVersion: number;
  clientAttemptId: string;
  questions: { id: string; label: string; options: { id: string; label: string }[] }[];
}) {
  const [state, action] = useActionState<TrainingFormState, FormData>(trainingAttemptAction, {});
  return (
    <form className="form" action={action}>
      <input type="hidden" name="clientAttemptId" value={clientAttemptId} />
      <input type="hidden" name="courseCode" value={courseCode} />
      <input type="hidden" name="courseVersion" value={courseVersion} />
      {questions.map((question) => (
        <fieldset key={question.id}>
          <legend>{question.label}</legend>
          {question.options.map((option) => (
            <label key={option.id} className="field">
              <span>
                <input type="radio" name={question.id} value={option.id} required /> {option.label}
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      {state.error ? <Alert tone="error">{trainingText(locale, "error")}</Alert> : null}
      {state.success ? (
        <Alert tone="success">
          {trainingText(locale, "saved")} {trainingText(locale, "score")} : {state.correctCount} /{" "}
          {state.questionCount}
        </Alert>
      ) : null}
      <SubmitButton label={trainingText(locale, "submit")} />
    </form>
  );
}

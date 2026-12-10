"use client";

import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useActionState,
  useId,
} from "react";
import {
  createCharacteristicAction,
  createCharacteristicClassAction,
  createCustomerSymbolAction,
  createProcessAction,
  createProcessStepAction,
  createProductAction,
  createProductRevisionAction,
  createWorkElementAction,
  createWorkElementCategoryAction,
} from "@/actions/reference";
import { SubmitButton } from "@/components/submit-button";
import { EMPTY_FORM_STATE, type FormState } from "@/lib/form-state";
import { type Locale, translate, translateDynamic } from "@/lib/i18n/dictionaries";

type Option = { id: string; label: string };
type Action = (previous: FormState, formData: FormData) => Promise<FormState>;

function ActionForm({
  action,
  locale,
  submitLabel,
  children,
}: {
  action: Action;
  locale: Locale;
  submitLabel: string;
  children: ReactNode;
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM_STATE);

  return (
    <form action={formAction} className="form">
      {children}
      {state.error ? (
        <div className="alert alert-error" role="alert">
          {translateDynamic(locale, `errors.${state.error}`)}
        </div>
      ) : null}
      <SubmitButton label={submitLabel} pendingLabel={translate(locale, "common.loading")} />
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<{ id?: string }>, { id })
    : children;

  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      {control}
    </label>
  );
}

function FormGrid({ children }: { children: ReactNode }) {
  return <div className="form-grid">{children}</div>;
}

function DescriptionField({ locale }: { locale: Locale }) {
  return (
    <Field label={translate(locale, "common.description")}>
      <textarea name="description" rows={3} maxLength={2000} />
    </Field>
  );
}

function EmptyOptions({ message }: { message: string }) {
  return <p className="muted">{message}</p>;
}

export function ProductForm({ locale }: { locale: Locale }) {
  return (
    <ActionForm
      action={createProductAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.product.submit")}
    >
      <FormGrid>
        <Field label={translate(locale, "reference.form.product.code")}>
          <input name="code" type="text" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "reference.form.product.name")}>
          <input name="name" type="text" required maxLength={160} />
        </Field>
      </FormGrid>
      <DescriptionField locale={locale} />
    </ActionForm>
  );
}

export function RevisionForm({
  locale,
  products,
  projects,
  sites,
}: {
  locale: Locale;
  products: Option[];
  projects: Option[];
  sites: Option[];
}) {
  if (products.length === 0) {
    return <EmptyOptions message={translate(locale, "reference.form.noProducts")} />;
  }

  return (
    <ActionForm
      action={createProductRevisionAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.revision.submit")}
    >
      <Field label={translate(locale, "reference.form.revision.product")}>
        <select name="productId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.label}
            </option>
          ))}
        </select>
      </Field>
      <FormGrid>
        <Field label={translate(locale, "reference.form.revision.revision")}>
          <input name="revision" type="text" required maxLength={16} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "reference.form.revision.label")}>
          <input name="label" type="text" maxLength={160} />
        </Field>
      </FormGrid>
      <FormGrid>
        <Field label={translate(locale, "reference.form.revision.project")}>
          <select name="projectId" defaultValue="">
            <option value="">{translate(locale, "common.none")}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={translate(locale, "reference.form.revision.site")}>
          <select name="siteId" defaultValue="">
            <option value="">{translate(locale, "common.none")}</option>
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.label}
              </option>
            ))}
          </select>
        </Field>
      </FormGrid>
    </ActionForm>
  );
}

export function ProcessForm({
  locale,
  revisions,
  sites,
}: {
  locale: Locale;
  revisions: Option[];
  sites: Option[];
}) {
  if (revisions.length === 0) {
    return <EmptyOptions message={translate(locale, "reference.form.noRevisions")} />;
  }

  return (
    <ActionForm
      action={createProcessAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.process.submit")}
    >
      <Field label={translate(locale, "reference.form.process.revision")}>
        <select name="productRevisionId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {revisions.map((revision) => (
            <option key={revision.id} value={revision.id}>
              {revision.label}
            </option>
          ))}
        </select>
      </Field>
      <FormGrid>
        <Field label={translate(locale, "reference.form.process.code")}>
          <input name="code" type="text" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "reference.form.process.name")}>
          <input name="name" type="text" required maxLength={160} />
        </Field>
      </FormGrid>
      <Field label={translate(locale, "reference.form.process.site")}>
        <select name="siteId" defaultValue="">
          <option value="">{translate(locale, "common.none")}</option>
          {sites.map((site) => (
            <option key={site.id} value={site.id}>
              {site.label}
            </option>
          ))}
        </select>
      </Field>
    </ActionForm>
  );
}

export function ProcessStepForm({ locale, processes }: { locale: Locale; processes: Option[] }) {
  if (processes.length === 0) {
    return <EmptyOptions message={translate(locale, "reference.form.noProcesses")} />;
  }

  return (
    <ActionForm
      action={createProcessStepAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.step.submit")}
    >
      <Field label={translate(locale, "reference.form.step.process")}>
        <select name="processId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {processes.map((process) => (
            <option key={process.id} value={process.id}>
              {process.label}
            </option>
          ))}
        </select>
      </Field>
      <FormGrid>
        <Field label={translate(locale, "reference.form.step.sequence")}>
          <input name="sequence" type="number" min={1} max={9999} required />
        </Field>
        <Field label={translate(locale, "reference.form.step.code")}>
          <input name="code" type="text" required maxLength={32} autoComplete="off" />
        </Field>
      </FormGrid>
      <Field label={translate(locale, "reference.form.step.name")}>
        <input name="name" type="text" required maxLength={160} />
      </Field>
      <DescriptionField locale={locale} />
    </ActionForm>
  );
}

export function WorkElementForm({
  locale,
  steps,
  categories,
}: {
  locale: Locale;
  steps: Option[];
  categories: Option[];
}) {
  if (steps.length === 0) {
    return <EmptyOptions message={translate(locale, "reference.form.noSteps")} />;
  }
  if (categories.length === 0) {
    return <EmptyOptions message={translate(locale, "reference.form.noCategories")} />;
  }

  return (
    <ActionForm
      action={createWorkElementAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.element.submit")}
    >
      <Field label={translate(locale, "reference.form.element.step")}>
        <select name="processStepId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {steps.map((step) => (
            <option key={step.id} value={step.id}>
              {step.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={translate(locale, "reference.form.element.category")}>
        <select name="categoryId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={translate(locale, "reference.form.element.name")}>
        <input name="name" type="text" required maxLength={160} />
      </Field>
      <DescriptionField locale={locale} />
    </ActionForm>
  );
}

export function CharacteristicForm({
  locale,
  revisions,
  classes,
  symbols,
}: {
  locale: Locale;
  revisions: Option[];
  classes: Option[];
  symbols: Option[];
}) {
  if (revisions.length === 0) {
    return <EmptyOptions message={translate(locale, "reference.form.noRevisions")} />;
  }
  if (classes.length === 0) {
    return <EmptyOptions message={translate(locale, "reference.form.noClasses")} />;
  }

  return (
    <ActionForm
      action={createCharacteristicAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.characteristic.submit")}
    >
      <Field label={translate(locale, "reference.form.characteristic.revision")}>
        <select name="productRevisionId" required defaultValue="">
          <option value="" disabled>
            {translate(locale, "common.none")}
          </option>
          {revisions.map((revision) => (
            <option key={revision.id} value={revision.id}>
              {revision.label}
            </option>
          ))}
        </select>
      </Field>
      <FormGrid>
        <Field label={translate(locale, "reference.form.characteristic.class")}>
          <select name="classId" required defaultValue="">
            <option value="" disabled>
              {translate(locale, "common.none")}
            </option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={translate(locale, "reference.form.characteristic.symbol")}>
          <select name="customerSymbolId" defaultValue="">
            <option value="">{translate(locale, "common.none")}</option>
            {symbols.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
      </FormGrid>
      <FormGrid>
        <Field label={translate(locale, "reference.form.characteristic.code")}>
          <input name="code" type="text" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "reference.form.characteristic.name")}>
          <input name="name" type="text" required maxLength={160} />
        </Field>
      </FormGrid>
      <FormGrid>
        <Field label={translate(locale, "reference.form.characteristic.unit")}>
          <input name="unit" type="text" maxLength={24} placeholder="mm" />
        </Field>
        <Field label={translate(locale, "reference.form.characteristic.nominal")}>
          <input name="nominalValue" type="number" step="any" inputMode="decimal" />
        </Field>
      </FormGrid>
      <FormGrid>
        <Field label={translate(locale, "reference.form.characteristic.lower")}>
          <input name="lowerLimit" type="number" step="any" inputMode="decimal" />
        </Field>
        <Field label={translate(locale, "reference.form.characteristic.upper")}>
          <input name="upperLimit" type="number" step="any" inputMode="decimal" />
        </Field>
      </FormGrid>
      <DescriptionField locale={locale} />
    </ActionForm>
  );
}

export function CustomerSymbolForm({ locale }: { locale: Locale }) {
  return (
    <ActionForm
      action={createCustomerSymbolAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.symbol.submit")}
    >
      <FormGrid>
        <Field label={translate(locale, "reference.form.symbol.code")}>
          <input name="code" type="text" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "reference.form.symbol.label")}>
          <input name="label" type="text" required maxLength={160} />
        </Field>
      </FormGrid>
      <DescriptionField locale={locale} />
    </ActionForm>
  );
}

export function CharacteristicClassForm({ locale }: { locale: Locale }) {
  return (
    <ActionForm
      action={createCharacteristicClassAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.class.submit")}
    >
      <FormGrid>
        <Field label={translate(locale, "reference.form.class.code")}>
          <input name="code" type="text" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "reference.form.class.label")}>
          <input name="label" type="text" required maxLength={160} />
        </Field>
      </FormGrid>
      <DescriptionField locale={locale} />
    </ActionForm>
  );
}

export function WorkElementCategoryForm({ locale }: { locale: Locale }) {
  return (
    <ActionForm
      action={createWorkElementCategoryAction}
      locale={locale}
      submitLabel={translate(locale, "reference.form.category.submit")}
    >
      <FormGrid>
        <Field label={translate(locale, "reference.form.category.code")}>
          <input name="code" type="text" required maxLength={32} autoComplete="off" />
        </Field>
        <Field label={translate(locale, "reference.form.category.label")}>
          <input name="label" type="text" required maxLength={160} />
        </Field>
      </FormGrid>
      <DescriptionField locale={locale} />
    </ActionForm>
  );
}

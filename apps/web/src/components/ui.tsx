import { ROLE_LABEL_KEYS, type Role } from "@qualichain/domain";
import Image from "next/image";
import type { ReactNode } from "react";
import type { MessageKey, Translator } from "@/lib/i18n/dictionaries";

export function Logo({
  compact = false,
  tagline,
  alt = "QualiChain",
}: {
  compact?: boolean;
  tagline?: string;
  alt?: string;
}) {
  return (
    <span className={`brand ${compact ? "brand-compact" : ""}`}>
      <Image
        className="brand-logo"
        src="/brand/qualichain-logo.png"
        alt={alt}
        width={40}
        height={40}
        sizes="(max-width: 640px) 32px, 40px"
        priority
      />
      <span className="brand-copy">
        <span className="brand-name">QualiChain</span>
        {!compact && tagline ? <span className="brand-tagline">{tagline}</span> : null}
      </span>
    </span>
  );
}

export function DemoRibbon({ label }: { label: string }) {
  return (
    <div className="demo-ribbon" role="note">
      <span className="demo-dot" aria-hidden="true" />
      {label}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  footer,
  className = "",
  id,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section className={`card ${className}`} id={id}>
      {title || description || actions ? (
        <div className="card-head">
          <div>
            {title ? <h2>{title}</h2> : null}
            {description ? <p>{description}</p> : null}
          </div>
          {actions ? <div className="card-actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className="card-body">{children}</div>
      {footer ? <div className="card-footer">{footer}</div> : null}
    </section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "teal" | "indigo" | "amber";
}) {
  return (
    <div className={`stat-card stat-${tone}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {hint ? <span className="stat-hint">{hint}</span> : null}
    </div>
  );
}

const ROLE_TONES: Record<Role, string> = {
  admin_client: "tone-indigo",
  project_manager: "tone-blue",
  quality_engineer: "tone-teal",
  methods: "tone-slate",
  operator: "tone-amber",
  workshop_manager: "tone-orange",
  auditor: "tone-purple",
  collaborator: "tone-slate",
  consultant: "tone-green",
};

export function RoleBadge({ role, t }: { role: Role; t: Translator }) {
  return (
    <span className={`badge ${ROLE_TONES[role]}`}>{t(ROLE_LABEL_KEYS[role] as MessageKey)}</span>
  );
}

export function Badge({ children, tone = "tone-slate" }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Alert({
  tone,
  title,
  children,
}: {
  tone: "info" | "success" | "error" | "warning";
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={`alert alert-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {title ? <strong>{title}</strong> : null}
      <span>{children}</span>
    </div>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" role="presentation" aria-hidden="true">
          <path
            d="M5 7.5h14M7 7.5V5.8A1.8 1.8 0 0 1 8.8 4h6.4A1.8 1.8 0 0 1 17 5.8v1.7M6.5 7.5l.7 11.2A2 2 0 0 0 9.2 20h5.6a2 2 0 0 0 2-1.3l.7-11.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <strong>{title}</strong>
      {body ? <p>{body}</p> : null}
    </div>
  );
}

export function AccessDenied({
  title,
  body,
  backLabel,
}: {
  title: string;
  body: string;
  backLabel: string;
}) {
  return (
    <div className="denied">
      <span className="denied-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" role="presentation" aria-hidden="true">
          <path
            d="M12 3.5 5 6.5v5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9v-5l-7-3Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M9.5 12.2 11.3 14l3.4-3.6" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </span>
      <h2>{title}</h2>
      <p>{body}</p>
      <a className="btn btn-secondary" href="/dashboard">
        {backLabel}
      </a>
    </div>
  );
}

export function Avatar({ name, initials }: { name: string; initials: string }) {
  return (
    <span className="avatar" title={name} aria-hidden="true">
      {initials}
    </span>
  );
}

export function FieldHint({ children }: { children: ReactNode }) {
  return <span className="field-hint">{children}</span>;
}

export function InlineCode({ children }: { children: ReactNode }) {
  return <code className="inline-code">{children}</code>;
}

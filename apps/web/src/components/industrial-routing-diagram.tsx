"use client";

import { useId, useState } from "react";
import { IndustrialForm } from "@/components/industrial-form";
import type { Locale } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";

type Operation = { id: string; code: string; name: string; sequence: number };
type EdgeKind = "sequence" | "decision" | "parallel" | "rework";
type Edge = { id: string; fromId: string; toId: string; kind: EdgeKind; label: string | null };

const kindStyle: Record<EdgeKind, { color: string; dash?: string; lane: number }> = {
  sequence: { color: "#0f766e", lane: 22 },
  decision: { color: "#1d4ed8", dash: "5 3", lane: 37 },
  parallel: { color: "#6d28d9", dash: "2 3", lane: 52 },
  rework: { color: "#a34113", dash: "7 3", lane: 67 },
};
const kinds = ["sequence", "decision", "parallel", "rework"] as const;

export function IndustrialRoutingDiagram({
  locale,
  operations,
  edges,
  editable,
  version,
}: {
  locale: Locale;
  operations: Operation[];
  edges: Edge[];
  editable: boolean;
  version: { routingVersionId: string; expectedLock: string };
}) {
  const tr = industrialLabels(locale),
    fr = locale === "fr";
  const marker = useId();
  const [selection, setSelection] = useState<{ fromId: string; toId: string }>({
    fromId: "",
    toId: "",
  });
  const options = operations.map((item) => ({
    value: item.id,
    label: `${item.sequence} · ${item.code} · ${item.name}`,
  }));
  const labels = new Map(options.map((option) => [option.value, option.label]));
  const coordinates = new Map(
    operations.map((operation, index) => [operation.id, 100 + index * 196]),
  );
  const width = operations.length * 196 + 4;

  return (
    <div className="stack">
      {operations.length > 0 && (
        <div className="routing-diagram-scroll">
          <div className="routing-diagram" style={{ width }}>
            <svg
              className="routing-diagram-edges"
              width={width}
              height={88}
              aria-hidden="true"
              focusable="false"
            >
              <defs>
                {kinds.map((kind) => (
                  <marker
                    key={kind}
                    id={`${marker}-${kind}`}
                    viewBox="0 0 8 8"
                    refX="7"
                    refY="4"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto"
                  >
                    <path fill={kindStyle[kind].color} d="M0 0L8 4L0 8Z" />
                  </marker>
                ))}
              </defs>
              {edges.map((edge) => {
                const source = coordinates.get(edge.fromId),
                  target = coordinates.get(edge.toId);
                if (source == null || target == null) return null;
                const { color, dash, lane } = kindStyle[edge.kind];
                return (
                  <path
                    key={edge.id}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeDasharray={dash}
                    markerEnd={`url(#${marker}-${edge.kind})`}
                    d={`M${source} 85 C${source} ${lane} ${target} ${lane} ${target} 85`}
                  />
                );
              })}
            </svg>
            <div className="routing-diagram-nodes">
              {operations.map((item) => (
                <div key={item.id}>
                  {editable ? (
                    <button
                      type="button"
                      className="routing-diagram-node"
                      aria-pressed={[selection.fromId, selection.toId].includes(item.id)}
                      onClick={() =>
                        setSelection((current) =>
                          !current.fromId || current.toId
                            ? { fromId: item.id, toId: "" }
                            : current.fromId === item.id
                              ? { fromId: "", toId: "" }
                              : { ...current, toId: item.id },
                        )
                      }
                    >
                      <strong>
                        {item.sequence} · {item.code}
                      </strong>
                      <span>{item.name}</span>
                    </button>
                  ) : (
                    <a className="routing-diagram-node" href={`#routing-operation-${item.id}`}>
                      <strong>
                        {item.sequence} · {item.code}
                      </strong>
                      <span>{item.name}</span>
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {editable && operations.length > 1 && (
        <details open={Boolean(selection.fromId)}>
          <summary>{tr("routingLink")}</summary>
          <IndustrialForm
            key={`${selection.fromId}-${selection.toId}`}
            locale={locale}
            operation="routingEdge"
            hidden={version}
            fields={[
              {
                name: "fromId",
                label: tr("fromOperation"),
                type: "select",
                options,
                required: true,
                initial: selection.fromId,
              },
              {
                name: "toId",
                label: tr("toOperation"),
                type: "select",
                options,
                required: true,
                initial: selection.toId,
              },
              {
                name: "kind",
                label: tr("type"),
                type: "select",
                required: true,
                initial: "sequence",
                options: kinds.map((value) => ({ value, label: tr(value) })),
              },
              { name: "label", label: tr("designation") },
            ]}
          />
        </details>
      )}
      {edges.length ? (
        <ul className="reference-list">
          {edges.map((edge) => (
            <li key={edge.id}>
              <span>
                <a href={`#routing-operation-${edge.fromId}`}>{labels.get(edge.fromId)}</a> →{" "}
                <a href={`#routing-operation-${edge.toId}`}>{labels.get(edge.toId)}</a> ·{" "}
                {tr(edge.kind)}
                {edge.label ? ` · ${edge.label}` : ""}
              </span>
              {editable && (
                <IndustrialForm
                  locale={locale}
                  operation="routingEdgeRemove"
                  hidden={{ ...version, edgeId: edge.id }}
                  fields={[]}
                  submitLabel={fr ? "Retirer la transition" : "Remove transition"}
                  destructive
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">
          {fr ? "Aucune transition enregistrée." : "No transitions recorded."}
        </p>
      )}
    </div>
  );
}

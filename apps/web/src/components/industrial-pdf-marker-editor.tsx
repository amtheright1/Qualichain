"use client";

import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { IndustrialForm } from "@/components/industrial-form";
import type { Locale } from "@/lib/i18n/dictionaries";
import { industrialLabels } from "@/lib/industrial-reference-labels";
import styles from "./industrial-pdf-marker-editor.module.css";

type Marker = {
  id: string;
  number: number;
  page: number;
  x: number;
  y: number;
  specificationId: string;
};
type Position = Pick<Marker, "page" | "x" | "y">;
type Geometry = {
  page: PDFPageProxy;
  viewport: ReturnType<PDFPageProxy["getViewport"]>;
  number: number;
  zoom: number;
};

const workerUrl = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function screenPosition(geometry: Geometry, point: Position) {
  const { page, viewport } = geometry;
  const [left = 0, bottom = 0, right = 0, top = 0] = page.view;
  const [x = 0, y = 0] = viewport.convertToViewportPoint(
    left + point.x * (right - left),
    top - point.y * (top - bottom),
  );
  return { left: `${(x / viewport.width) * 100}%`, top: `${(y / viewport.height) * 100}%` };
}

export function IndustrialPdfMarkerEditor({
  locale,
  versionId,
  url,
  markers,
  specifications,
}: {
  locale: Locale;
  versionId: string;
  url: string;
  markers: Marker[];
  specifications: { value: string; label: string }[];
}) {
  const fr = locale === "fr";
  const tr = industrialLabels(locale);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [geometry, setGeometry] = useState<Geometry>();
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [target, setTarget] = useState<Position>();
  const active = markers.find((marker) => marker.id === selected);
  const currentTarget = target ?? active;
  const shown = geometry?.number === pageNumber && geometry.zoom === zoom ? geometry : undefined;

  useEffect(() => {
    let disposed = false;
    let task: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    void import("pdfjs-dist")
      .then(async (library) => {
        if (disposed) return;
        library.GlobalWorkerOptions.workerSrc = workerUrl;
        task = library.getDocument({
          url,
          isEvalSupported: false,
          enableXfa: false,
          useSystemFonts: true,
        });
        const document = await task.promise;
        if (!disposed) setPdf(document);
      })
      .catch(() => {
        if (!disposed) setError(true);
      });
    return () => {
      disposed = true;
      void task?.destroy().catch(() => undefined);
    };
  }, [url]);

  useEffect(() => {
    if (!pdf || !canvas.current) return;
    const targetCanvas = canvas.current;
    let render: RenderTask | undefined;
    let cancelled = false;
    void pdf
      .getPage(pageNumber)
      .then(async (page) => {
        if (cancelled) return;
        const original = page.getViewport({ scale: 1 });
        const scale = Math.min(900 / original.width, 1300 / original.height) * (zoom / 100);
        const viewport = page.getViewport({ scale });
        const resolution = Math.min(window.devicePixelRatio || 1, 2);
        targetCanvas.width = Math.ceil(viewport.width * resolution);
        targetCanvas.height = Math.ceil(viewport.height * resolution);
        targetCanvas.style.width = `${viewport.width}px`;
        targetCanvas.style.height = `${viewport.height}px`;
        render = page.render({
          canvas: targetCanvas,
          viewport,
          transform: [resolution, 0, 0, resolution, 0, 0],
          annotationMode: 0,
        });
        await render.promise;
        if (!cancelled) setGeometry({ page, viewport, number: pageNumber, zoom });
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
      render?.cancel();
    };
  }, [pdf, pageNumber, zoom]);

  function place(event: PointerEvent<HTMLCanvasElement>) {
    if (!shown || event.button !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const [px = 0, py = 0] = shown.viewport.convertToPdfPoint(
      ((event.clientX - box.left) / box.width) * shown.viewport.width,
      ((event.clientY - box.top) / box.height) * shown.viewport.height,
    );
    const [left = 0, bottom = 0, right = 0, top = 0] = shown.page.view;
    setTarget({
      page: pageNumber,
      x: clamp((px - left) / (right - left)),
      y: clamp((top - py) / (top - bottom)),
    });
  }

  return (
    <div className="stack">
      <div className="industrial-toolbar">
        <button
          className="btn btn-secondary"
          type="button"
          disabled={pageNumber < 2}
          onClick={() => setPageNumber(pageNumber - 1)}
        >
          {fr ? "Page précédente" : "Previous page"}
        </button>
        <span aria-live="polite">
          {tr("markerPage")} {pageNumber} / {pdf?.numPages ?? "—"}
        </span>
        <button
          className="btn btn-secondary"
          type="button"
          disabled={!pdf || pageNumber >= pdf.numPages}
          onClick={() => setPageNumber(pageNumber + 1)}
        >
          {fr ? "Page suivante" : "Next page"}
        </button>
        <label className="field">
          <span>Zoom</span>
          <select value={zoom} onChange={(event) => setZoom(Number(event.target.value))}>
            {[75, 100, 125, 150, 200].map((value) => (
              <option key={value} value={value}>
                {value} %
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <p role="alert">
          {fr
            ? "Impossible d’afficher ce plan dans l’éditeur. La saisie des coordonnées reste accessible plus bas."
            : "The drawing could not be opened in the editor. You can enter coordinates below."}
        </p>
      ) : (
        <div className={styles.scroll} aria-busy={!shown}>
          <div className={styles.page}>
            <canvas
              ref={canvas}
              onPointerDown={place}
              aria-label={fr ? "Surface du plan" : "Drawing surface"}
            />
            {shown &&
              markers
                .filter((marker) => marker.page === pageNumber)
                .map((marker) => (
                  <button
                    key={marker.id}
                    type="button"
                    className={styles.marker}
                    style={screenPosition(shown, marker)}
                    aria-label={`${tr("marker")} ${marker.number}`}
                    aria-pressed={marker.id === selected}
                    onClick={() => {
                      setSelected(marker.id);
                      setTarget(undefined);
                    }}
                  >
                    {marker.number}
                  </button>
                ))}
            {shown && target?.page === pageNumber && (
              <span
                className={styles.target}
                style={screenPosition(shown, target)}
                aria-hidden="true"
              />
            )}
          </div>
        </div>
      )}
      <p className="muted">
        {fr
          ? "Cliquez sur le plan pour placer un repère. Sélectionnez un numéro pour le déplacer ou le supprimer."
          : "Click the drawing to place a marker. Select a number to move or remove it."}
      </p>
      {(selected || target) && (
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => {
            setSelected(undefined);
            setTarget(undefined);
          }}
        >
          {fr ? "Nouveau repère" : "New marker"}
        </button>
      )}
      {currentTarget && (
        <IndustrialForm
          key={active?.id ?? "new"}
          locale={locale}
          operation="documentMarker"
          hidden={{
            versionId,
            ...(active ? { markerId: active.id } : {}),
            page: String(currentTarget.page),
            x: (currentTarget.x * 100).toFixed(5),
            y: (currentTarget.y * 100).toFixed(5),
          }}
          fields={[
            {
              name: "specificationId",
              label: tr("specifications"),
              type: "select",
              required: true,
              options: specifications,
              initial: active?.specificationId,
            },
            {
              name: "number",
              label: tr("marker"),
              type: "number",
              required: true,
              min: "1",
              max: "999",
              initial: active?.number.toString(),
            },
          ]}
        />
      )}
      {active && (
        <IndustrialForm
          key={`remove-${active.id}`}
          locale={locale}
          operation="documentMarkerRemove"
          hidden={{ versionId, markerId: active.id }}
          fields={[]}
          submitLabel={tr("removeMarker")}
          destructive
        />
      )}
    </div>
  );
}

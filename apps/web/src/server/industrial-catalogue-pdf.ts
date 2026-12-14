import type { ExchangeCategory } from "@qualichain/validation";
import { PDFDocument, type PDFFont, rgb, StandardFonts } from "pdf-lib";

const labels = {
  fr: {
    article: "Articles",
    customer: "Clients",
    supplier: "Fournisseurs",
    family: "Familles",
    unit: "Unités",
    resource: "Moyens industriels",
    bom: "Nomenclatures",
    parentRevision: "Révision parente",
    bomVersion: "Version",
    position: "Position",
    componentCode: "Composant",
    quantity: "Quantité",
    unitCode: "Unité",
    componentRevision: "Révision composant",
    childBomVersion: "Version enfant",
    code: "Code",
    name: "Désignation",
    description: "Description",
    itemType: "Type d’article",
    sector: "Secteur",
    country: "Pays",
    externalReference: "Référence externe",
    parentCode: "Famille parente",
    symbol: "Symbole",
    dimension: "Dimension",
    scaleToBase: "Facteur vers la base",
    siteCode: "Code site",
    kind: "Type de moyen",
    details: "Détails",
    empty: "Aucun résultat.",
  },
  en: {
    article: "Items",
    customer: "Customers",
    supplier: "Suppliers",
    family: "Families",
    unit: "Units",
    resource: "Industrial resources",
    bom: "Bills of materials",
    parentRevision: "Parent revision",
    bomVersion: "Version",
    position: "Position",
    componentCode: "Component",
    quantity: "Quantity",
    unitCode: "Unit",
    componentRevision: "Component revision",
    childBomVersion: "Child version",
    code: "Code",
    name: "Name",
    description: "Description",
    itemType: "Item type",
    sector: "Sector",
    country: "Country",
    externalReference: "External reference",
    parentCode: "Parent family",
    symbol: "Symbol",
    dimension: "Dimension",
    scaleToBase: "Scale to base",
    siteCode: "Site code",
    kind: "Resource type",
    details: "Details",
    empty: "No results.",
  },
};

function cellLines(value: string, font: PDFFont, width: number) {
  const lines: string[] = [];
  let line = "";
  let used = 0;
  for (const character of value.replace(/\r\n?/g, "\n")) {
    let printable = character === "\t" ? " " : character;
    if (character === "\n") {
      lines.push(line);
      line = "";
      used = 0;
      continue;
    }
    try {
      font.encodeText(printable);
    } catch {
      printable = "?";
    }
    const size = font.widthOfTextAtSize(printable, 9);
    if (used + size > width) {
      lines.push(line);
      line = "";
      used = 0;
    }
    line += printable;
    used += size;
  }
  lines.push(line);
  return lines;
}

export async function writeIndustrialCataloguePdf(
  category: ExchangeCategory,
  headers: readonly string[],
  rows: readonly string[][],
  locale: "fr" | "en",
) {
  const tr: Record<string, string> = labels[locale];
  const title = `QualiChain · ${tr[category]}`;
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const normal = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const margin = 35,
    available = 842 - margin * 2,
    width = available / headers.length,
    lineHeight = 13;
  const ink = rgb(0.1, 0.18, 0.25),
    accent = rgb(0.08, 0.3, 0.37);
  function createPage() {
    const page = pdf.addPage([842, 595]);
    page.drawText(title, { x: margin, y: 553, font: bold, size: 17, color: accent });
    page.drawRectangle({ x: margin, y: 505, width: available, height: 24, color: accent });
    headers.forEach((name, index) => {
      page.drawText(tr[name] ?? name, {
        x: margin + width * index + 6,
        y: 514,
        font: bold,
        size: 9,
        color: rgb(1, 1, 1),
      });
    });
    page.drawText(String(pdf.getPageCount()), { x: 792, y: 22, font: normal, size: 9, color: ink });
    return page;
  }
  let page = createPage(),
    y = 490;
  if (!rows.length)
    page.drawText(tr.empty ?? "", { x: margin + 6, y, font: normal, size: 9, color: ink });
  for (const cells of rows) {
    const lines = headers.map((_, index) => cellLines(cells[index] ?? "", normal, width - 12));
    const height = Math.max(...lines.map((cell) => cell.length));
    if (height * lineHeight <= 443 && y - height * lineHeight < 43) {
      page = createPage();
      y = 490;
    }
    for (let line = 0; line < height; line++) {
      if (y < 43) {
        page = createPage();
        y = 490;
      }
      lines.forEach((cell, index) => {
        const text = cell[line];
        if (text)
          page.drawText(text, {
            x: margin + width * index + 6,
            y,
            font: normal,
            size: 9,
            color: ink,
          });
      });
      y -= lineHeight;
    }
    page.drawLine({
      start: { x: margin, y: y + 6 },
      end: { x: 842 - margin, y: y + 6 },
      thickness: 0.35,
      color: rgb(0.84, 0.88, 0.9),
    });
    y -= 6;
  }
  return Buffer.from(await pdf.save());
}

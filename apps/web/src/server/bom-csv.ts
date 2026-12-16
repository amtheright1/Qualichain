import { ServiceError } from "./services";

export type BomCsvRow = {
  itemCode: string;
  description: string;
  quantity: number;
  unit: string;
  sequence: number;
};

export const MAX_BOM_ROWS = 1000;

export function parseCsvLine(line: string, delimiter = ","): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === delimiter) {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (quoted) {
    throw new ServiceError("bom_csv_invalid", 400);
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

const HEADER_ALIASES: Record<
  string,
  "itemCode" | "description" | "quantity" | "unit" | "sequence"
> = {
  itemcode: "itemCode",
  code: "itemCode",
  partnumber: "itemCode",
  reference: "itemCode",
  description: "description",
  designation: "description",
  quantity: "quantity",
  qty: "quantity",
  quantite: "quantity",
  unit: "unit",
  unite: "unit",
  uom: "unit",
  sequence: "sequence",
  position: "sequence",
  ordre: "sequence",
};

export function parseBomCsv(content: string): BomCsvRow[] {
  const normalized = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length < 2) {
    throw new ServiceError("bom_csv_empty", 400);
  }
  const headerCells = parseCsvLine(lines[0] ?? "");
  const columns = new Map<string, number>();
  headerCells.forEach((cell, index) => {
    const field = HEADER_ALIASES[normalizeHeader(cell)];
    if (field && !columns.has(field)) {
      columns.set(field, index);
    }
  });
  for (const required of ["itemCode", "description", "quantity", "unit"] as const) {
    if (!columns.has(required)) {
      throw new ServiceError("bom_csv_header_missing", 400);
    }
  }

  const rows: BomCsvRow[] = [];
  const seen = new Set<string>();
  for (let lineIndex = 1; lineIndex < lines.length; lineIndex += 1) {
    if (rows.length >= MAX_BOM_ROWS) {
      throw new ServiceError("bom_csv_too_many_rows", 400);
    }
    const cells = parseCsvLine(lines[lineIndex] ?? "");
    const itemCode = (cells[columns.get("itemCode") ?? -1] ?? "").trim();
    const description = (cells[columns.get("description") ?? -1] ?? "").trim();
    const rawQuantity = (cells[columns.get("quantity") ?? -1] ?? "").replace(",", ".").trim();
    const unit = (cells[columns.get("unit") ?? -1] ?? "").trim();
    if (!itemCode || !description || !unit) {
      throw new ServiceError("bom_csv_invalid", 400);
    }
    if (itemCode.length > 80 || description.length > 500 || unit.length > 40) {
      throw new ServiceError("bom_csv_invalid", 400);
    }
    const quantity = Number(rawQuantity);
    if (!Number.isFinite(quantity) || quantity < 0) {
      throw new ServiceError("bom_csv_invalid", 400);
    }
    const normalizedCode = itemCode.toLowerCase();
    if (seen.has(normalizedCode)) {
      throw new ServiceError("bom_duplicate_item", 409);
    }
    seen.add(normalizedCode);
    const rawSequence = columns.has("sequence")
      ? Number((cells[columns.get("sequence") ?? -1] ?? "").trim())
      : rows.length + 1;
    const sequence =
      Number.isInteger(rawSequence) && rawSequence > 0 ? rawSequence : rows.length + 1;
    rows.push({ itemCode, description, quantity, unit, sequence });
  }
  if (rows.length === 0) {
    throw new ServiceError("bom_csv_empty", 400);
  }
  return rows;
}

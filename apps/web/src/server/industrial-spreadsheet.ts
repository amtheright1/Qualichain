import { inflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import { parseCsvLine } from "./bom-csv";
import { ServiceError } from "./services";

const MAX_FILE = 2 * 1024 * 1024;
const MAX_EXPANDED = 12 * 1024 * 1024;
const MAX_ROWS = 251;
const MAX_COLUMNS = 40;

function badFile(): never {
  throw new ServiceError("industrial_import_file", 400);
}

// Check the actual inflater output before ExcelJS loads any ZIP entry into memory.
function validateWorkbookArchive(buffer: Buffer) {
  let end = buffer.length - 22;
  while (end >= Math.max(0, buffer.length - 65557)) {
    if (
      buffer.readUInt32LE(end) === 0x06054b50 &&
      end + 22 + buffer.readUInt16LE(end + 20) === buffer.length
    )
      break;
    end--;
  }
  if (end < Math.max(0, buffer.length - 65557)) badFile();
  const count = buffer.readUInt16LE(end + 10);
  const start = buffer.readUInt32LE(end + 16);
  if (
    buffer.readUInt32LE(end + 4) ||
    buffer.readUInt16LE(end + 8) !== count ||
    count < 1 ||
    count > 100 ||
    start + buffer.readUInt32LE(end + 12) !== end
  )
    badFile();
  let offset = start;
  let expanded = 0;
  const entries = new Set<string>();
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== 0x02014b50) badFile();
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const declared = buffer.readUInt32LE(offset + 24);
    const length = buffer.readUInt16LE(offset + 28);
    const local = buffer.readUInt32LE(offset + 42);
    const next =
      offset + 46 + length + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
    if (
      next > end ||
      flags & 1 ||
      ![0, 8].includes(method) ||
      declared + expanded > MAX_EXPANDED ||
      local + 30 > start ||
      buffer.readUInt32LE(local) !== 0x04034b50
    )
      badFile();
    const name = buffer.toString("utf8", offset + 46, offset + 46 + length).toLowerCase();
    if (
      !name ||
      entries.has(name) ||
      /[\\:]|(^|\/)\.\.?\/|vbaproject|macrosheet|activex|externalLinks/i.test(name)
    )
      badFile();
    entries.add(name);
    const data = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    if (
      data + size > start ||
      !buffer
        .subarray(local + 30, local + 30 + length)
        .equals(buffer.subarray(offset + 46, offset + 46 + length))
    )
      badFile();
    const payload = buffer.subarray(data, data + size);
    const actual =
      method === 0 ? payload : inflateRawSync(payload, { maxOutputLength: Math.max(1, declared) });
    if (actual.length !== declared) badFile();
    if (
      (name.endsWith(".xml") || name.endsWith(".rels")) &&
      /<!DOCTYPE|macroEnabled|TargetMode\s*=\s*["']External/i.test(actual.toString("utf8"))
    )
      badFile();
    expanded += actual.length;
    offset = next;
  }
  if (offset !== end || !entries.has("xl/workbook.xml")) badFile();
}

export type ExchangeRow = { number: number; values: string[]; unsupported?: boolean };

export async function readIndustrialSpreadsheet(name: string, content: Buffer, sheetName?: string) {
  if (!content.length || content.length > MAX_FILE) badFile();
  if (name.toLowerCase().endsWith(".csv")) {
    try {
      const lines = new TextDecoder("utf-8", { fatal: true }).decode(content).split(/\r\n|\n|\r/);
      if (lines.length > MAX_ROWS + 1) badFile();
      const header = lines[0] ?? "";
      const delimiter = [",", ";", "\t"].reduce((best, option) =>
        parseCsvLine(header, option).length > parseCsvLine(header, best).length ? option : best,
      );
      const rows: ExchangeRow[] = lines.flatMap((line, index) =>
        line.trim() ? [{ number: index + 1, values: parseCsvLine(line, delimiter) }] : [],
      );
      if (
        rows.some(
          (row) =>
            row.values.length > MAX_COLUMNS || row.values.some((value) => value.length > 4000),
        )
      )
        badFile();
      return { sheets: ["CSV"], sheet: "CSV", rows };
    } catch {
      badFile();
    }
  }
  if (!name.toLowerCase().endsWith(".xlsx")) badFile();
  const book = new ExcelJS.Workbook();
  try {
    validateWorkbookArchive(content);
    await book.xlsx.load(Uint8Array.from(content).buffer);
  } catch {
    badFile();
  }
  const sheets = book.worksheets
    .filter((sheet) => sheet.state === "visible")
    .map((sheet) => sheet.name);
  const sheet = sheets.includes(sheetName ?? "") ? sheetName : sheetName ? null : sheets[0];
  const selected = sheet ? book.getWorksheet(sheet) : undefined;
  if (!sheet || !selected || selected.rowCount > MAX_ROWS || selected.columnCount > MAX_COLUMNS)
    badFile();
  const rows: ExchangeRow[] = [];
  selected.eachRow((row, number) => {
    const values = Array<string>(selected.columnCount).fill("");
    let unsupported = false;
    row.eachCell((cell, index) => {
      const value = cell.value;
      if (typeof value === "string" || typeof value === "number")
        values[index - 1] = String(value).trim();
      else if (value !== null) unsupported = true;
      if ((values[index - 1]?.length ?? 0) > 4000) badFile();
    });
    rows.push({ number, values, unsupported });
  });
  return { sheets, sheet, rows };
}

export async function writeIndustrialSpreadsheet(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("QualiChain", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.addRow([...headers]);
  const header = sheet.getRow(1);
  header.font = { name: "Calibri", bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164E63" } };
  headers.forEach((_, index) => {
    sheet.getColumn(index + 1).width = 28;
  });
  // Setting string cells leaves a leading '=' as text in XLSX.
  for (const row of rows) sheet.addRow([...row]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

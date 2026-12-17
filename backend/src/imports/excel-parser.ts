
import ExcelJS from "@andreeewill/exceljs";
import { JsonValue, ParsedStockRow, ParsedStockWorkbook, SITE_QUANTITY_COLUMNS } from "./stock-row.types.js";



const SHEET_NAME = "STOCK";

const REQUIRED_COLUMNS = [
  "MODEL",
  "BRAND",
  "CAT",
  "MRP",
  ...SITE_QUANTITY_COLUMNS,
  "SERIALS",
  "DEMO",
  "DIST",
];

function toJsonValue(value: unknown): JsonValue {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(toJsonValue);
  }

  if (typeof value === "object") {
    const result: Record<string, JsonValue> = {};

    for (const [key, item] of Object.entries(value)) {
      result[key] = toJsonValue(item);
    }

    return result;
  }

  return String(value);
}

export async function parseStockExcel(
  filePath: string
): Promise<ParsedStockWorkbook> {
  const workbook = new ExcelJS.Workbook();

  await workbook.xlsx.readFile(filePath);

  const worksheet = workbook.getWorksheet(SHEET_NAME);

  if (!worksheet) {
    throw new Error(
      `Worksheet "${SHEET_NAME}" was not found.`
    );
  }

  const headerRow = worksheet.getRow(1);

  const columnMap = new Map<string, number>();

  for (
    let columnNumber = 1;
    columnNumber <= worksheet.columnCount;
    columnNumber++
  ) {
    const header = String(
      headerRow.getCell(columnNumber).value ?? ""
    )
      .trim()
      .toUpperCase();

    if (!header) {
      continue;
    }

    if (columnMap.has(header)) {
      throw new Error(
        `Duplicate Excel header: ${header}`
      );
    }

    columnMap.set(header, columnNumber);
  }

  const missingColumns = REQUIRED_COLUMNS.filter(
    (column) => !columnMap.has(column)
  );

  if (missingColumns.length > 0) {
    throw new Error(
      `Missing required columns: ${missingColumns.join(", ")}`
    );
  }

  const rows: ParsedStockRow[] = [];

  for (
    let rowNumber = 2;
    rowNumber <= worksheet.rowCount;
    rowNumber++
  ) {
    const excelRow = worksheet.getRow(rowNumber);

    const rawData: Record<string, JsonValue> = {};

    for (const [header, columnNumber] of columnMap) {
      const cellValue = excelRow.getCell(columnNumber).value;

      rawData[header] = toJsonValue(cellValue);
    }

    const siteQuantities = Object.fromEntries(
      SITE_QUANTITY_COLUMNS.map((column) => [
        column,
        rawData[column] ?? null,
      ])
    ) as ParsedStockRow["fields"]["siteQuantities"];

    rows.push({
      sourceRowNumber: rowNumber,
      sheetName: SHEET_NAME,
      rawData,

      fields: {
        model: rawData.MODEL,
        brand: rawData.BRAND,
        category: rawData.CAT,
        mrp: rawData.MRP,
        siteQuantities,
        serials: rawData.SERIALS,
        demo: rawData.DEMO,
        distributor: rawData.DIST,
      },
    });
  }

  return {
    sheetName: SHEET_NAME,
    headers: Array.from(columnMap.keys()),
    totalRows: rows.length,
    rows,
  };
}

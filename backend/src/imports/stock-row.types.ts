
export const SITE_QUANTITY_COLUMNS = [
  "Q_HZ",
  "Q_AM",
  "Q_AL",
  "Q_GN",
  "Q_IN",
  "Q_MH",
  "Q_KN1",
  "Q_KN2",
  "Q_CS",
] as const;

export type SiteQuantityColumn =
  (typeof SITE_QUANTITY_COLUMNS)[number];

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface ParsedStockRow {
  sourceRowNumber: number;
  sheetName: string;

  rawData: Record<string, JsonValue>;

  fields: {
    model: JsonValue;
    brand: JsonValue;
    category: JsonValue;
    mrp: JsonValue;

    siteQuantities: Record<SiteQuantityColumn, JsonValue>;

    serials: JsonValue;
    demo: JsonValue;
    distributor: JsonValue;
  };
}

export interface ParsedStockWorkbook {
  sheetName: string;
  headers: string[];
  totalRows: number;
  rows: ParsedStockRow[];
}

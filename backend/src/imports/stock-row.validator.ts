import { JsonValue, ParsedStockRow, SITE_QUANTITY_COLUMNS, SiteQuantityColumn } from "./stock-row.types.js";



export type ImportRowStatus =
  | "LOADED"
  | "CORRECTED"
  | "SKIPPED";

export type CanonicalCategory =
  | "ACCESSORY"
  | "MOBILE"
  | "LAPTOP"
  | "TELEVISION";

export interface ValidationIssue {
  code: string;
  message: string;
}

export interface ValidationContext {
  firstSeenSerialRow: Map<string, number>;
}

export interface ValidatedStockRow {
  sourceRowNumber: number;
  status: ImportRowStatus;

  normalizedData: {
    model: string;
    brand: string;
    category: CanonicalCategory | null;
    mrp: number | null;
    siteQuantities: Record<SiteQuantityColumn, number>;
    serialCandidates: string[];
    demo: {
      raw: string | null;
      count: number | null;
      siteCode: string | null;
    };
    distributor: string | null;
  };

  corrections: string[];
  warnings: ValidationIssue[];
  skipReason: string | null;
  serialReconciliationRequired: boolean;
}

const CATEGORY_MAP: Record<string, CanonicalCategory> = {
  ACCESSORY: "ACCESSORY",
  ACCESSORIES: "ACCESSORY",
  ACC: "ACCESSORY",

  MOBILE: "MOBILE",
  MOB: "MOBILE",
  "SMART PHONE": "MOBILE",

  LAPTOP: "LAPTOP",
  LAP: "LAPTOP",

  TV: "TELEVISION",
  "LED TV": "TELEVISION",
  TELEVISION: "TELEVISION",
};

const SERIAL_TRACKED_CATEGORIES: CanonicalCategory[] = [
  "MOBILE",
  "LAPTOP",
  "TELEVISION",
];

export function createValidationContext(): ValidationContext {
  return {
    firstSeenSerialRow: new Map<string, number>(),
  };
}

function toText(value: JsonValue
    
): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }

  return "";
}

function isValidImei(value: string): boolean {
  if (!/^\d{15}$/.test(value)) {
    return false;
  }

  let sum = 0;

  for (let i = value.length - 1; i >= 0; i--) {
    let digit = Number(value[i]);

    const distanceFromRight = value.length - 1 - i;

    if (distanceFromRight % 2 === 1) {
      digit *= 2;

      if (digit > 9) {
        digit -= 9;
      }
    }

    sum += digit;
  }

  return sum % 10 === 0;
}

function parseQuantity(
  value: JsonValue
): { value: number; error?: string; corrected?: boolean } {
  if (
    value === null ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return { value: 0, corrected: true };
  }

  const quantity =
    typeof value === "number" || typeof value === "string"
      ? Number(value)
      : Number.NaN;

  if (!Number.isFinite(quantity)) {
    return {
      value: 0,
      error: "Quantity must be a valid number.",
    };
  }

  if (!Number.isInteger(quantity)) {
    return {
      value: 0,
      error: "Quantity must be a whole number.",
    };
  }

  if (quantity < 0) {
    return {
      value: 0,
      error: "Negative stock quantity is not allowed.",
    };
  }

  return { value: quantity };
}

function parseSerials(value: JsonValue): string[] {
  const serialText = toText(value);

  if (!serialText) {
    return [];
  }

  return serialText
    .split(/[,;\s]+/)
    .map((serial) => serial.trim())
    .filter(Boolean);
}

export function validateStockRow(
  row: ParsedStockRow,
  context: ValidationContext
): ValidatedStockRow {
  const corrections: string[] = [];
  const warnings: ValidationIssue[] = [];
  const errors: string[] = [];

  // 1. Validate model and brand.
  const model = toText(row.fields.model);
  const brand = toText(row.fields.brand);

  if (!model) errors.push("Model is missing.");
  if (!brand) errors.push("Brand is missing.");

  // 2. Normalize known categories.
  const originalCategory = toText(row.fields.category);
  const categoryKey = originalCategory.toUpperCase()
    .replace(/\s+/g, " ");

  const category = CATEGORY_MAP[categoryKey] ?? null;

  if (!category) {
    errors.push(
      `Unknown or missing category: ${originalCategory || "blank"}`
    );
  } else if (originalCategory !== category) {
    corrections.push(
      `Category normalized from "${originalCategory}" to "${category}".`
    );
  }

  // 3. Validate site quantities.
  const siteQuantities = {} as Record<SiteQuantityColumn, number>;

  let totalQuantity = 0;

  for (const column of SITE_QUANTITY_COLUMNS) {
    const result = parseQuantity(
      row.fields.siteQuantities[column]
    );

    siteQuantities[column] = result.value;
    totalQuantity += result.value;

    if (result.error) {
      errors.push(`${column}: ${result.error}`);
    }

    if (result.corrected) {
      corrections.push(`${column}: blank quantity treated as zero.`);
    }
  }

  // 4. Validate MRP without inventing a value.
  const mrpText = toText(row.fields.mrp);
  const mrpNumber = mrpText === "" ? null : Number(mrpText);

  let mrp: number | null = null;

  if (mrpText === "") {
    warnings.push({
      code: "MRP_MISSING",
      message: "MRP is missing; manual review is required.",
    });
  } else if (mrpNumber === null || !Number.isFinite(mrpNumber)) {
    warnings.push({
      code: "MRP_INVALID",
      message: "MRP is not a valid number.",
    });
  } else {
    mrp = mrpNumber;

    if (mrpNumber <= 0) {
      warnings.push({
        code: "MRP_NON_POSITIVE",
        message: "MRP is zero or negative; manual review is required.",
      });
    }
  }

  // 5. Parse serial candidates.
  const serialCandidates = parseSerials(row.fields.serials);

  let serialReconciliationRequired = false;
  const rowSerials = new Set<string>();

  for (const serial of serialCandidates) {
    const key = serial.toUpperCase();

    if (rowSerials.has(key)) {
      serialReconciliationRequired = true;

      warnings.push({
        code: "DUPLICATE_SERIAL_IN_ROW",
        message: "A serial is repeated within this Excel row.",
      });

      continue;
    }

    rowSerials.add(key);

    const firstSeenRow = context.firstSeenSerialRow.get(key);

    if (firstSeenRow !== undefined) {
      serialReconciliationRequired = true;

      warnings.push({
        code: "DUPLICATE_SERIAL_IN_FILE",
        message: `A serial also appears in Excel row ${firstSeenRow}.`,
      });
    } else {
      context.firstSeenSerialRow.set(
        key,
        row.sourceRowNumber
      );
    }

    // IMEI validation applies to numeric mobile identifiers.
    if (
      category === "MOBILE" &&
      /^\d+$/.test(serial) &&
      !isValidImei(serial)
    ) {
      serialReconciliationRequired = true;

      warnings.push({
        code: "IMEI_REVIEW_REQUIRED",
        message:
          "Numeric mobile identifier is not a valid 15-digit IMEI. Verify it; do not discard it.",
      });
    }
  }

  if (
    category &&
    SERIAL_TRACKED_CATEGORIES.includes(category) &&
    serialCandidates.length !== totalQuantity
  ) {
    serialReconciliationRequired = true;

    warnings.push({
      code: "SERIAL_QUANTITY_MISMATCH",
      message:
        `Quantity is ${totalQuantity}, but ${serialCandidates.length} serial entries were found.`,
    });
  }

  if (
    category === "ACCESSORY" &&
    serialCandidates.length > 0
  ) {
    serialReconciliationRequired = true;

    warnings.push({
      code: "SERIAL_ON_QUANTITY_TRACKED_ITEM",
      message:
        "Serial data exists for a quantity-tracked item; verify before importing serials.",
    });
  }

  // 6. Interpret demo information without guessing its location.
  const demoRaw = toText(row.fields.demo) || null;
  const demoValue = demoRaw?.toUpperCase() ?? "";

  let demoCount: number | null = null;
  let demoSiteCode: string | null = null;

  if (/^1\s+AT\s+HZ$/.test(demoValue)) {
    demoCount = 1;
    demoSiteCode = "HZ";
  } else if (demoValue === "1" || demoValue === "Y") {
    demoCount = 1;

    warnings.push({
      code: "DEMO_SITE_UNKNOWN",
      message:
        "Demo unit is declared, but its store is not identified.",
    });
  } else if (demoValue && demoValue !== "0") {
    warnings.push({
      code: "DEMO_FORMAT_UNKNOWN",
      message: "Demo value requires manual review.",
    });
  }

  // 7. Preserve distributor name; do not guess its alias.
  const distributor = toText(row.fields.distributor) || null;

  // 8. Determine final row classification.
  const status: ImportRowStatus =
    errors.length > 0
      ? "SKIPPED"
      : corrections.length > 0
        ? "CORRECTED"
        : "LOADED";

  return {
    sourceRowNumber: row.sourceRowNumber,
    status,

    normalizedData: {
      model,
      brand,
      category,
      mrp,
      siteQuantities,
      serialCandidates,
      demo: {
        raw: demoRaw,
        count: demoCount,
        siteCode: demoSiteCode,
      },
      distributor,
    },

    corrections,
    warnings,
    skipReason: errors.length
      ? errors.join(" | ")
      : null,

    serialReconciliationRequired,
  };
}


import path from "node:path";

import { createValidationContext, validateStockRow } from "../imports/stock-row.validator.js";
import { parseStockExcel } from "../imports/excel-parser.js";



async function main() {
  try {
    const filePath = path.resolve(
      process.cwd(),
      "tmp",
      "ZD_STOCK_EXPORT_19NOV.xlsx"
    );

    const workbook = await parseStockExcel(filePath);

    const context = createValidationContext();

    const results = workbook.rows.map((row) =>
      validateStockRow(row, context)
    );

    const summary = {
      totalRows: results.length,
      loaded: 0,
      corrected: 0,
      skipped: 0,
      warningRows: 0,
      serialReconciliationRows: 0,
    };

    for (const result of results) {
      summary[result.status.toLowerCase() as
        "loaded" | "corrected" | "skipped"]++;

      if (result.warnings.length > 0) {
        summary.warningRows++;
      }

      if (result.serialReconciliationRequired) {
        summary.serialReconciliationRows++;
      }
    }

    console.log("\nValidation Summary:");
    console.table(summary);

    console.log("\nFirst 5 skipped rows:");

    console.dir(
      results
        .filter((row) => row.status === "SKIPPED")
        .slice(0, 5),
      { depth: null }
    );

    console.log("\nFirst 5 rows needing serial review:");

    console.dir(
      results
        .filter((row) => row.serialReconciliationRequired)
        .slice(0, 5),
      { depth: null }
    );

    if (summary.totalRows !== 2148) {
      throw new Error(
        `Expected 2148 rows, got ${summary.totalRows}`
      );
    }

    console.log("\nValidation completed successfully!");
  } catch (error) {
    console.error("Validation failed:", error);
    process.exitCode = 1;
  }
}

main();

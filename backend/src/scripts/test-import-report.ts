
import path from "node:path";
import { parseStockExcel } from "../imports/excel-parser.js";
import { createValidationContext, validateStockRow } from "../imports/stock-row.validator.js";
import { generateImportReport } from "../imports/import-report.builder.js";



async function main() {
  try {
    const filePath = path.resolve(
      process.cwd(),
      "tmp",
      "ZD_STOCK_EXPORT_19NOV.xlsx"
    );

    console.log("Reading source Excel...");

    const workbook = await parseStockExcel(filePath);

    const context = createValidationContext();

    console.log("Validating rows...");

    const results = workbook.rows.map((row) =>
      validateStockRow(row, context)
    );

    console.log("Generating row-by-row report...");

    const reportPath = path.join(
      process.cwd(),
      "reports",
      `import-report-${Date.now()}.xlsx`
    );

    console.log("\nImport report generated successfully!");

    console.log({
      totalRows: results.length,

      loaded: results.filter(
        (row) => row.status === "LOADED"
      ).length,

      corrected: results.filter(
        (row) => row.status === "CORRECTED"
      ).length,

      skipped: results.filter(
        (row) => row.status === "SKIPPED"
      ).length,

      reportPath,
    });
  } catch (error) {
    console.error("Report generation failed:", error);
    process.exitCode = 1;
  }
}

main();

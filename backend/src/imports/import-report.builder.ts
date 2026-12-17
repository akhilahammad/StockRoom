
import ExcelJS from "@andreeewill/exceljs";
import path from "node:path";
import { mkdir } from "node:fs/promises";

import { ValidatedStockRow } from "./stock-row.validator.js";
import { ParsedStockRow } from "./stock-row.types.js";

export async function generateImportReport(
  sourceRows: ParsedStockRow[],
  results: ValidatedStockRow[],
): Promise<string> {
  if (sourceRows.length !== results.length) {
    throw new Error(
      "Source rows and validation results count do not match."
    );
  }

  const workbook = new ExcelJS.Workbook();

  workbook.creator = "StockRoom Import Service";
  workbook.created = new Date();

  const loaded = results.filter(
    (row) => row.status === "LOADED"
  );

  const corrected = results.filter(
    (row) => row.status === "CORRECTED"
  );

  const skipped = results.filter(
    (row) => row.status === "SKIPPED"
  );

  const warningRows = results.filter(
    (row) => row.warnings.length > 0
  );

  const serialReviewRows = results.filter(
    (row) => row.serialReconciliationRequired
  );

  const totalRows =
    loaded.length + corrected.length + skipped.length;

  if (totalRows !== sourceRows.length) {
    throw new Error("Report classification count mismatch.");
  }

  // Sheet 1: Summary
  const summarySheet = workbook.addWorksheet("Summary");

  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 35 },
    { header: "Value", key: "value", width: 20 },
  ];

  summarySheet.addRows([
    { metric: "Total Source Rows", value: totalRows },
    { metric: "Loaded Rows", value: loaded.length },
    { metric: "Corrected Rows", value: corrected.length },
    { metric: "Skipped Rows", value: skipped.length },
    { metric: "Rows With Warnings", value: warningRows.length },
    {
      metric: "Serial Reconciliation Required",
      value: serialReviewRows.length,
    },
  ]);

  summarySheet.getRow(1).font = {
    bold: true,
  };

  // Sheet 2: Row Report
  const reportSheet = workbook.addWorksheet("Row Report");

  reportSheet.columns = [
    { header: "Excel Row", key: "sourceRowNumber", width: 12 },
    { header: "Model", key: "model", width: 30 },
    { header: "Brand", key: "brand", width: 20 },
    { header: "Original Category", key: "originalCategory", width: 20 },
    { header: "Normalized Category", key: "normalizedCategory", width: 22 },
    { header: "Status", key: "status", width: 15 },
    { header: "Total Quantity", key: "totalQuantity", width: 15 },
    { header: "MRP", key: "mrp", width: 15 },
    { header: "Corrections", key: "corrections", width: 45 },
    { header: "Warnings", key: "warnings", width: 55 },
    { header: "Skip Reason", key: "skipReason", width: 45 },
    {
      header: "Serial Review Required",
      key: "serialReview",
      width: 22,
    },
    {
      header: "Serial Candidates Count",
      key: "serialCount",
      width: 22,
    },
  ];

  reportSheet.getRow(1).font = {
    bold: true,
  };

  reportSheet.views = [
    { state: "frozen", ySplit: 1 },
  ];

  reportSheet.autoFilter = {
    from: "A1",
    to: "M1",
  };

  for (let index = 0; index < results.length; index++) {
    const result = results[index];
    const source = sourceRows[index];

    if (!result || !source) {
      throw new Error(`Missing report data at index ${index}`);
    }

    const totalQuantity = Object.values(
      result.normalizedData.siteQuantities
    ).reduce((sum, quantity) => sum + quantity, 0);

    reportSheet.addRow({
      sourceRowNumber: source.sourceRowNumber,
      model: result.normalizedData.model,
      brand: result.normalizedData.brand,

      originalCategory:
        source.fields.category === null
          ? ""
          : String(source.fields.category),

      normalizedCategory:
        result.normalizedData.category ?? "",

      status: result.status,
      totalQuantity,
      mrp: result.normalizedData.mrp ?? "",

      corrections: result.corrections.join("\n"),

      warnings: result.warnings
        .map((warning) => `${warning.code}: ${warning.message}`)
        .join("\n"),

      skipReason: result.skipReason ?? "",

      serialReview:
        result.serialReconciliationRequired ? "YES" : "NO",

      serialCount: result.normalizedData.serialCandidates.length,
    });
  }

  // Enable text wrapping for report details.
  reportSheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.alignment = {
        vertical: "top",
        wrapText: true,
      };
    }
  });

const outputPath = path.join(
  process.cwd(),
  "reports",
  `import-report-${Date.now()}.xlsx`
);
const outputDirectory = path.dirname(outputPath);

await mkdir(outputDirectory, { recursive: true });

await workbook.xlsx.writeFile(outputPath);

return outputPath;


 



}

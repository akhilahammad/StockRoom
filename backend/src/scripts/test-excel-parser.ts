
import path from "node:path";
import { parseStockExcel } from "../imports/excel-parser.js";


async function main() {
  try {
    const filePath = path.resolve(
      process.cwd(),
      "tmp",
      "ZD_STOCK_EXPORT_19NOV.xlsx"
    );

    console.log("Reading Excel file...");

    const result = await parseStockExcel(filePath);

    console.log("\nExcel parsing successful!");

    console.log({
      sheetName: result.sheetName,
      totalRows: result.totalRows,
      totalColumns: result.headers.length,
      headers: result.headers,
    });

    console.log("\nFirst data row:");

    console.dir(result.rows[0], { depth: null });

    if (result.totalRows !== 2148) {
      throw new Error(
        `Expected 2148 rows, but found ${result.totalRows}.`
      );
    }

    console.log("\nAll 2148 rows parsed successfully!");
  } catch (error) {
    console.error("Excel parsing failed:", error);
    process.exitCode = 1;
  }
}

main();

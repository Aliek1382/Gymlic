type Cell = string | number | null | undefined;

function quote(cell: Cell) {
  const text = String(cell ?? "");
  // Spreadsheet applications can evaluate textual cells as formulas.
  const safe = typeof cell === "string" && /^\s*[=+@-]/u.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, rows: readonly (readonly Cell[])[]) {
  const body = rows.map((row) => row.map(quote).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", body], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

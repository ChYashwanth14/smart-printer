export function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status, publicMessage: message });
}

export function readSubmission(raw, fileCount) {
  let input;
  try {
    if (typeof raw !== "string") throw new Error();
    input = JSON.parse(raw);
  } catch {
    throw invalid("Include one order description.");
  }
  if (typeof input?.requestId !== "string" || !/^[0-9a-f]{32}$/.test(input.requestId)) {
    throw invalid("Invalid submission reference.");
  }
  const name = input.customerFolderName ?? "";
  if (typeof name !== "string" || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) {
    throw invalid("Use an order name of up to 80 characters.");
  }
  if (!Array.isArray(input.files) || !fileCount || input.files.length !== fileCount || fileCount > 10) {
    throw invalid("Each document needs one set of print settings.");
  }
  return { requestId: input.requestId, customerFolderName: name.trim(), files: input.files };
}

// Build a fresh object. Ignore any totals, prices and IDs provided by the client.
export function buildPlan(settings, pageCount, extension) {
  if (!settings || !["bw", "color"].includes(settings.colorMode) ||
      !["single", "double"].includes(settings.sides) ||
      !["A4", "A3", "Letter"].includes(settings.paperSize) ||
      !Number.isInteger(settings.copies) || settings.copies < 1 || settings.copies > 100 ||
      !["all", "custom"].includes(settings.pageMode)) {
    throw invalid("Check colour, sides, paper size, page selection and copies.");
  }
  const { colorMode, sides, paperSize, copies, pageMode } = settings;
  if (extension !== "docx" && (!Number.isSafeInteger(pageCount) || pageCount < 1)) {
    throw invalid("Could not determine the page count.");
  }
  let selectedPages = pageCount;
  let range = "";
  if (pageMode === "custom") {
    if (extension !== "pdf" || typeof settings.range !== "string" || settings.range.length > 500) {
      throw invalid("Custom ranges require a PDF and at most 500 characters.");
    }
    let last = 0;
    selectedPages = 0;
    const parts = [];
    for (const term of settings.range.replace(/[–—]/g, "-").split(",")) {
      const match = term.trim().match(/^([1-9]\d*)(?:\s*-\s*([1-9]\d*))?$/);
      if (!match) throw invalid("Enter page numbers or ranges such as 1, 3-4.");
      const first = Number(match[1]);
      const end = Number(match[2] ?? match[1]);
      if (first <= last || end < first || end > pageCount) {
        throw invalid("Check the page order, overlaps and the last page of this PDF.");
      }
      last = end;
      selectedPages += end - first + 1;
      parts.push(first === end ? String(first) : first + "-" + end);
    }
    range = parts.join(",");
  }
  const perCopy = sides === "double" ? Math.ceil(selectedPages / 2) : selectedPages;
  return {
    colorMode, sides, paperSize, copies, pageMode, range, pageCount, selectedPages,
    printedPages: selectedPages === null ? null : selectedPages * copies,
    sheets: selectedPages === null ? null : perCopy * copies,
  };
}

export function totalFor(files, field) {
  return files.some((file) => file[field] == null)
    ? null : files.reduce((sum, file) => sum + file[field], 0);
}

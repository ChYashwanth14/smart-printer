// Count pages in a separate thread. Do not render the document.
import { parentPort, workerData } from "node:worker_threads";
import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

let task;
try {
  task = getDocument({ data: new Uint8Array(await readFile(workerData)), isEvalSupported: false });
  const doc = await task.promise;
  parentPort.postMessage(doc.numPages);
} catch {
  parentPort.postMessage(null);
} finally {
  await task?.destroy();
}

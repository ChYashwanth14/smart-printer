import { Worker } from "node:worker_threads";
import { invalid } from "./orderPlan.js";

export function countPages(path, extension) {
  if (["jpg", "jpeg", "png"].includes(extension)) return Promise.resolve(1);
  if (extension === "docx") return Promise.resolve(null);
  if (extension !== "pdf") throw invalid("Unsupported document.");
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./orderPdfWorker.js", import.meta.url), {
      workerData: path,
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    });
    let done = false;
    const timer = setTimeout(() => finish(null), 30000);
    function finish(value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      void worker.terminate().catch(() => {});
      if (Number.isSafeInteger(value) && value > 0) resolve(value);
      else reject(invalid("Could not count PDF pages. Check the file and remove any password."));
    }
    worker.once("message", finish);
    worker.once("error", () => finish(null));
    worker.once("exit", () => finish(null));
  });
}

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import multer from "multer";
import { submitOrder } from "../services/orderService.js";
import { invalid } from "../utils/orderPlan.js";

// One temporary directory per request avoids buffering 10 full files together.
// Bound parallel work for this local development server.
let active = 0;

function receive(req, res, directory) {
  const parser = multer({
    dest: directory,
    defParamCharset: "utf8",
    limits: { fieldNameSize: 64, fields: 1, fieldSize: 32768, files: 10, fileSize: 50 * 1024 * 1024 + 1, parts: 12 },
  }).array("documents", 10);
  return new Promise((resolve, reject) => {
    parser(req, res, (err) => err ? reject(err) : resolve());
  });
}

export async function createOrder(req, res) {
  if (active >= 2) {
    return res.status(429).json({ success: false, message: "The shop is busy. Retry shortly." });
  }
  active++;
  let directory;
  try {
    if (!req.is("multipart/form-data")) throw invalid("Submit the documents and settings together.");
    directory = await mkdtemp(join(tmpdir(), "printnear-"));
    await receive(req, res, directory);
    if (!req.files?.length) throw invalid("Choose at least one document.");
    if (req.files.some((file) => file.size > 50 * 1024 * 1024)) {
      throw invalid("Each file must be 50 MB or smaller.", 413);
    }
    const result = await submitOrder(req.shop, req.files, req.body.order);
    return res.status(result.status).json({ success: true, data: result.data });
  } catch (err) {
    if (err instanceof multer.MulterError) {
      return res.status(413).json({ success: false, message: "Check the request. Upload up to 10 documents of 50 MB each." });
    }
    if (err.publicMessage) {
      return res.status(err.status).json({ success: false, message: err.publicMessage });
    }
    console.error("Order processing failed:", err.name, err.code ?? "");
    return res.status(500).json({ success: false, message: "Order unconfirmed. Retry from this page." });
  } finally {
    active--;
    if (directory) {
      await rm(directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => {
        console.error("Temporary order directory needs cleanup:", directory);
      });
    }
  }
}

import path from "node:path";
import { fileTypeFromBuffer } from "file-type";

const supportedTypes = {
  ".pdf": {
    ext: "pdf",
    mime: "application/pdf",
  },

  ".docx": {
    ext: "docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },

  ".jpg": {
    ext: "jpg",
    mime: "image/jpeg",
  },

  ".jpeg": {
    ext: "jpg",
    mime: "image/jpeg",
  },

  ".png": {
    ext: "png",
    mime: "image/png",
  },
};

const validationError = (message) => {
  const error = new Error(message);
  error.status = 400;
  return error;
};

export const validateDocument = async (file) => {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw validationError("Empty or invalid document.");
  }

  const extension = path
    .extname(file.originalname)
    .toLowerCase();

  if (extension === ".doc") {
    throw validationError(
      "Legacy DOC files are not currently supported. Please convert the document to DOCX or PDF."
    );
  }

  const expectedType = supportedTypes[extension];

  if (!expectedType) {
    throw validationError("Unsupported document format.");
  }

  let detectedType;

  try {
    detectedType = await fileTypeFromBuffer(file.buffer);
  } catch {
    throw validationError(
      `Unable to identify file content: ${file.originalname}`
    );
  }

  if (!detectedType) {
    throw validationError(
      `Unrecognized file content: ${file.originalname}`
    );
  }

  if (
    detectedType.ext !== expectedType.ext ||
    detectedType.mime !== expectedType.mime
  ) {
    throw validationError(
      `File content does not match its extension: ${file.originalname}`
    );
  }

  return {
    originalName: file.originalname,
    extension: extension.slice(1),
    mimeType: detectedType.mime,
    sizeBytes: file.buffer.length,
  };
};
import multer from "multer";
import path from "node:path";

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_FILES = 5;

const allowedExtensions = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".jpg",
  ".jpeg",
  ".png",
]);

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const extension = path
    .extname(file.originalname)
    .toLowerCase();

  if (!allowedExtensions.has(extension)) {
    const error = new Error(
      "Unsupported file format. Allowed formats: PDF, DOCX, JPG, JPEG and PNG."
    );

    error.status = 400;

    return cb(error);
  }

  cb(null, true);
};

const upload = multer({
  storage,

  fileFilter,

  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_FILES,
    fields: 10,
    fieldSize: 10 * 1024,
    parts: 15,
  },
});

export const uploadDocuments = (req, res, next) => {
  upload.array("documents", MAX_FILES)(
    req,
    res,
    (error) => {
      if (error instanceof multer.MulterError) {
        let message = error.message;

        if (error.code === "LIMIT_FILE_SIZE") {
          message = "Each document must not exceed 20 MB.";
        }

        if (
          error.code === "LIMIT_FILE_COUNT" ||
          error.code === "LIMIT_UNEXPECTED_FILE"
        ) {
          message =
            "Upload a maximum of 5 files using the documents field.";
        }

        return res.status(400).json({
          success: false,
          message,
        });
      }

      if (error) {
        return res.status(error.status || 400).json({
          success: false,
          message: error.message,
        });
      }

      if (!req.files || req.files.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Please upload at least one document.",
        });
      }

      next();
    }
  );
};
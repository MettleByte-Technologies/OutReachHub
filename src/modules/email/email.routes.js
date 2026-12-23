const express = require('express');
const multer = require('multer');
const { parseExcelHandler, sendBulkEmailsHandler } = require('./email.controller');

/**
 * Express router for parsing Excel/CSV spreadsheets and sending bulk emails
 */
function createEmailRouter() {
  const router = express.Router();

  // Multer in-memory storage for Excel/CSV file parsing (Max 5MB)
  const upload = multer({
    storage: multer.memoryStorage(),
    fileFilter: (req, file, cb) => {
      if (file.originalname.match(/\.(xlsx|xls|csv)$/i)) {
        cb(null, true);
      } else {
        cb(new Error('Only Excel (.xlsx, .xls) and CSV files are allowed'));
      }
    },
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  function uploadSingle(req, res, next) {
    upload.single('file')(req, res, err => {
      if (err) {
        return res.status(400).json({ error: err.message });
      }
      next();
    });
  }

  // ── POST /api/parse-excel ───────────────────────────────────────────────────
  router.post('/parse-excel', uploadSingle, parseExcelHandler);

  // ── POST /api/send ──────────────────────────────────────────────────────────
  router.post('/send', sendBulkEmailsHandler);

  return router;
}

module.exports = createEmailRouter;

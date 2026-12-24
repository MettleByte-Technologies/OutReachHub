import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { parseExcelHandler, sendBulkEmailsHandler } from './email.controller.js';

export function createEmailRouter(): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    fileFilter: (_req, file, cb) => {
      if (file.originalname.match(/\.(xlsx|xls|csv)$/i)) {
        cb(null, true);
      } else {
        cb(new Error('Only Excel (.xlsx, .xls) and CSV files are allowed'));
      }
    },
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  function uploadSingle(req: Request, res: Response, next: NextFunction): void {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
      next();
    });
  }

  router.post('/parse-excel', uploadSingle, parseExcelHandler);
  router.post('/send', sendBulkEmailsHandler);

  return router;
}

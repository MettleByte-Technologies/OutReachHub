const ExcelJS = require('exceljs');
const { Readable } = require('stream');

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Column header names that are considered the primary email column
const EMAIL_COLUMN_NAMES = ['email', 'email address', 'e-mail', 'e-mail address', 'primary email', 'contact email', 'contact email (company address)'];

/**
 * Extract a clean string from any ExcelJS cell value.
 */
function cellToString(cell) {
  const value = cell.value;

  if (cell.hyperlink) {
    const href = typeof cell.hyperlink === 'string' ? cell.hyperlink : (cell.hyperlink.hyperlink || '');
    const fromHref = href.replace(/^mailto:/i, '').trim();
    if (fromHref) return fromHref;
  }

  if (value === null || value === undefined) return '';

  if (typeof value === 'object' && value.hyperlink) {
    const fromHref = (value.hyperlink || '').replace(/^mailto:/i, '').trim();
    if (fromHref) return fromHref;
    return (value.text || '').trim();
  }

  if (typeof value === 'object' && Array.isArray(value.richText)) {
    return value.richText.map(r => r.text || '').join('').trim();
  }

  if (typeof value === 'object' && value.result !== undefined) {
    return String(value.result).trim();
  }

  if (value instanceof Date) return '';

  return String(value).trim();
}

/**
 * Parse a text buffer (CSV or TSV).
 * If a header row with an "Email" column is found, only extract from that column.
 * Otherwise fall back to scanning all cells.
 */
function parseTextBuffer(buffer) {
  const emails = [];
  const text = buffer.toString('utf8');
  const lines = text.split(/\r?\n/).filter(l => l.trim());

  if (lines.length === 0) return emails;

  // Detect separator from first line
  const firstLine = lines[0];
  const separator = firstLine.includes('\t') ? '\t' : ',';

  // Find email column index from header row
  const headers = firstLine.split(separator).map(h =>
    h.trim().replace(/^["'\s]+|["'\s]+$/g, '').toLowerCase()
  );
  const emailColIndex = headers.findIndex(h => EMAIL_COLUMN_NAMES.includes(h));

  if (emailColIndex !== -1) {
    // Extract only from the Email column
    for (let i = 1; i < lines.length; i++) {
      const cells = lines[i].split(separator);
      if (cells[emailColIndex] !== undefined) {
        const val = cells[emailColIndex].trim().replace(/^["'\s]+|["'\s]+$/g, '');
        if (emailRegex.test(val)) emails.push(val.toLowerCase());
      }
    }
  } else {
    // No header found — scan all cells
    for (let i = 0; i < lines.length; i++) {
      lines[i].split(separator).forEach(cell => {
        const val = cell.trim().replace(/^["'\s]+|["'\s]+$/g, '');
        if (emailRegex.test(val)) emails.push(val.toLowerCase());
      });
    }
  }

  return emails;
}

/**
 * Parse uploaded Excel or CSV file buffer and return unique email list.
 * Prioritises extracting from an "Email" column if one exists in the header row.
 */
async function parseExcelOrCsv(file) {
  if (!file) throw new Error('No file uploaded');

  const emails = [];

  // ── CSV / TSV ──────────────────────────────────────────────────────────────
  if (file.originalname.match(/\.csv$/i)) {
    emails.push(...parseTextBuffer(file.buffer));

  // ── XLSX / XLS ─────────────────────────────────────────────────────────────
  } else {
    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.read(Readable.from(file.buffer));

      workbook.eachSheet(sheet => {
        let emailColIndex = -1;
        let headerFound = false;

        sheet.eachRow((row, rowNum) => {
          // First row — look for header; only skip row 1 when a header column is matched
          if (rowNum === 1) {
            row.eachCell({ includeEmpty: true }, (cell, colNum) => {
              const val = cellToString(cell).toLowerCase().trim();
              if (EMAIL_COLUMN_NAMES.includes(val)) {
                emailColIndex = colNum;
                headerFound = true;
              }
            });
            if (headerFound) return;
          }

          if (headerFound && emailColIndex !== -1) {
            // Extract only from Email column
            const cell = row.getCell(emailColIndex);
            const val = cellToString(cell).trim();
            if (emailRegex.test(val)) emails.push(val.toLowerCase());
          } else {
            // No header detected — scan all cells
            row.eachCell({ includeEmpty: false }, cell => {
              const val = cellToString(cell);
              if (emailRegex.test(val)) emails.push(val.toLowerCase());
            });
          }
        });
      });

      // If Excel parsing found nothing, try text fallback (Apollo .xlsx is TSV)
      if (emails.length === 0) {
        console.log('No emails found via Excel parser, trying text fallback...');
        emails.push(...parseTextBuffer(file.buffer));
      }

    } catch (err) {
      console.log('Excel parse error, falling back to text parser:', err.message);
      emails.push(...parseTextBuffer(file.buffer));
    }
  }

  const unique = [...new Set(emails)];
  return { emails: unique, count: unique.length };
}

module.exports = { cellToString, parseExcelOrCsv };

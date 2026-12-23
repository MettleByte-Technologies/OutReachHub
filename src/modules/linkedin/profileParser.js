const ExcelJS = require('exceljs');
const { Readable } = require('stream');

function extractCellString(cell) {
  if (!cell) return '';

  // 1. First check visible display text safely.
  // In ExcelJS, cell.text evaluates this._value.toString().
  // If an empty cell is formatted with a type (number, date, formula),
  // this.model.value can be null, causing null.toString() to throw.
  let rawText = '';
  try {
    if (cell.text !== undefined && cell.text !== null) {
      rawText = String(cell.text).trim();
    }
  } catch {
    rawText = '';
  }

  let valueText = '';
  let value = null;
  try {
    value = cell.value;
  } catch {
    value = null;
  }

  if (value !== null && value !== undefined) {
    if (typeof value === 'object') {
      try {
        if (typeof value.text === 'string') {
          valueText = value.text.trim();
        } else if (Array.isArray(value.richText)) {
          valueText = value.richText.map(r => r.text || '').join('').trim();
        } else if (value.result !== undefined && value.result !== null) {
          valueText = String(value.result).trim();
        }
      } catch {}
    } else {
      valueText = String(value).trim();
    }
  }

  const visibleText = rawText || valueText;
  if (visibleText && classifyLinkedInUrl(visibleText)) {
    return visibleText;
  }

  // 2. If visible text is not a LinkedIn URL (e.g. anchor text like "LinkedIn Profile" or empty),
  // safely inspect the hyperlink.
  try {
    if (cell.hyperlink) {
      const href = typeof cell.hyperlink === 'string' ? cell.hyperlink : (cell.hyperlink.hyperlink || '');
      if (href) return href.trim();
    }
  } catch {}

  try {
    if (typeof value === 'object' && value && value.hyperlink) {
      return String(value.hyperlink).trim();
    }
  } catch {}

  // 3. Fallback to whatever text or string representation is available
  return visibleText || (value !== null && value !== undefined ? String(value).trim() : '');
}

function classifyLinkedInUrl(value) {
  let raw = String(value || '').trim();
  if (!raw) return null;

  if (!/^https?:\/\//i.test(raw) && /^(?:[a-z0-9-]+\.)*linkedin\.com/i.test(raw)) {
    raw = `https://${raw}`;
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (!['https:', 'http:'].includes(url.protocol)) return null;
  if (!/^(?:[a-z0-9-]+\.)*linkedin\.com$/i.test(url.hostname)) return null;

  // Personal profile check: /in/<username>
  const personalMatch = url.pathname.match(/^\/in\/([^/]+)\/?$/i);
  if (personalMatch) {
    let identifier;
    try {
      identifier = decodeURIComponent(personalMatch[1]);
    } catch {
      return null;
    }
    if (!identifier || /[\s/?#]/.test(identifier)) return null;
    return {
      type: 'personal',
      publicIdentifier: identifier,
      profileUrl: `https://www.linkedin.com/in/${encodeURIComponent(identifier)}`,
    };
  }

  // Company / School / Organization page check: /company/<slug> or /school/<slug>
  const companyMatch = url.pathname.match(/^\/(?:company|school)\/([^/]+)/i);
  if (companyMatch) {
    return {
      type: 'company',
      slug: companyMatch[1],
      url: url.href,
    };
  }

  return null;
}

function profileFromValue(value) {
  const result = classifyLinkedInUrl(value);
  if (result && result.type === 'personal') {
    return {
      publicIdentifier: result.publicIdentifier,
      profileUrl: result.profileUrl,
    };
  }
  return null;
}

async function parseProfiles(buffer, filename, options = {}) {
  const unipileClient = options.unipileClient;
  const historyStore = options.historyStore;
  const userId = options.userId || 'usr_default';
  const workbook = new ExcelJS.Workbook();
  const isCsv = /\.csv$/i.test(filename);
  const isXlsx = /\.xlsx$/i.test(filename);

  if (isCsv) {
    await workbook.csv.read(Readable.from(buffer));
  } else if (isXlsx) {
    await workbook.xlsx.read(Readable.from(buffer));
  } else {
    throw Object.assign(new Error('Only .xlsx and .csv files are supported'), { statusCode: 400 });
  }

  const profiles = new Map();
  const items = [];
  let companyPagesCount = 0;
  let companyDisabledCount = 0;
  let companyEnabledCount = 0;
  let alreadySentSkippedCount = 0;

  // Cache company info lookup so duplicate slugs in the same sheet don't re-fetch
  const companyInfoCache = new Map();

  // Pre-load sent history from PostgreSQL cache for fast duplicate checking
  if (historyStore && typeof historyStore.loadCache === 'function') {
    await historyStore.loadCache(userId);
  }

  for (const sheet of workbook.worksheets) {
    let statusColIndex = -1;
    let maxColIndex = 0;
    const headerRow = sheet.getRow(1);

    headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const text = String(cell.value || '').trim().toLowerCase();
      if (text === 'status' || text.startsWith('status') || text.includes('status')) {
        if (statusColIndex === -1) statusColIndex = colNumber;
      }
      if (colNumber > maxColIndex) maxColIndex = colNumber;
    });

    if (statusColIndex === -1) {
      statusColIndex = (maxColIndex || sheet.columnCount || 1) + 1;
      headerRow.getCell(statusColIndex).value = 'Status';
    }

    // Collect row classification first
    const rowClassifications = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // header row
      let rowPersonal = null;
      let rowCompany = null;

      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        if (colNumber === statusColIndex) return;
        const cellVal = extractCellString(cell);
        const classified = classifyLinkedInUrl(cellVal);
        if (classified) {
          if (classified.type === 'personal') {
            rowPersonal = classified;
          } else if (classified.type === 'company') {
            rowCompany = classified;
          }
        }
      });

      if (rowPersonal || rowCompany) {
        // Check if row in spreadsheet already says "Sent", "Message sent", or "Request sent"
        const cellStatus = String(row.getCell(statusColIndex).value || '').trim().toLowerCase();
        let alreadySent = cellStatus.startsWith('sent') ||
                          cellStatus.startsWith('request sent') ||
                          cellStatus.startsWith('message sent') ||
                          cellStatus.startsWith('queued') === false && cellStatus.includes('accept');

        // Check if permanent history has this profile or company already
        const identifier = (rowPersonal && rowPersonal.publicIdentifier) || (rowCompany && rowCompany.slug);
        if (identifier && historyStore && typeof historyStore.isAlreadySent === 'function') {
          if (historyStore.isAlreadySent(identifier, userId)) {
            alreadySent = true;
          }
        }

        if (alreadySent) {
          alreadySentSkippedCount++;
          rowClassifications.push({
            row,
            rowNumber,
            personal: rowPersonal,
            company: rowCompany,
            alreadySent: true,
          });
          return;
        }

        rowClassifications.push({
          row,
          rowNumber,
          personal: rowPersonal,
          company: rowCompany,
          alreadySent: false,
        });
      }
    });

    for (const record of rowClassifications) {
      const { row, rowNumber, personal, company, alreadySent } = record;

      if (personal) {
        const item = {
          type: 'personal',
          publicIdentifier: personal.publicIdentifier,
          profileUrl: personal.profileUrl,
          status: alreadySent ? 'Sent' : 'Pending',
          statusMessage: alreadySent ? 'Sent' : 'Pending',
          sheetInfo: { sheetName: sheet.name, rowNumber, statusColIndex },
          alreadySent: Boolean(alreadySent),
        };
        profiles.set(personal.publicIdentifier.toLowerCase(), {
          publicIdentifier: personal.publicIdentifier,
          profileUrl: personal.profileUrl,
        });
        items.push(item);
        if (!alreadySent) {
          row.getCell(statusColIndex).value = 'Queued';
        } else {
          // If already sent in history, ensure the spreadsheet cell explicitly has 'Sent'
          row.getCell(statusColIndex).value = 'Sent';
        }
      } else if (company) {
        companyPagesCount++;
        if (alreadySent) {
          row.getCell(statusColIndex).value = 'Sent';
          items.push({
            type: 'company',
            publicIdentifier: company.slug,
            profileUrl: company.url || `https://www.linkedin.com/company/${encodeURIComponent(company.slug)}`,
            status: 'Sent',
            statusMessage: 'Sent',
            sheetInfo: { sheetName: sheet.name, rowNumber, statusColIndex },
            alreadySent: true,
          });
        } else {
          companyEnabledCount++;
          row.getCell(statusColIndex).value = 'Queued';
          items.push({
            type: 'company',
            publicIdentifier: company.slug,
            profileUrl: company.url || `https://www.linkedin.com/company/${encodeURIComponent(company.slug)}`,
            status: 'Pending',
            statusMessage: 'Pending',
            sheetInfo: { sheetName: sheet.name, rowNumber, statusColIndex },
          });
        }
      }
    }
  }

  let updatedBuffer = null;
  if (items.length > 0) {
    try {
      if (isCsv) {
        updatedBuffer = await workbook.csv.writeBuffer();
      } else if (isXlsx) {
        // Sanitize cells before writing: if any cell has model.value === null,
        // convert to empty string so ExcelJS xml-stream leafNode doesn't call null.toString()
        for (const ws of workbook.worksheets) {
          ws.eachRow({ includeEmpty: true }, row => {
            row.eachCell({ includeEmpty: true }, c => {
              if (c && c.model && c.model.value === null) {
                c.model.value = '';
              }
            });
          });
        }
        updatedBuffer = await workbook.xlsx.writeBuffer();
      }
    } catch (writeErr) {
      console.warn('Could not generate updated spreadsheet buffer:', writeErr.message);
      updatedBuffer = null;
    }
  }

  return {
    profiles: [...profiles.values()],
    items,
    companyPagesCount,
    companyDisabledCount,
    companyEnabledCount,
    alreadySentSkippedCount,
    updatedBuffer,
    workbook,
  };
}

module.exports = { parseProfiles, profileFromValue, classifyLinkedInUrl, extractCellString };

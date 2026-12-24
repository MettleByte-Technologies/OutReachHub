import ExcelJS from 'exceljs';
import { Readable } from 'stream';
export function extractCellString(cell) {
    if (!cell)
        return '';
    let rawText = '';
    try {
        if (cell.text !== undefined && cell.text !== null) {
            rawText = String(cell.text).trim();
        }
    }
    catch {
        rawText = '';
    }
    let valueText = '';
    let value = null;
    try {
        value = cell.value;
    }
    catch {
        value = null;
    }
    if (value !== null && value !== undefined) {
        if (typeof value === 'object') {
            const obj = value;
            if (typeof obj.text === 'string') {
                valueText = obj.text.trim();
            }
            else if (Array.isArray(obj.richText)) {
                valueText = obj.richText.map((r) => r.text || '').join('').trim();
            }
            else if (obj.result !== undefined && obj.result !== null) {
                valueText = String(obj.result).trim();
            }
        }
        else {
            valueText = String(value).trim();
        }
    }
    const visibleText = rawText || valueText;
    if (visibleText && classifyLinkedInUrl(visibleText)) {
        return visibleText;
    }
    try {
        if (cell.hyperlink) {
            const href = typeof cell.hyperlink === 'string'
                ? cell.hyperlink
                : (cell.hyperlink.hyperlink || '');
            if (href)
                return href.trim();
        }
    }
    catch {
        // Ignore
    }
    try {
        if (typeof value === 'object' && value && value.hyperlink) {
            return String(value.hyperlink).trim();
        }
    }
    catch {
        // Ignore
    }
    return visibleText || (value !== null && value !== undefined ? String(value).trim() : '');
}
export function classifyLinkedInUrl(value) {
    let raw = String(value || '').trim();
    if (!raw)
        return null;
    if (!/^https?:\/\//i.test(raw) && /^(?:[a-z0-9-]+\.)*linkedin\.com/i.test(raw)) {
        raw = `https://${raw}`;
    }
    let url;
    try {
        url = new URL(raw);
    }
    catch {
        return null;
    }
    if (!['https:', 'http:'].includes(url.protocol))
        return null;
    if (!/^(?:[a-z0-9-]+\.)*linkedin\.com$/i.test(url.hostname))
        return null;
    const personalMatch = url.pathname.match(/^\/in\/([^/]+)\/?$/i);
    if (personalMatch) {
        let identifier;
        try {
            identifier = decodeURIComponent(personalMatch[1]);
        }
        catch {
            return null;
        }
        if (!identifier || /[\s/?#]/.test(identifier))
            return null;
        return {
            type: 'personal',
            publicIdentifier: identifier,
            profileUrl: `https://www.linkedin.com/in/${encodeURIComponent(identifier)}`,
        };
    }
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
export function profileFromValue(value) {
    const result = classifyLinkedInUrl(value);
    if (result && result.type === 'personal') {
        return {
            publicIdentifier: result.publicIdentifier,
            profileUrl: result.profileUrl,
        };
    }
    return null;
}
export async function parseProfiles(buffer, filename, options = {}) {
    const historyStore = options.historyStore;
    const userId = options.userId || 'usr_default';
    const workbook = new ExcelJS.Workbook();
    const isCsv = /\.csv$/i.test(filename);
    const isXlsx = /\.xlsx$/i.test(filename);
    if (isCsv) {
        await workbook.csv.read(Readable.from(buffer));
    }
    else if (isXlsx) {
        await workbook.xlsx.read(Readable.from(buffer));
    }
    else {
        throw Object.assign(new Error('Only .xlsx and .csv files are supported'), { statusCode: 400 });
    }
    const profiles = new Map();
    const items = [];
    let companyPagesCount = 0;
    const companyDisabledCount = 0;
    let companyEnabledCount = 0;
    let alreadySentSkippedCount = 0;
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
                if (statusColIndex === -1)
                    statusColIndex = colNumber;
            }
            if (colNumber > maxColIndex)
                maxColIndex = colNumber;
        });
        if (statusColIndex === -1) {
            statusColIndex = (maxColIndex || sheet.columnCount || 1) + 1;
            headerRow.getCell(statusColIndex).value = 'Status';
        }
        const rowClassifications = [];
        sheet.eachRow((row, rowNumber) => {
            if (rowNumber === 1)
                return;
            const found = { personal: null, company: null };
            row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
                if (colNumber === statusColIndex)
                    return;
                const cellVal = extractCellString(cell);
                const classified = classifyLinkedInUrl(cellVal);
                if (classified) {
                    if (classified.type === 'personal')
                        found.personal = classified;
                    else if (classified.type === 'company')
                        found.company = classified;
                }
            });
            if (found.personal || found.company) {
                const cellStatus = String(row.getCell(statusColIndex).value || '').trim().toLowerCase();
                let alreadySent = cellStatus.startsWith('sent') ||
                    cellStatus.startsWith('request sent') ||
                    cellStatus.startsWith('message sent') ||
                    (!cellStatus.startsWith('queued') && cellStatus.includes('accept'));
                const identifier = found.personal?.publicIdentifier || found.company?.slug;
                if (identifier && historyStore && historyStore.isAlreadySent(identifier, userId)) {
                    alreadySent = true;
                }
                if (alreadySent)
                    alreadySentSkippedCount++;
                rowClassifications.push({
                    row,
                    rowNumber,
                    personal: found.personal,
                    company: found.company,
                    alreadySent,
                });
            }
        });
        for (const record of rowClassifications) {
            const { row, rowNumber, personal, company, alreadySent } = record;
            if (personal) {
                items.push({
                    type: 'personal',
                    publicIdentifier: personal.publicIdentifier,
                    profileUrl: personal.profileUrl,
                    status: alreadySent ? 'Sent' : 'Pending',
                    statusMessage: alreadySent ? 'Sent' : 'Pending',
                    sheetInfo: { sheetName: sheet.name, rowNumber, statusColIndex },
                    alreadySent: Boolean(alreadySent),
                });
                profiles.set(personal.publicIdentifier.toLowerCase(), {
                    publicIdentifier: personal.publicIdentifier,
                    profileUrl: personal.profileUrl,
                });
                row.getCell(statusColIndex).value = alreadySent ? 'Sent' : 'Queued';
            }
            else if (company) {
                companyPagesCount++;
                if (!alreadySent)
                    companyEnabledCount++;
                row.getCell(statusColIndex).value = alreadySent ? 'Sent' : 'Queued';
                items.push({
                    type: 'company',
                    publicIdentifier: company.slug,
                    profileUrl: company.url || `https://www.linkedin.com/company/${encodeURIComponent(company.slug)}`,
                    status: alreadySent ? 'Sent' : 'Pending',
                    statusMessage: alreadySent ? 'Sent' : 'Pending',
                    sheetInfo: { sheetName: sheet.name, rowNumber, statusColIndex },
                    alreadySent: Boolean(alreadySent),
                });
            }
        }
    }
    let updatedBuffer = null;
    if (items.length > 0) {
        try {
            if (isCsv) {
                updatedBuffer = Buffer.from(await workbook.csv.writeBuffer());
            }
            else if (isXlsx) {
                for (const ws of workbook.worksheets) {
                    ws.eachRow({ includeEmpty: true }, (row) => {
                        row.eachCell({ includeEmpty: true }, (c) => {
                            if (c && c.model && c.model.value === null) {
                                c.model.value = '';
                            }
                        });
                    });
                }
                updatedBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
            }
        }
        catch {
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

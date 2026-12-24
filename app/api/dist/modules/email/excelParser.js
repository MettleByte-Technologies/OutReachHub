import ExcelJS from 'exceljs';
import { Readable } from 'stream';
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_COLUMN_NAMES = [
    'email',
    'email address',
    'e-mail',
    'e-mail address',
    'primary email',
    'contact email',
    'contact email (company address)',
];
export function cellToString(cell) {
    const value = cell.value;
    if (cell.hyperlink) {
        const href = typeof cell.hyperlink === 'string'
            ? cell.hyperlink
            : (cell.hyperlink.hyperlink || '');
        const fromHref = href.replace(/^mailto:/i, '').trim();
        if (fromHref)
            return fromHref;
    }
    if (value === null || value === undefined)
        return '';
    if (typeof value === 'object') {
        const obj = value;
        if (obj.hyperlink) {
            const fromHref = obj.hyperlink.replace(/^mailto:/i, '').trim();
            if (fromHref)
                return fromHref;
            return (obj.text || '').trim();
        }
        if (Array.isArray(obj.richText)) {
            return obj.richText.map((r) => r.text || '').join('').trim();
        }
        if (obj.result !== undefined) {
            return String(obj.result).trim();
        }
    }
    if (value instanceof Date)
        return '';
    return String(value).trim();
}
function parseTextBuffer(buffer) {
    const emails = [];
    const text = buffer.toString('utf8');
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length === 0)
        return emails;
    const firstLine = lines[0];
    const separator = firstLine.includes('\t') ? '\t' : ',';
    const headers = firstLine
        .split(separator)
        .map((h) => h.trim().replace(/^["'\s]+|["'\s]+$/g, '').toLowerCase());
    const emailColIndex = headers.findIndex((h) => EMAIL_COLUMN_NAMES.includes(h));
    if (emailColIndex !== -1) {
        for (let i = 1; i < lines.length; i++) {
            const cells = lines[i].split(separator);
            if (cells[emailColIndex] !== undefined) {
                const val = cells[emailColIndex].trim().replace(/^["'\s]+|["'\s]+$/g, '');
                if (emailRegex.test(val))
                    emails.push(val.toLowerCase());
            }
        }
    }
    else {
        for (let i = 0; i < lines.length; i++) {
            for (const cell of lines[i].split(separator)) {
                const val = cell.trim().replace(/^["'\s]+|["'\s]+$/g, '');
                if (emailRegex.test(val))
                    emails.push(val.toLowerCase());
            }
        }
    }
    return emails;
}
export async function parseExcelOrCsv(file) {
    if (!file)
        throw new Error('No file uploaded');
    const emails = [];
    if (file.originalname.match(/\.csv$/i)) {
        emails.push(...parseTextBuffer(file.buffer));
    }
    else {
        try {
            const workbook = new ExcelJS.Workbook();
            await workbook.xlsx.read(Readable.from(file.buffer));
            workbook.eachSheet((sheet) => {
                let emailColIndex = -1;
                let headerFound = false;
                sheet.eachRow((row, rowNum) => {
                    if (rowNum === 1) {
                        row.eachCell({ includeEmpty: true }, (cell, colNum) => {
                            const val = cellToString(cell).toLowerCase().trim();
                            if (EMAIL_COLUMN_NAMES.includes(val)) {
                                emailColIndex = colNum;
                                headerFound = true;
                            }
                        });
                        if (headerFound)
                            return;
                    }
                    if (headerFound && emailColIndex !== -1) {
                        const cell = row.getCell(emailColIndex);
                        const val = cellToString(cell).trim();
                        if (emailRegex.test(val))
                            emails.push(val.toLowerCase());
                    }
                    else {
                        row.eachCell({ includeEmpty: false }, (cell) => {
                            const val = cellToString(cell);
                            if (emailRegex.test(val))
                                emails.push(val.toLowerCase());
                        });
                    }
                });
            });
            if (emails.length === 0) {
                emails.push(...parseTextBuffer(file.buffer));
            }
        }
        catch {
            emails.push(...parseTextBuffer(file.buffer));
        }
    }
    const unique = [...new Set(emails)];
    return { emails: unique, count: unique.length };
}

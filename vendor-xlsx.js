// Source of public/vendor/xlsx.js (npm run vendor).
import writeXlsxFile from 'write-excel-file/browser';
import { readSheet } from 'read-excel-file/browser';
export const write = async (rows, rtl) => writeXlsxFile(rows.map(r => r.map(v => v === null || v === undefined || v === '' ? null : typeof v === 'number' ? { value: v, type: Number } : { value: String(v), type: String })), { rightToLeft: !!rtl }).toBlob();
export const read = async file => (await readSheet(file)).map(r => r.map(v => v === null ? '' : String(v)));

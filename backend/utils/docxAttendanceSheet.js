const fs = require('fs');
const path = require('path');
const PizZip = require('pizzip');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const TEMPLATE_PATH = path.resolve(__dirname, '../templates/ATTENDANCE ISO FORMAT.docx');

function getDirectChildrenByLocalName(parent, localName) {
  const result = [];
  if (!parent || !parent.childNodes) return result;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1 && (node.localName === localName || node.nodeName === `w:${localName}`)) {
      result.push(node);
    }
  }
  return result;
}

function stripBookmarks(node) {
  if (!node || !node.childNodes) return;
  for (let i = node.childNodes.length - 1; i >= 0; i--) {
    const child = node.childNodes[i];
    if (child.nodeType === 1) {
      if (child.localName === 'bookmarkStart' || child.localName === 'bookmarkEnd') {
        node.removeChild(child);
      } else {
        stripBookmarks(child);
      }
    }
  }
}

function setCellText(doc, cell, text, { fontSizeHalfPts = 20, bold = false } = {}) {
  if (!cell) return;
  const paragraphs = getDirectChildrenByLocalName(cell, 'p');
  let p = paragraphs[0];
  if (!p) {
    p = doc.createElementNS(W_NS, 'w:p');
    cell.appendChild(p);
  }

  for (let i = p.childNodes.length - 1; i >= 0; i--) {
    const child = p.childNodes[i];
    if (child.nodeType === 1 && (child.localName === 'r' || child.nodeName === 'w:r')) {
      p.removeChild(child);
    }
  }

  const value = (text ?? '').toString();
  if (!value) return;

  const r = doc.createElementNS(W_NS, 'w:r');
  const rPr = doc.createElementNS(W_NS, 'w:rPr');

  const rFonts = doc.createElementNS(W_NS, 'w:rFonts');
  rFonts.setAttributeNS(W_NS, 'w:ascii', 'Trebuchet MS');
  rFonts.setAttributeNS(W_NS, 'w:eastAsia', 'Trebuchet MS');
  rFonts.setAttributeNS(W_NS, 'w:hAnsi', 'Trebuchet MS');
  rFonts.setAttributeNS(W_NS, 'w:cs', 'Trebuchet MS');
  rPr.appendChild(rFonts);

  if (bold) {
    rPr.appendChild(doc.createElementNS(W_NS, 'w:b'));
    rPr.appendChild(doc.createElementNS(W_NS, 'w:bCs'));
  }

  const sz = doc.createElementNS(W_NS, 'w:sz');
  sz.setAttributeNS(W_NS, 'w:val', String(fontSizeHalfPts));
  rPr.appendChild(sz);

  const szCs = doc.createElementNS(W_NS, 'w:szCs');
  szCs.setAttributeNS(W_NS, 'w:val', String(fontSizeHalfPts));
  rPr.appendChild(szCs);

  const t = doc.createElementNS(W_NS, 'w:t');
  t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  t.appendChild(doc.createTextNode(value));

  r.appendChild(rPr);
  r.appendChild(t);
  p.appendChild(r);
}

/**
 * Populate ATTENDANCE ISO FORMAT.docx with event metadata and student rows.
 * @param {Object} options
 * @param {string} options.title
 * @param {string} options.venue
 * @param {string} options.date
 * @param {Array<{name: string, email: string}>} options.students
 * @param {string} [options.occupation]
 * @param {string} [options.agency]
 * @param {number} [options.extraBlankRows]
 * @returns {Buffer}
 */
function buildAttendanceSheetDocx({
  title = '',
  venue = '',
  date = '',
  students = [],
  occupation = '',
  agency = '',
  extraBlankRows = 0,
}) {
  const templateBuffer = fs.readFileSync(TEMPLATE_PATH);
  const zip = new PizZip(templateBuffer);
  const xmlText = zip.file('word/document.xml').asText();

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const tables = doc.getElementsByTagNameNS(W_NS, 'tbl');
  if (tables.length < 2) {
    throw new Error('Invalid attendance sheet template: expected at least 2 tables');
  }

  // Table 0: Title of Activity, Venue, Date
  const metaTable = tables[0];
  const metaRows = getDirectChildrenByLocalName(metaTable, 'tr');
  if (metaRows[0]) {
    const cells = getDirectChildrenByLocalName(metaRows[0], 'tc');
    setCellText(doc, cells[1], title, { fontSizeHalfPts: 22, bold: true });
  }
  if (metaRows[1]) {
    const cells = getDirectChildrenByLocalName(metaRows[1], 'tc');
    setCellText(doc, cells[1], venue, { fontSizeHalfPts: 22, bold: false });
  }
  if (metaRows[2]) {
    const cells = getDirectChildrenByLocalName(metaRows[2], 'tc');
    setCellText(doc, cells[1], date, { fontSizeHalfPts: 22, bold: false });
  }

  // Table 1: 2 header rows + template data rows
  const sheetTable = tables[1];
  const allRows = getDirectChildrenByLocalName(sheetTable, 'tr');
  const HEADER_ROW_COUNT = 2;
  const existingDataRows = allRows.slice(HEADER_ROW_COUNT);
  const cloneSource = existingDataRows[1] || existingDataRows[0];

  const extra = Math.max(0, Math.min(50, Number(extraBlankRows) || 0));
  const targetDataRowCount = Math.max(existingDataRows.length, students.length + extra);

  while (existingDataRows.length < targetDataRowCount && cloneSource) {
    const cloned = cloneSource.cloneNode(true);
    stripBookmarks(cloned);
    sheetTable.appendChild(cloned);
    existingDataRows.push(cloned);
  }

  for (let i = 0; i < students.length; i++) {
    const row = existingDataRows[i];
    if (!row) break;
    const cells = getDirectChildrenByLocalName(row, 'tc');
    const student = students[i];

    setCellText(doc, cells[0], String(i + 1), { fontSizeHalfPts: 18, bold: false });
    setCellText(doc, cells[1], student.name || '', { fontSizeHalfPts: 20, bold: false });
    setCellText(doc, cells[3], occupation, { fontSizeHalfPts: 18, bold: false });
    setCellText(doc, cells[4], agency, { fontSizeHalfPts: 18, bold: false });
    setCellText(doc, cells[5], student.email || '', { fontSizeHalfPts: 18, bold: false });
  }

  const updatedXml = new XMLSerializer().serializeToString(doc);
  zip.file('word/document.xml', updatedXml);

  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

module.exports = { buildAttendanceSheetDocx };

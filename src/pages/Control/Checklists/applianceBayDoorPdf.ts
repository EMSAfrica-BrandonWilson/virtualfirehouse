import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { applyFinalPageNumbers, setupVFHStandardPDF } from '../../../utils/pdfReportHelper';

interface SavedChecklistDetail {
  completed_at: string;
  station_name: string;
  completed_by_name: string;
  check_type: 'daily' | 'weekly' | 'monthly';
  results: { label: string; checked: boolean; reason: string | null }[];
}

export function parseSavedChecklistDetail(value: unknown): SavedChecklistDetail {
  if (!value || typeof value !== 'object') throw new Error('The saved checklist was not found.');
  const record = value as Record<string, unknown>;
  if (typeof record.completed_at !== 'string' || Number.isNaN(Date.parse(record.completed_at)) ||
      typeof record.station_name !== 'string' || typeof record.completed_by_name !== 'string' ||
      (record.check_type !== 'daily' && record.check_type !== 'weekly' && record.check_type !== 'monthly') || !Array.isArray(record.results)) {
    throw new Error('The saved checklist contains invalid information.');
  }
  const results = record.results.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('The saved checklist contains an invalid result.');
    const result = item as Record<string, unknown>;
    if (typeof result.label !== 'string' || typeof result.checked !== 'boolean' ||
        (result.reason !== null && typeof result.reason !== 'string')) {
      throw new Error('The saved checklist contains an invalid result.');
    }
    const reason = typeof result.reason === 'string' ? result.reason : null;
    return { label: result.label, checked: result.checked, reason };
  });
  return {
    completed_at: record.completed_at,
    station_name: record.station_name,
    completed_by_name: record.completed_by_name,
    check_type: record.check_type,
    results
  };
}

interface ChecklistPdfOptions {
  title?: string;
  frequencyTitle?: string;
  logoBase64?: string;
  currentUser?: { profile: { display_name?: string | null; full_name?: string | null } | null };
}

export function createApplianceBayDoorPdf(checklist: SavedChecklistDetail, options: ChecklistPdfOptions = {}): jsPDF {
  const { title = 'Appliance Bay Doors Checklist', frequencyTitle, logoBase64, currentUser } = options;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const passed = checklist.results.filter(result => result.checked).length;
  const data = {
    departmentName: 'Virtual Fire House',
    reportTitle: title,
    summaryText: `Total Checks: ${checklist.results.length} | Passed: ${passed} | Not passed: ${checklist.results.length - passed}`,
    currentUser
  };
  const { tableStartY, tableConfig } = setupVFHStandardPDF({ doc, data, logoBase64 });
  // Matches the footer text and logo margins of the standard A4 portrait layout.
  const margin = 14;
  const columnWidth = (doc.internal.pageSize.getWidth() - 2 * margin) / 2;
  const labelWidth = 32;
  const details = [
    [['Date and Time', new Date(checklist.completed_at).toLocaleString()], ['Fire Station', checklist.station_name]],
    [['Checklist Type', frequencyTitle ?? (checklist.check_type === 'monthly' ? 'Monthly Maintenance' : checklist.check_type === 'weekly' ? 'Weekly' : 'Daily Operational')], ['Completed By', checklist.completed_by_name]]
  ];
  doc.setFontSize(10);
  let y = tableStartY;
  for (const row of details) {
    const lineCounts = row.map(([label, value], column) => {
      const x = margin + column * columnWidth;
      doc.setFont('helvetica', 'bold');
      doc.text(`${label}:`, x, y);
      doc.setFont('helvetica', 'normal');
      const lines: string[] = doc.splitTextToSize(value, columnWidth - labelWidth - 2);
      doc.text(lines, x + labelWidth, y);
      return lines.length;
    });
    y += Math.max(...lineCounts) * 5 + 1;
  }
  autoTable(doc, {
    ...tableConfig,
    startY: y + 1,
    margin: { top: tableStartY, bottom: 30, left: margin, right: margin },
    columnStyles: { 0: { cellWidth: 86 }, 1: { cellWidth: 26 } },
    head: [['Item', 'Status', 'Reason']],
    body: checklist.results.map(result => [result.label, result.checked ? 'Passed' : 'Not passed', result.reason ?? ''])
  });
  applyFinalPageNumbers(doc, data);
  return doc;
}

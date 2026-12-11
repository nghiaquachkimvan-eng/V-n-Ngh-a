import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedData } from '../data/seedData';
import { validateParsedImportData, isValidISODateString, normalizeExcelCellToISO } from './excelService';

test('normalizeExcelCellToISO and isValidISODateString handle DD/MM/YYYY and YYYY-MM-DD', () => {
  assert.equal(normalizeExcelCellToISO('15/12/2026'), '2026-12-15');
  assert.equal(normalizeExcelCellToISO('2026-12-20'), '2026-12-20');
  assert.equal(isValidISODateString('2026-12-20'), true);
  assert.equal(isValidISODateString('2026-02-30'), false);
});

test('validateParsedImportData catches missing fields, duplicate codes, and bad dates', () => {
  const seed = createSeedData();
  const preview = validateParsedImportData(
    {
      fileName: 'test.xlsx',
      projects: [
        {
          rowNumber: 2,
          code: 'DA-099',
          name: '',
          managerName: 'Nguyễn Minh Tuấn',
          departmentName: 'Công nghệ thông tin',
          startDate: '2026-12-20',
          endDate: '2026-12-10',
          budget: 100000000,
          priority: 'Cao',
          status: 'Chưa bắt đầu',
          description: '',
        },
        {
          rowNumber: 3,
          code: 'DA-099',
          name: 'Dự án trùng mã',
          managerName: 'Nguyễn Minh Tuấn',
          departmentName: 'Công nghệ thông tin',
          startDate: 'invalid-date',
          endDate: '2026-12-30',
          budget: 100000000,
          priority: 'Cao',
          status: 'Chưa bắt đầu',
          description: '',
        },
      ],
      tasks: [
        {
          rowNumber: 2,
          code: 'CV-901',
          name: 'Công việc không dự án',
          projectCode: 'DA-KHONG-TON-TAI',
          phaseName: 'Giai đoạn 1',
          assigneeName: 'Võ Đức Thịnh',
          plannedStart: '2026-12-15',
          plannedEnd: '2026-12-25',
          weight: 2,
          priority: 'Cao',
          status: 'Chưa bắt đầu',
          progress: 0,
        },
      ],
      employees: [],
    },
    seed
  );

  assert.equal(preview.hasBlockingErrors, true);
  assert.ok(preview.issues.some((i) => i.message.includes('Thiếu tên dự án')));
  assert.ok(preview.issues.some((i) => i.message.includes('Trùng mã dự án')));
  assert.ok(preview.issues.some((i) => i.message.includes('Ngày kết thúc nhỏ hơn')));
  assert.ok(preview.issues.some((i) => i.message.includes('không tồn tại')));
});

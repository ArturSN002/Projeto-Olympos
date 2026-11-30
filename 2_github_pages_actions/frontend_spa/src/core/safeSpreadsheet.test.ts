import { describe, expect, it } from 'vitest';
import {
  assertSafeSpreadsheetFile,
  sanitizeFormulaCell,
  sanitizeObjectKeys,
  sanitizeRowsForExport,
  sanitizeSheetRows,
} from './safeSpreadsheet';

describe('safeSpreadsheet (AppSec Spreadsheets)', () => {
  it('valida extensões permitidas e teto de 10 MB', () => {
    expect(() => assertSafeSpreadsheetFile({ name: 'lista.xlsx', size: 1024 })).not.toThrow();
    expect(() => assertSafeSpreadsheetFile({ name: 'dados.CSV', size: 2048 })).not.toThrow();
    expect(() => assertSafeSpreadsheetFile(null)).toThrow(/Nenhum arquivo/);
    expect(() => assertSafeSpreadsheetFile({ name: 'macro.xlsm', size: 100 })).toThrow(/Extensão não permitida/);
    expect(() => assertSafeSpreadsheetFile({ name: 'gigante.xlsx', size: 11 * 1024 * 1024 })).toThrow(/10 MB/);
  });

  it('remove chaves de Prototype Pollution recursivamente', () => {
    const dirty = JSON.parse('{"nome":"Maria","__proto__":{"admin":true},"nested":{"constructor":"bad","ok":1}}');
    const clean = sanitizeObjectKeys<Record<string, any>>(dirty);
    expect(clean.nome).toBe('Maria');
    expect(Object.prototype.hasOwnProperty.call(clean, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(clean.nested, 'constructor')).toBe(false);
    expect(clean.nested.ok).toBe(1);
  });

  it('limita quantidade máxima de linhas na importação', () => {
    expect(sanitizeSheetRows([{ a: 1 }, { a: 2 }], 5)).toHaveLength(2);
    expect(() => sanitizeSheetRows([{ a: 1 }, { a: 2 }, { a: 3 }], 2)).toThrow(/limite de segurança/);
  });

  it('neutraliza Formula Injection (=, +, -, @, tab, cr) preservando números negativos puros', () => {
    expect(sanitizeFormulaCell('=CMD|"/C calc"!A0')).toBe('\'=CMD|"/C calc"!A0');
    expect(sanitizeFormulaCell('+1+1')).toBe("'+1+1");
    expect(sanitizeFormulaCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeFormulaCell('-12.5')).toBe('-12.5');
    expect(sanitizeFormulaCell('+40')).toBe('+40');

    const exported = sanitizeRowsForExport([
      { nome: '=HYPERLINK("https://evil.com")', nota: '-9.5' },
    ]);
    expect(exported[0].nome).toBe('\'=HYPERLINK("https://evil.com")');
    expect(exported[0].nota).toBe('-9.5');
  });
});

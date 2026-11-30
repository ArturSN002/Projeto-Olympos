import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearOfflineSnapshots,
  formatOfflineTimestampBr,
  getLatestOfflineTimestamp,
  loadOfflineSnapshot,
  sanitizeItemsZeroPii,
  saveOfflineSnapshot,
} from './offlineCache';

describe('offlineCache (Zero-PII Offline-First)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearOfflineSnapshots();
  });

  it('remove estritamente campos de PII no snapshot do Diário Oficial', () => {
    const clean = sanitizeItemsZeroPii('diario', [
      {
        data: '2026-11-28',
        titulo: 'Portaria SMEB',
        codigo: 'ABC123',
        servidores: ['MARIA SILVA'],
        matriculas: ['12345'],
        cpf: '111.222.333-00',
        email: 'servidor@cearamirim.rn.gov.br',
      },
    ]);

    expect(clean).toHaveLength(1);
    expect(clean[0].titulo).toBe('Portaria SMEB');
    expect(clean[0].servidores).toEqual([]);
    expect(clean[0].matriculas).toEqual([]);
    expect(Object.prototype.hasOwnProperty.call(clean[0], 'cpf')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(clean[0], 'email')).toBe(false);
  });

  it('persiste e recupera snapshots por domínio e formata carimbo DD/MM HH:mm', async () => {
    const rec = await saveOfflineSnapshot('escolas', [
      { id: 'esc-1', inep: '24000001', nome: 'E.M. Modelo', rede: 'Municipal', zona: 'Rural', telefone_pessoal: '9999' },
    ]);
    const firstItem = rec.items[0] as Record<string, unknown>;
    expect(rec.domain).toBe('escolas');
    expect(firstItem.nome).toBe('E.M. Modelo');
    expect(Object.prototype.hasOwnProperty.call(firstItem, 'telefone_pessoal')).toBe(false);

    const loaded = await loadOfflineSnapshot('escolas');
    expect(loaded?.items).toHaveLength(1);
    const ts = getLatestOfflineTimestamp();
    expect(ts).not.toBeNull();
    expect(formatOfflineTimestampBr(ts)).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
  });
});

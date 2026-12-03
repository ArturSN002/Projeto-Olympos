import { describe, expect, it } from 'vitest';
import {
  filtrarTemplatesPorCategoria,
  interpolarTemplateResposta,
  RESPOSTAS_PRE_PRONTAS_PADRAO,
  validarSubscriptionWebPushVapid,
} from './comunicacaoTemplatesEngine';

describe('comunicacaoTemplatesEngine (Onda 31)', () => {
  it('interpola todos os placeholders determinísticos nas respostas pré-prontas padrão', () => {
    expect(RESPOSTAS_PRE_PRONTAS_PADRAO.length).toBeGreaterThanOrEqual(8);
    for (const tmpl of RESPOSTAS_PRE_PRONTAS_PADRAO) {
      const msg = interpolarTemplateResposta(tmpl.corpo_template, {
        nome: 'Ana Beatriz',
        protocolo: 'TR-2026-0099',
        semestre: '2026.2',
        rota: 'Rota 01 - Natal Central',
      });
      expect(msg).toContain('Ana Beatriz');
      expect(msg).not.toMatch(/\{\{\s*(nome|protocolo|semestre|rota)\s*\}\}/i);
    }
  });

  it('usa fallbacks seguros quando o contexto estiver incompleto', () => {
    const out = interpolarTemplateResposta('Olá {{nome}}, protocolo {{protocolo}} ({{semestre}}) - {{rota}}.');
    expect(out).toBe('Olá Estudante, protocolo Pendente (Vigente) - Rota SMEB.');
  });

  it('filtra apenas templates ativos e por categoria de ocorrência', () => {
    const custom = [
      ...RESPOSTAS_PRE_PRONTAS_PADRAO,
      {
        codigo: 'INATIVO_TEST',
        titulo: 'Inativo',
        categoria_ocorrencia: 'FOTO_INVALIDA',
        corpo_template: 'Não deve aparecer',
        ativo: false,
      },
    ];
    const fotos = filtrarTemplatesPorCategoria(custom, 'FOTO_INVALIDA');
    expect(fotos.map((t) => t.codigo)).toEqual(['FOTO_ILEGIVEL']);
  });

  it('valida inscrição W3C Web Push VAPID (HTTPS + chaves P-256 e auth)', () => {
    expect(validarSubscriptionWebPushVapid(null).ok).toBe(false);
    expect(
      validarSubscriptionWebPushVapid({
        endpoint: 'http://inseguro.local/push',
        keys: { p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa', auth: '8e0e55a1b2' },
      }).ok,
    ).toBe(false);
    expect(
      validarSubscriptionWebPushVapid({
        endpoint: 'https://fcm.googleapis.com/fcm/send/example',
        keys: { p256dh: 'short', auth: '123' },
      }).ok,
    ).toBe(false);
    expect(
      validarSubscriptionWebPushVapid({
        endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc',
        keys: {
          p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
          auth: '8e0e55a1b2c3d4e5',
        },
      }).ok,
    ).toBe(true);
  });
});

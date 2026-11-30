import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getLockoutRemainingSeconds,
  recordFailedLoginAttempt,
  resetLoginAttempts,
  startIdleMonitor,
  stopIdleMonitor,
} from './sessionGuard';

describe('sessionGuard (Inatividade 6h/8h & Bloqueio Progressivo)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T10:00:00Z'));
    sessionStorage.clear();
  });

  afterEach(() => {
    stopIdleMonitor();
    vi.useRealTimers();
    delete window.OlymposApp;
  });

  it('emite aviso 5 min antes e faz logout após 6h para perfil crítico', () => {
    const showToast = vi.fn();
    const fazerLogout = vi.fn();
    window.OlymposApp = { showToast, fazerLogout };

    startIdleMonitor('MODERADOR');

    // 5h55min01s -> aviso mostrado, logout ainda não acionado
    vi.advanceTimersByTime(5 * 60 * 60 * 1000 + 55 * 60 * 1000 + 1_000);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('expirará em 5 minutos'),
      true,
    );
    expect(fazerLogout).not.toHaveBeenCalled();

    // +5min -> cruza 6h exatas e aciona logout
    vi.advanceTimersByTime(5 * 60 * 1000);
    expect(fazerLogout).toHaveBeenCalledWith({ motivo: 'inatividade' });
  });

  it('mantém janela de 8h para perfis operacionais padrão e renova com atividade', () => {
    const showToast = vi.fn();
    const fazerLogout = vi.fn();
    window.OlymposApp = { showToast, fazerLogout };

    startIdleMonitor('RH_COMISSAO');

    // Após 4h, registra clique do usuário -> reinicia contagem de 8h
    vi.advanceTimersByTime(4 * 60 * 60 * 1000);
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    // Mais 6h (10h desde o início, 6h desde o clique) -> ainda autenticado
    vi.advanceTimersByTime(6 * 60 * 60 * 1000);
    expect(fazerLogout).not.toHaveBeenCalled();

    // Mais 2h + 1s (atinge 8h desde o clique) -> encerra
    vi.advanceTimersByTime(2 * 60 * 60 * 1000 + 1_000);
    expect(fazerLogout).toHaveBeenCalledWith({ motivo: 'inatividade' });
  });

  it('aplica bloqueio progressivo por falhas consecutivas de login e limpa após reset', () => {
    expect(getLockoutRemainingSeconds()).toBe(0);
    expect(recordFailedLoginAttempt()).toEqual({ count: 1, lockSeconds: 0 });
    expect(recordFailedLoginAttempt()).toEqual({ count: 2, lockSeconds: 0 });
    expect(recordFailedLoginAttempt()).toEqual({ count: 3, lockSeconds: 15 });
    expect(getLockoutRemainingSeconds()).toBeGreaterThan(0);

    recordFailedLoginAttempt();
    expect(recordFailedLoginAttempt()).toEqual({ count: 5, lockSeconds: 60 });

    resetLoginAttempts();
    expect(getLockoutRemainingSeconds()).toBe(0);
  });
});

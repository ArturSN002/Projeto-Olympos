/**
 * Utilitários puros do Portal de Campo (/transporte/) — Zero dependências de DOM/Rede
 */

export function normalizarCpf(raw: unknown): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 11);
}

export function formatarCpf(raw: unknown): string {
  const d = normalizarCpf(raw);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

export function validarCpfModulo11(raw: unknown): boolean {
  const digits = normalizarCpf(raw);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i++) {
    soma += Number(digits[i]) * (10 - i);
  }
  let resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== Number(digits[9])) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) {
    soma += Number(digits[i]) * (11 - i);
  }
  resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  return resto === Number(digits[10]);
}

export function mascararCpfPortal(raw: unknown): string {
  const d = normalizarCpf(raw);
  if (d.length !== 11) return '***.***.***-**';
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

export function validarForcaSenha(senhaRaw: unknown): { ok: boolean; erro?: string } {
  const s = String(senhaRaw || '');
  if (s.length < 8) {
    return { ok: false, erro: 'A senha precisa ter pelo menos 8 caracteres.' };
  }
  if (s.length > 128) {
    return { ok: false, erro: 'A senha excede 128 caracteres.' };
  }
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) {
    return { ok: false, erro: 'Use letras e números na sua senha.' };
  }
  return { ok: true };
}

export function validarPeriodoEstagioPortal(
  inicioRaw: unknown,
  fimRaw: unknown,
  hojeOpt?: Date
): { ok: boolean; erro?: string } {
  const inicio = String(inicioRaw || '').trim();
  const fim = String(fimRaw || '').trim();
  if (!inicio || !fim) {
    return { ok: false, erro: 'Informe as datas de início e término do estágio.' };
  }
  const dtIni = new Date(`${inicio}T00:00:00Z`);
  const dtFim = new Date(`${fim}T00:00:00Z`);
  if (Number.isNaN(dtIni.getTime()) || Number.isNaN(dtFim.getTime())) {
    return { ok: false, erro: 'Datas do estágio inválidas.' };
  }
  if (dtFim < dtIni) {
    return { ok: false, erro: 'Data final do estágio deve ser posterior ao início.' };
  }
  const ref = hojeOpt || new Date();
  const refUtc = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate());
  if (dtFim.getTime() < refUtc) {
    return { ok: false, erro: 'A vigência do estágio não pode estar vencida.' };
  }
  return { ok: true };
}

export function formatarTamanhoBytes(bytes: number | null | undefined): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 KB';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function escapeHtmlPortal(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

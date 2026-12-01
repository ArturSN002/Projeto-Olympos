/**
 * Hub Olympos V6.3.5 — Adaptador Lazy Maska (v3.2.2)
 * Aplica máscaras em inputs [data-maska] sem adicionar bytes ao entry bundle.
 */
import type { MaskInput } from 'maska';

const boundInputs = new WeakMap<HTMLInputElement, MaskInput>();

export async function applyInputMasks(root: ParentNode = document): Promise<number> {
  if (typeof document === 'undefined') return 0;
  const inputs = Array.from(root.querySelectorAll('input[data-maska]')) as HTMLInputElement[];
  const pendentes = inputs.filter((el) => !boundInputs.has(el));
  if (!pendentes.length) return 0;

  try {
    const { MaskInput: MaskInputCtor } = await import('maska');
    let count = 0;
    for (const input of pendentes) {
      if (boundInputs.has(input)) continue;
      const inst = new MaskInputCtor(input);
      boundInputs.set(input, inst);
      count += 1;
    }
    return count;
  } catch {
    return 0;
  }
}

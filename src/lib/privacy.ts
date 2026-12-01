/**
 * Gizleme modu: açıkken tutarlar ve miktarlar "•••••" olarak yazılır (yüzdeler görünür). Biçimlendiriciler
 * (formatMoney, formatQuantity) bu bayrağa bakar; değişince ekranlar yeniden kurulur.
 */
let masked = false;

export const MASK = '•••••';

export function isMasked(): boolean {
  return masked;
}

export function setMaskedGlobal(value: boolean) {
  masked = value;
}

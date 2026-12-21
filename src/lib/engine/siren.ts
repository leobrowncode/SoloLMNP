/** Clé de Luhn du SIREN (9 chiffres) et du SIRET (14 chiffres). */
export function luhnValid(value: string): boolean {
  if (!/^\d+$/.test(value)) return false;
  let total = 0;
  for (let index = 0; index < value.length; index += 1) {
    let digit = Number(value[value.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    total += digit;
  }
  return total % 10 === 0;
}

export function sirenValid(value: string): boolean {
  return /^\d{9}$/.test(value) && luhnValid(value);
}

export function siretValid(value: string): boolean {
  return /^\d{14}$/.test(value) && luhnValid(value);
}

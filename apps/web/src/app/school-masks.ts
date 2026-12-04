/** Máscaras de entrada da área escolar. Valores monetários são guardados em centavos (somente dígitos). */
export function moneyMask(centsDigits: string) {
  const digits = centsDigits.replace(/\D/g, "");
  if (!digits) return "";
  const padded = digits.padStart(3, "0");
  const cents = padded.slice(-2);
  const integer = padded.slice(0, -2).replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${integer},${cents}`;
}

export function moneyDigits(typed: string) {
  return typed.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

const PHONE_PREFIX = "+55 ";

export function phoneMask(typed: string) {
  const national = typed.startsWith("+55")
    ? typed.slice(3).replace(/\D/g, "")
    : typed.replace(/\D/g, "").replace(/^55/, "");
  const digits = national.slice(0, 11);
  if (!digits) return PHONE_PREFIX;
  const ddd = digits.slice(0, 2);
  const rest = digits.slice(2);
  const body = rest.length > 5 ? `${rest.slice(0, 5)}-${rest.slice(5)}` : rest;
  return `${PHONE_PREFIX}(${ddd}${digits.length >= 2 ? ")" : ""}${body ? " " + body : ""}`;
}

export function phoneDigits(formatted: string) {
  return formatted.startsWith("+55") ? formatted.slice(3).replace(/\D/g, "") : formatted.replace(/\D/g, "");
}

/** Até 11 dígitos é CPF (999.999.999-99); a partir do 12º dígito vira CNPJ (00.000.000/0000-00). */
export function cpfCnpjMask(typed: string) {
  const digits = typed.replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 11) {
    const [a = "", b = "", c = "", d = ""] = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 9), digits.slice(9, 11)];
    return [a, b && "." + b, c && "." + c, d && "-" + d].join("");
  }
  const [a, b, c, d, e] = [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 8), digits.slice(8, 12), digits.slice(12, 14)];
  return [a, b && "." + b, c && "." + c, d && "/" + d, e && "-" + e].join("");
}

/** Máscaras globais brasileiras. Nunca truncam: dígito a mais = valor original intacto. */
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

export function formatPhoneBR(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  let d = digits(raw);
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  if (d.length === 11) return `+55 (${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
  if (d.length === 10) return `+55 (${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  if (d.length < 10) return raw;
  return raw; // incompleto/excedente: não inventa nem corta
}
export function formatCepBR(value: unknown): string {
  const raw = String(value ?? "").trim(); const d = digits(raw);
  return d.length === 8 ? `${d.slice(0,5)}-${d.slice(5)}` : raw;
}
export function formatCpfBR(value: unknown): string {
  const raw = String(value ?? "").trim(); const d = digits(raw);
  return d.length === 11 ? `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6,9)}-${d.slice(9)}` : raw;
}
export function formatCnpjBR(value: unknown): string {
  const raw = String(value ?? "").trim(); const d = digits(raw);
  return d.length === 14 ? `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}-${d.slice(12)}` : raw;
}
export function formatCpfCnpjBR(value: unknown): string {
  const d = digits(value);
  return d.length === 14 ? formatCnpjBR(value) : formatCpfBR(value);
}
export function isValidCpf(value: unknown): boolean {
  const d = digits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0; for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11; return (r === 10 ? 0 : r) === Number(d[len]);
  };
  return check(9) && check(10);
}
export function isValidCnpj(value: unknown): boolean {
  const d = digits(value);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0, weight = len - 7;
    for (let i = 0; i < len; i++) { sum += Number(d[i]) * weight--; if (weight < 2) weight = 9; }
    const r = sum % 11; return (r < 2 ? 0 : 11 - r) === Number(d[len]);
  };
  return check(12) && check(13);
}
export function formatDateBRValue(value: unknown): string {
  const raw = String(value ?? "").trim(); if (!raw) return "";
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const d = digits(raw);
  return d.length === 8 && !raw.includes("/") ? `${d.slice(0,2)}/${d.slice(2,4)}/${d.slice(4)}` : raw;
}
export function formatMoneyBRValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  const n = typeof value === "number" ? value : Number(String(value).replace(/[R$\s]/g,"").replace(/\.(?=\d{3}(\D|$))/g,"").replace(",","."));
  return Number.isFinite(n) ? n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}).replace(/\u00a0/g," ") : String(value);
}
/** Formata pelo nome do campo/variável (ficha, documento final, visualização). */
export function formatFieldValueBR(label: string, value: unknown): string {
  const key = label.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"");
  const raw = String(value ?? "");
  if (!raw.trim()) return raw;
  if (/cnpj/.test(key)) return formatCnpjBR(raw);
  if (/cpf/.test(key)) return formatCpfCnpjBR(raw);
  if (/cep/.test(key)) return formatCepBR(raw);
  if (/celular|telefone|whatsapp|fone/.test(key)) return formatPhoneBR(raw);
  if (/nascimento|data|vencimento|emissao/.test(key)) return formatDateBRValue(raw);
  if (/valor|preco|mensalidade|total|moeda/.test(key) && /^[\d.,\sR$]+$/.test(raw.trim())) return formatMoneyBRValue(raw);
  return raw;
}

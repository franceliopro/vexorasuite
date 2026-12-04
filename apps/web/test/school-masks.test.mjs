import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/** O helper só usa anotações `: string` em parâmetros; removê-las basta para avaliá-lo sem compilador. */
const source = fs.readFileSync(new URL("../src/app/school-masks.ts", import.meta.url), "utf8");
const runnable = source.replace(/: string/g, "").replace(/^export /gm, "");
const { moneyMask, moneyDigits, phoneMask, phoneDigits, cpfCnpjMask } = new Function(
  `${runnable}\nreturn { moneyMask, moneyDigits, phoneMask, phoneDigits, cpfCnpjMask };`,
)();

test("valor usa máscara R$ 0.000.000,00 sem regra de centavos digitados à parte", () => {
  assert.equal(moneyMask("5"), "R$ 0,05");
  assert.equal(moneyMask("150"), "R$ 1,50");
  assert.equal(moneyMask("123456789"), "R$ 1.234.567,89");
  assert.equal(moneyMask(""), "");
  assert.equal(moneyDigits("R$ 1.234,50"), "123450");
});

test("celular mantém +55 fixo e usa (DD) 99999-9999", () => {
  assert.equal(phoneMask(""), "+55 ");
  assert.equal(phoneMask("66"), "+55 (66)");
  assert.equal(phoneMask("669"), "+55 (66) 9");
  assert.equal(phoneMask("66999999999"), "+55 (66) 99999-9999");
  assert.equal(phoneMask("+55 (66) 99999-9999"), "+55 (66) 99999-9999");
  assert.equal(phoneMask("+55 (66) 99999-99991"), "+55 (66) 99999-9999");
  assert.equal(phoneDigits("+55 (66) 99999-9999"), "66999999999");
});

test("CPF usa 999.999.999-99 e passa a CNPJ ao digitar o 12º dígito", () => {
  assert.equal(cpfCnpjMask("12345678909"), "123.456.789-09");
  assert.equal(cpfCnpjMask("1234"), "123.4");
  assert.equal(cpfCnpjMask("123456789012"), "12.345.678/9012");
  assert.equal(cpfCnpjMask("12345678000195"), "12.345.678/0001-95");
});

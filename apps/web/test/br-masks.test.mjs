import test from 'node:test'; import assert from 'node:assert/strict';
import { formatPhoneBR, formatCepBR, formatCpfBR, formatCnpjBR, isValidCpf, isValidCnpj, formatFieldValueBR } from '../src/lib/br-masks.ts';
test('máscaras globais', () => {
  assert.equal(formatPhoneBR('66999999999'), '+55 (66) 99999-9999');
  assert.equal(formatPhoneBR('5566999999999'), '+55 (66) 99999-9999');
  assert.equal(formatCepBR('78711000'), '78711-000');
  assert.equal(formatCpfBR('52998224725'), '529.982.247-25');
  assert.equal(formatCnpjBR('11222333000181'), '11.222.333/0001-81');
  assert.equal(formatFieldValueBR('Data de nascimento','1990-05-17'), '17/05/1990');
  assert.equal(formatFieldValueBR('Valor','9999999.99'), 'R$ 9.999.999,99');
});
test('validação dígitos e sem truncar', () => {
  assert.equal(isValidCpf('529.982.247-25'), true);
  assert.equal(isValidCpf('529.982.247-24'), false);
  assert.equal(isValidCnpj('11.222.333/0001-81'), true);
  assert.equal(isValidCnpj('11.222.333/0001-80'), false);
  assert.equal(formatPhoneBR('669999999999999'), '669999999999999');
  assert.equal(formatCpfBR('123'), '123');
});

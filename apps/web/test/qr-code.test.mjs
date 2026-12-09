import test from "node:test";
import assert from "node:assert/strict";
import { qrMatrix } from "../src/lib/qr-code.ts";

test("QR de pareamento: matriz quadrada com localizadores e tamanho da versão", () => {
  const matrix = qrMatrix("https://app.exemplo/controle-apresentacao/123e4567-e89b-12d3-a456-426614174000?code=123456");
  assert.equal(matrix.length, 41); // versão 6
  assert.ok(matrix.every((row) => row.length === 41));
  // Localizador superior esquerdo: borda escura e centro 3x3 escuro.
  assert.equal(matrix[0][0], true);
  assert.equal(matrix[1][1], false);
  assert.equal(matrix[3][3], true);
  assert.equal(matrix[0][40], true);
  assert.equal(matrix[40][0], true);
});

test("QR curto usa versão 1 e texto longo demais é recusado", () => {
  assert.equal(qrMatrix("HELLO").length, 21);
  assert.throws(() => qrMatrix("x".repeat(500)), /longo demais/);
});

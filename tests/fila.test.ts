import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planoPuxar } from '../src/lib/fila.ts';

const p = (id: string, dia: number, extra: Record<string, unknown> = {}) =>
  ({ id, tipo: 'planejado', formato: 'imagem', publicacao: 'pendente', excluido_em: null, legenda: '', revisao: 1, publicar_em: `2026-12-${String(dia).padStart(2, '0')}T21:00:00.000Z`, ...extra }) as never;

test('excluir o dia 1 puxa os seguintes uma posição', () => {
  const lista = [p('a', 1), p('b', 2), p('c', 3), p('d', 4)];
  const r = planoPuxar(['a'], lista).map((m) => [(m.post as { id: string }).id, m.para.slice(8, 10)]);
  assert.deepEqual(r, [['b', '01'], ['c', '02'], ['d', '03']]);
});
test('não mexe em post anterior, agendado, publicado nem em Stories quando o excluído é do feed', () => {
  const lista = [p('x', 1), p('a', 2), p('ag', 3, { publicacao: 'agendado' }), p('s', 4, { formato: 'story' }), p('b', 5)];
  const r = planoPuxar(['a'], lista).map((m) => [(m.post as { id: string }).id, m.para.slice(8, 10)]);
  assert.deepEqual(r, [['b', '02']]);
});
test('vários excluídos de uma vez fecham todos os buracos', () => {
  const lista = [p('a', 1), p('b', 2), p('c', 3), p('d', 4), p('e', 5)];
  const r = planoPuxar(['a', 'c'], lista).map((m) => [(m.post as { id: string }).id, m.para.slice(8, 10)]);
  assert.deepEqual(r, [['b', '01'], ['d', '02'], ['e', '03']]);
});
test('excluir o último não muda nada', () => {
  assert.equal(planoPuxar(['b'], [p('a', 1), p('b', 2)]).length, 0);
});

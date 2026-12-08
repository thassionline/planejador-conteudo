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

import { reordenarGrade } from '../src/lib/fila.ts';
const g = (id: string, dia: number, extra: Record<string, unknown> = {}) => ({ ...(p(id, dia) as object), ordem_manual: 0, fixado: false, ...extra }) as never;
const aplicar = (grade: { id: string; publicar_em: string; ordem_manual: number }[], ms: ReturnType<typeof reordenarGrade>) => {
  const m = new Map(ms.map((x) => [(x.post as { id: string }).id, x]));
  return grade.map((q) => (m.has(q.id) ? { ...q, publicar_em: m.get(q.id)!.para, ordem_manual: m.get(q.id)!.ordem } : q))
    .sort((a, b) => b.publicar_em.localeCompare(a.publicar_em) || b.ordem_manual - a.ordem_manual).map((q) => q.id);
};

test('arrastar para cima: o post toma o lugar do destino e as datas continuam as mesmas', () => {
  const grade = [g('d', 4), g('c', 3), g('b', 2), g('a', 1)];
  const ms = reordenarGrade(grade, 'a', 'c');
  assert.deepEqual(aplicar(grade as never, ms), ['d', 'a', 'c', 'b']);
  const datas = (grade as { publicar_em: string }[]).map((q) => q.publicar_em).sort();
  const m = new Map(ms.map((x) => [(x.post as { id: string }).id, x.para]));
  assert.deepEqual((grade as { id: string; publicar_em: string }[]).map((q) => m.get(q.id) ?? q.publicar_em).sort(), datas);
});
test('arrastar para baixo e respeitar post já publicado', () => {
  const grade = [g('d', 4), g('c', 3), g('x', 2, { publicacao: 'publicado' }), g('a', 1)];
  const ms = reordenarGrade(grade, 'd', 'c');
  assert.deepEqual(aplicar(grade as never, ms), ['c', 'd', 'x', 'a']);
  assert.ok(!ms.some((m) => (m.post as { id: string }).id === 'x'));
});
test('post publicado não pode ser arrastado', () => {
  const grade = [g('d', 4), g('x', 2, { publicacao: 'publicado' })];
  assert.equal(reordenarGrade(grade, 'x', 'd').length, 0);
});

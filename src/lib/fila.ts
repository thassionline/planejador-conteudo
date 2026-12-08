import type { Post } from './tipos';

export type Mudanca = { post: Post; para: string };

/**
 * "Puxar a fila": depois de excluir, cada post seguinte assume a data e o horário do anterior,
 * para a sequência não ficar com buraco. Feed e Stories andam separados (cada um tem a própria cadência).
 * Só se mexe em posts planejados que ainda não foram agendados nem publicados.
 */
export function planoPuxar(ids: string[], lista: Post[]): Mudanca[] {
  const movel = (p: Post) => p.tipo === 'planejado' && p.publicacao === 'pendente' && !p.excluido_em;
  const ordem = (a: Post, b: Post) => a.publicar_em.localeCompare(b.publicar_em) || a.id.localeCompare(b.id);
  const mudancas: Mudanca[] = [];
  for (const story of [false, true]) {
    const doGrupo = (p: Post) => (p.formato === 'story') === story;
    const saem = lista.filter((p) => ids.includes(p.id) && doGrupo(p) && movel(p));
    if (!saem.length) continue;
    const inicio = [...saem].sort(ordem)[0].publicar_em;
    const ficam = lista.filter((p) => !ids.includes(p.id) && doGrupo(p) && movel(p) && p.publicar_em > inicio).sort(ordem);
    if (!ficam.length) continue;
    const vagas = [...saem.map((p) => p.publicar_em), ...ficam.map((p) => p.publicar_em)].sort();
    ficam.forEach((p, i) => {
      if (vagas[i] !== p.publicar_em) mudancas.push({ post: p, para: vagas[i] });
    });
  }
  return mudancas;
}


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


export type MudancaGrade = { post: Post; para: string; ordem: number };

/** pode mudar de lugar na grade: planejado, ainda não agendado/publicado e não fixado */
export function movelNaGrade(p: Pick<Post, 'tipo' | 'publicacao' | 'fixado'>) {
  return p.tipo === 'planejado' && p.publicacao === 'pendente' && !p.fixado;
}

/**
 * Organizar a grade: o post "origem" passa a ocupar o lugar do "destino".
 * As datas dos posts móveis continuam as mesmas; só muda qual post sai em cada uma
 * (o mais acima na grade recebe a data mais recente). ordem_manual desempata datas iguais.
 * `grade` é a lista na ordem exibida (mais recente primeiro).
 */
export function reordenarGrade(grade: Post[], origemId: string, destinoId: string): MudancaGrade[] {
  const de = grade.findIndex((p) => p.id === origemId);
  const para = grade.findIndex((p) => p.id === destinoId);
  if (de < 0 || para < 0 || de === para || !movelNaGrade(grade[de])) return [];
  const nova = grade.filter((p) => p.id !== origemId);
  nova.splice(para, 0, grade[de]);
  const moveis = nova.filter(movelNaGrade);
  const vagas = moveis.map((p) => p.publicar_em).sort().reverse();
  const n = moveis.length;
  const mudancas: MudancaGrade[] = [];
  moveis.forEach((p, i) => {
    const ordem = n - i;
    if (p.publicar_em !== vagas[i] || p.ordem_manual !== ordem) mudancas.push({ post: p, para: vagas[i], ordem });
  });
  return mudancas;
}

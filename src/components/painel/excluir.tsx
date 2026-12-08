'use client';
import { ArrowRight, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Modal, avisar } from '@/components/ui';
import { supabaseNavegador } from '@/lib/supabase/navegador';
import { mensagemErro } from '@/lib/erros';
import { diaCurto, hora } from '@/lib/datas';
import { FORMATOS, type Post } from '@/lib/tipos';

import { planoPuxar } from '@/lib/fila';

const LS = 'puxar-fila';

export function ExcluirPosts({ ids, posts, reaprovarAoMudarData, aoFechar, aoConcluir }: {
  ids: string[] | null; posts: Post[]; reaprovarAoMudarData: boolean; aoFechar: () => void; aoConcluir: (excluidos: string[]) => void;
}) {
  const [puxar, setPuxar] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!ids) return;
    try { setPuxar(localStorage.getItem(LS) !== 'nao'); } catch { setPuxar(true); }
  }, [ids]);

  const plano = useMemo(() => (ids ? planoPuxar(ids, posts) : []), [ids, posts]);
  if (!ids) return null;
  const aprovadosMexidos = plano.filter((m) => m.post.aprovacao === 'aprovado').length;
  const enviadosMexidos = plano.filter((m) => m.post.aprovacao === 'aguardando').length;

  async function confirmar() {
    if (!ids) return;
    setOcupado(true);
    try { localStorage.setItem(LS, puxar ? 'sim' : 'nao'); } catch {}
    const sb = supabaseNavegador();
    const { error } = await sb.from('posts').update({ excluido_em: new Date().toISOString() }).in('id', ids);
    if (error) { setOcupado(false); return avisar(mensagemErro(error), 'erro'); }
    let falhas = 0;
    if (puxar) {
      // um por vez, cada um conferindo se ninguém mexeu no post enquanto isso
      for (const m of plano) {
        const r = await sb.from('posts').update({ publicar_em: m.para }).eq('id', m.post.id).eq('revisao', m.post.revisao).select('id');
        if (r.error || !r.data?.length) falhas++;
      }
    }
    setOcupado(false);
    if (falhas) avisar(`Excluído, mas ${falhas} post(s) não mudaram de data porque foram editados ao mesmo tempo. Confira o calendário.`, 'erro');
    else avisar(puxar && plano.length ? `Excluído e ${plano.length} post(s) puxados para cobrir o espaço` : 'Movido para a lixeira');
    aoConcluir(ids);
  }

  const n = ids.length;
  return (
    <Modal aberto aoFechar={() => !ocupado && aoFechar()} titulo={n > 1 ? `Excluir ${n} posts?` : 'Excluir este post?'} largura="max-w-md"
      rodape={<div className="flex justify-end gap-2">
        <button className="btn" onClick={aoFechar} disabled={ocupado}>Cancelar</button>
        <button className="btn-perigo" onClick={confirmar} disabled={ocupado}><Trash2 size={15} />{ocupado ? 'Excluindo…' : 'Excluir'}</button>
      </div>}>
      <p className="text-[13.5px] text-texto-2">Vai para a Lixeira e dá para recuperar depois.</p>
      {plano.length > 0 ? (
        <div className="mt-4 space-y-3">
          <div className="grid gap-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-borda p-3 text-[13.5px] has-[:checked]:border-principal has-[:checked]:bg-principal-suave/50">
              <input type="radio" name="fila" className="mt-0.5" checked={puxar} onChange={() => setPuxar(true)} />
              <span><b>Puxar os próximos posts para cobrir o espaço</b><br /><span className="text-texto-2">Cada post seguinte assume a data e o horário do anterior.</span></span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-borda p-3 text-[13.5px] has-[:checked]:border-principal has-[:checked]:bg-principal-suave/50">
              <input type="radio" name="fila" className="mt-0.5" checked={!puxar} onChange={() => setPuxar(false)} />
              <span><b>Manter as datas</b><br /><span className="text-texto-2">O dia do post excluído fica vazio.</span></span>
            </label>
          </div>
          {puxar && (
            <div className="rounded-lg bg-suave p-3 text-[12.5px]">
              <div className="mb-1.5 font-medium">{plano.length} post(s) mudam de data:</div>
              <div className="max-h-44 space-y-1 overflow-y-auto">
                {plano.map((m) => (
                  <div key={m.post.id} className="flex items-center gap-1.5">
                    <span className="w-24 shrink-0">{diaCurto(m.post.publicar_em)} {hora(m.post.publicar_em)}</span>
                    <ArrowRight size={12} className="shrink-0 text-texto-2" />
                    <b className="w-24 shrink-0">{diaCurto(m.para)} {hora(m.para)}</b>
                    <span className="truncate text-texto-2">{m.post.legenda.split('\n')[0] || FORMATOS[m.post.formato]}</span>
                  </div>
                ))}
              </div>
              {aprovadosMexidos > 0 && (
                <p className="mt-2 text-texto-2">
                  {reaprovarAoMudarData
                    ? `Pela regra da agência, ${aprovadosMexidos} post(s) aprovado(s) voltam para rascunho e precisam ser reenviados.`
                    : `${aprovadosMexidos} post(s) aprovado(s) continuam aprovados (mudança de data é ajuste administrativo e fica registrada).`}
                </p>
              )}
              {enviadosMexidos > 0 && <p className="mt-1 text-texto-2">Para quem está com o link aberto, as datas novas aparecem ao recarregar.</p>}
              <p className="mt-1 text-texto-2">Posts já agendados ou publicados não mudam.</p>
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

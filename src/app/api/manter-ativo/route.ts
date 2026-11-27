import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/servidor';

// Chamado 1 vez por dia pela Vercel (vercel.json > crons).
// Uma consulta leve mantém o projeto do Supabase ativo: no plano grátis ele pausa após 7 dias sem uso.
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (segredo && req.headers.get('authorization') !== `Bearer ${segredo}`) {
    return NextResponse.json({ erro: 'nao_autorizado' }, { status: 401 });
  }
  const { error } = await supabaseAdmin().from('agencias').select('id', { head: true, count: 'exact' });
  if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, em: new Date().toISOString() });
}

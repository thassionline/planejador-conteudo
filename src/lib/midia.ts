'use client';
import { useEffect, useState } from 'react';
import { supabaseNavegador } from './supabase/navegador';
import { LIMITES, TIPOS_ACEITOS, type Midia } from './tipos';
import { VARIANTES, caminhoVariante, ehVideo, variantesDe, type UrlDe, type Variante } from './variantes';

// ---------- URLs assinadas (bucket privado) ----------
// A mesma URL é reaproveitada por quase um dia, inclusive ao recarregar a página:
// URL nova a cada visita obriga o navegador a baixar tudo de novo.
const VALIDADE_S = 24 * 3600;
const CHAVE_CACHE = 'urls-midia';
type Guardada = { url: string; ate: number };
const cache = new Map<string, Guardada>();
const pendentes = new Set<string>();
const ausentes = new Set<string>(); // versões leves que ainda não existem no Storage
const semVersao = new Set<string>(); // originais em que não foi possível gerar: usa o próprio original
let restaurado = false;
let ouvintes: (() => void)[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const notificar = () => ouvintes.forEach((f) => f());

function restaurar() {
  if (restaurado || typeof window === 'undefined') return;
  restaurado = true;
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE_CACHE) || '{}') as Record<string, Guardada>;
    Object.entries(g).forEach(([p, v]) => { if (v?.ate > Date.now()) cache.set(p, v); });
  } catch {}
}
function persistir() {
  try {
    const agora = Date.now();
    localStorage.setItem(CHAVE_CACHE, JSON.stringify(Object.fromEntries([...cache].filter(([, v]) => v.ate > agora))));
  } catch {}
}
function guardar(path: string, url: string) {
  cache.set(path, { url, ate: Date.now() + (VALIDADE_S - 3600) * 1000 });
}
/** ao sair da conta, as URLs não podem ficar no aparelho */
export function limparUrls() {
  cache.clear();
  try { localStorage.removeItem(CHAVE_CACHE); } catch {}
}

async function assinarLote() {
  timer = null;
  const paths = [...pendentes];
  pendentes.clear();
  for (let i = 0; i < paths.length; i += 200) {
    const { data } = await supabaseNavegador().storage.from('midias').createSignedUrls(paths.slice(i, i + 200), VALIDADE_S);
    (data || []).forEach((d: { path: string | null; signedUrl: string | null; error?: string | null }) => {
      if (!d.path) return;
      if (d.signedUrl && !d.error) { guardar(d.path, d.signedUrl); ausentes.delete(d.path); }
      else ausentes.add(d.path);
    });
  }
  persistir();
  notificar();
}

/** URL do arquivo ou da versão leve. Se a leve ainda não existe, ela é criada uma única vez, em segundo plano. */
export function urlMidia(path?: string | null, variante?: Variante): string | null {
  if (!path) return null;
  restaurar();
  if (variante) {
    const leve = caminhoVariante(path, variante);
    if (!leve || semVersao.has(path)) return urlMidia(path);
    if (ausentes.has(leve)) { agendarGeracao(path); return null; }
    path = leve;
  }
  const c = cache.get(path);
  if (c && c.ate > Date.now()) return c.url;
  pendentes.add(path);
  if (!timer) timer = setTimeout(assinarLote, 20);
  return null;
}

// ---------- Versões leves ----------
function reduzir(fonte: CanvasImageSource, w: number, h: number, v: Variante): Promise<Blob> {
  const s = Math.min(1, VARIANTES[v].largura / w);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; // PNG transparente vira fundo branco
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(fonte, 0, 0, c.width, c.height);
  return new Promise((r, f) => c.toBlob((b) => (b ? r(b) : f(new Error('Não foi possível reduzir a imagem'))), 'image/jpeg', VARIANTES[v].qualidade));
}

/** quadro inicial do vídeo; pela URL, o navegador baixa só o trecho necessário */
function quadroInicial(src: string): Promise<HTMLVideoElement> {
  return new Promise((r, f) => {
    const v = document.createElement('video');
    const fim = setTimeout(() => falhar(), 20000);
    const falhar = () => { clearTimeout(fim); v.removeAttribute('src'); v.load(); f(new Error('Vídeo não pôde ser lido')); };
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.playsInline = true;
    v.preload = 'metadata';
    v.onloadedmetadata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); };
    v.onseeked = () => { clearTimeout(fim); r(v); };
    v.onerror = falhar;
    v.src = src;
  });
}

async function criarVersoes(path: string, original: Blob | string): Promise<void> {
  const enviar = async (v: Variante, b: Blob) => {
    const { error } = await supabaseNavegador().storage.from('midias').upload(caminhoVariante(path, v)!, b, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    // já existir (outra aba gerou antes) não é problema
    if (error && !/exist|duplicate/i.test(error.message)) throw error;
  };
  if (ehVideo(path)) {
    const src = typeof original === 'string' ? original : URL.createObjectURL(original);
    try {
      const v = await quadroInicial(src);
      const mini = await reduzir(v, v.videoWidth, v.videoHeight, 'mini');
      v.removeAttribute('src');
      v.load(); // interrompe o download do resto do vídeo
      await enviar('mini', mini);
    } finally {
      if (typeof original !== 'string') URL.revokeObjectURL(src);
    }
    return;
  }
  let blob = original;
  if (typeof blob === 'string') {
    const resp = await fetch(blob);
    if (!resp.ok) throw new Error(`Falha ao ler a imagem (${resp.status})`);
    blob = await resp.blob();
  }
  const img = await createImageBitmap(blob);
  try {
    for (const v of ['media', 'mini'] as Variante[]) if (caminhoVariante(path, v)) await enviar(v, await reduzir(img, img.width, img.height, v));
  } finally {
    img.close();
  }
}

const fila: string[] = [];
const vistos = new Set<string>();
let ativos = 0;
function agendarGeracao(path: string) {
  if (vistos.has(path)) return;
  vistos.add(path); // uma tentativa por sessão
  fila.push(path);
  setTimeout(processarFila, 0);
}
function processarFila() {
  while (ativos < 2 && fila.length) {
    const path = fila.shift()!;
    ativos++;
    (async () => {
      try {
        const url = await urlGarantida(path);
        if (!url) throw new Error('sem URL');
        await criarVersoes(path, url);
        variantesDe(path).forEach((p) => { ausentes.delete(p); pendentes.add(p); });
        await assinarLote();
        if (variantesDe(path).some((p) => ausentes.has(p))) throw new Error('versão leve não ficou disponível');
      } catch {
        semVersao.add(path);
        notificar();
      } finally {
        ativos--;
        processarFila();
      }
    })();
  }
}

/** devolve uma função urlDe(path) e re-renderiza quando novas URLs chegam */
export function useUrls(): UrlDe {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    ouvintes.push(f);
    return () => {
      ouvintes = ouvintes.filter((x) => x !== f);
    };
  }, []);
  return urlMidia;
}

// ---------- Validação e envio ----------
export function validarArquivo(f: File): string | null {
  const tipo = f.type || tipoPorExtensao(f.name);
  if (!TIPOS_ACEITOS.includes(tipo)) return `${f.name}: formato não aceito. Use JPG, PNG, WEBP, GIF, MP4, WEBM ou MOV.`;
  if (f.size > LIMITES.arquivoMb * 1024 * 1024) return `${f.name}: acima de ${LIMITES.arquivoMb} MB.`;
  if (f.size === 0) return `${f.name}: arquivo vazio.`;
  return null;
}
function tipoPorExtensao(n: string) {
  const e = n.split('.').pop()?.toLowerCase() || '';
  return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' } as Record<string, string>)[e] || '';
}

export async function dimensoes(f: Blob, video: boolean): Promise<{ largura?: number; altura?: number }> {
  const url = URL.createObjectURL(f);
  try {
    if (video) {
      return await new Promise((r) => {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.onloadedmetadata = () => r({ largura: v.videoWidth, altura: v.videoHeight });
        v.onerror = () => r({});
        v.src = url;
      });
    }
    return await new Promise((r) => {
      const i = new Image();
      i.onload = () => r({ largura: i.naturalWidth, altura: i.naturalHeight });
      i.onerror = () => r({});
      i.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

/** envia ao Storage com progresso (XHR na API REST do Supabase) */
export async function enviarArquivo(
  f: Blob,
  nome: string,
  agenciaId: string,
  clienteId: string,
  aoProgredir?: (p: number) => void,
  registrarNaBiblioteca = true,
): Promise<{ midia: Midia; tamanho: number; mime: string }> {
  const sb = supabaseNavegador();
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('JWT ausente: entre de novo');
  const mime = f.type || tipoPorExtensao(nome);
  const video = mime.startsWith('video');
  const ext = (nome.split('.').pop() || (video ? 'mp4' : 'jpg')).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
  const path = `${agenciaId}/${clienteId}/${crypto.randomUUID()}.${ext}`;
  const dim = await dimensoes(f, video);
  await new Promise<void>((ok, falha) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/midias/${path}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => e.lengthComputable && aoProgredir?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? ok() : falha(new Error(`Falha no envio (${xhr.status}): ${xhr.responseText.slice(0, 120)}`)));
    xhr.onerror = () => falha(new Error('Failed to fetch'));
    // mesmo formato da biblioteca oficial. O nome é único e nunca muda: o navegador pode guardar por um ano
    const corpo = new FormData();
    corpo.append('cacheControl', '31536000');
    corpo.append('', f.type ? f : new Blob([f], { type: mime }), path.split('/').pop());
    xhr.send(corpo);
  });
  // gera as versões leves a partir do arquivo local, sem baixar nada; se falhar, a prévia tenta de novo depois
  await criarVersoes(path, f).catch(() => {});
  if (registrarNaBiblioteca) await sb.from('biblioteca').insert({
    agencia_id: agenciaId,
    cliente_id: clienteId,
    path,
    nome: nome.slice(0, 120),
    tipo: video ? 'video' : 'imagem',
    mime,
    tamanho: f.size,
    largura: dim.largura ?? null,
    altura: dim.altura ?? null,
  });
  return { midia: { path, tipo: video ? 'video' : 'imagem', ...dim }, tamanho: f.size, mime };
}

/** captura o quadro atual de um vídeo como JPEG (capa do Reel) */
export async function capturarQuadro(v: HTMLVideoElement): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext('2d')!.drawImage(v, 0, 0);
  return await new Promise((r, f) => c.toBlob((b) => (b ? r(b) : f(new Error('Não foi possível capturar o quadro'))), 'image/jpeg', 0.9));
}

export function formatarTamanho(b: number) {
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/** garante a URL assinada; com variante, cai para o original quando a versão leve não existe */
export async function urlGarantida(path?: string | null, variante?: Variante): Promise<string | null> {
  if (!path) return null;
  restaurar();
  const alvo = variante ? caminhoVariante(path, variante) : path;
  if (!alvo) return urlGarantida(path);
  const c = cache.get(alvo);
  if (c && c.ate > Date.now()) return c.url;
  const { data } = await supabaseNavegador().storage.from('midias').createSignedUrl(alvo, VALIDADE_S);
  if (data?.signedUrl) { guardar(alvo, data.signedUrl); persistir(); return data.signedUrl; }
  return variante ? urlGarantida(path) : null;
}
/** exportações desenham em tamanho pequeno: a mini basta */
export const urlParaExportar = (path?: string | null) => urlGarantida(path, 'mini');

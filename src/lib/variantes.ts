// Versões leves de cada arquivo, guardadas ao lado do original no Storage.
// Existem para economizar tráfego: a grade usa a mini, a leitura usa a média e o original só abre quando preciso.
export type Variante = 'mini' | 'media';
export type UrlDe = (path?: string | null, variante?: Variante) => string | null;

export const VARIANTES: Record<Variante, { sufixo: string; largura: number; qualidade: number }> = {
  mini: { sufixo: '.mini.jpg', largura: 480, qualidade: 0.76 },
  media: { sufixo: '.media.jpg', largura: 1080, qualidade: 0.86 },
};

const ehGif = (path: string) => /\.gif$/i.test(path);
export const ehVideo = (path: string) => /\.(mp4|webm|mov)$/i.test(path);

/** caminho da versão leve; null quando ela não se aplica (vídeo e GIF não têm média) */
export function caminhoVariante(path: string, v: Variante): string | null {
  if (v === 'media' && (ehGif(path) || ehVideo(path))) return null;
  return path + VARIANTES[v].sufixo;
}
export function variantesDe(path: string): string[] {
  return (['mini', 'media'] as Variante[]).map((v) => caminhoVariante(path, v)).filter((x): x is string => !!x);
}
/** a URL aponta para uma versão leve (sempre imagem, mesmo quando o original é vídeo)? */
export function urlEhVariante(url: string): boolean {
  return /\.(mini|media)\.jpg(\?|$)/.test(url);
}

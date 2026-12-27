import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caminhoVariante, urlEhVariante, variantesDe } from '../src/lib/variantes.ts';

test('imagem tem mini e média; vídeo e GIF só mini', () => {
  assert.deepEqual(variantesDe('a/c/x.png'), ['a/c/x.png.mini.jpg', 'a/c/x.png.media.jpg']);
  assert.deepEqual(variantesDe('a/c/x.mp4'), ['a/c/x.mp4.mini.jpg']);
  assert.equal(caminhoVariante('a/c/x.gif', 'media'), null);
});
test('reconhece a URL de versão leve e não confunde com o original', () => {
  assert.equal(urlEhVariante('https://s/a/x.mp4.mini.jpg?token=1'), true);
  assert.equal(urlEhVariante('https://s/a/x.mp4?token=1'), false);
  assert.equal(urlEhVariante('https://s/a/x.jpg?token=1'), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapaBrasil, UFS, escalaQuantis, escalaLinear, escapar, PALETA_PADRAO } from '../src/index.js';

const silencioso = () => {};

test('UFS tem as 27 unidades com sigla, nome e região', () => {
  assert.equal(UFS.length, 27);
  const siglas = UFS.map((u) => u.sigla);
  assert.equal(new Set(siglas).size, 27);
  assert.ok(siglas.includes('PE') && siglas.includes('DF'));
  const pe = UFS.find((u) => u.sigla === 'PE');
  assert.equal(pe.nome, 'Pernambuco');
  assert.equal(pe.regiao, 'Nordeste');
  assert.deepEqual(
    [...new Set(UFS.map((u) => u.regiao))].sort(),
    ['Centro-Oeste', 'Nordeste', 'Norte', 'Sudeste', 'Sul'],
  );
});

test('gera SVG bem formado com 27 paths data-uf', () => {
  const svg = mapaBrasil({ valores: { PE: 10, SP: 30 }, avisar: silencioso });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<\/svg>$/);
  const paths = svg.match(/<path data-uf="[A-Z]{2}"/g);
  assert.equal(paths.length, 27);
  // Cada <path> abre e fecha.
  assert.equal((svg.match(/<path /g) || []).length, (svg.match(/<\/path>/g) || []).length);
  // Toda tag <g> fecha.
  assert.equal((svg.match(/<g[ >]/g) || []).length, (svg.match(/<\/g>/g) || []).length);
  // Atributos d só com comandos M, L, Z e números.
  for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) assert.match(d, /^[MLZ0-9. ]+$/);
});

test('é acessível: role="img", <title>, <desc> e <title> por estado', () => {
  const svg = mapaBrasil({ valores: { PE: 1234567.5 }, titulo: 'Clientes', avisar: silencioso });
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-labelledby="mapa-br-t mapa-br-d"/);
  assert.match(svg, /<title id="mapa-br-t">Clientes<\/title>/);
  assert.match(svg, /<desc id="mapa-br-d">[^<]*Pernambuco[^<]*<\/desc>/);
  assert.match(svg, /<title>Pernambuco: 1\.234\.567,5<\/title>/);
  assert.match(svg, /<title>São Paulo: sem dados<\/title>/);
});

test('aceita siglas em minúsculas e com espaços', () => {
  const svg = mapaBrasil({ valores: { pe: 5, ' sp ': 9 }, avisar: silencioso });
  assert.match(svg, /<title>Pernambuco: 5<\/title>/);
  assert.match(svg, /<title>São Paulo: 9<\/title>/);
});

test('avisa sobre siglas desconhecidas sem quebrar', () => {
  const avisos = [];
  const svg = mapaBrasil({ valores: { PE: 1, XX: 2, gb: 3 }, avisar: (m) => avisos.push(m) });
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /XX/);
  assert.match(avisos[0], /gb/);
  assert.equal(svg.match(/<path data-uf=/g).length, 27);
  assert.doesNotMatch(svg, /data-uf="XX"/);
});

test('valores não numéricos viram "sem dados" com aviso', () => {
  const avisos = [];
  const svg = mapaBrasil({ valores: { PE: 'dez', SP: NaN, RJ: 4 }, avisar: (m) => avisos.push(m) });
  assert.equal(avisos.length, 2);
  assert.match(svg, /<title>Pernambuco: sem dados<\/title>/);
});

test('usa a cor semDados e as cores da escala', () => {
  const cores = ['#111111', '#222222'];
  const svg = mapaBrasil({ valores: { AC: 1, BA: 100 }, cores, semDados: '#abcdef', avisar: silencioso });
  assert.match(svg, /data-uf="AC" fill="#111111"/);
  assert.match(svg, /data-uf="BA" fill="#222222"/);
  assert.match(svg, /data-uf="SP" fill="#abcdef"/);
});

test('aceita função de escala própria', () => {
  const escala = (v) => (v > 50 ? 'red' : 'blue');
  const svg = mapaBrasil({ valores: { MG: 80, GO: 10 }, cores: escala, avisar: silencioso });
  assert.match(svg, /data-uf="MG" fill="red"/);
  assert.match(svg, /data-uf="GO" fill="blue"/);
});

test('escalaQuantis divide em faixas e cobre mínimo e máximo', () => {
  const valores = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const e = escalaQuantis(valores, ['a', 'b', 'c', 'd', 'e']);
  assert.equal(e.faixas.length, 5);
  assert.equal(e.faixas[0].min, 1);
  assert.equal(e.faixas[4].max, 10);
  assert.equal(e(1), 'a');
  assert.equal(e(10), 'e');
  assert.equal(e(NaN), null);
  // Contagem aproximadamente igual por cor.
  const contagem = {};
  for (const v of valores) contagem[e(v)] = (contagem[e(v)] || 0) + 1;
  assert.deepEqual(Object.values(contagem), [2, 2, 2, 2, 2]);
});

test('escalaLinear usa intervalos iguais', () => {
  const e = escalaLinear([0, 100], ['a', 'b', 'c', 'd']);
  assert.deepEqual(
    e.faixas.map((f) => [f.min, f.max]),
    [[0, 25], [25, 50], [50, 75], [75, 100]],
  );
  assert.equal(e(24.9), 'a');
  assert.equal(e(25), 'b');
  assert.equal(e(100), 'd');
});

test('escalas aceitam objeto de valores e paleta padrão', () => {
  const e = escalaLinear({ PE: 1, SP: 9 });
  assert.equal(e.faixas.length, PALETA_PADRAO.length);
  assert.throws(() => escalaQuantis([1, 2], []), TypeError);
});

test('legenda mostra faixas formatadas em pt-BR e "Sem dados"', () => {
  const svg = mapaBrasil({
    valores: { PE: 1500.25, SP: 3000000, RJ: 20000 },
    cores: escalaLinear([0, 3000000], ['#a', '#b', '#c']),
    avisar: silencioso,
  });
  assert.match(svg, /class="legenda"/);
  assert.match(svg, />0 a 1\.000\.000</);
  assert.match(svg, />2\.000\.000 a 3\.000\.000</);
  assert.match(svg, />Sem dados</);
});

test('legenda usa a função formatar', () => {
  const svg = mapaBrasil({
    valores: Object.fromEntries(UFS.map((u, i) => [u.sigla, i])),
    formatar: (v) => `${v} un.`,
    cores: ['#1', '#2'],
    avisar: silencioso,
  });
  assert.match(svg, />0 un\. a 13 un\.</);
  assert.doesNotMatch(svg, /Sem dados/);
});

test('legenda: false remove a legenda', () => {
  const svg = mapaBrasil({ valores: { PE: 1 }, legenda: false, avisar: silencioso });
  assert.doesNotMatch(svg, /class="legenda"/);
});

test('escapa texto no <title>, <desc> e na legenda', () => {
  const titulo = 'Vendas <2026> & "metas" \'Q1\'';
  const svg = mapaBrasil({
    valores: { PE: 1, SP: 2 },
    titulo,
    formatar: (v) => `<b>${v}</b>`,
    avisar: silencioso,
  });
  assert.ok(svg.includes('<title id="mapa-br-t">Vendas &lt;2026&gt; &amp; &quot;metas&quot; &#39;Q1&#39;</title>'));
  assert.ok(svg.includes('<title>Pernambuco: &lt;b&gt;1&lt;/b&gt;</title>'));
  assert.doesNotMatch(svg, /<b>/);
  assert.equal(escapar('a&b'), 'a&amp;b');
});

test('largura define width e altura proporcional', () => {
  const svg = mapaBrasil({ largura: 300, avisar: silencioso });
  const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/);
  assert.equal(w, '300');
  const [, vw, vh] = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert.equal(Number(h), Math.round((300 * vh) / vw));
});

test('sem valores: todos com semDados e sem erro', () => {
  const svg = mapaBrasil({ avisar: silencioso });
  assert.equal(svg.match(/fill="#ddd"/g).length >= 27, true);
});

test('saída é determinística', () => {
  const o = { valores: { PE: 1, BA: 3 }, titulo: 'X', avisar: silencioso };
  assert.equal(mapaBrasil(o), mapaBrasil(o));
});

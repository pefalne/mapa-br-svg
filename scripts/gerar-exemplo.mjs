#!/usr/bin/env node
// Baixa a população residente estimada por UF (IBGE, agregado 6579, variável 9324,
// último período disponível) e gera:
//   exemplos/populacao.js  (dados usados no exemplo)
//   exemplos/exemplo.svg   (mapa renderizado)
//
// Uso:
//   node scripts/gerar-exemplo.mjs            # baixa os dados do IBGE
//   node scripts/gerar-exemplo.mjs --offline  # usa exemplos/populacao.js já salvo

import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { UFS, mapaBrasil } from '../src/index.js';

const URL_POP =
  'https://servicodados.ibge.gov.br/api/v3/agregados/6579/periodos/-1/variaveis/9324?localidades=N3[all]';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arqDados = path.join(raiz, 'exemplos', 'populacao.js');

let ano;
let populacao;

if (process.argv.includes('--offline')) {
  ({ ano, populacao } = await import(pathToFileURL(arqDados).href));
} else {
  const resp = await fetch(URL_POP);
  if (!resp.ok) throw new Error(`Falha ao baixar ${URL_POP}: HTTP ${resp.status}`);
  const json = await resp.json();
  const series = json[0].resultados[0].series;
  const porCodigo = new Map(UFS.map((u) => [String(u.codigo), u.sigla]));
  populacao = {};
  for (const s of series) {
    const [periodo, valor] = Object.entries(s.serie)[0];
    ano = periodo;
    populacao[porCodigo.get(s.localidade.id)] = Number(valor);
  }
  const conteudo =
    `// Gerado por scripts/gerar-exemplo.mjs.\n` +
    `// Fonte: IBGE, Estimativas da População (agregado 6579, variável 9324), ${ano}.\n` +
    `// ${URL_POP}\n` +
    `export const ano = ${JSON.stringify(ano)};\n` +
    `export const populacao = ${JSON.stringify(populacao, null, 2)};\n`;
  await writeFile(arqDados, conteudo, 'utf8');
}

const milhoes = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const svg = mapaBrasil({
  valores: populacao,
  titulo: `População estimada por UF (IBGE, ${ano})`,
  formatar: (v) => `${milhoes.format(v / 1e6)} mi`,
  largura: 640,
});
await writeFile(path.join(raiz, 'exemplos', 'exemplo.svg'), svg + '\n', 'utf8');
console.log(`exemplos/exemplo.svg gerado com população de ${Object.keys(populacao).length} UFs (${ano}).`);

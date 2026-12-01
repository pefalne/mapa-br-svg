#!/usr/bin/env node
// Gera src/dados-uf.js a partir das APIs públicas do IBGE.
//
// Uso:
//   node scripts/gerar-dados.mjs
//   node scripts/gerar-dados.mjs --malha caminho/malha.json --estados caminho/estados.json
//
// Fontes (IBGE, Serviço de Dados):
//   Malha das UFs:  https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=UF
//   Nomes e siglas: https://servicodados.ibge.gov.br/api/v1/localidades/estados
//
// O que o script faz:
//   1. Baixa a malha GeoJSON (qualidade "mínima", já simplificada pelo IBGE).
//   2. Projeta em equirretangular com correção de latitude (cos da latitude central).
//   3. Arredonda para 1 casa decimal num viewBox de 1000 de largura e remove
//      pontos repetidos e colineares. Não aplica outra simplificação para não
//      abrir frestas entre estados vizinhos.
//   4. Escreve src/dados-uf.js (módulo ESM sem dependências).

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const URL_MALHA =
  'https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=UF';
const URL_ESTADOS = 'https://servicodados.ibge.gov.br/api/v1/localidades/estados';

const LARGURA = 1000;
const MARGEM = 10;

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destino = path.join(raiz, 'src', 'dados-uf.js');

function argumento(nome) {
  const i = process.argv.indexOf(nome);
  return i > -1 ? process.argv[i + 1] : null;
}

async function carregar(url, arquivoLocal) {
  if (arquivoLocal) return JSON.parse(await readFile(arquivoLocal, 'utf8'));
  const resp = await fetch(url, { headers: { accept: 'application/json' } });
  if (!resp.ok) throw new Error(`Falha ao baixar ${url}: HTTP ${resp.status}`);
  return resp.json();
}

const malha = await carregar(URL_MALHA, argumento('--malha'));
const estados = await carregar(URL_ESTADOS, argumento('--estados'));

if (malha.type !== 'FeatureCollection' || malha.features.length !== 27) {
  throw new Error(`Malha inesperada: esperava 27 UFs, recebi ${malha.features?.length}`);
}

// Anéis de cada UF (lista de polígonos; cada polígono é uma lista de anéis).
function poligonos(geometria) {
  if (geometria.type === 'Polygon') return [geometria.coordinates];
  if (geometria.type === 'MultiPolygon') return geometria.coordinates;
  throw new Error(`Geometria não suportada: ${geometria.type}`);
}

// Limites geográficos.
let [lonMin, latMin, lonMax, latMax] = [Infinity, Infinity, -Infinity, -Infinity];
for (const f of malha.features) {
  for (const pol of poligonos(f.geometry)) {
    for (const anel of pol) {
      for (const [lon, lat] of anel) {
        lonMin = Math.min(lonMin, lon);
        lonMax = Math.max(lonMax, lon);
        latMin = Math.min(latMin, lat);
        latMax = Math.max(latMax, lat);
      }
    }
  }
}

// Equirretangular com correção pela latitude central.
const fatorLon = Math.cos((((latMin + latMax) / 2) * Math.PI) / 180);
const escala = (LARGURA - 2 * MARGEM) / ((lonMax - lonMin) * fatorLon);
const ALTURA = Math.ceil((latMax - latMin) * escala + 2 * MARGEM);

const r1 = (n) => Math.round(n * 10) / 10;
const projetar = ([lon, lat]) => [
  r1(MARGEM + (lon - lonMin) * fatorLon * escala),
  r1(MARGEM + (latMax - lat) * escala),
];

function limparAnel(anel) {
  const pts = [];
  for (const p of anel.map(projetar)) {
    const u = pts[pts.length - 1];
    if (!u || u[0] !== p[0] || u[1] !== p[1]) pts.push(p);
  }
  // Fecha implicitamente com "Z": remove o último se igual ao primeiro.
  if (pts.length > 1) {
    const [a, b] = [pts[0], pts[pts.length - 1]];
    if (a[0] === b[0] && a[1] === b[1]) pts.pop();
  }
  // Remove pontos exatamente colineares.
  const saida = [];
  for (let i = 0; i < pts.length; i++) {
    const a = saida[saida.length - 1] ?? pts[pts.length - 1];
    const b = pts[i];
    const c = pts[(i + 1) % pts.length];
    const cruz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (cruz !== 0 || pts.length <= 3) saida.push(b);
  }
  return saida;
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function caminho(geometria) {
  let d = '';
  for (const pol of poligonos(geometria)) {
    for (const anel of pol) {
      const pts = limparAnel(anel);
      if (pts.length < 3) continue;
      d += 'M' + pts.map((p) => `${fmt(p[0])} ${fmt(p[1])}`).join('L') + 'Z';
    }
  }
  return d;
}

const porCodigo = new Map(estados.map((e) => [String(e.id), e]));

const ufs = malha.features
  .map((f) => {
    const codigo = String(f.properties.codarea);
    const e = porCodigo.get(codigo);
    if (!e) throw new Error(`UF sem nome no IBGE: código ${codigo}`);
    return {
      codigo: Number(codigo),
      sigla: e.sigla,
      nome: e.nome,
      regiao: e.regiao.nome,
      d: caminho(f.geometry),
    };
  })
  .sort((a, b) => a.codigo - b.codigo); // DF (53) por último, desenhado sobre GO.

const cabecalho = `// ARQUIVO GERADO por scripts/gerar-dados.mjs. Não edite à mão.
// Fonte: IBGE, malha territorial das UFs (API de Malhas v3, qualidade mínima)
// e lista de UFs (API de Localidades v1). Gerado em ${new Date().toISOString().slice(0, 10)}.
// Projeção equirretangular com correção de latitude; viewBox 0 0 ${LARGURA} ${ALTURA}.
`;

const corpo =
  `export const LARGURA_BASE = ${LARGURA};\n` +
  `export const ALTURA_BASE = ${ALTURA};\n\n` +
  `export const DADOS_UF = [\n` +
  ufs
    .map(
      (u) =>
        `  { codigo: ${u.codigo}, sigla: ${JSON.stringify(u.sigla)}, nome: ${JSON.stringify(u.nome)}, regiao: ${JSON.stringify(u.regiao)},\n    d: ${JSON.stringify(u.d)} },`,
    )
    .join('\n') +
  `\n];\n`;

await writeFile(destino, cabecalho + corpo, 'utf8');
const kb = (Buffer.byteLength(cabecalho + corpo) / 1024).toFixed(1);
console.log(`src/dados-uf.js gerado: ${ufs.length} UFs, ${kb} KB, viewBox ${LARGURA}x${ALTURA}`);

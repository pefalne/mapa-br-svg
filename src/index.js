// mapa-br-svg: mapa coroplético do Brasil por UF, gerado como string SVG.
// Sem dependências em runtime. Dados geográficos: IBGE (ver README).

import { DADOS_UF, LARGURA_BASE, ALTURA_BASE } from './dados-uf.js';

/** Paleta sequencial padrão (5 classes, azul). */
export const PALETA_PADRAO = ['#d6e6f4', '#9ecae1', '#6baed6', '#3182bd', '#08519c'];

/** Lista das 27 UFs: { sigla, nome, regiao, codigo }. */
export const UFS = Object.freeze(
  DADOS_UF.map(({ sigla, nome, regiao, codigo }) => Object.freeze({ sigla, nome, regiao, codigo })),
);

const SIGLAS = new Set(UFS.map((u) => u.sigla));

const formatoPadrao = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** Escapa texto para uso dentro de elementos e atributos SVG/XML. */
export function escapar(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function numeros(valores) {
  const lista = Array.isArray(valores) ? valores : Object.values(valores ?? {});
  return lista.filter((v) => typeof v === 'number' && Number.isFinite(v));
}

function validarCores(cores) {
  if (!Array.isArray(cores) || cores.length === 0) {
    throw new TypeError('cores deve ser uma lista com pelo menos uma cor');
  }
}

// Monta a função de escala a partir dos limites internos (cortes).
function montarEscala(cortes, cores, min, max) {
  const faixas = cores.map((cor, i) => ({
    min: i === 0 ? min : cortes[i - 1],
    max: i === cores.length - 1 ? max : cortes[i],
    cor,
  }));
  const escala = (v) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    let i = 0;
    while (i < cortes.length && v >= cortes[i]) i++;
    return cores[i];
  };
  escala.faixas = faixas;
  return escala;
}

/**
 * Escala por quantis: cada cor recebe aproximadamente a mesma quantidade de UFs.
 * @param {number[]|Record<string, number>} valores
 * @param {string[]} [cores]
 * @returns {((v:number)=>string|null) & {faixas: {min:number,max:number,cor:string}[]}}
 */
export function escalaQuantis(valores, cores = PALETA_PADRAO) {
  validarCores(cores);
  const ordenados = numeros(valores).sort((a, b) => a - b);
  if (ordenados.length === 0) return montarEscala([], [cores[0]], NaN, NaN);
  const n = cores.length;
  const quantil = (p) => {
    const pos = (ordenados.length - 1) * p;
    const base = Math.floor(pos);
    const resto = pos - base;
    const prox = ordenados[base + 1] ?? ordenados[base];
    return ordenados[base] + resto * (prox - ordenados[base]);
  };
  const cortes = [];
  for (let i = 1; i < n; i++) cortes.push(quantil(i / n));
  return montarEscala(cortes, cores, ordenados[0], ordenados[ordenados.length - 1]);
}

/**
 * Escala linear em intervalos iguais entre o mínimo e o máximo.
 * @param {number[]|Record<string, number>} valores Valores (ou [min, max]).
 * @param {string[]} [cores]
 */
export function escalaLinear(valores, cores = PALETA_PADRAO) {
  validarCores(cores);
  const lista = numeros(valores);
  if (lista.length === 0) return montarEscala([], [cores[0]], NaN, NaN);
  const min = Math.min(...lista);
  const max = Math.max(...lista);
  const passo = (max - min) / cores.length;
  const cortes = [];
  for (let i = 1; i < cores.length; i++) cortes.push(min + passo * i);
  return montarEscala(cortes, cores, min, max);
}

/**
 * Gera o mapa do Brasil por UF como string SVG.
 *
 * @param {object} opcoes
 * @param {Record<string, number>} opcoes.valores Valores por sigla da UF (maiúsculas ou minúsculas).
 * @param {string[]|Function} [opcoes.cores] Lista de cores (vira escala por quantis) ou função de escala.
 * @param {string} [opcoes.titulo] Título visível e acessível.
 * @param {string} [opcoes.descricao] Texto do <desc>; se omitido, é gerado um resumo.
 * @param {boolean} [opcoes.legenda=true] Mostrar legenda (exige escala com .faixas).
 * @param {(v:number)=>string} [opcoes.formatar] Formatação dos valores (padrão: número pt-BR).
 * @param {number} [opcoes.largura=600] Largura do SVG em pixels; altura proporcional.
 * @param {string} [opcoes.semDados='#ddd'] Cor das UFs sem valor.
 * @param {string} [opcoes.corBorda='#fff'] Cor das divisas.
 * @param {string} [opcoes.id='mapa-br'] Prefixo dos ids internos (use valores diferentes se houver vários mapas na mesma página).
 * @param {(msg:string)=>void} [opcoes.avisar=console.warn] Recebe avisos (siglas desconhecidas etc.).
 * @returns {string}
 */
export function mapaBrasil(opcoes = {}) {
  const {
    valores = {},
    cores = PALETA_PADRAO,
    titulo,
    descricao,
    legenda = true,
    formatar = (v) => formatoPadrao.format(v),
    largura = 600,
    semDados = '#ddd',
    corBorda = '#fff',
    avisar = (msg) => console.warn(msg),
  } = opcoes;

  // Normaliza siglas e separa as desconhecidas.
  const porUF = {};
  const desconhecidas = [];
  for (const [chave, valor] of Object.entries(valores ?? {})) {
    const sigla = String(chave).trim().toUpperCase();
    if (!SIGLAS.has(sigla)) {
      desconhecidas.push(chave);
      continue;
    }
    if (typeof valor !== 'number' || !Number.isFinite(valor)) {
      if (valor != null) avisar(`mapa-br-svg: valor inválido para ${sigla} (${String(valor)}); UF tratada como sem dados.`);
      continue;
    }
    porUF[sigla] = valor;
  }
  if (desconhecidas.length) {
    avisar(`mapa-br-svg: sigla(s) desconhecida(s) ignorada(s): ${desconhecidas.join(', ')}`);
  }

  const escala = typeof cores === 'function' ? cores : escalaQuantis(porUF, cores);
  const fmt = (v) => escapar(formatar(v));

  const temTitulo = titulo != null && String(titulo) !== '';
  const topo = temTitulo ? 50 : 0;
  const larguraVB = LARGURA_BASE;
  const alturaVB = ALTURA_BASE + topo;
  const altura = Math.round((largura * alturaVB) / larguraVB);

  // Descrição acessível.
  const comValor = Object.entries(porUF).sort((a, b) => b[1] - a[1]);
  const nomeDe = (s) => UFS.find((u) => u.sigla === s).nome;
  let desc = descricao;
  if (desc == null) {
    desc = 'Mapa coroplético do Brasil por unidade da federação.';
    if (comValor.length) {
      const [maior, menor] = [comValor[0], comValor[comValor.length - 1]];
      desc += ` Maior valor: ${nomeDe(maior[0])} (${formatar(maior[1])}). Menor valor: ${nomeDe(menor[0])} (${formatar(menor[1])}).`;
    }
    const faltam = 27 - comValor.length;
    if (faltam) desc += ` ${faltam} UF(s) sem dados.`;
  }

  const id = escapar(String(opcoes.id ?? 'mapa-br'));
  const partes = [];
  partes.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${larguraVB} ${alturaVB}" role="img" aria-labelledby="${id}-t ${id}-d" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">`,
    `<title id="${id}-t">${escapar(temTitulo ? titulo : 'Mapa do Brasil por UF')}</title>`,
    `<desc id="${id}-d">${escapar(desc)}</desc>`,
  );
  if (temTitulo) {
    partes.push(`<text x="20" y="36" font-size="28" font-weight="600" fill="#222">${escapar(titulo)}</text>`);
  }

  partes.push(`<g transform="translate(0 ${topo})" stroke="${escapar(corBorda)}" stroke-width="1" stroke-linejoin="round">`);
  for (const uf of DADOS_UF) {
    const v = porUF[uf.sigla];
    const tem = v !== undefined;
    const cor = (tem && escala(v)) || semDados;
    const rotulo = `${uf.nome}: ${tem ? formatar(v) : 'sem dados'}`;
    partes.push(
      `<path data-uf="${uf.sigla}" fill="${escapar(cor)}" fill-rule="evenodd" d="${uf.d}"><title>${escapar(rotulo)}</title></path>`,
    );
  }
  partes.push('</g>');

  // Legenda no canto inferior esquerdo (área livre do oceano/vizinhos).
  const faixas = Array.isArray(escala.faixas) ? escala.faixas.filter((f) => Number.isFinite(f.min)) : [];
  const algumaSemDados = comValor.length < 27;
  if (legenda && (faixas.length || algumaSemDados)) {
    const linhas = faixas.length + (algumaSemDados ? 1 : 0);
    const alturaLinha = 34;
    const y0 = alturaVB - 20 - linhas * alturaLinha;
    partes.push(`<g class="legenda" font-size="20" fill="#333" transform="translate(24 ${y0})">`);
    faixas.forEach((f, i) => {
      const y = i * alturaLinha;
      const texto = f.min === f.max ? fmt(f.min) : `${fmt(f.min)} a ${fmt(f.max)}`;
      partes.push(
        `<rect x="0" y="${y}" width="28" height="24" rx="3" fill="${escapar(f.cor)}" stroke="#999" stroke-width="0.5"/>`,
        `<text x="40" y="${y + 19}">${texto}</text>`,
      );
    });
    if (algumaSemDados) {
      const y = faixas.length * alturaLinha;
      partes.push(
        `<rect x="0" y="${y}" width="28" height="24" rx="3" fill="${escapar(semDados)}" stroke="#999" stroke-width="0.5"/>`,
        `<text x="40" y="${y + 19}">Sem dados</text>`,
      );
    }
    partes.push('</g>');
  }

  partes.push('</svg>');
  return partes.join('\n');
}

export default mapaBrasil;

# mapa-br-svg

[![CI](https://img.shields.io/github/actions/workflow/status/pefalne/mapa-br-svg/ci.yml?branch=main&label=CI)](https://github.com/pefalne/mapa-br-svg/actions/workflows/ci.yml) [![CodeQL](https://img.shields.io/github/actions/workflow/status/pefalne/mapa-br-svg/codeql.yml?branch=main&label=CodeQL)](https://github.com/pefalne/mapa-br-svg/actions/workflows/codeql.yml)

Mapa coroplético do Brasil por UF, gerado como **string SVG**. Feito para dashboards, relatórios e páginas estáticas.

- Sem dependências em runtime, ESM puro (Node 18+ e navegador).
- Sem chave de API: a malha das 27 UFs já vem no pacote (cerca de 58 KB).
- Malha oficial do IBGE, projetada e pronta para desenhar.
- SVG acessível: `role="img"`, `<title>`, `<desc>` e um `<title>` por estado com nome e valor.
- Legenda com faixas formatadas em pt-BR.

![Mapa do Brasil com a população estimada por UF em 2026, em tons de azul](docs/exemplo.png)

## Instalação

O pacote é publicado no GitHub Packages. Crie um `.npmrc` no seu projeto:

```
@pefalne:registry=https://npm.pkg.github.com
```

e instale:

```bash
npm install @pefalne/mapa-br-svg
```

Como não há dependências, também dá para copiar a pasta `src/` para o seu projeto.

## Uso

```js
import { mapaBrasil } from '@pefalne/mapa-br-svg';

const svg = mapaBrasil({
  valores: { PE: 10, SP: 30, rj: 22, BA: 15 }, // maiúsculas ou minúsculas
  titulo: 'Clientes por estado',
});

document.querySelector('#mapa').innerHTML = svg; // navegador
// ou: fs.writeFileSync('mapa.svg', svg);       // Node
```

UFs sem valor ficam na cor `semDados` e aparecem como "Sem dados" na legenda.

### Opções de `mapaBrasil`

| Opção | Tipo | Padrão | O que faz |
|---|---|---|---|
| `valores` | `{ [sigla]: number }` | `{}` | Valor por UF. Siglas desconhecidas geram aviso e são ignoradas. |
| `cores` | `string[]` ou função | 5 tons de azul | Lista de cores (vira escala por quantis) ou uma escala pronta. |
| `titulo` | `string` | nenhum | Título visível e `<title>` do SVG. |
| `descricao` | `string` | resumo automático | Conteúdo do `<desc>`. O padrão cita a UF de maior e de menor valor. |
| `legenda` | `boolean` | `true` | Mostra a legenda no canto inferior esquerdo. |
| `formatar` | `(v) => string` | número pt-BR | Formata valores nos títulos e na legenda. |
| `largura` | `number` | `600` | Largura em pixels; a altura é proporcional. |
| `semDados` | `string` | `'#ddd'` | Cor das UFs sem valor. |
| `corBorda` | `string` | `'#fff'` | Cor das divisas. |
| `id` | `string` | `'mapa-br'` | Prefixo dos ids internos. Use valores diferentes com vários mapas na mesma página. |
| `avisar` | `(msg) => void` | `console.warn` | Recebe os avisos (sigla desconhecida, valor inválido). |

Todo texto (título, nomes, valores formatados) é escapado antes de entrar no SVG.

### Escalas

```js
import { mapaBrasil, escalaQuantis, escalaLinear } from '@pefalne/mapa-br-svg';

const cores = ['#fee6ce', '#fdae6b', '#e6550d', '#a63603'];

// Quantis: cada cor fica com quantidades parecidas de UFs (é o padrão).
mapaBrasil({ valores, cores: escalaQuantis(valores, cores) });

// Intervalos iguais entre o mínimo e o máximo (aceita também [min, max]).
mapaBrasil({ valores, cores: escalaLinear([0, 100], cores) });

// Função própria: devolve a cor de cada valor. Sem `.faixas`, não há legenda de faixas.
mapaBrasil({ valores, cores: (v) => (v >= 50 ? '#b30000' : '#fdbb84') });
```

As escalas são funções `valor => cor` com a propriedade `faixas: [{ min, max, cor }]`, que alimenta a legenda.

### Formatação

```js
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
mapaBrasil({ valores, formatar: (v) => moeda.format(v) });
// Legenda: "R$ 1.200,00 a R$ 3.400,00"
```

### Lista de UFs

```js
import { UFS } from '@pefalne/mapa-br-svg';
// [{ sigla: 'RO', nome: 'Rondônia', regiao: 'Norte', codigo: 11 }, ...]
```

`codigo` é o código IBGE da UF.

## Exemplo

- [`exemplos/exemplo.svg`](exemplos/exemplo.svg): mapa da população estimada por UF em 2026.
- [`exemplos/index.html`](exemplos/index.html): versão interativa (troca de escala e paleta). Sirva a pasta do projeto, por exemplo com `python3 -m http.server`, e abra `http://localhost:8000/exemplos/`. Aberto direto do disco, mostra o `exemplo.svg` pronto.

Os números do exemplo são reais: população residente estimada do IBGE (agregado 6579), baixada por `scripts/gerar-exemplo.mjs`.

## Fonte e licença dos dados

A malha das UFs e os nomes vêm do **IBGE (Instituto Brasileiro de Geografia e Estatística)**, pelas APIs públicas do Serviço de Dados:

- Malha: `https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=UF` ([documentação](https://servicodados.ibge.gov.br/api/docs/malhas))
- UFs: `https://servicodados.ibge.gov.br/api/v1/localidades/estados` ([documentação](https://servicodados.ibge.gov.br/api/docs/localidades))
- População do exemplo: `https://servicodados.ibge.gov.br/api/v3/agregados/6579/periodos/-1/variaveis/9324?localidades=N3[all]` ([documentação](https://servicodados.ibge.gov.br/api/docs/agregados))

São dados públicos, e o IBGE permite o uso e a reprodução desde que a fonte seja citada. Ao usar o mapa, cite: *Fonte: IBGE, Malha Territorial*. A licença MIT abaixo vale para o código; os dados geográficos continuam sendo do IBGE.

### Como os dados foram processados

`scripts/gerar-dados.mjs` baixa a malha e gera `src/dados-uf.js`:

1. Usa a qualidade "mínima" do IBGE, que já vem simplificada.
2. Projeta em equirretangular com correção pela latitude central (cerca de 14° S).
3. Arredonda para 1 casa decimal num `viewBox` de 1000 de largura e remove pontos repetidos e colineares.

Para atualizar: `npm run gerar:dados` e depois `npm run gerar:exemplo`.

## Limitações

- Só o nível UF. Municípios e regiões não estão incluídos.
- Ilhas oceânicas (Fernando de Noronha, Trindade e outras) não aparecem na malha "mínima" do IBGE.
- A projeção é simples e serve para visualização, não para medir áreas ou distâncias.
- A legenda fica no canto inferior esquerdo, numa área livre do mapa. Títulos muito longos podem passar da largura.

## Testes

```bash
npm test
```

Usa o `node --test`, sem dependências.

## Licença

[MIT](LICENSE) © 2026 Pedro Francisco Alves Neto

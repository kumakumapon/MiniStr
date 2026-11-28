import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

/** Run the real distribution chunks in a single JSDOM realm. Browsers still
 * exercise the untouched module graph, preloading, styles and worker requests. */
export function distributedSource(): string {
  const assets = readdirSync('dist/assets').filter((name) => name.endsWith('.js') && !/Worker-/.test(name));
  const entry = assets.find((name) => /^index-.*\.js$/.test(name));
  if (!entry) throw Error('Build before running UI integration tests');
  const modules = assets.map((asset) => {
    const url = new URL(asset, 'http://localhost/assets/').href;
    const text = readFileSync(resolve('dist/assets', asset), 'utf8').replaceAll('import.meta', `({ url: ${JSON.stringify(url)} })`);
    const { outputText } = ts.transpileModule(text, { compilerOptions: { allowJs: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    return `${JSON.stringify('./' + asset)}: (module, exports, require) => {\n${outputText}\n}`;
  });
  return `{
    if (!Object.prototype.hasOwnProperty.call(navigator, 'locks'))
      Object.defineProperty(navigator, 'locks', { value: { request(name, options, callback) { return Promise.resolve(callback({ name, mode: 'exclusive' })); } } });
    const supports = DOMTokenList.prototype.supports;
    DOMTokenList.prototype.supports = function(value) { return value === 'modulepreload' || supports.call(this, value); };
    const modules = { ${modules.join(',\n')} };
    const cache = new Map();
    function load(name) {
      if (cache.has(name)) return cache.get(name).exports;
      if (!Object.hasOwn(modules, name)) throw Error('Unknown distribution asset: ' + name);
      const module = { exports: {} };
      cache.set(name, module);
      modules[name](module, module.exports, load);
      return module.exports;
    }
    load(${JSON.stringify('./' + entry)});
  }`;
}

// A Vite plugin that swaps server-only modules for browser stand-ins. The Node-only ones apply in every build, but only to imports made
// from files under src/: Rollup resolves the guarded demo import in every build, and app/ code must never be affected. The idb-keyval
// stand-in applies only in the demo build, because real app code imports it.
import path from 'node:path';

export function demoStandIns({ demo, root }) {
  const at = file => path.join(root, file);
  return {
    name: 'hearthwise-demo-stand-ins',
    enforce: 'pre',
    resolveId(id, importer) {
      if (demo && id === 'idb-keyval') return at('src/demo/shims/idbKeyval.ts');
      if (!importer || !importer.startsWith(`${root}/src/`)) return null;
      if (id === '@aws-sdk/client-sns') return at('src/demo/shims/awsSns.ts');
      if (id === 'node:crypto') return at('src/demo/shims/crypto.ts');
      if (/(^|\/)(fetcher|secret|parseIcs|feedRuntime)$/.test(id)) return at('src/demo/shims/calendarNode.ts');
      if (importer === at('src/store/index.ts') && (id === './dynamo' || id === './sqlite')) return at('src/demo/unavailableStore.ts');
      return null;
    },
  };
}

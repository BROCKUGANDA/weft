/**
 * Resolve hook: canonical @weft package specifiers -> real TypeScript sources,
 * plus a ".js" -> ".ts" fallback for sources that use compiled-style specifiers.
 *
 * Path math assumes this file lives at <repo>/services/<service>/scripts/.
 */
const PACKAGE_ROOTS = new Map([
  ['@weft/shared-types', '../../../packages/shared-types/src/index.ts'],
  ['@weft/event-protocol', '../../../packages/event-protocol/src/index.ts'],
  ['@weft/validation-schemas', '../../../packages/validation-schemas/src/index.ts'],
  ['@weft/api-contracts', '../../../packages/api-contracts/src/index.ts'],
]);

export async function resolve(specifier, context, nextResolve) {
  const base = specifier.startsWith('@weft/') ? specifier.split('/').slice(0, 2).join('/') : null;
  if (base !== null && PACKAGE_ROOTS.has(base)) {
    const url = new URL(PACKAGE_ROOTS.get(base), import.meta.url);
    return { url: url.href, shortCircuit: true, format: 'module-typescript' };
  }
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    const fallbackable =
      (error?.code === 'ERR_MODULE_NOT_FOUND' || error?.code === 'ERR_UNSUPPORTED_RESOLVE') &&
      specifier.endsWith('.js') &&
      (specifier.startsWith('./') || specifier.startsWith('../'));
    if (fallbackable) {
      return await nextResolve(`${specifier.slice(0, -3)}.ts`, context);
    }
    throw error;
  }
}

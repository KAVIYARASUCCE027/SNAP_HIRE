/**
 * The service is ESM TypeScript ("type": "module", NodeNext), so tests run through ts-jest's ESM
 * mode; `npm test` passes --experimental-vm-modules, which Jest needs for ES modules. ts-jest
 * supports NodeNext only with isolatedModules, set in tsconfig.test.json (the build's tsc run
 * still type-checks the sources).
 * @type {import('jest').Config}
 */
export default {
    testEnvironment: 'node',
    roots: ['<rootDir>/src'],
    extensionsToTreatAsEsm: ['.ts'],
    // Sources import each other as './file.js' (NodeNext style); resolve those to the .ts files.
    moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
    transform: { '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig: 'tsconfig.test.json' }] },
};

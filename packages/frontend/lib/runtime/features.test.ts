import { describe, expect, it } from 'vitest'
import { TRIPLESTORE_PROVIDERS, type TriplestoreProvider } from './contracts'
import { computeFeatures, type FeatureEnv } from './features'

const AI_ENV: FeatureEnv = {
  AI_BASE_URL: 'http://ai.test',
  AI_API_KEY: 'key',
  AI_MODEL: 'model'
}

const BASE_FEATURES = [
  'dashboard',
  'sparql',
  'graphs',
  'resource-explorer',
  'dereference',
  'saved-queries',
  'endpoint-monitor',
  'user-admin',
  'query-monitor'
]

const EXPECTED_CONCEPTS: Record<TriplestoreProvider, string[]> = {
  virtuoso: [
    ...BASE_FEATURES,
    'import',
    'export',
    'isql',
    'namespaces',
    'fulltext',
    'graph-mutations'
  ],
  qlever: [...BASE_FEATURES, 'namespaces'],
  oxigraph: [...BASE_FEATURES, 'import', 'graph-mutations', 'namespaces'],
  generic: [...BASE_FEATURES, 'namespaces', 'import', 'graph-mutations']
}

describe('computeFeatures', () => {
  for (const provider of TRIPLESTORE_PROVIDERS) {
    it(`${provider} exposes exactly its expected features`, () => {
      const concepts = [...computeFeatures(provider, {})]
      expect(concepts.sort()).toEqual([...EXPECTED_CONCEPTS[provider]].sort())
    })

    it(`${provider} answers ai-ask only when the AI is configured`, () => {
      const withoutAi = [...computeFeatures(provider, {})]
      const withAi = [...computeFeatures(provider, AI_ENV)]
      expect(withoutAi).not.toContain('ai-ask')
      expect(withAi).toContain('ai-ask')
      expect(withAi.length).toBe(withoutAi.length + 1)
    })
  }
})

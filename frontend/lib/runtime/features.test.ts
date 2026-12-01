import { describe, expect, it } from 'vitest'
import { TRIPLESTORE_PROVIDERS, type TriplestoreProvider } from './contracts'
import { computeFeatures, type FeatureEnv } from './features'

/**
 * Characterization pin for the provider -> feature table, written BEFORE
 * the FeatureId collapse. Provider capability ids carry a provider prefix
 * today ('virtuoso-import'); the collapse renames them to their concept
 * ('import'). Stripping the prefix makes the expected contents identical
 * before and after the collapse, so this file proves the collapse is a
 * pure rename that moves no capability between providers. It must pass
 * unchanged through the collapse.
 */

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

const PROVIDER_PREFIX = /^(virtuoso|qlever|oxigraph|generic)-/

describe('computeFeatures', () => {
  for (const provider of TRIPLESTORE_PROVIDERS) {
    it(`${provider} exposes exactly its expected features`, () => {
      const concepts = [...computeFeatures(provider, {})].map((id) =>
        id.replace(PROVIDER_PREFIX, '')
      )
      expect(concepts.sort()).toEqual([...EXPECTED_CONCEPTS[provider]].sort())
    })

    it(`${provider} answers ai-ask only when the AI is configured`, () => {
      const withoutAi = [...computeFeatures(provider, {})]
      const withAi = [...computeFeatures(provider, AI_ENV)].map((id) =>
        id.replace(PROVIDER_PREFIX, '')
      )
      expect(withoutAi).not.toContain('ai-ask')
      expect(withAi).toContain('ai-ask')
      expect(withAi.length).toBe(withoutAi.length + 1)
    })
  }
})

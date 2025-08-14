import { configDefaults, mergeConfig } from 'vitest/config'
import config from './vitest.config'

const resolvedConfig = await config

export default mergeConfig(resolvedConfig, {
  test: {
    name: 'unit',
    exclude: [...configDefaults.exclude, '**/e2e/**'],
  },
})

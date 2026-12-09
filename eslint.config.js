import { configPkg } from '@adonisjs/eslint-config'

/** Configures lint rules for the repository tooling. */
export default configPkg({
  ignores: ['apps/**', 'starters/**', 'tmp/**', 'build/**'],
})

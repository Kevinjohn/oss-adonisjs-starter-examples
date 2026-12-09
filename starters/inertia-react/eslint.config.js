import { configApp } from '@adonisjs/eslint-config'
import { react } from '@adonisjs/eslint-config/react'

/** Applies the AdonisJS and React lint presets to the starter. */
export default configApp(...react)

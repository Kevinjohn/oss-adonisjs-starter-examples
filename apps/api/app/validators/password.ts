import vine from '@vinejs/vine'

/** The reference keeps its request rules aligned with its configured service policy. */
export const referencePasswordLimits = { minLength: 8, maxLength: 256 } as const

// Account Kit counts Unicode code points for new passwords.
const passwordLength = vine.createRule(
  (value, _, field) => {
    if (typeof value !== 'string') return
    const { minLength: min, maxLength: max } = referencePasswordLimits
    const length = value.length > 2 * max ? max + 1 : [...value].length
    if (length < min) {
      field.report(
        'The {{ field }} field must have at least {{ min }} characters',
        'minLength',
        field,
        { min }
      )
    } else if (length > max) {
      field.report(
        'The {{ field }} field must not be greater than {{ max }} characters',
        'maxLength',
        field,
        { max }
      )
    }
  },
  {
    toJSONSchema(schema) {
      schema.minLength = referencePasswordLimits.minLength
      schema.maxLength = referencePasswordLimits.maxLength
    },
  }
)

/** Shared password policy for credentials created or changed by a user. */
export const password = () => vine.string().use(passwordLength())

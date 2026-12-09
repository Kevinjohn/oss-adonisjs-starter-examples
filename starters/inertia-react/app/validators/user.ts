import vine, { SimpleMessagesProvider } from '@vinejs/vine'

// Only the account forms use this application's English copy.
export const accountMessages = new SimpleMessagesProvider(
  {
    'required': '{{ field }} is required.',
    'email': 'Enter a valid email address.',
    'unique': 'This email address is already in use.',
    'minLength': '{{ field }} must be at least {{ min }} characters.',
    'maxLength': '{{ field }} must be {{ max }} characters or fewer.',
    'email.required': 'Enter your email address.',
    'password.required': 'Enter your password.',
    'currentPassword.required': 'Enter your current password.',
    'passwordConfirmation.required': 'Confirm your password.',
    'passwordConfirmation.sameAs': 'Confirm password must match Password.',
  },
  {
    fullName: 'Full name',
    email: 'Email',
    password: 'Password',
    currentPassword: 'Current password',
    passwordConfirmation: 'Confirm password',
  }
)

/**
 * Shared rules for email and password.
 */
// Account Kit stores addresses trimmed and lowercase, so the unique check must compare them that way.
export const email = () => vine.string().trim().toLowerCase().email().maxLength(254)

const passwordLimits = { minLength: 8, maxLength: 256 } as const

// Account Kit counts Unicode code points for new passwords.
const passwordLength = vine.createRule(
  (value, _, field) => {
    if (typeof value !== 'string') return
    const { minLength: min, maxLength: max } = passwordLimits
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
      schema.minLength = passwordLimits.minLength
      schema.maxLength = passwordLimits.maxLength
    },
  }
)

export const password = () => vine.string().use(passwordLength())

/**
 * Validator to use when performing self-signup.
 *
 * The "passwordConfirmation" field is declared explicitly, so that it is part
 * of the request body type shared with the frontend. Otherwise the signup form
 * has no way to know about the errors reported for this field.
 */
export const signupValidator = vine.create({
  fullName: vine.string().trim().maxLength(255).nullable().optional(),
  email: email().unique({ table: 'users', column: 'email' }),
  password: password(),
  passwordConfirmation: password().sameAs('password'),
})
signupValidator.messagesProvider = accountMessages

/**
 * Validator to use before validating user credentials
 * during login
 */
export const loginValidator = vine.create({
  email: email(),
  password: vine.string(),
})
loginValidator.messagesProvider = accountMessages

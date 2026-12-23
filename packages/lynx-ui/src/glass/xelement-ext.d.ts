import type { StandardProps } from '@lynx-js/types'

export type BlurMaterial =
  | 'ultra-thin'
  | 'thin'
  | 'regular'
  | 'thick'
  | 'chrome'

export type AutoCapitalizeMode =
  | 'none'
  | 'sentences'
  | 'words'
  | 'characters'

export interface AppleSignInButtonProps extends StandardProps {
  /** Button label preset (`signIn`, `continue`, or `signUp`). */
  type?: 'signIn' | 'continue' | 'signUp'
  /** Visual appearance (`black`, `white`, or `whiteOutline`). */
  'button-style'?: 'black' | 'white' | 'whiteOutline'
  /** Corner radius in logical pixels. */
  'corner-radius'?: number
}

declare module '@lynx-js/types' {
  interface BlurViewProps {
    /** UIKit adaptive blur material for frosted iOS 15–25 rendering. */
    'blur-material'?: BlurMaterial
    /** Morphing identity for iOS 26+ Liquid Glass container transitions. */
    'glass-effect-id'?: string
    /** Forces UIKit blur/glass appearance (`light` or `dark`). */
    'ios-user-interface-style'?: 'dark' | 'light'
  }

  interface InputProps {
    /** Autofill semantic hint (e.g. `username`, `current-password`, `one-time-code`). */
    autocomplete?: string
    /** Soft keyboard autocapitalization policy. */
    autocapitalize?: AutoCapitalizeMode
    /** Prevents Android IME personalized learning / incognito mode. */
    'android-incognito'?: boolean
  }

  interface TextAreaProps {
    /** Autofill semantic hint. */
    autocomplete?: string
    /** Soft keyboard autocapitalization policy. */
    autocapitalize?: AutoCapitalizeMode
    /** Prevents Android IME personalized learning / incognito mode. */
    'android-incognito'?: boolean
  }

  interface IntrinsicElements {
    'apple-sign-in-button': AppleSignInButtonProps
  }
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'apple-sign-in-button': AppleSignInButtonProps
    }
  }
}

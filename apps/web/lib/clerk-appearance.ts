/**
 * Clerk's `appearance` mapped onto the app's tokens, shared by the sign-in,
 * sign-up and /auth pages.
 *
 * The colours are the CSS custom properties from app/globals.css rather than
 * hex values, so one object covers light and dark. Each page puts the form on
 * a sheet of its own, so Clerk's card chrome (shadow, border) is flattened
 * through `elements`.
 */
export const clerkAppearance = {
  variables: {
    colorPrimary: 'hsl(var(--primary))',
    colorBackground: 'hsl(var(--card))',
    colorForeground: 'hsl(var(--foreground))',
    colorMutedForeground: 'hsl(var(--muted-foreground))',
    colorMuted: 'hsl(var(--muted))',
    colorInput: 'hsl(var(--card))',
    colorInputForeground: 'hsl(var(--foreground))',
    colorBorder: 'hsl(var(--border))',
    colorRing: 'hsl(var(--ring))',
    colorDanger: 'hsl(var(--destructive))',
    colorSuccess: 'hsl(var(--success))',
    colorWarning: 'hsl(var(--warning))',
    colorNeutral: 'hsl(var(--foreground))',
    borderRadius: '2px',
    fontFamily: 'var(--font-proof), ui-sans-serif, system-ui, sans-serif',
    fontFamilyButtons: 'var(--font-proof), ui-sans-serif, system-ui, sans-serif',
  },
  elements: {
    rootBox: 'w-full',
    cardBox: 'w-full',
    card: 'bg-transparent px-0 py-0',
    footer: 'bg-transparent',
    // The title has to vanish when the start step's is blanked below (Clerk
    // already hides an empty subtitle the same way).
    headerTitle: {
      fontWeight: 700,
      '&:empty': { display: 'none' },
    },
  },
} as const

/** Clerk would fill {{applicationName}} with the dashboard's slug, "blog-ai". */
const CONTINUE = 'to continue to Blog AI'

/**
 * Clerk's wording, handed to <ClerkProvider>. The sign-in and sign-up pages
 * carry their own h1 above the form, so Clerk's first-step title ("Sign in to
 * blog-ai", using the dashboard's lowercase app slug) and subtitle were a
 * second heading saying the same thing. They are blanked on the start step
 * only; later steps ("Check your email", ...) keep Clerk's own heading, but
 * every subtitle that would name the app names the product instead.
 */
export const clerkLocalization = {
  signIn: {
    start: { title: '', subtitle: '', titleCombined: '', subtitleCombined: '' },
    alternativePhoneCodeProvider: { subtitle: CONTINUE },
    emailCode: { subtitle: CONTINUE },
    emailCodeMfa: { subtitle: CONTINUE },
    emailLink: { subtitle: CONTINUE },
    emailLinkMfa: { subtitle: CONTINUE },
    phoneCode: { subtitle: CONTINUE },
    ssoBypass: { code: { subtitle: CONTINUE } },
  },
  signUp: {
    start: { title: '', subtitle: '' },
    emailLink: { subtitle: CONTINUE },
  },
}

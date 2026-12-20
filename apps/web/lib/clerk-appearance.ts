/**
 * Clerk's `appearance` mapped onto the notebook's tokens, shared by the
 * sign-in, sign-up and /auth pages.
 *
 * The colours are the CSS custom properties from app/globals.css rather than
 * hex values, so the same object renders Iron Gall on paper by day and the
 * lifted Iron Gall on night under `.dark` with no second theme object. The
 * radius is the field radius (8px) and the type is the body voice; Clerk's
 * card chrome (shadow, border) is flattened through `elements` so the form
 * sits on the paper like every other surface (DESIGN.md → Elevation → The
 * Flat Paper Rule).
 */
export const clerkAppearance = {
  variables: {
    colorPrimary: 'hsl(var(--primary))',
    colorBackground: 'hsl(var(--background))',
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
    borderRadius: '8px',
    fontFamily: 'var(--font-body), ui-sans-serif, system-ui, sans-serif',
    fontFamilyButtons: 'var(--font-body), ui-sans-serif, system-ui, sans-serif',
  },
  elements: {
    rootBox: 'w-full',
    cardBox: 'w-full shadow-none',
    card: 'bg-transparent shadow-none px-0 py-0',
    footer: 'bg-transparent',
    // Font via the token rather than the `font-display` class: the element
    // takes one style, and it also has to vanish when the start step's title
    // is blanked below (Clerk already hides an empty subtitle the same way).
    headerTitle: {
      fontFamily: 'var(--font-display)',
      '&:empty': { display: 'none' },
    },
  },
} as const

/**
 * Clerk's wording, handed to <ClerkProvider>. The sign-in and sign-up pages
 * carry their own h1 above the form, so Clerk's first-step title ("Sign in to
 * blog-ai", using the dashboard's lowercase app slug) and subtitle were a
 * second heading saying the same thing. They are blanked on the start step
 * only; later steps ("Check your email", ...) keep Clerk's own heading.
 */
export const clerkLocalization = {
  signIn: {
    start: { title: '', subtitle: '', titleCombined: '', subtitleCombined: '' },
  },
  signUp: {
    start: { title: '', subtitle: '' },
  },
}

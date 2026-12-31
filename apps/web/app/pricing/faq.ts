// The pricing page's FAQ. It lives outside the client component so the server
// page can describe the same questions to search engines (FAQPage JSON-LD).
export const PRICING_FAQ = [
  {
    q: 'Can I upgrade or downgrade anytime?',
    a: 'Yes, you can change your plan at any time. When upgrading, you will get immediate access to the new features. When downgrading, the change will take effect at the end of your current billing period.',
  },
  {
    q: 'How do I cancel?',
    a: 'Choose “Manage or cancel” under your plan on this page. It opens your Stripe billing page, where you can cancel. Your plan stays on until the end of the period you have paid for.',
  },
  {
    q: 'How should I choose between Starter and Pro?',
    a: 'Choose Starter if one person is running the content workflow and mostly needs more volume and exports. Choose Pro if you need brand voice controls, bulk generation, and enough capacity for a recurring team workflow.',
  },
  {
    q: 'What happens when I reach my limit?',
    a: 'When you hit your daily or monthly limit, new generations stop until the limit resets or you upgrade.',
  },
  {
    q: 'Do unused generations roll over?',
    a: 'No. Limits reset on the normal schedule for your plan, so pick the plan that fits your usual publishing volume, not an occasional spike.',
  },
  {
    q: 'What payment methods do you accept?',
    a: 'We accept major credit cards through Stripe checkout.',
  },
] as const

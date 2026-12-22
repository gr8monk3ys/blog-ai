import { EVENT_TYPE_GROUPS, EVENT_TYPE_DESCRIPTIONS } from '../../../../types/webhooks'

export default function EventTypeReference() {
  return (
    <details className="mt-10">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">
        What each event means, and how to check a signature
      </summary>

      <div className="sheet mt-3 space-y-7 p-5 sm:p-6">
        {Object.entries(EVENT_TYPE_GROUPS).map(([key, group]) => (
          <section key={key}>
            <h2 className="text-card-title">{group.label} events</h2>
            <dl className="mt-2">
              {group.types.map((type) => (
                <div
                  key={type}
                  className="gap-6 border-t border-border py-2 sm:grid sm:grid-cols-[16rem_1fr]"
                >
                  <dt>
                    <code className="text-sm">{type}</code>
                  </dt>
                  <dd>{EVENT_TYPE_DESCRIPTIONS[type]}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}

        <section>
          <h2 className="text-card-title">Checking a signature</h2>
          <p className="mt-2 max-w-prose">
            With a signing secret set, every delivery has an{' '}
            <code className="text-sm">X-Webhook-Signature</code> header that reads{' '}
            <code className="text-sm">t=timestamp,v1=signature</code>. To check it, compute the
            HMAC-SHA256 of <code className="text-sm">{'{timestamp}.{payload}'}</code> with your secret
            and compare.
          </p>
        </section>
      </div>
    </details>
  )
}

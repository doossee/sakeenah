import type { Quote } from '../content/types'
import { Icon } from './Icon'

export function AyahCard({ quote }: { quote: Quote }) {
  return (
    <figure className="quote" style={{ margin: 0 }}>
      <figcaption className="row small" style={{ color: 'var(--teal-dark)' }}>
        <Icon name="book" size={16} />
        {quote.source}
      </figcaption>
      <p className="arabic" dir="rtl" lang="ar" style={{ margin: 0 }}>{quote.arabic}</p>
      <p style={{ margin: 0, fontSize: 15, lineHeight: '22px', fontWeight: 600 }}>{quote.meaning}</p>
      {quote.translator && <p className="small" style={{ margin: 0 }}>{quote.translator}</p>}
    </figure>
  )
}

import { href, type Route } from '../lib/router'
import { Icon, type IconName } from './Icon'

const TABS: { route: Route; label: string; icon: IconName }[] = [
  { route: { name: 'kurs' }, label: 'Kurs', icon: 'path' },
  { route: { name: 'takrorlash' }, label: 'Takrorlash', icon: 'cards' },
  { route: { name: 'amal' }, label: 'Amal', icon: 'sprout' },
  { route: { name: 'profil' }, label: 'Profil', icon: 'user' },
]

export function TabBar({ active }: { active: Route['name'] }) {
  return (
    <nav className="tabs" aria-label="Bo‘limlar">
      {TABS.map((t) => (
        <a key={t.label} href={href(t.route)} aria-current={t.route.name === active ? 'page' : undefined}>
          <Icon name={t.icon} size={24} strokeWidth={1.8} />
          {t.label}
        </a>
      ))}
    </nav>
  )
}

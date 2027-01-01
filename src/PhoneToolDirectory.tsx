import { ArrowDown, ChevronRight } from 'lucide-react';
import { toolGroups } from './ToolDirectory';
import { capabilities, type CapabilityId } from './capabilities/registry';

const extraAreas: Record<string, string> = {
  laws: 'City services', foodscape: 'Your block', 'street-trees': 'Public spaces', playgrounds: 'Public spaces',
  'urban-heat': 'Public spaces', bikestat: 'Getting around', boundaries: 'Your block',
  boardstat: 'City services', 'community-budget': 'City services',
};
const areaGroups = new Map(Object.entries(extraAreas));
for (const group of toolGroups) {
  for (const item of group.items) areaGroups.set(item.area, group.name);
}

const tools = Object.values(capabilities)
  .filter(tool => tool.id !== 'law.rule_summary')
  .map(({ area, id, label }) => ({ id, title: area === 'laws' ? 'NYC laws' : label, group: areaGroups.get(area) }))
  .sort((a, b) => a.title.localeCompare(b.title, 'en'));

const groups = toolGroups.map(({ name }) => ({
  name, anchor: 'tools-' + name.toLowerCase().replaceAll(' ', '-'), items: tools.filter(tool => tool.group === name),
}));

export function PhoneToolDirectory({ choose }: { choose: (id: CapabilityId) => void }) {
  return <section className="phone-directory" aria-labelledby="phone-browse-title">
    <h2 id="phone-browse-title">Browse city tools</h2>
    <div className="phone-category-grid">
      {groups.map(({ name, anchor, items }) =>
        <button type="button" className="phone-category" key={anchor} aria-label={`Browse ${name}, ${items.length} tools`}
          onClick={() => {
            const heading = document.getElementById(anchor);
            heading?.focus({ preventScroll: true });
            heading?.scrollIntoView({ block: 'start' });
          }}>
          <span className={'category-photo ' + anchor} aria-hidden="true" />
          <span className="category-name">{name}<ArrowDown size={14} aria-hidden="true" /></span>
        </button>)}
    </div>
    {groups.map(({ name, anchor, items }) => <section key={anchor} aria-labelledby={anchor} className="phone-tool-group">
      <h3 id={anchor} tabIndex={-1}>{name}</h3>
      <ul>{items.map(tool => <li key={tool.id}><button type="button" onClick={() => choose(tool.id)}>
        {tool.title}<ChevronRight size={16} aria-hidden="true" /></button></li>)}</ul>
    </section>)}
  </section>;
}

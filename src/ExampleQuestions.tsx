import { Building2, CarFront, ChevronLeft, ChevronRight, CircleDollarSign, Database, House, Landmark, Snowflake, Store, ThermometerSun, ToyBrick, Trees } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { questionCollections, type CapabilityInvocation } from './capabilities/registry';

const construction = { label: 'Construction', icon: Building2 };
const housing = { label: 'Housing', icon: House };
const parks = { label: 'Parks', icon: Trees };
const categories: Record<string, { label: string; icon: typeof House }> = {
  Q08: { label: 'Open data', icon: Database },
  Q09: construction,
  Q10: construction,
  Q13: { label: 'Street rules', icon: CarFront },
  Q14: housing,
  Q15: { label: 'Public spaces', icon: Trees },
  dogs: parks,
  'hot-water': housing,
  bedbugs: housing,
  snow: { label: 'Sidewalks', icon: Snowflake },
  'window-guards': housing,
  vending: { label: 'Street vending', icon: Store },
  camping: parks,
  'park-events': parks,
  'sidewalk-bikes': { label: 'Street rules', icon: CarFront },
  'cash-at-stores': { label: 'Shopping', icon: Store },
  'construction-hours': construction,
  'freelance-contracts': { label: 'Work', icon: CircleDollarSign },
  'sick-leave-care': { label: 'Work', icon: CircleDollarSign },
  'barking-dogs': { label: 'Noise', icon: House },
  'curbside-compost': { label: 'Sanitation', icon: Trees },
  boardstat: { label: '311 data', icon: Database },
  'community-budget': { label: 'City budget', icon: CircleDollarSign },
  'urban-heat': { label: 'Outdoor heat', icon: ThermometerSun },
  'street-trees': { label: 'Street trees', icon: Trees },
  playgrounds: { label: 'Playgrounds', icon: ToyBrick },
  'landlord-entry': housing,
};
const cityCharter = { label: 'City Charter', icon: Landmark };

export function ExampleQuestions({ onSelect }: { onSelect: (invocation: CapabilityInvocation) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [collection, setCollection] = useState<keyof typeof questionCollections>('everyday');
  const [available, setAvailable] = useState({ previous: false, next: true });

  function updateControls(element: HTMLDivElement) {
    const previous = element.scrollLeft > 1;
    const next = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
    setAvailable(current => current.previous === previous && current.next === next ? current : { previous, next });
  }

  useLayoutEffect(() => {
    const element = track.current;
    if (!element) return;
    element.scrollTo({ left: 0, behavior: 'instant' });
    updateControls(element);
    const observer = new ResizeObserver(() => updateControls(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [collection]);

  function move(direction: -1 | 1) {
    const element = track.current;
    if (!element || !(direction === -1 ? available.previous : available.next)) return;
    element.scrollBy({ left: direction * element.clientWidth });
  }

  return (
    <section aria-labelledby="topics-title" className="primary-content">
      <div className="examples-heading">
        <div>
          <h2 id="topics-title">Try a question</h2>
          <div className="example-collections" role="group" aria-label="Example questions">
            <button type="button" aria-pressed={collection === 'everyday'} aria-controls="example-slides" onClick={() => setCollection('everyday')}>Everyday NYC</button>
            <button type="button" aria-pressed={collection === 'benchmark'} aria-controls="example-slides" onClick={() => setCollection('benchmark')}>Benchmark ({questionCollections.benchmark.length})</button>
          </div>
        </div>
        <div className="topic-controls">
          <button type="button" aria-label="Previous questions" aria-controls="example-slides" aria-disabled={!available.previous} onClick={() => move(-1)}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next questions" aria-controls="example-slides" aria-disabled={!available.next} onClick={() => move(1)}>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="topic-grid" id="example-slides" ref={track} onScroll={event => updateControls(event.currentTarget)}>
        {questionCollections[collection].map(({ id, question, invocation }) => {
          const { label, icon: Icon } = categories[id] ?? cityCharter;
          const purpose = invocation.id === 'boardstat.monthly_requests' ? 'District count' : invocation.id === 'budget.community_board_adopted' ? 'Community board'
            : invocation.id === 'heat.outdoor_exposure' || invocation.id === 'street_trees.nearby' ? 'Neighborhood map'
            : invocation.id === 'law.rule_summary' ? 'Rule summary' : 'Sources';
          return (
            <button key={id} type="button" className="topic" onClick={() => onSelect(invocation)} aria-label={question}>
              <span className="topic-category"><span className="topic-icon"><Icon size={18} aria-hidden="true" /></span>{label} · {purpose}</span>
              <strong>{question}</strong>
            </button>
          );
        })}
      </div>
    </section>
  );
}

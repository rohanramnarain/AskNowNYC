import { Building2, CarFront, ChevronLeft, ChevronRight, Database, House, Landmark, Snowflake, Store, Trees } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import benchmarkQuestions from 'virtual:benchmark-questions';

const featured = ['Q14', 'Q15', 'Q10'];
const benchmark = [
  ...featured.flatMap(id => benchmarkQuestions.filter(question => question.id === id)),
  ...benchmarkQuestions.filter(question => !featured.includes(question.id)),
];
const everyday = [
  'Q14',
  { id: 'dogs', question: 'When are dogs allowed off leash in NYC parks?' },
  'Q15',
  { id: 'snow', question: 'How soon do I have to shovel my sidewalk after it snows?' },
  { id: 'window-guards', question: 'Can I ask for window guards if I don’t have kids?' },
  { id: 'hot-water', question: 'How hot does the water in my apartment have to be?' },
  'Q13',
  { id: 'bedbugs', question: 'Does my landlord have to disclose past bedbugs when I sign a new lease?' },
  'Q10',
  { id: 'vending', question: 'Do I need a license to sell goods on the sidewalk?' },
  { id: 'camping', question: 'Can I camp in an NYC park without a permit?' },
  { id: 'landlord-entry', question: 'Can my landlord enter my apartment to make legally required repairs?' },
].flatMap(entry => typeof entry === 'string' ? benchmarkQuestions.filter(row => row.id === entry) : [entry]);

const collections = { everyday, benchmark };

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
  'landlord-entry': housing,
};
const cityCharter = { label: 'City Charter', icon: Landmark };

export function ExampleQuestions({ onSelect }: { onSelect: (question: string) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [collection, setCollection] = useState<keyof typeof collections>('everyday');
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
            <button type="button" aria-pressed={collection === 'benchmark'} aria-controls="example-slides" onClick={() => setCollection('benchmark')}>Benchmark ({benchmark.length})</button>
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
        {collections[collection].map(({ id, question }) => {
          const { label, icon: Icon } = categories[id] ?? cityCharter;
          return (
            <button key={id} type="button" className="topic" onClick={() => onSelect(question)} aria-label={question}>
              <span className="topic-category"><span className="topic-icon"><Icon size={18} aria-hidden="true" /></span>{label}</span>
              <strong>{question}</strong>
            </button>
          );
        })}
      </div>
    </section>
  );
}

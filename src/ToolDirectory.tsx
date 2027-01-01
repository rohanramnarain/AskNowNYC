import { Building2, BusFront, ChevronDown, Landmark, Trees } from 'lucide-react';
import type { MapArea } from './capabilities/registry';
import { snapshotMapTools as tools } from './capabilities/snapshot-map-tools';
import './tool-directory.css';

export const toolGroups = [
  { name: 'Your block', icon: Building2, items: [
    { area: 'neighborhood', label: 'Licenses and activity' },
    { area: 'building-records', label: 'Building records' },
    { area: 'after-hours', label: 'After-hours construction' },
    tools['trash-pickup'], tools.restaurants,
  ] },
  { name: 'Getting around', icon: BusFront, items: [
    tools['bus-performance'], { area: 'step-free', label: 'Find step-free stations' },
    tools['alternate-parking'], tools['open-streets'], tools['traffic-crashes'],
  ] },
  { name: 'Public spaces', icon: Trees, items: [
    tools.restrooms, tools['public-seating'], tools['park-projects'], tools['rain-gardens'],
    { area: 'stormwater', label: 'Stormwater flooding' },
  ] },
  { name: 'City services', icon: Landmark, items: [
    tools['free-wifi'], tools['public-computers'], tools.accountability, tools['council-bills'], tools['city-contracts'], tools['city-awards'], tools['public-hearings'],
    tools['council-funding'], tools['capital-funding'], tools['capital-timeline'], tools['capital-spending'],
    { area: 'neighborhood-data', label: 'Neighborhood data and job training' },
  ] },
] as const;

type Tool = { area: MapArea; label: string };
export const aroundBlockTools = toolGroups.flatMap<Tool>(group => group.items);

export function ToolDirectory({ hasReply, active, onChoose }: {
  hasReply: boolean; active?: MapArea; onChoose: (area: MapArea) => void;
}) {
  return <details className="tool-directory" key={hasReply ? 'results' : 'browse'} open={!hasReply}>
    <summary>Explore tools <span>{aroundBlockTools.length}</span><ChevronDown size={17} aria-hidden="true" /></summary>
    <div className="query-neighborhood-tools" role="group" aria-label="Around your block tools">
      {toolGroups.map(({ name, icon: Icon, items }) => <div key={name} role="group" aria-label={name}>
        <p><Icon size={16} aria-hidden="true" />{name}</p>
        {items.map(tool => <button key={tool.area} type="button" aria-pressed={active === tool.area}
          onClick={() => onChoose(tool.area)}>{tool.label}</button>)}
      </div>)}
    </div>
  </details>;
}

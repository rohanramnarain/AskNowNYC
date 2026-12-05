import MiniSearch from 'minisearch';
import { citationQualifier, citations, normalizeCitation, parseCitationLookup } from './citations';
import { terms } from './retrieval';
import type { CatalogRecord, CatalogReference, Passage } from './types';

const books = { charter: ['NYC Charter', 'NYCcharter'], admin_code: ['NYC Admin. Code', 'NYCadmin'], rules: ['Rules of the City of New York', 'NYCrules'] } as const;

function reference([book, sourceId, section, title, titleNumber]: CatalogRecord): CatalogReference {
  const [name, slug] = books[book];
  const citation = book === 'rules' && titleNumber ? `${titleNumber} RCNY ${section}` : `${name} ${section}`;
  return { id: `${book}:${sourceId}`, citation, title, sourceUrl: `https://codelibrary.amlegal.com/codes/newyorkcity/latest/${slug}/${sourceId}` };
}

export class LegalCatalog {
  private titleIndex?: MiniSearch;

  constructor(private readonly records: CatalogRecord[]) {}

  exact(query: string, shown: ReadonlySet<string> = new Set()) {
    const normalized = normalizeCitation(query);
    const lookup = parseCitationLookup(query);
    const keys = lookup ? [lookup.section] : citations(normalized);
    const { book, title } = citationQualifier(normalized);
    return this.records.filter(([corpus, id, citation, , titleNumber]) => (!book || book === corpus)
      && (!title || title === titleNumber) && !shown.has(`${corpus}:${id}`) && keys.some(key => citations(citation).includes(key)))
      .slice(0, 10).map(reference);
  }

  titles(query: string, hits: readonly Passage[]) {
    const queryTerms = [...new Set(terms(query))];
    if (queryTerms.length < 2) return [];
    if (!this.titleIndex) {
      this.titleIndex = new MiniSearch({ fields: ['title'], tokenize: terms });
      this.titleIndex.addAll(this.records.map(([, , , title], id) => ({ id, title })));
    }
    const shown = new Set(hits.map(hit => `${hit.corpusId}:${hit.sourceId}`));
    return this.titleIndex.search(query, { prefix: false, fuzzy: false })
      .map(({ id }) => this.records[Number(id)])
      .filter(([book, id, , title]) => !shown.has(`${book}:${id}`) && terms(title).filter(term => queryTerms.includes(term)).filter((term, index, all) => all.indexOf(term) === index).length >= 2)
      .slice(0, 4).map(reference);
  }
}

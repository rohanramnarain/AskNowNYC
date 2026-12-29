import { suggestRecords } from '../accountability/data';
import { suggestSpendingProjects } from '../capital-spending/data';
import { suggestAwardNotices } from '../city-awards/data';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { isSchoolFundingDraft, schoolBorough, schoolFundingQuestion, suggestFundingSchools } from '../neighborhood-data/school-funding';
import { addressSlot, suggestQuestions, type QuestionSuggestion, type SuggestionArea } from './question-suggestions';

export function useQuestionAutocomplete(value: string, area: SuggestionArea, enabled: boolean,
  input: RefObject<HTMLTextAreaElement | null>, apply: (suggestion: QuestionSuggestion) => void, routedArea: SuggestionArea | null) {
  const listId = useId();
  const revision = `${area}:${value}`;
  const [dismissed, setDismissed] = useState<string>();
  const [selection, setSelection] = useState<{ revision: string; question: string }>();
  const [schools, setSchools] = useState<{ revision: string; options: (QuestionSuggestion & { label: string })[] }>();
  const accepted = useRef<string>(undefined);
  const schoolArea = routedArea && routedArea !== 'laws' ? routedArea : area;
  const schoolDraft = enabled && dismissed !== revision && !value.includes(addressSlot)
    && ['neighborhood-data', 'neighborhood', 'laws'].includes(schoolArea) && isSchoolFundingDraft(value, schoolArea === 'neighborhood-data');

  useEffect(() => {
    if (!schoolDraft) return;
    let active = true;
    const timer = setTimeout(() => {
      void suggestFundingSchools(value).then(matches => {
        if (active) setSchools({ revision, options: matches.map(school => ({
          area: 'neighborhood-data', question: schoolFundingQuestion(school),
          label: `${school.name} · ${schoolBorough(school)} · ${school.dbn}`,
        })) });
      }, () => { if (active) setSchools(undefined); });
    }, 100);
    return () => { active = false; clearTimeout(timer); };
  }, [schoolDraft, revision, value]);

  const schoolOptions = schoolDraft && schools?.revision === revision ? schools.options : [];
  const templates = useMemo(() => enabled && dismissed !== revision ? suggestQuestions(value, area, routedArea) : [],
    [enabled, dismissed, revision, value, area, routedArea]);
  const [records, setRecords] = useState<{ revision: string; options: QuestionSuggestion[] }>();
  const trackerDraft = enabled && dismissed !== revision && schoolArea === 'accountability'
    && (!templates.length || /^rabrc\s+\S/i.test(value.trim()));
  const spendingDraft = schoolArea === 'capital-spending' && !value.includes(addressSlot);
  const suggestionSource = enabled && dismissed !== revision
    ? trackerDraft ? suggestRecords : spendingDraft ? suggestSpendingProjects : schoolArea === 'city-awards' ? suggestAwardNotices : undefined
    : undefined;
  useEffect(() => {
    if (!suggestionSource) return;
    let active = true;
    const timer = setTimeout(() => {
      void suggestionSource(value).then(options => {
        if (active) setRecords({ revision, options });
      }, () => { if (active) setRecords(undefined); });
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [suggestionSource, revision, value]);
  const recordOptions = suggestionSource && records?.revision === revision && records.options[0]?.area === schoolArea ? records.options : [];
  const options: QuestionSuggestion[] = schoolOptions.length ? schoolOptions : recordOptions.length ? recordOptions : templates;
  const active = selection?.revision === revision ? options.findIndex(option => option.question === selection.question) : -1;
  const optionId = (index: number) => `${listId}-question-${index}`;

  useLayoutEffect(() => {
    if (accepted.current !== value) return;
    accepted.current = undefined;
    const field = input.current;
    field?.focus({ preventScroll: true });
    const start = value.indexOf(addressSlot);
    if (start >= 0) field?.setSelectionRange(start, start + addressSlot.length);
    else field?.setSelectionRange(value.length, value.length);
  }, [input, value]);

  function dismiss() {
    setDismissed(revision);
    setSelection(undefined);
  }

  function reset() {
    setDismissed(undefined);
    setSelection(undefined);
  }

  function choose(index: number) {
    const suggestion = options[index];
    if (!suggestion) return;
    accepted.current = suggestion.question;
    setDismissed(`${suggestion.area}:${suggestion.question}`);
    setSelection(undefined);
    apply(suggestion);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!options.length) return false;
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
      return true;
    }
    if (event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const index = active < 0 ? (direction === 1 ? 0 : options.length - 1) : (active + direction + options.length) % options.length;
      setSelection({ revision, question: options[index].question });
      return true;
    }
    if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      choose(active);
      return true;
    }
    return false;
  }

  return { listId, optionId, active, options, choose, dismiss, reset, onKeyDown,
    label: schoolOptions.length ? 'Matching NYC schools' : recordOptions.length
      ? spendingDraft ? 'Matching capital projects' : schoolArea === 'city-awards' ? 'Matching City Record awards' : 'Matching commission records'
      : 'Suggested questions' };
}

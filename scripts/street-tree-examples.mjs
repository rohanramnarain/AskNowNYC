import { addressCases } from './address-examples.mjs';

export const treeExamples = [
  ['Brooklyn', 78, 7, 3638886],
  ['Queens west', 137, 0, 4153197],
  ['Queens east', 92, 0, 12030572],
].map(([label, confirmed, newer, closest]) => {
  const [, , short, mailing] = addressCases.find(([, borough]) => borough === label);
  return { label, short, mailing, confirmed, newer, closest };
});

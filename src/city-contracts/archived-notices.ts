import type { ContractNotice } from './data';

// Original City Record solicitations verified in the awards audit. Exact
// lookups can open them outside the normal recent solicitations window.
export const archivedContractNotices: ContractNotice[] = [
  {
    id: '20250926032', pin: '84625B0151', title: 'QG-724M Queens Park Tree Planting FY24', agency: 'Parks and Recreation',
    category: 'Construction/Construction Services', method: 'Competitive Sealed Bids',
    published: '2025-10-03', due: '2025-10-28T10:30', opening: '2025-10-28T11:30', boroughs: ['Queens'], passportId: '31206',
  },
  {
    id: '20250610025', pin: '82725B0006', title: 'Supplemental snow piling and hauling or incidental towing', agency: 'Sanitation',
    category: 'Services (other than human services)', method: 'Competitive Sealed Bids',
    published: '2025-06-20', due: '2025-08-06T12:00', noticeLabel: 'extension',
  },
];

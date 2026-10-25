// Every form key a draft is kept under (spec 0040): the form and the record it belongs to, so
// a draft only ever comes back in its own form. A page's dialogs share a prefix, so the page
// can find the one to open again (AC-4).
export const draftKeys = {
  caseSection: (caseId: string, section: string) => `case:${caseId}:${section}`,
  // Apart from the sections: a deviation has both "Ansvar og frist" (`facts`) and a Fakta
  // entries section (key `facts`).
  caseEntries: (caseId: string, key: string) => `case:${caseId}:entries:${key}`,
  report: (kind: string) => `report:${kind}`,
  newFollowUp: (from: string) => `followUp:new:${from}`,
  newMeeting: (from: string) => `meeting:new:${from}`,
  newHospitering: (from: string) => `hospitering:new:${from}`,
  newTea: (from: string) => `tea:new:${from}`,
  caseDialog: (caseId: string, dialog: string) =>
    `caseDialog:${caseId}:${dialog}`,
  planDialogs: (year: number) => `plan:${year}:`,
  planDialog: (year: number, dialog: string, lineId = 'new') =>
    `plan:${year}:${dialog}:${lineId}`,
  noticeDialogs: () => 'notice:',
  noticeDialog: (dialog: string, row = 'new') => `notice:${dialog}:${row}`,
  schoolSection: (section: string) => `school:${section}`,
  classDialogs: () => 'class:',
  classDialog: (dialog: string, classKey = 'new') =>
    `class:${dialog}:${classKey}`,
  teacherSection: (memberId: string, section: string) =>
    `teacher:${memberId}:${section}`,
  teacherDialogs: (memberId: string) => `teacherDialog:${memberId}:`,
  teacherDialog: (memberId: string, dialog: string, row = 'new') =>
    `teacherDialog:${memberId}:${dialog}:${row}`,
  peopleDialog: (dialog: string, row = 'new') => `people:${dialog}:${row}`,
  problem: () => 'problem',
} as const

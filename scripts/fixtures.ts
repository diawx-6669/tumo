// Настоящие ответы расчётов для разработки и тестов модулей: npx tsx scripts/fixtures.ts
import { writeFileSync } from 'node:fs';
import { AS_OF, loadData } from '../server/data';
import { buildDashboard, buildParentSummary } from '../server/domain';
const { study } = loadData('data');
for (const id of ['TA-2005', 'TA-2012', 'TA-2018', 'TA-2020', 'TA-2023', 'TA-2041', 'TA-2046', 'TA-2055']) {
  const d = buildDashboard(study, id, AS_OF);
  writeFileSync(`fixtures/${id}.dashboard.json`, `${JSON.stringify(d, null, 1)}\n`);
  writeFileSync(`fixtures/${id}.parent.json`, `${JSON.stringify(buildParentSummary(d, { progress: true, attendance: true, schedule: true, coach: true }), null, 1)}\n`);
}

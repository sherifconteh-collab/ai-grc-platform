'use strict';

const data = require('../../scripts/lib/frameworks/cmmc_objectives');
const cmmc = require('../../scripts/lib/frameworks/cmmc_2.0');
const { convertCatalog } = require('../../scripts/import-oscal-cmmc-objectives');

describe('generated CMMC objective data', () => {
  const practiceIds = new Set(cmmc.controls.map((c) => c.control_id));

  test('covers every one of the 110 Level 2 practices with at least one objective', () => {
    const covered = new Set(data.objectives.map((o) => o.practice));
    expect(practiceIds.size).toBe(110);
    expect(covered.size).toBe(110);
    for (const id of practiceIds) expect(covered.has(id)).toBe(true);
  });

  test('has the expected number of leaf objectives', () => {
    expect(data.objectives).toHaveLength(data.expectedObjectiveCount);
    expect(data.objectives).toHaveLength(320);
    expect(data.expectedPracticeCount).toBe(110);
  });

  test('has no orphan practices, duplicate labels, or unusable text', () => {
    const seen = new Set();
    for (const objective of data.objectives) {
      expect(practiceIds.has(objective.practice)).toBe(true);
      const key = `${objective.practice}|${objective.label}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(objective.label).toMatch(/^\d+\.\d+\.\d+\[[a-z]\]$/);
      expect(objective.text.length).toBeGreaterThan(10);
      expect(objective.text).toBe(objective.text.trim());
      expect(objective.requirement).toBe(objective.practice.split('-')[1]);
    }
  });

  test('repairs the known source-catalog defects', () => {
    const at = data.objectives.filter((o) => o.practice === 'AT.L2-3.2.1').map((o) => o.label);
    expect(at).toEqual(['3.2.1[a]', '3.2.1[b]', '3.2.1[c]', '3.2.1[d]']);
    const sc = data.objectives.filter((o) => o.practice === 'SC.L2-3.13.15');
    expect(sc).toEqual([expect.objectContaining({ label: '3.13.15[a]', text: 'the authenticity of communications sessions is protected.' })]);
  });
});

describe('convertCatalog', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');

  function writeCatalog(catalog) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cmmc-')), 'catalog.json');
    fs.writeFileSync(file, JSON.stringify({ catalog }));
    return file;
  }
  const objective = (id, label, prose) => ({ id, name: 'assessment-objective', props: [{ name: 'label', value: label, class: 'sp800-171a' }], prose });

  test('emits only leaf objectives, with practice ids', () => {
    const file = writeCatalog({
      metadata: { version: '9.9' },
      groups: [{ controls: [{ id: '3.1.1', parts: [{ id: 'x', name: 'assessment-objective', props: [{ name: 'label', value: '3.1.1', class: 'sp800-171a' }], parts: [objective('a', '3.1.1[a]', 'users are identified.'), objective('b', '3.1.1[b]', 'access is limited.')] }] }] }]
    });
    const { objectives, version } = convertCatalog(file);
    expect(version).toBe('9.9');
    expect(objectives.map((o) => [o.practice, o.label, o.order])).toEqual([['AC.L2-3.1.1', '3.1.1[a]', 1], ['AC.L2-3.1.1', '3.1.1[b]', 2]]);
  });

  test('refuses duplicate labels within a practice', () => {
    const file = writeCatalog({
      groups: [{ controls: [{ id: '3.1.1', parts: [{ id: 'x', name: 'assessment-objective', parts: [objective('a', '3.1.1[a]', 'first'), objective('b', '3.1.1[a]', 'second')] }] }] }]
    });
    expect(() => convertCatalog(file)).toThrow('Duplicate objective label');
  });

  test('refuses an objective with no label or text', () => {
    const file = writeCatalog({ groups: [{ controls: [{ id: '3.1.1', parts: [{ id: 'x', name: 'assessment-objective', parts: [{ id: 'a', name: 'assessment-objective', prose: 'text only' }] }] }] }] });
    expect(() => convertCatalog(file)).toThrow('no label or text');
  });
});

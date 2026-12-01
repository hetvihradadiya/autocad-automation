import { describe, expect, it } from 'vitest';
import { mockAnalysis } from './analyze.js';

describe('mock room extraction', () => {
  it('extracts dimensions from a natural room request without silently dropping a second window', () => {
    const result = mockAnalysis(
      'Create a rectangular office room with external dimensions 6000mm by 4000mm, 230mm thick walls, a 900 mm entrance door centred on the south wall and two equally spaced 1200 mm windows on the north wall. Include dimensions and separate layers.',
    );
    expect(result.designType).toBe('architectural_room');
    expect(result.parameters).toMatchObject({
      width: 6000,
      length: 4000,
      wallThickness: 230,
      doorWidth: 900,
      doorPosition: 2550,
      windowWidth: 1200,
      windowPosition: null,
    });
    expect(result.status).toBe('clarification_required');
    expect(result.missingFields).toEqual(['windowPosition']);
  });
});

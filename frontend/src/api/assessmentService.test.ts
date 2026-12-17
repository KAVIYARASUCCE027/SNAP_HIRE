import { describe, it, expect } from 'vitest';
import { parsePublishError } from './assessmentService';

describe('parsePublishError', () => {
  it('splits the backend\'s joined validation message into individual items', () => {
    const err = {
      response: {
        data: {
          code: 'ASSESSMENT_NOT_ELIGIBLE',
          message: "Cannot publish this template: At least one section is required. Question 'Two Sum' has no test cases.",
        },
      },
    };

    const result = parsePublishError(err);

    expect(result).not.toBeNull();
    expect(result!.items).toEqual([
      'At least one section is required.',
      "Question 'Two Sum' has no test cases.",
    ]);
  });

  it('returns null for errors that are not the publish-validation code', () => {
    const err = { response: { data: { code: 'FORBIDDEN', message: 'nope' } } };
    expect(parsePublishError(err)).toBeNull();
  });

  it('returns null when there is no response body at all (e.g. a network error)', () => {
    expect(parsePublishError(new Error('Network Error'))).toBeNull();
  });
});

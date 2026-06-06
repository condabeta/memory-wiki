import { MockProvider } from '../../src/llm/mockProvider';
import type { GenerateParams } from '../../src/llm/types';

const provider = new MockProvider();

function params(overrides: Partial<GenerateParams>): GenerateParams {
  return {
    transcript: { id: 't1', messages: [] },
    relevant: [],
    treeOutline: '',
    ...overrides,
  };
}

describe('MockProvider', () => {
  it('extracts durable facts and emits a memory', async () => {
    const res = await provider.generate(
      params({
        transcript: {
          id: 't1',
          title: 'Project Apollo kickoff',
          messages: [
            { role: 'user', content: 'We decided the project launch deadline is March 15.' },
            { role: 'user', content: 'Jane will own the backend milestone.' },
          ],
        },
      }),
    );
    expect(res.operations).toHaveLength(1);
    const op = res.operations[0];
    expect(op.content).toContain('launch deadline');
    expect(op.operation).toBe('create');
    expect(op.path).toMatch(/\.md$/);
  });

  it('drops greetings and filler', async () => {
    const res = await provider.generate(
      params({
        transcript: { id: 't2', messages: [{ role: 'user', content: 'hi! thanks! ok.' }] },
      }),
    );
    expect(res.operations).toHaveLength(0);
  });

  it('merges into an existing memory as an update', async () => {
    const path = 'projects/project-apollo-kickoff.md';
    const res = await provider.generate(
      params({
        transcript: {
          id: 't3',
          title: 'Project Apollo kickoff',
          messages: [{ role: 'user', content: 'The new project budget was approved today.' }],
        },
        relevant: [
          {
            path,
            title: 'Project Apollo kickoff',
            category: 'projects',
            tags: ['apollo'],
            summary: 'kickoff',
            body: 'Notes captured from conversation.\n\n- Existing fact about launch',
          },
        ],
      }),
    );
    expect(res.operations[0].operation).toBe('update');
    expect(res.operations[0].path).toBe(path);
    expect(res.operations[0].content).toContain('Existing fact about launch');
    expect(res.operations[0].content).toContain('budget was approved');
  });
});

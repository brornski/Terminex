import { expect, it } from 'vitest';
import { recognitionPrompt } from './common-action-recognition';

it('asks the agent to confirm the host shell instead of prescribing Windows commands', () => {
  const prompt = recognitionPrompt('/home/user/project', 'workspace', 'request');
  expect(prompt).toContain('Bash syntax on Linux');
  expect(prompt).toContain('using read-only checks');
  expect(prompt).not.toContain('current Windows PowerShell');
  expect(prompt).toContain('Do not change files');
});
